import { resolveSongUrl } from './concertSongs';

/**
 * Procedural Web Audio synthesizer for Chaotic Courtroom SFX.
 * Features a real convolution reverb hall impulse response for loud, authentic courtroom gavel cracks.
 */
export class CourtroomAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private volume = 1.1;

  // Smoke Bomb +1 octave comedic pitch shift
  private pitchScale = 1.0;
  private octaveUpActive = false;

  // BoomBoxBlast audio + real-time beat analyser state
  private boomboxActive = false;
  private boomboxAudio: HTMLAudioElement | null = null;
  private boomboxSource: MediaElementAudioSourceNode | null = null;
  private boomboxGain: GainNode | null = null;
  private boomboxAnalyser: AnalyserNode | null = null;
  private boomboxLimiter: DynamicsCompressorNode | null = null;
  private boomboxFreqData: Uint8Array<ArrayBuffer> | null = null;
  private boomboxAvgEnergy = 0;
  private boomboxBeatEnvelope = 0;
  private boomboxFallbackTimer: number | null = null;
  private boomboxFallbackOscs: OscillatorNode[] = [];

  // Concert Arena music playback + 16-band EQ analyser state
  private concertActive = false;
  private concertSongPath: string | null = null;
  private concertAudio: HTMLAudioElement | null = null;
  private concertSource: MediaElementAudioSourceNode | null = null;
  private concertGain: GainNode | null = null;
  private concertAnalyser: AnalyserNode | null = null;
  private concertLimiter: DynamicsCompressorNode | null = null;
  private concertFreqData: Uint8Array<ArrayBuffer> | null = null;
  private concertAvgEnergy = 0;
  private concertBeatEnvelope = 0;
  private concertFallbackTimer: number | null = null;
  private concertFallbackOscs: OscillatorNode[] = [];

  public setPitchOctaveUp(active: boolean): void {
    if (this.octaveUpActive === active) return;
    this.octaveUpActive = active;
    this.pitchScale = active ? 2.0 : 1.0;
    if (this.boomboxAudio) {
      try {
        this.boomboxAudio.preservesPitch = false;
        this.boomboxAudio.playbackRate = active ? 1.48 : 1.0;
      } catch {
        // Ignore if unsupported
      }
    }
    if (this.concertAudio) {
      try {
        this.concertAudio.preservesPitch = false;
        this.concertAudio.playbackRate = active ? 1.48 : 1.0;
      } catch {
        // Ignore if unsupported
      }
    }
  }

  public unlock(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -4;
      this.compressor.knee.value = 6;
      this.compressor.ratio.value = 12;
      this.compressor.attack.value = 0.001;
      this.compressor.release.value = 0.09;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      // Real courtroom hall convolution reverb impulse (1.15s bold hardwood hall)
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createHallImpulse(this.ctx, 1.15, 2.3);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.52;

      this.masterGain.connect(this.compressor);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private runWhenReady(fn: (ctx: AudioContext, out: GainNode, rev: GainNode) => void): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    if (ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => fn(ctx, out, rev))
        .catch(() => {});
    } else {
      fn(ctx, out, rev);
    }
  }

  private createHallImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        // Subtle early reflections mimicking wood courtroom walls
        const early =
          i === Math.floor(ctx.sampleRate * 0.022) || i === Math.floor(ctx.sampleRate * 0.048)
            ? 0.65
            : 0;
        data[i] = ((Math.random() * 2 - 1) * env * 0.48) + early;
      }
    }
    return impulse;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1.5, v));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
    if (this.concertGain) {
      this.concertGain.gain.value = this.volume <= 0.001 ? 0 : Math.min(1.35, 0.82 * this.volume);
    }
  }

  /**
   * DEAFENING, echoing layered hardwood gavel slam to silence a rowdy courtroom.
   */
  public playGavel(heavy = false): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const hitCount = heavy ? 3 : 2;

    // Gentle soft-clipper waveshaper so the slam feels thunderous & physical
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 2.8);
    }
    shaper.curve = curve;
    shaper.connect(out);
    shaper.connect(rev);

    for (let i = 0; i < hitCount; i++) {
      const t = ctx.currentTime + i * (heavy ? 0.155 : 0.18);
      const gainScale = heavy ? 2.2 : 1.8;

      // Layer 1: Violent wood-on-wood whip crack transient
      this.playNoiseBurst(t, 0.042, 2900, 0.9, 1.9 * gainScale, true);
      this.playNoiseBurst(t, 0.025, 4800, 1.1, 1.35 * gainScale, true);

      // Layer 2: Resonant hardwood body crack (four sharp wood modes)
      const p = this.pitchScale;
      const modes = [
        { freq: (360 + (Math.random() - 0.5) * 18) * p, dur: 0.13, amp: 1.4 },
        { freq: (980 + (Math.random() - 0.5) * 45) * p, dur: 0.075, amp: 1.15 },
        { freq: (1850 + (Math.random() - 0.5) * 90) * p, dur: 0.045, amp: 0.85 },
        { freq: (3100 + (Math.random() - 0.5) * 120) * p, dur: 0.026, amp: 0.55 },
      ];
      for (const m of modes) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(m.freq, t);
        osc.frequency.exponentialRampToValueAtTime(m.freq * 0.48, t + m.dur);
        filter.type = 'bandpass';
        filter.frequency.value = Math.min(8000, m.freq);
        filter.Q.value = 2.6;
        g.gain.setValueAtTime(m.amp * gainScale, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + m.dur + 0.04);
        osc.connect(filter);
        filter.connect(g);
        g.connect(shaper);
        osc.start(t);
        osc.stop(t + m.dur + 0.05);
      }

      // Layer 3: Huge wooden bench cabinet BOOM
      const thump = ctx.createOscillator();
      const thumpG = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(210 * p, t);
      thump.frequency.exponentialRampToValueAtTime(38 * p, t + 0.22);
      thumpG.gain.setValueAtTime(1.85 * gainScale, t);
      thumpG.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      thump.connect(thumpG);
      thumpG.connect(shaper);
      thump.start(t);
      thump.stop(t + 0.27);

      // Layer 4: Hall slapback crack
      this.playNoiseBurst(t, 0.11, 950 * p, 0.75, 1.45 * gainScale, true);
    }
  }

  /**
   * Loud tactile physical red desk button clack.
   */
  public playRedButtonClick(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;
    const p = this.pitchScale;

    // Mechanical spring snap down
    this.playNoiseBurst(t, 0.025, 3200, 1.5, 0.95, true);
    const body = ctx.createOscillator();
    const g = ctx.createGain();
    body.type = 'square';
    body.frequency.setValueAtTime(220 * p, t);
    body.frequency.exponentialRampToValueAtTime(82 * p, t + 0.07);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920 * p;
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    body.connect(lp);
    lp.connect(g);
    g.connect(out);
    g.connect(rev);
    body.start(t);
    body.stop(t + 0.1);

    // Subtle deep buzzer undertone
    const buzz = ctx.createOscillator();
    const bg = ctx.createGain();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(118 * p, t + 0.02);
    bg.gain.setValueAtTime(0.18, t + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    const blp = ctx.createBiquadFilter();
    blp.type = 'lowpass';
    blp.frequency.value = 540 * p;
    buzz.connect(blp);
    blp.connect(bg);
    bg.connect(out);
    buzz.start(t + 0.02);
    buzz.stop(t + 0.24);
  }

  public playGuiltyExplosion(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;

    this.playGavel(true);

    const start = t + 0.16;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, start);
    sub.frequency.exponentialRampToValueAtTime(24, start + 1.15);
    subGain.gain.setValueAtTime(1.4, start);
    subGain.gain.exponentialRampToValueAtTime(0.001, start + 1.3);
    sub.connect(subGain);
    subGain.connect(out);
    subGain.connect(rev);
    sub.start(start);
    sub.stop(start + 1.32);

    this.playNoiseBurst(start, 1.05, 410, 0.7, 1.1, true);
    this.playNoiseBurst(start + 0.04, 0.6, 1750, 0.8, 0.65, true);
  }

  public playNotGuiltyFanfare(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      const start = t + i * 0.07;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1900, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.24, start + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 1.0);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      gain.connect(rev);
      osc.start(start);
      osc.stop(start + 1.05);
    });
  }

  public playObjection(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;
    const p = this.pitchScale;
    [392, 587.33].forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq * p, t);
      osc.frequency.linearRampToValueAtTime(freq * 1.03 * p, t + 0.12);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400 * p, t);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      gain.connect(rev);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    this.playNoiseBurst(t, 0.08, 1200 * p, 0.9, 0.32, true);
  }

  public playWoodClatter(intensity = 0.5): void {
    const ctx = this.unlock();
    const t = ctx.currentTime;
    this.playNoiseBurst(t, 0.1, 720 + Math.random() * 280, 1.0, Math.min(0.85, intensity * 0.65), true);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 + Math.random() * 80, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.1);
    gain.gain.setValueAtTime(Math.min(0.65, intensity * 0.5), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  public playPaperScatter(): void {
    const ctx = this.unlock();
    this.playNoiseBurst(ctx.currentTime, 0.28, 3200, 0.8, 0.3, false);
    this.playNoiseBurst(ctx.currentTime + 0.08, 0.22, 4100, 0.8, 0.24, false);
  }

  /**
   * Juicy wet tomato splat on impact.
   */
  public playTomatoSplat(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;

    // Wet burst
    this.playNoiseBurst(t, 0.16, 1350, 0.75, 1.05, true);
    this.playNoiseBurst(t + 0.02, 0.11, 2400, 1.2, 0.65, false);

    // Squishy descending pop
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280 + Math.random() * 60, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.13);
    g.gain.setValueAtTime(0.75, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g);
    g.connect(out);
    g.connect(rev);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /**
   * INSANE realistic non-graphic dynamite blast with tectonic sub-bass and rolling hall rumble.
   */
  public playDynamiteExplosion(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;

    // Aggressive soft-clipping waveshaper drive
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 4.2);
    }
    shaper.curve = curve;
    shaper.connect(out);
    shaper.connect(rev);

    // Layer 1: Twin blinding pressure cracks
    this.playNoiseBurst(t, 0.065, 3800, 0.45, 2.35, true);
    this.playNoiseBurst(t + 0.022, 0.11, 2100, 0.55, 2.0, true);

    // Layer 2: Tectonic sub-bass concussion drop + secondary chest-punch body
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(200, t);
    sub.frequency.exponentialRampToValueAtTime(18, t + 1.85);
    subG.gain.setValueAtTime(2.8, t);
    subG.gain.exponentialRampToValueAtTime(0.001, t + 2.05);
    sub.connect(subG);
    subG.connect(shaper);
    sub.start(t);
    sub.stop(t + 2.1);

    const punch = ctx.createOscillator();
    const punchG = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(125, t);
    punch.frequency.exponentialRampToValueAtTime(26, t + 0.65);
    punchG.gain.setValueAtTime(2.1, t);
    punchG.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
    punch.connect(punchG);
    punchG.connect(shaper);
    punch.start(t);
    punch.stop(t + 0.76);

    // Layer 3: Multi-band rolling thunder & courtroom timber debris roar
    this.playNoiseBurst(t, 1.85, 260, 0.45, 2.25, true);
    this.playNoiseBurst(t + 0.03, 1.35, 920, 0.55, 1.7, true);
    this.playNoiseBurst(t + 0.09, 0.95, 1850, 0.7, 1.15, true);
    // Cascading falling debris clatter
    this.playNoiseBurst(t + 0.34, 0.55, 2500, 0.9, 0.72, true);
    this.playNoiseBurst(t + 0.65, 0.48, 1750, 0.95, 0.52, true);
    this.playNoiseBurst(t + 0.98, 0.38, 1300, 1.0, 0.34, true);

    // Subtle dramatic ear-ring shimmer aftershock
    const ring = ctx.createOscillator();
    const ringG = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(3400, t + 0.04);
    ringG.gain.setValueAtTime(0.001, t + 0.04);
    ringG.gain.linearRampToValueAtTime(0.055, t + 0.14);
    ringG.gain.exponentialRampToValueAtTime(0.0005, t + 1.55);
    ring.connect(ringG);
    ringG.connect(out);
    ring.start(t + 0.04);
    ring.stop(t + 1.6);
  }

  /**
   * Pressurized Confetti Cannon CO2 pop + crisp foil flutter + celebratory chord.
   */
  public playConfettiCannon(): void {
    const ctx = this.unlock();
    const out = this.masterGain!;
    const rev = this.reverbSend!;
    const t = ctx.currentTime;

    // Punchy pressurized pop
    const pop = ctx.createOscillator();
    const popG = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(320, t);
    pop.frequency.exponentialRampToValueAtTime(64, t + 0.13);
    popG.gain.setValueAtTime(1.25, t);
    popG.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    pop.connect(popG);
    popG.connect(out);
    popG.connect(rev);
    pop.start(t);
    pop.stop(t + 0.18);

    // Air & shimmering foil flutter
    this.playNoiseBurst(t, 0.14, 2400, 0.7, 1.05, true);
    this.playNoiseBurst(t + 0.05, 0.32, 4600, 0.9, 0.45, true);

    // Dramatic slow festive chord bloom
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      const start = t + 0.04 + i * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.16, start + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.85);
      osc.connect(g);
      g.connect(out);
      g.connect(rev);
      osc.start(start);
      osc.stop(start + 0.9);
    });
  }

  /**
   * Comedic sobbing cry emote sound.
   */
  public playEmoteCry(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const p = this.pitchScale;
      const sobs = [0, 0.34, 0.68, 1.02];
      sobs.forEach((offset, idx) => {
        const start = t + offset;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const base = (540 - idx * 24) * p;
        osc.frequency.setValueAtTime(base, start);
        osc.frequency.exponentialRampToValueAtTime(base * 0.62, start + 0.27);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(7200, 1650 * p), start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.46, start + 0.035);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
        osc.connect(filter);
        filter.connect(g);
        g.connect(out);
        g.connect(rev);
        osc.start(start);
        osc.stop(start + 0.33);
      });
    });
  }

  /**
   * Bouncy rhythmic courtroom laugh emote sound.
   */
  public playEmoteLaugh(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const p = this.pitchScale;
      const pitches = [350, 420, 390, 450, 370, 430];
      pitches.forEach((baseFreq, i) => {
        const freq = baseFreq * p;
        const start = t + i * 0.135;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.2, start + 0.045);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.78, start + 0.11);
        filter.type = 'lowpass';
        filter.frequency.value = Math.min(7200, freq * 3.4);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.62, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.125);
        osc.connect(filter);
        filter.connect(g);
        g.connect(out);
        g.connect(rev);
        osc.start(start);
        osc.stop(start + 0.14);
      });
    });
  }

  /**
   * Cute high-pitched synthesized "UwU" vocal sound (100% offline procedural Web Audio).
   */
  public playEmoteUwu(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const p = this.pitchScale;

      const osc = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(540 * p, t);
      osc.frequency.exponentialRampToValueAtTime(780 * p, t + 0.11);
      osc.frequency.exponentialRampToValueAtTime(500 * p, t + 0.24);
      osc.frequency.exponentialRampToValueAtTime(940 * p, t + 0.42);
      osc.frequency.exponentialRampToValueAtTime(670 * p, t + 0.56);

      vib.type = 'sine';
      vib.frequency.value = 6.5;
      vibGain.gain.value = 14 * p;
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);

      lp.type = 'lowpass';
      lp.frequency.value = Math.min(7600, 2600 * p);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.75, t + 0.04);
      g.gain.setValueAtTime(0.62, t + 0.22);
      g.gain.linearRampToValueAtTime(0.78, t + 0.36);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);

      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      g.connect(rev);

      osc.start(t);
      vib.start(t);
      osc.stop(t + 0.65);
      vib.stop(t + 0.65);
    });
  }

  /**
   * Crisp PA mic click/squelch when raising or lowering the Megaphone.
   */
  public playMegaphoneClick(active: boolean): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      this.playNoiseBurst(t, 0.035, 2900, 1.3, 0.55, false);

      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(active ? 980 : 620, t);
      osc.frequency.exponentialRampToValueAtTime(active ? 1560 : 340, t + 0.09);
      g.gain.setValueAtTime(0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g);
      g.connect(out);
      g.connect(rev);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  /**
   * Dramatic accelerating polygraph scan pulse sequence (~0.88s) when pressing the Blue Button.
   */
  public playLieDetectorScan(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      // Mechanical blue button click
      this.playNoiseBurst(t, 0.025, 2800, 1.2, 0.7, true);

      // Accelerating polygraph ECG beeps
      const times = [0.02, 0.18, 0.32, 0.45, 0.56, 0.66, 0.75, 0.83];
      times.forEach((offset, idx) => {
        const start = t + offset;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640 + idx * 72, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.36, start + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
        osc.connect(g);
        g.connect(out);
        g.connect(rev);
        osc.start(start);
        osc.stop(start + 0.095);
      });

      // Low tension CRT hum underneath
      const hum = ctx.createOscillator();
      const hg = ctx.createGain();
      hum.type = 'triangle';
      hum.frequency.setValueAtTime(110, t);
      hum.frequency.linearRampToValueAtTime(165, t + 0.88);
      hg.gain.setValueAtTime(0.001, t);
      hg.gain.linearRampToValueAtTime(0.22, t + 0.15);
      hg.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      hum.connect(hg);
      hg.connect(out);
      hum.start(t);
      hum.stop(t + 0.92);
    });
  }

  /**
   * Unmistakable TRUTH chime vs LIE buzzer!
   */
  public playLieDetectorResult(result: 'truth' | 'lie'): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      if (result === 'truth') {
        // Bright authoritative DING-DING! + harmonic chord
        const notes = [880, 1318.51, 1760];
        notes.forEach((freq, i) => {
          const start = t + i * 0.095;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          g.gain.setValueAtTime(0.001, start);
          g.gain.linearRampToValueAtTime(0.55, start + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, start + 0.95);
          osc.connect(g);
          g.connect(out);
          g.connect(rev);
          osc.start(start);
          osc.stop(start + 1.0);
        });
      } else {
        // LOUD game-show double LIE buzzer!
        const bursts = [
          { start: t, dur: 0.24 },
          { start: t + 0.29, dur: 0.56 },
        ];
        for (const b of bursts) {
          for (const freq of [136, 145, 212]) {
            const osc = ctx.createOscillator();
            const lp = ctx.createBiquadFilter();
            const g = ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, b.start);
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(1450, b.start);
            g.gain.setValueAtTime(0.001, b.start);
            g.gain.linearRampToValueAtTime(0.45, b.start + 0.02);
            g.gain.setValueAtTime(0.42, b.start + b.dur * 0.72);
            g.gain.exponentialRampToValueAtTime(0.001, b.start + b.dur);
            osc.connect(lp);
            lp.connect(g);
            g.connect(out);
            g.connect(rev);
            osc.start(b.start);
            osc.stop(b.start + b.dur + 0.04);
          }
        }
        this.playNoiseBurst(t, 0.14, 920, 0.9, 0.45, true);
      }
    });
  }

  /**
   * Comedic sci-fi tractor-beam zap up or power-down release drop for the Ceiling Magnet.
   */
  public playMagnetZap(active: boolean): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2100;

      if (active) {
        osc.frequency.setValueAtTime(175, t);
        osc.frequency.exponentialRampToValueAtTime(860, t + 0.45);
        osc.frequency.exponentialRampToValueAtTime(640, t + 0.62);
      } else {
        osc.frequency.setValueAtTime(740, t);
        osc.frequency.exponentialRampToValueAtTime(82, t + 0.36);
      }

      lfo.type = 'sine';
      lfo.frequency.value = active ? 22 : 14;
      lfoG.gain.value = 48;
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + (active ? 0.65 : 0.42));

      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      g.connect(rev);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.68);
      lfo.stop(t + 0.68);

      if (!active) {
        // Soft cartoonish seat thud on landing
        this.playNoiseBurst(t + 0.3, 0.08, 420, 0.9, 0.55, true);
      }
    });
  }

  /**
   * Subtle spatial cash-register / coin "ka-ching!" sound heard faintly across the room.
   */
  public playBribeKaching(pan = 0, distanceScale = 1): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const vol = Math.max(0.06, Math.min(1, distanceScale)) * 0.24;

      const dest = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (dest) {
        dest.pan.setValueAtTime(Math.max(-0.95, Math.min(0.95, pan)), t);
        dest.connect(out);
        dest.connect(rev);
      }
      const target: AudioNode = dest ?? out;

      // Short metallic drawer click ("ka-")
      const clickLen = Math.max(1, Math.floor(ctx.sampleRate * 0.032));
      const clickBuf = ctx.createBuffer(1, clickLen, ctx.sampleRate);
      const clickData = clickBuf.getChannelData(0);
      for (let i = 0; i < clickLen; i++) {
        clickData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / clickLen, 2.2);
      }
      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = clickBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3800;
      bp.Q.value = 2.4;
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(vol * 0.9, t);
      clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      clickSrc.connect(bp);
      bp.connect(clickGain);
      clickGain.connect(target);
      clickSrc.start(t);
      clickSrc.stop(t + 0.04);

      // Faint bright dual bell shimmer ("-ching!")
      const bellNotes = [
        { freq: 1567.98, offset: 0.04, dur: 0.42, gain: vol * 0.85 },
        { freq: 2093.0, offset: 0.075, dur: 0.62, gain: vol * 0.95 },
        { freq: 3135.96, offset: 0.08, dur: 0.48, gain: vol * 0.42 },
      ];
      for (const n of bellNotes) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, t + n.offset);
        g.gain.setValueAtTime(0.001, t + n.offset);
        g.gain.linearRampToValueAtTime(n.gain, t + n.offset + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + n.offset + n.dur);
        osc.connect(g);
        g.connect(target);
        osc.start(t + n.offset);
        osc.stop(t + n.offset + n.dur + 0.02);
      }
    });
  }

  private fireNoiseSrc: AudioBufferSourceNode | null = null;
  private fireGain: GainNode | null = null;

  public playMolotovShatter(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      // Glass shatter burst: sharp bright high-frequency cracks + tinkles
      this.playNoiseBurst(t, 0.12, 4800, 1.4, 0.85, true);
      this.playNoiseBurst(t + 0.03, 0.16, 3600, 1.8, 0.6, true);
      const shards = [2450, 3180, 4120, 5200, 3680];
      shards.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        const st = t + i * 0.022 + Math.random() * 0.02;
        osc.frequency.setValueAtTime(freq, st);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, st + 0.11);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.11, st + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.13);
        osc.connect(g);
        g.connect(out);
        osc.start(st);
        osc.stop(st + 0.14);
      });

      // Flammable FOOM ignition whoosh
      this.playNoiseBurst(t + 0.04, 0.95, 320, 0.6, 1.35, true);
      this.playNoiseBurst(t + 0.08, 0.75, 780, 0.7, 0.95, true);
      const whoosh = ctx.createOscillator();
      const whooshG = ctx.createGain();
      whoosh.type = 'sine';
      whoosh.frequency.setValueAtTime(140, t + 0.03);
      whoosh.frequency.exponentialRampToValueAtTime(42, t + 0.68);
      whooshG.gain.setValueAtTime(0.65, t + 0.03);
      whooshG.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      whoosh.connect(whooshG);
      whooshG.connect(out);
      whooshG.connect(rev);
      whoosh.start(t + 0.03);
      whoosh.stop(t + 0.75);
    });
  }

  public updateFireAmbience(intensity: number): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (clamped <= 0.01) {
      if (this.fireGain && this.ctx) {
        this.fireGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      if (this.fireNoiseSrc && clamped === 0) {
        try {
          this.fireNoiseSrc.stop();
        } catch {}
        this.fireNoiseSrc = null;
        this.fireGain = null;
      }
      return;
    }
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    if (!this.fireNoiseSrc) {
      const ctx = this.ctx;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        // Soft roaring brown-ish fire bed with occasional crackle pops
        last = last * 0.88 + w * 0.12;
        const pop = Math.random() < 0.0014 ? (Math.random() - 0.5) * 0.95 : 0;
        data[i] = Math.max(-1, Math.min(1, last * 1.9 + pop));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 540;
      filter.Q.value = 0.55;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start();
      this.fireNoiseSrc = src;
      this.fireGain = gain;
    }
    if (this.fireGain) {
      this.fireGain.gain.setTargetAtTime(0.08 + clamped * 0.24, this.ctx.currentTime, 0.2);
    }
  }

  public playDoorBoom(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      // Huge booming hardwood slam against the wall!
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(165, t);
      sub.frequency.exponentialRampToValueAtTime(24, t + 0.85);
      subG.gain.setValueAtTime(2.6, t);
      subG.gain.exponentialRampToValueAtTime(0.001, t + 0.92);
      sub.connect(subG);
      subG.connect(out);
      subG.connect(rev);
      sub.start(t);
      sub.stop(t + 0.95);

      this.playNoiseBurst(t, 0.18, 220, 0.7, 2.2, true);
      this.playNoiseBurst(t + 0.02, 0.35, 950, 1.0, 1.4, true);
      this.playNoiseBurst(t + 0.06, 0.22, 2400, 1.5, 0.75, true);
      // Secondary wooden wall slap bounce
      this.playNoiseBurst(t + 0.22, 0.14, 380, 1.1, 0.85, true);
    });
  }

  private lastShutterAt = 0;
  public playCameraShutter(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastShutterAt < 110) return;
    this.lastShutterAt = nowMs;
    this.runWhenReady((ctx, out) => {
      const t = ctx.currentTime;
      this.playNoiseBurst(t, 0.032, 3400, 1.9, 0.22, false);
      this.playNoiseBurst(t + 0.042, 0.028, 2600, 2.1, 0.18, false);
      // Tiny high flash capacitor chirp
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2400, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(5200, t + 0.16);
      g.gain.setValueAtTime(0.012, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.17);
      osc.connect(g);
      g.connect(out);
      osc.start(t + 0.05);
      osc.stop(t + 0.18);
    });
  }

  public playCrowdBoo(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const voices = [
        { freq: 146, offset: 0.0, dur: 2.6, vol: 0.18 },
        { freq: 162, offset: 0.12, dur: 2.8, vol: 0.16 },
        { freq: 132, offset: 0.25, dur: 3.1, vol: 0.2 },
        { freq: 198, offset: 0.08, dur: 2.4, vol: 0.14 },
        { freq: 224, offset: 0.35, dur: 2.9, vol: 0.12 },
        { freq: 152, offset: 1.45, dur: 3.0, vol: 0.18 },
        { freq: 174, offset: 1.65, dur: 2.9, vol: 0.16 },
        { freq: 138, offset: 3.2, dur: 3.2, vol: 0.19 },
        { freq: 186, offset: 3.4, dur: 3.0, vol: 0.15 },
        { freq: 160, offset: 5.1, dur: 3.4, vol: 0.18 },
        { freq: 196, offset: 5.3, dur: 3.2, vol: 0.15 },
        { freq: 142, offset: 6.9, dur: 2.8, vol: 0.19 },
      ];
      for (const v of voices) {
        const st = t + v.offset;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(v.freq, st);
        osc.frequency.linearRampToValueAtTime(v.freq * 0.90, st + v.dur);
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(420, st);
        filt.frequency.linearRampToValueAtTime(300, st + v.dur);
        filt.Q.value = 3.2;
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(v.vol, st + 0.18);
        g.gain.setValueAtTime(v.vol * 0.88, st + v.dur - 0.55);
        g.gain.exponentialRampToValueAtTime(0.001, st + v.dur);
        osc.connect(filt);
        filt.connect(g);
        g.connect(out);
        g.connect(rev);
        osc.start(st);
        osc.stop(st + v.dur + 0.04);
      }
    });
  }

  private playNoiseBurst(
    startTime: number,
    duration: number,
    cutoffHz: number,
    q: number,
    volume: number,
    sendToReverb: boolean
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoffHz;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    if (sendToReverb && this.reverbSend) gain.connect(this.reverbSend);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  public startBoombox(): void {
    if (this.boomboxActive) return;
    this.boomboxActive = true;
    this.boomboxAvgEnergy = 0;
    this.boomboxBeatEnvelope = 0.65;

    const ctx = this.unlock();
    if (!this.boomboxLimiter) {
      this.boomboxLimiter = ctx.createDynamicsCompressor();
      this.boomboxLimiter.threshold.value = -1.5;
      this.boomboxLimiter.knee.value = 3;
      this.boomboxLimiter.ratio.value = 18;
      this.boomboxLimiter.attack.value = 0.001;
      this.boomboxLimiter.release.value = 0.08;
      this.boomboxLimiter.connect(ctx.destination);
    }
    if (!this.boomboxAnalyser) {
      this.boomboxAnalyser = ctx.createAnalyser();
      this.boomboxAnalyser.fftSize = 256;
      this.boomboxAnalyser.smoothingTimeConstant = 0.58;
      this.boomboxFreqData = new Uint8Array(this.boomboxAnalyser.frequencyBinCount);
      this.boomboxAnalyser.connect(this.boomboxLimiter);
    }
    if (!this.boomboxGain) {
      this.boomboxGain = ctx.createGain();
      this.boomboxGain.connect(this.boomboxAnalyser);
    }
    // MAX VOLUME blast (respecting only explicit 0 mute)
    this.boomboxGain.gain.value = this.volume <= 0.001 ? 0 : 2.6;

    const startFallbackGroove = () => {
      if (!this.boomboxActive || !this.boomboxGain || this.boomboxFallbackTimer !== null) return;
      const grooveStepMs = 468; // ~128 BPM club thump
      let step = 0;
      const triggerBeat = () => {
        if (!this.boomboxActive || !this.ctx || !this.boomboxGain) return;
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        const t = this.ctx.currentTime;
        // Heavy kick drum
        const kick = this.ctx.createOscillator();
        const kickG = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(145, t);
        kick.frequency.exponentialRampToValueAtTime(36, t + 0.16);
        kickG.gain.setValueAtTime(1.65, t);
        kickG.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        kick.connect(kickG);
        kickG.connect(this.boomboxGain);
        kick.start(t);
        kick.stop(t + 0.3);

        // Funky bass stab
        const bassNotes = [55, 55, 65.41, 73.42, 55, 82.41, 65.41, 49];
        const bass = this.ctx.createOscillator();
        const bassLp = this.ctx.createBiquadFilter();
        const bassG = this.ctx.createGain();
        bass.type = 'sawtooth';
        bass.frequency.setValueAtTime(bassNotes[step % bassNotes.length] * this.pitchScale, t);
        bassLp.type = 'lowpass';
        bassLp.frequency.setValueAtTime(920 * this.pitchScale, t);
        bassLp.frequency.exponentialRampToValueAtTime(210 * this.pitchScale, t + 0.24);
        bassG.gain.setValueAtTime(0.55, t);
        bassG.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        bass.connect(bassLp);
        bassLp.connect(bassG);
        bassG.connect(this.boomboxGain);
        bass.start(t);
        bass.stop(t + 0.34);

        this.boomboxFallbackOscs.push(kick, bass);
        if (this.boomboxFallbackOscs.length > 16) {
          this.boomboxFallbackOscs = this.boomboxFallbackOscs.slice(-8);
        }
        step++;
      };
      triggerBeat();
      this.boomboxFallbackTimer = window.setInterval(triggerBeat, grooveStepMs);
    };

    try {
      const el = new Audio('./boomboxsong.mp3');
      el.crossOrigin = 'anonymous';
      el.loop = true;
      el.volume = 1.0;
      el.preload = 'auto';
      if (this.octaveUpActive) {
        try {
          el.preservesPitch = false;
          el.playbackRate = 1.48;
        } catch {}
      }

      const source = ctx.createMediaElementSource(el);
      source.connect(this.boomboxGain);
      this.boomboxAudio = el;
      this.boomboxSource = source;

      const onLoadError = () => {
        if (!this.boomboxActive) return;
        startFallbackGroove();
      };
      el.addEventListener('error', onLoadError, { once: true });

      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (!this.boomboxActive) return;
          if (err && (err.name === 'NotSupportedError' || err.name === 'MediaError')) {
            startFallbackGroove();
          }
        });
      }
    } catch {
      startFallbackGroove();
    }
  }

  public stopBoombox(): void {
    this.boomboxActive = false;
    this.boomboxBeatEnvelope = 0;
    if (this.boomboxFallbackTimer !== null) {
      window.clearInterval(this.boomboxFallbackTimer);
      this.boomboxFallbackTimer = null;
    }
    for (const osc of this.boomboxFallbackOscs) {
      try {
        osc.stop();
      } catch {}
    }
    this.boomboxFallbackOscs = [];
    if (this.boomboxAudio) {
      try {
        this.boomboxAudio.pause();
        this.boomboxAudio.removeAttribute('src');
        this.boomboxAudio.load();
      } catch {}
      this.boomboxAudio = null;
    }
    if (this.boomboxSource) {
      try {
        this.boomboxSource.disconnect();
      } catch {}
      this.boomboxSource = null;
    }
  }

  public getBoomboxBeatStrength(): number {
    if (!this.boomboxActive || !this.boomboxAnalyser || !this.boomboxFreqData) return 0;
    this.boomboxAnalyser.getByteFrequencyData(this.boomboxFreqData);
    const data = this.boomboxFreqData;
    let subSum = 0;
    const bins = Math.min(10, data.length);
    for (let i = 0; i < bins; i++) {
      // Weight lowest sub-bass bins strongest for crisp beat detection
      const w = i < 4 ? 1.55 : 0.85;
      subSum += (data[i] / 255) * w;
    }
    const energy = subSum / Math.max(1, bins);
    this.boomboxAvgEnergy = this.boomboxAvgEnergy * 0.86 + energy * 0.14;
    const transient = Math.max(0, energy - this.boomboxAvgEnergy * 0.92);
    const targetBeat = Math.min(1, energy * 0.72 + transient * 2.4);
    if (targetBeat > this.boomboxBeatEnvelope) {
      this.boomboxBeatEnvelope = this.boomboxBeatEnvelope * 0.35 + targetBeat * 0.65;
    } else {
      this.boomboxBeatEnvelope *= 0.88;
    }
    return Math.max(0, Math.min(1, this.boomboxBeatEnvelope));
  }

  public fillBoomboxEqBands(outBands: number[]): void {
    if (!this.boomboxActive || !this.boomboxAnalyser || !this.boomboxFreqData) {
      outBands.fill(0);
      return;
    }
    const data = this.boomboxFreqData;
    const count = outBands.length;
    for (let b = 0; b < count; b++) {
      const idx = Math.min(data.length - 1, Math.floor(1 + b * 3.5));
      const v1 = data[idx] / 255;
      const v2 = data[Math.min(data.length - 1, idx + 1)] / 255;
      outBands[b] = Math.max(0.08, Math.min(1, (v1 + v2) * 0.58));
    }
  }

  public playHugeFart(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const p = this.pitchScale;

      // Soft-clipping waveshaper for hilarious earth-shaking comedic punch
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i / 255) * 2 - 1;
        curve[i] = Math.tanh(x * 3.4);
      }
      shaper.curve = curve;
      shaper.connect(out);
      shaper.connect(rev);

      // 1. Massive building-shaking sub-bass rumble
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(84 * p, t);
      sub.frequency.exponentialRampToValueAtTime(26 * p, t + 1.35);
      subG.gain.setValueAtTime(0.001, t);
      subG.gain.linearRampToValueAtTime(2.4, t + 0.04);
      subG.gain.setValueAtTime(1.85, t + 0.65);
      subG.gain.exponentialRampToValueAtTime(0.001, t + 1.55);
      sub.connect(subG);
      subG.connect(shaper);
      sub.start(t);
      sub.stop(t + 1.6);

      // 2. Primary wet brassy raspberry blast with LFO cheek flutter
      const bursts = [
        { offset: 0.0, dur: 0.72, startHz: 94, endHz: 46, flutterHz: 25, gain: 1.55 },
        { offset: 0.66, dur: 0.36, startHz: 76, endHz: 39, flutterHz: 18, gain: 1.2 },
        { offset: 1.02, dur: 0.24, startHz: 68, endHz: 34, flutterHz: 14, gain: 0.9 },
      ];
      for (const b of bursts) {
        const st = t + b.offset;
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(b.startHz * p, st);
        osc.frequency.exponentialRampToValueAtTime(b.endHz * p, st + b.dur);

        lfo.type = 'square';
        lfo.frequency.setValueAtTime(b.flutterHz, st);
        lfo.frequency.linearRampToValueAtTime(b.flutterHz * 0.62, st + b.dur);
        lfoG.gain.setValueAtTime(22 * p, st);
        lfo.connect(lfoG);
        lfoG.connect(osc.frequency);

        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(340 * p, st);
        filt.frequency.exponentialRampToValueAtTime(165 * p, st + b.dur);
        filt.Q.value = 2.1;

        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(b.gain, st + 0.03);
        g.gain.setValueAtTime(b.gain * 0.86, st + b.dur * 0.72);
        g.gain.exponentialRampToValueAtTime(0.001, st + b.dur);

        osc.connect(filt);
        filt.connect(g);
        g.connect(shaper);
        osc.start(st);
        lfo.start(st);
        osc.stop(st + b.dur + 0.04);
        lfo.stop(st + b.dur + 0.04);
      }

      // 3. Airy pressure burst + building window rattle noise
      this.playNoiseBurst(t, 0.85, 290 * p, 0.7, 1.35, true);
      this.playNoiseBurst(t + 0.06, 0.45, 760 * p, 0.85, 0.75, true);
    });
  }

  /**
   * Pressurized canister pop + thick hiss + dizzy psychedelic sweep when the Smoke Bomb detonates.
   */
  public playSmokeBombPop(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      // Metallic canister POP
      const pop = ctx.createOscillator();
      const popG = ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(380, t);
      pop.frequency.exponentialRampToValueAtTime(72, t + 0.16);
      popG.gain.setValueAtTime(1.5, t);
      popG.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      pop.connect(popG);
      popG.connect(out);
      popG.connect(rev);
      pop.start(t);
      pop.stop(t + 0.22);

      // Thick pressurized smoke canister spray HISS
      this.playNoiseBurst(t, 0.22, 1600, 0.7, 1.4, true);
      this.playNoiseBurst(t + 0.04, 1.25, 3400, 1.0, 0.85, true);

      // Wobbly goofy hallucinogenic synth sweep upward!
      const wobble = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      const wg = ctx.createGain();
      wobble.type = 'triangle';
      wobble.frequency.setValueAtTime(240, t + 0.05);
      wobble.frequency.exponentialRampToValueAtTime(980, t + 0.95);
      lfo.type = 'sine';
      lfo.frequency.value = 14;
      lfoG.gain.value = 55;
      lfo.connect(lfoG);
      lfoG.connect(wobble.frequency);
      wg.gain.setValueAtTime(0.001, t + 0.05);
      wg.gain.linearRampToValueAtTime(0.32, t + 0.14);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 1.05);
      wobble.connect(wg);
      wg.connect(out);
      wg.connect(rev);
      wobble.start(t + 0.05);
      lfo.start(t + 0.05);
      wobble.stop(t + 1.08);
      lfo.stop(t + 1.08);
    });
  }

  /**
   * High-pitched sneaky gremlin cackle ("he-he-he-he-heh!") as the intruder sprints back out!
   */
  public playGremlinLaugh(): void {
    this.runWhenReady((ctx, out, rev) => {
      const t = ctx.currentTime;
      const syllables = [
        { offset: 0.0, f1: 680, f2: 860, dur: 0.10 },
        { offset: 0.13, f1: 720, f2: 910, dur: 0.10 },
        { offset: 0.26, f1: 760, f2: 960, dur: 0.10 },
        { offset: 0.39, f1: 810, f2: 1030, dur: 0.10 },
        { offset: 0.53, f1: 870, f2: 640, dur: 0.22 },
      ];
      syllables.forEach((s) => {
        const st = t + s.offset;
        const osc = ctx.createOscillator();
        const nasal = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(s.f1, st);
        osc.frequency.exponentialRampToValueAtTime(s.f2, st + s.dur);
        nasal.type = 'bandpass';
        nasal.frequency.setValueAtTime(1650, st);
        nasal.Q.value = 3.6;
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.75, st + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, st + s.dur);
        osc.connect(nasal);
        nasal.connect(g);
        g.connect(out);
        g.connect(rev);
        osc.start(st);
        osc.stop(st + s.dur + 0.03);
      });
    });
  }

  public startConcertSong(songPath: string, _songStartedAt?: number): void {
    this.stopConcertSong();
    this.concertActive = true;
    this.concertSongPath = songPath;
    this.concertAvgEnergy = 0;
    this.concertBeatEnvelope = 0.45;

    const ctx = this.unlock();
    if (!this.concertLimiter) {
      this.concertLimiter = ctx.createDynamicsCompressor();
      this.concertLimiter.threshold.value = -3;
      this.concertLimiter.knee.value = 5;
      this.concertLimiter.ratio.value = 12;
      this.concertLimiter.attack.value = 0.002;
      this.concertLimiter.release.value = 0.1;
      this.concertLimiter.connect(ctx.destination);
    }
    if (!this.concertAnalyser) {
      this.concertAnalyser = ctx.createAnalyser();
      this.concertAnalyser.fftSize = 256;
      this.concertAnalyser.smoothingTimeConstant = 0.62;
      this.concertFreqData = new Uint8Array(this.concertAnalyser.frequencyBinCount);
      this.concertAnalyser.connect(this.concertLimiter);
    }
    if (!this.concertGain) {
      this.concertGain = ctx.createGain();
      this.concertGain.connect(this.concertAnalyser);
    }
    this.concertGain.gain.value = this.volume <= 0.001 ? 0 : Math.min(1.35, 0.82 * this.volume);

    const startProceduralConcert = (styleKey: string) => {
      if (!this.concertActive || !this.concertGain || this.concertFallbackTimer !== null) return;
      const stepMs =
        styleKey.includes('festival') ? 190 : styleKey.includes('funk') ? 215 : styleKey.includes('neon') ? 230 : 210;
      const bassProgression = styleKey.includes('funk')
        ? [82.41, 82.41, 110, 98, 123.47, 110, 98, 73.42]
        : styleKey.includes('neon')
          ? [65.41, 65.41, 77.78, 87.31, 98, 87.31, 77.78, 58.27]
          : styleKey.includes('festival')
            ? [55, 55, 65.41, 55, 73.42, 65.41, 82.41, 49]
            : [73.42, 73.42, 87.31, 98, 110, 98, 87.31, 65.41];
      const leadNotes = styleKey.includes('funk')
        ? [329.63, 392, 440, 523.25, 493.88, 392, 440, 587.33]
        : styleKey.includes('neon')
          ? [261.63, 311.13, 392, 466.16, 523.25, 392, 311.13, 293.66]
          : styleKey.includes('festival')
            ? [220, 261.63, 329.63, 440, 523.25, 440, 392, 329.63]
            : [293.66, 349.23, 440, 523.25, 587.33, 440, 392, 349.23];

      let step = 0;
      const triggerStep = () => {
        if (!this.concertActive || !this.ctx || !this.concertGain) return;
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        const t = this.ctx.currentTime;
        const p = this.pitchScale;

        // Kick on even 4-on-the-floor beats
        if (step % 2 === 0) {
          const kick = this.ctx.createOscillator();
          const kickG = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(132, t);
          kick.frequency.exponentialRampToValueAtTime(38, t + 0.14);
          kickG.gain.setValueAtTime(0.95, t);
          kickG.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
          kick.connect(kickG);
          kickG.connect(this.concertGain);
          kick.start(t);
          kick.stop(t + 0.24);
          this.concertFallbackOscs.push(kick);
        }

        // Snare / clap snap on 2 & 4
        if (step % 4 === 2) {
          const len = Math.max(1, Math.floor(this.ctx.sampleRate * 0.09));
          const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
          }
          const src = this.ctx.createBufferSource();
          src.buffer = buf;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 1100;
          const sg = this.ctx.createGain();
          sg.gain.setValueAtTime(0.32, t);
          sg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
          src.connect(hp);
          hp.connect(sg);
          sg.connect(this.concertGain);
          src.start(t);
        }

        // Pumping concert bassline
        const barIdx = Math.floor(step / 2) % bassProgression.length;
        const bass = this.ctx.createOscillator();
        const bassLp = this.ctx.createBiquadFilter();
        const bassG = this.ctx.createGain();
        bass.type = styleKey.includes('neon') ? 'sawtooth' : 'triangle';
        bass.frequency.setValueAtTime(bassProgression[barIdx] * p, t);
        bassLp.type = 'lowpass';
        bassLp.frequency.setValueAtTime(640 * p, t);
        bassLp.frequency.exponentialRampToValueAtTime(190 * p, t + 0.16);
        bassG.gain.setValueAtTime(0.38, t);
        bassG.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        bass.connect(bassLp);
        bassLp.connect(bassG);
        bassG.connect(this.concertGain);
        bass.start(t);
        bass.stop(t + 0.19);
        this.concertFallbackOscs.push(bass);

        // Melodic arena synth / guitar arp
        if (step % 2 === 0 || step % 4 === 3) {
          const lead = this.ctx.createOscillator();
          const leadG = this.ctx.createGain();
          lead.type = styleKey.includes('arena') ? 'sawtooth' : styleKey.includes('funk') ? 'square' : 'triangle';
          lead.frequency.setValueAtTime(leadNotes[step % leadNotes.length] * p, t);
          leadG.gain.setValueAtTime(0.14, t);
          leadG.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          lead.connect(leadG);
          leadG.connect(this.concertGain);
          lead.start(t);
          lead.stop(t + 0.17);
          this.concertFallbackOscs.push(lead);
        }

        if (this.concertFallbackOscs.length > 24) {
          this.concertFallbackOscs = this.concertFallbackOscs.slice(-12);
        }
        step++;
      };
      triggerStep();
      this.concertFallbackTimer = window.setInterval(triggerStep, stepMs);
    };

    if (songPath.startsWith('procedural:')) {
      startProceduralConcert(songPath);
      return;
    }

    try {
      const el = new Audio(resolveSongUrl(songPath));
      el.crossOrigin = 'anonymous';
      el.loop = true;
      el.volume = 1.0;
      el.preload = 'auto';
      if (this.octaveUpActive) {
        try {
          el.preservesPitch = false;
          el.playbackRate = 1.48;
        } catch {}
      }

      const source = ctx.createMediaElementSource(el);
      source.connect(this.concertGain);
      this.concertAudio = el;
      this.concertSource = source;

      el.addEventListener(
        'error',
        () => {
          if (!this.concertActive || this.concertSongPath !== songPath) return;
          startProceduralConcert('procedural:arena_rock');
        },
        { once: true }
      );

      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (!this.concertActive || this.concertSongPath !== songPath) return;
          if (err && (err.name === 'NotSupportedError' || err.name === 'MediaError')) {
            startProceduralConcert('procedural:arena_rock');
          }
        });
      }
    } catch {
      startProceduralConcert('procedural:arena_rock');
    }
  }

  public stopConcertSong(): void {
    this.concertActive = false;
    this.concertSongPath = null;
    this.concertBeatEnvelope = 0;
    if (this.concertFallbackTimer !== null) {
      window.clearInterval(this.concertFallbackTimer);
      this.concertFallbackTimer = null;
    }
    for (const osc of this.concertFallbackOscs) {
      try {
        osc.stop();
      } catch {}
    }
    this.concertFallbackOscs = [];
    if (this.concertAudio) {
      try {
        this.concertAudio.pause();
        this.concertAudio.removeAttribute('src');
        this.concertAudio.load();
      } catch {}
      this.concertAudio = null;
    }
    if (this.concertSource) {
      try {
        this.concertSource.disconnect();
      } catch {}
      this.concertSource = null;
    }
  }

  public getConcertBeatStrength(): number {
    if (!this.concertActive || !this.concertAnalyser || !this.concertFreqData) return 0;
    this.concertAnalyser.getByteFrequencyData(this.concertFreqData);
    const data = this.concertFreqData;
    let subSum = 0;
    const bins = Math.min(10, data.length);
    for (let i = 0; i < bins; i++) {
      const w = i < 4 ? 1.5 : 0.85;
      subSum += (data[i] / 255) * w;
    }
    const energy = subSum / Math.max(1, bins);
    this.concertAvgEnergy = this.concertAvgEnergy * 0.86 + energy * 0.14;
    const transient = Math.max(0, energy - this.concertAvgEnergy * 0.9);
    const targetBeat = Math.min(1, energy * 0.72 + transient * 2.2);
    if (targetBeat > this.concertBeatEnvelope) {
      this.concertBeatEnvelope = this.concertBeatEnvelope * 0.35 + targetBeat * 0.65;
    } else {
      this.concertBeatEnvelope *= 0.88;
    }
    return Math.max(0, Math.min(1, this.concertBeatEnvelope));
  }

  public fillConcertEqBands(outBands: number[]): void {
    if (!this.concertActive || !this.concertAnalyser || !this.concertFreqData) {
      outBands.fill(0.14);
      return;
    }
    const data = this.concertFreqData;
    const count = outBands.length;
    for (let b = 0; b < count; b++) {
      const idx = Math.min(data.length - 1, Math.floor(1 + b * 3.2));
      const v1 = data[idx] / 255;
      const v2 = data[Math.min(data.length - 1, idx + 1)] / 255;
      outBands[b] = Math.max(0.1, Math.min(1, (v1 + v2) * 0.6));
    }
  }

  public dispose(): void {
    this.disposedCleanup();
  }

  private disposedCleanup(): void {
    this.stopBoombox();
    this.stopConcertSong();
    if (this.fireNoiseSrc) {
      try {
        this.fireNoiseSrc.stop();
      } catch {}
      this.fireNoiseSrc = null;
      this.fireGain = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
