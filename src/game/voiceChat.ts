import type { ClientMessage } from './types';

export type VoiceMode = 'ptt' | 'open' | 'muted';

interface PeerEntry {
  pc: RTCPeerConnection;
  panner: PannerNode | null;
  gain: GainNode | null;
  source: MediaStreamAudioSourceNode | null;
  audioEl: HTMLAudioElement | null;
  dryGain: GainNode | null;
  wetGain: GainNode | null;
  pitchNodes: AudioNode[];
  modSources: AudioBufferSourceNode[];
}

interface PitchShiftBuffers {
  delayA: AudioBuffer;
  delayB: AudioBuffer;
  envA: AudioBuffer;
  envB: AudioBuffer;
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
  private octaveUpActive = false;
  private pitchBuffers: PitchShiftBuffers | null = null;
  private pitchBuffersCtx: AudioContext | null = null;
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

  public setOctaveUp(active: boolean): void {
    if (this.octaveUpActive === active) return;
    this.octaveUpActive = active;
    const ctx = this.getAudioContext();
    const now = ctx ? ctx.currentTime : 0;
    for (const p of this.peers.values()) {
      if (p.dryGain && p.wetGain) {
        if (ctx) {
          p.dryGain.gain.setTargetAtTime(active ? 0.0 : 1.0, now, 0.04);
          p.wetGain.gain.setTargetAtTime(active ? 1.15 : 0.0, now, 0.04);
        } else {
          p.dryGain.gain.value = active ? 0.0 : 1.0;
          p.wetGain.gain.value = active ? 1.15 : 0.0;
        }
      }
      if (p.audioEl && !p.panner) {
        try {
          (p.audioEl as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = !active;
          p.audioEl.playbackRate = active ? 1.5 : 1.0;
        } catch {
          // Ignore if unsupported
        }
      }
    }
  }

  private getOrCreatePitchBuffers(ctx: AudioContext): PitchShiftBuffers {
    if (this.pitchBuffers && this.pitchBuffersCtx === ctx) {
      return this.pitchBuffers;
    }
    const windowSec = 0.068;
    const N = Math.max(128, Math.round(ctx.sampleRate * windowSec));
    const delayA = ctx.createBuffer(1, N, ctx.sampleRate);
    const delayB = ctx.createBuffer(1, N, ctx.sampleRate);
    const envA = ctx.createBuffer(1, N, ctx.sampleRate);
    const envB = ctx.createBuffer(1, N, ctx.sampleRate);

    const dAData = delayA.getChannelData(0);
    const dBData = delayB.getChannelData(0);
    const eAData = envA.getChannelData(0);
    const eBData = envB.getChannelData(0);

    // For +1 octave (2.0x pitch), d(delay)/dt = -1.0 -> delay sweeps downward over windowSec
    for (let i = 0; i < N; i++) {
      const pA = i / N;
      const pB = (pA + 0.5) % 1.0;
      dAData[i] = 0.002 + windowSec * (1 - pA);
      dBData[i] = 0.002 + windowSec * (1 - pB);
      const sA = Math.sin(Math.PI * pA);
      const sB = Math.sin(Math.PI * pB);
      eAData[i] = sA * sA;
      eBData[i] = sB * sB;
    }

    this.pitchBuffers = { delayA, delayB, envA, envB };
    this.pitchBuffersCtx = ctx;
    return this.pitchBuffers;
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
    const entry: PeerEntry = {
      pc,
      panner: null,
      gain: null,
      source: null,
      audioEl: null,
      dryGain: null,
      wetGain: null,
      pitchNodes: [],
      modSources: [],
    };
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

        // Dry path + real-time +1 octave dual-tap delay pitch-shifter wet path
        const dryGain = ctx.createGain();
        dryGain.gain.value = this.octaveUpActive ? 0.0 : 1.0;
        const wetGain = ctx.createGain();
        wetGain.gain.value = this.octaveUpActive ? 1.15 : 0.0;

        const bufs = this.getOrCreatePitchBuffers(ctx);
        const delayA = ctx.createDelay(0.25);
        const delayB = ctx.createDelay(0.25);
        delayA.delayTime.value = 0;
        delayB.delayTime.value = 0;

        const envGainA = ctx.createGain();
        const envGainB = ctx.createGain();
        envGainA.gain.value = 0;
        envGainB.gain.value = 0;

        const modDelayA = ctx.createBufferSource();
        modDelayA.buffer = bufs.delayA;
        modDelayA.loop = true;
        const modDelayB = ctx.createBufferSource();
        modDelayB.buffer = bufs.delayB;
        modDelayB.loop = true;
        const modEnvA = ctx.createBufferSource();
        modEnvA.buffer = bufs.envA;
        modEnvA.loop = true;
        const modEnvB = ctx.createBufferSource();
        modEnvB.buffer = bufs.envB;
        modEnvB.loop = true;

        modDelayA.connect(delayA.delayTime);
        modDelayB.connect(delayB.delayTime);
        modEnvA.connect(envGainA.gain);
        modEnvB.connect(envGainB.gain);

        const tNow = ctx.currentTime;
        modDelayA.start(tNow);
        modDelayB.start(tNow);
        modEnvA.start(tNow);
        modEnvB.start(tNow);

        source.connect(dryGain);
        dryGain.connect(panner);

        source.connect(delayA);
        delayA.connect(envGainA);
        envGainA.connect(wetGain);

        source.connect(delayB);
        delayB.connect(envGainB);
        envGainB.connect(wetGain);

        wetGain.connect(panner);
        panner.connect(gain);
        gain.connect(ctx.destination);

        entry.source = source;
        entry.panner = panner;
        entry.gain = gain;
        entry.dryGain = dryGain;
        entry.wetGain = wetGain;
        entry.pitchNodes = [dryGain, wetGain, delayA, delayB, envGainA, envGainB];
        entry.modSources = [modDelayA, modDelayB, modEnvA, modEnvB];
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
      for (const mod of entry.modSources) {
        try {
          mod.stop();
          mod.disconnect();
        } catch {
          // Ignore
        }
      }
      for (const n of entry.pitchNodes) {
        try {
          n.disconnect();
        } catch {
          // Ignore
        }
      }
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
