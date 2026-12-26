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
      const modes = [
        { freq: 360 + (Math.random() - 0.5) * 18, dur: 0.13, amp: 1.4 },
        { freq: 980 + (Math.random() - 0.5) * 45, dur: 0.075, amp: 1.15 },
        { freq: 1850 + (Math.random() - 0.5) * 90, dur: 0.045, amp: 0.85 },
        { freq: 3100 + (Math.random() - 0.5) * 120, dur: 0.026, amp: 0.55 },
      ];
      for (const m of modes) {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(m.freq, t);
        osc.frequency.exponentialRampToValueAtTime(m.freq * 0.48, t + m.dur);
        filter.type = 'bandpass';
        filter.frequency.value = m.freq;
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
      thump.frequency.setValueAtTime(210, t);
      thump.frequency.exponentialRampToValueAtTime(38, t + 0.22);
      thumpG.gain.setValueAtTime(1.85 * gainScale, t);
      thumpG.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      thump.connect(thumpG);
      thumpG.connect(shaper);
      thump.start(t);
      thump.stop(t + 0.27);

      // Layer 4: Hall slapback crack
      this.playNoiseBurst(t, 0.11, 950, 0.75, 1.45 * gainScale, true);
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

    // Mechanical spring snap down
    this.playNoiseBurst(t, 0.025, 3200, 1.5, 0.95, true);
    const body = ctx.createOscillator();
    const g = ctx.createGain();
    body.type = 'square';
    body.frequency.setValueAtTime(220, t);
    body.frequency.exponentialRampToValueAtTime(82, t + 0.07);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920;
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
    buzz.frequency.setValueAtTime(118, t + 0.02);
    bg.gain.setValueAtTime(0.18, t + 0.02);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    const blp = ctx.createBiquadFilter();
    blp.type = 'lowpass';
    blp.frequency.value = 540;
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
    [392, 587.33].forEach((freq) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 1.03, t + 0.12);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, t);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      gain.connect(rev);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    this.playNoiseBurst(t, 0.08, 1200, 0.9, 0.32, true);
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
      const sobs = [0, 0.34, 0.68, 1.02];
      sobs.forEach((offset, idx) => {
        const start = t + offset;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const base = 540 - idx * 24;
        osc.frequency.setValueAtTime(base, start);
        osc.frequency.exponentialRampToValueAtTime(base * 0.62, start + 0.27);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1650, start);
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
      const pitches = [350, 420, 390, 450, 370, 430];
      pitches.forEach((freq, i) => {
        const start = t + i * 0.135;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.2, start + 0.045);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.78, start + 0.11);
        filter.type = 'lowpass';
        filter.frequency.value = freq * 3.4;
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

      const osc = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(540, t);
      osc.frequency.exponentialRampToValueAtTime(780, t + 0.11);
      osc.frequency.exponentialRampToValueAtTime(500, t + 0.24);
      osc.frequency.exponentialRampToValueAtTime(940, t + 0.42);
      osc.frequency.exponentialRampToValueAtTime(670, t + 0.56);

      vib.type = 'sine';
      vib.frequency.value = 6.5;
      vibGain.gain.value = 14;
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);

      lp.type = 'lowpass';
      lp.frequency.value = 2600;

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

  public dispose(): void {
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
