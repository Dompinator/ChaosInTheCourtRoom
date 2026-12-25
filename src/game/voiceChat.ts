import type { ClientMessage } from './types';

export type VoiceMode = 'ptt' | 'open' | 'muted';

interface PeerEntry {
  pc: RTCPeerConnection;
  panner: PannerNode | null;
  gain: GainNode | null;
  source: MediaStreamAudioSourceNode | null;
  audioEl: HTMLAudioElement | null;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

/**
 * Real multiplayer positional WebRTC voice chat.
 * Routes signaling over the room WebSocket and spatializes each peer via Web Audio PannerNode.
 */
export class VoiceChatManager {
  private sendSignal: (msg: ClientMessage) => void;
  private getAudioContext: () => AudioContext | null;
  private peers = new Map<string, PeerEntry>();
  private localStream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private meterData = new Uint8Array(64);
  private mode: VoiceMode = 'open';
  private pttHeld = true;
  private voiceVolume = 1.0;
  private localSpeaking = false;
  private lastVoiceEmit = 0;
  private soloMuted = false;
  public micError: string | null = null;
  public micActive = false;
  private onSpeakingChange: (speaking: boolean, level: number) => void;

  constructor(
    sendSignal: (msg: ClientMessage) => void,
    getAudioContext: () => AudioContext | null,
    onSpeakingChange: (speaking: boolean, level: number) => void
  ) {
    this.sendSignal = sendSignal;
    this.getAudioContext = getAudioContext;
    this.onSpeakingChange = onSpeakingChange;
  }

  public async enableMic(): Promise<boolean> {
    if (this.soloMuted) return false;
    if (this.localStream) {
      this.applyMicEnabledState();
      return true;
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.micActive = true;
      this.micError = null;

      const ctx = this.getAudioContext();
      if (ctx) {
        const src = ctx.createMediaStreamSource(this.localStream);
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 128;
        src.connect(this.analyser);
      }

      // Attach track to any existing peers
      for (const peer of this.peers.values()) {
        for (const track of this.localStream.getAudioTracks()) {
          const senders = peer.pc.getSenders();
          if (!senders.some((s) => s.track?.id === track.id)) {
            peer.pc.addTrack(track, this.localStream);
          }
        }
      }
      this.applyMicEnabledState();
      return true;
    } catch {
      this.micError = 'Microphone access was denied or unavailable.';
      this.micActive = false;
      return false;
    }
  }

  public setSoloMuted(muted: boolean): void {
    if (this.soloMuted === muted) return;
    this.soloMuted = muted;
    if (muted) {
      this.micActive = false;
      this.micError = null;
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      this.analyser = null;
      for (const p of this.peers.values()) {
        if (p.gain) p.gain.gain.value = 0;
        if (p.audioEl) p.audioEl.muted = true;
      }
      if (this.localSpeaking) {
        this.localSpeaking = false;
        this.onSpeakingChange(false, 0);
      }
    } else {
      for (const p of this.peers.values()) {
        if (p.gain) p.gain.gain.value = this.voiceVolume;
        if (p.audioEl && !p.panner) p.audioEl.muted = false;
      }
      this.setMode('open');
    }
  }

  public setMode(_mode: VoiceMode): void {
    if (this.soloMuted) return;
    // Mic is always ON 24/7 by design.
    this.mode = 'open';
    this.pttHeld = true;
    if (!this.localStream) {
      this.enableMic().catch(() => {});
    }
    this.applyMicEnabledState();
  }

  public setPttHeld(_held: boolean): void {
    if (this.soloMuted) return;
    // Always open mic 24/7.
    this.pttHeld = true;
    this.applyMicEnabledState();
  }

  public setVolume(v: number): void {
    this.voiceVolume = Math.max(0, Math.min(1.6, v));
    for (const p of this.peers.values()) {
      if (p.gain) p.gain.gain.value = this.soloMuted ? 0 : this.voiceVolume;
    }
  }

