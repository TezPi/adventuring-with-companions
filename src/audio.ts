export class SoundSynth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;
  volume = 0.7;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.18;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      const len = Math.floor(this.ctx.sampleRate * 1.4);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.master) {
      this.master.gain.value = this.muted ? 0 : this.volume;
    }
    return this.ctx;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    gainVal = 0.22,
    delay = 0,
  ): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(gainVal, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(freq: number, q: number, dur: number, gainVal = 0.2, delay = 0, filterType: BiquadFilterType = 'bandpass'): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const fil = ctx.createBiquadFilter();
    fil.type = filterType;
    fil.frequency.setValueAtTime(freq, t0);
    fil.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(fil);
    fil.connect(g);
    g.connect(this.master);
    src.start(t0, Math.random() * 0.4, dur);
  }

  click(): void {
    this.tone('triangle', 660, 880, 0.05, 0.18);
  }

  back(): void {
    this.tone('triangle', 520, 360, 0.06, 0.18);
  }

  deny(): void {
    this.tone('sawtooth', 160, 140, 0.08, 0.16, 0);
    this.tone('sawtooth', 135, 110, 0.11, 0.16, 0.09);
  }

  diceRoll(): void {
    for (let i = 0; i < 4; i++) {
      const d = i * 0.065;
      this.noise(1500 + i * 220, 3.4, 0.04, 0.18, d);
      this.tone('triangle', 380 + i * 55, 220, 0.035, 0.13, d);
    }
  }

  diceBounce(stage: 1 | 2, isDoubles = false): void {
    if (stage === 1) {
      this.tone('triangle', 260, 95, 0.09, 0.28);
      this.noise(1150, 2.2, 0.06, 0.24);
      if (isDoubles) {
        this.tone('triangle', 880, 1320, 0.14, 0.18, 0.03);
      }
    } else {
      this.tone('triangle', 340, 160, 0.055, 0.18);
      this.noise(1450, 2.8, 0.04, 0.15);
    }
  }

  hop(stepIdx: number): void {
    const base = 270 + Math.min(12, stepIdx) * 18;
    this.tone('sine', base, base * 1.32, 0.065, 0.15);
    this.noise(650, 1.8, 0.035, 0.08);
  }

  thud(): void {
    this.tone('sine', 110, 40, 0.15, 0.34);
    this.noise(240, 1.2, 0.09, 0.18, 0, 'lowpass');
  }

  buy(): void {
    // Rally purchase chord C5 - E5 - G5 - C6
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this.tone('triangle', n, n, 0.16, 0.18, idx * 0.055));
  }

  buildTick(ratio: number): void {
    const f = 380 + ratio * 520;
    this.tone('square', f, f * 1.08, 0.03, 0.08);
  }

  coin(positive: boolean, idx = 0): void {
    if (positive) {
      this.tone('sine', 1318, 1760, 0.11, 0.15, idx * 0.035);
    } else {
      this.tone('sawtooth', 420, 260, 0.12, 0.13, idx * 0.035);
    }
  }

  card(): void {
    this.noise(2400, 1.5, 0.07, 0.22, 0, 'highpass');
    this.tone('triangle', 580, 760, 0.07, 0.14, 0.02);
  }

  jail(): void {
    this.tone('square', 415, 208, 0.22, 0.2);
    this.tone('sawtooth', 311, 155, 0.25, 0.18, 0.05);
    this.thud();
  }

  shatter(): void {
    this.tone('sawtooth', 140, 38, 0.45, 0.32);
    this.noise(900, 0.9, 0.48, 0.34);
  }

  // Crowd roar: bandpass 1.1 kHz white noise modulated by 7 Hz LFO
  crowd(): void {
    const ctx = this.ensure();
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t0 = ctx.currentTime;
    const dur = 1.1;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;

    const fil = ctx.createBiquadFilter();
    fil.type = 'bandpass';
    fil.frequency.setValueAtTime(1100, t0);
    fil.Q.value = 2.6;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 7;
    lfoGain.gain.value = 280;
    lfo.connect(lfoGain);
    lfoGain.connect(fil.frequency);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.24, t0 + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(fil);
    fil.connect(g);
    g.connect(this.master);
    lfo.start(t0);
    src.start(t0);
    lfo.stop(t0 + dur);
    src.stop(t0 + dur);
  }

  medal(tier: 'gold' | 'silver' | 'bronze' | 'none'): void {
    const seq =
      tier === 'gold'
        ? [523, 659, 784, 1046, 1318, 1568]
        : tier === 'silver'
          ? [440, 554, 659, 880, 1108, 1318]
          : [392, 494, 587, 784, 988, 1175];
    seq.forEach((f, i) => this.tone('triangle', f, f, 0.18, 0.2, i * 0.075));
  }
}