  private applyMicEnabledState(): void {
    // Keep every audio track continuously live 24/7 unless muted for solo mode
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.soloMuted;
      }
    }
  }

  public async connectToPeer(peerId: string, createOffer: boolean): Promise<void> {
    if (this.peers.has(peerId)) return;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerEntry = { pc, panner: null, gain: null, source: null, audioEl: null };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal({ type: 'rtc:ice', targetId: peerId, candidate: e.candidate.toJSON() });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      this.attachRemoteAudio(entry, stream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.disconnectPeer(peerId);
      }
    };

    if (createOffer) {
      try {
        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);
        this.sendSignal({ type: 'rtc:offer', targetId: peerId, sdp: offer });
      } catch {
        // Ignore offer failures gracefully
      }
    }
  }

  private attachRemoteAudio(entry: PeerEntry, stream: MediaStream): void {
    const ctx = this.getAudioContext();
    if (ctx) {
      try {
        // Chrome requires an audio element to actively pump WebRTC streams into AudioContext
        const dummy = new Audio();
        dummy.srcObject = stream;
        dummy.muted = true;
        dummy.play().catch(() => {});
        entry.audioEl = dummy;

        const source = ctx.createMediaStreamSource(stream);
        const panner = ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = 1.5;
        panner.maxDistance = 18;
        panner.rolloffFactor = 1.95;

        const gain = ctx.createGain();
        gain.gain.value = this.soloMuted ? 0 : this.voiceVolume;

        source.connect(panner);
        panner.connect(gain);
        gain.connect(ctx.destination);

        entry.source = source;
        entry.panner = panner;
        entry.gain = gain;
        return;
      } catch {
        // Fallback to direct audio element
      }
    }
    const el = new Audio();
    el.srcObject = stream;
    el.volume = Math.min(1, this.voiceVolume);
    el.play().catch(() => {});
    entry.audioEl = el;
  }

  public async handleOffer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    await this.connectToPeer(fromId, false);
    const entry = this.peers.get(fromId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.sendSignal({ type: 'rtc:answer', targetId: fromId, sdp: answer });
    } catch {
      // Ignore SDP errors gracefully
    }
  }

  public async handleAnswer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const entry = this.peers.get(fromId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    } catch {
      // Ignore
    }
  }

  public async handleIce(fromId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const entry = this.peers.get(fromId);
    if (!entry) return;
    try {
      await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore
    }
  }

  public disconnectPeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      entry.source?.disconnect();
      entry.panner?.disconnect();
      entry.gain?.disconnect();
      if (entry.audioEl) {
        entry.audioEl.pause();
        entry.audioEl.srcObject = null;
      }
      entry.pc.close();
    } catch {
      // Ignore
    }
    this.peers.delete(peerId);
  }

  public updateSpatialListener(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number
  ): void {
    const ctx = this.getAudioContext();
    if (!ctx) return;
    const l = ctx.listener;
    if ('positionX' in l) {
      l.positionX.value = x;
      l.positionY.value = y;
      l.positionZ.value = z;
      l.forwardX.value = fwdX;
      l.forwardY.value = fwdY;
      l.forwardZ.value = fwdZ;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    }
  }

  public updatePeerPosition(
    peerId: string,
    x: number,
    y: number,
    z: number,
    mutedByJudge: boolean,
    megaphoneActive = false
  ): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    if (entry.panner) {
      entry.panner.positionX.value = x;
      entry.panner.positionY.value = y + 1.5;
      entry.panner.positionZ.value = z;
      if (megaphoneActive && !mutedByJudge) {
        entry.panner.refDistance = 36;
        entry.panner.maxDistance = 120;
        entry.panner.rolloffFactor = 0.03;
      } else {
        entry.panner.refDistance = 1.5;
        entry.panner.maxDistance = 18;
        entry.panner.rolloffFactor = 1.95;
      }
    }
    if (entry.gain) {
      if (this.soloMuted || mutedByJudge) {
        entry.gain.gain.value = 0;
      } else if (megaphoneActive) {
        entry.gain.gain.value = Math.min(3.6, Math.max(1.85, this.voiceVolume * 2.75));
      } else {
        entry.gain.gain.value = this.voiceVolume;
      }
    }
  }

  public sampleLocalMic(now: number): void {
    if (this.soloMuted || !this.analyser || !this.localStream) return;
    const trackEnabled = this.localStream.getAudioTracks().some((t) => t.enabled);
    if (!trackEnabled) return;

    this.analyser.getByteFrequencyData(this.meterData);
    let sum = 0;
    for (let i = 0; i < this.meterData.length; i++) sum += this.meterData[i];
    const avg = sum / this.meterData.length / 255;
    const speaking = avg > 0.045;
    if (speaking !== this.localSpeaking || (speaking && now - this.lastVoiceEmit > 250)) {
      this.localSpeaking = speaking;
      this.lastVoiceEmit = now;
      this.onSpeakingChange(speaking, Math.min(1, avg * 3.5));
    }
  }

  public dispose(): void {
    for (const id of Array.from(this.peers.keys())) {
      this.disconnectPeer(id);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micActive = false;
  }
}
