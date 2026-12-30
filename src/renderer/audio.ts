/**
 * Procedural Medieval War Audio Synthesizer (Web Audio API).
 * Uses filtered noise transients, low-pass resonant brass horns, leather membrane
 * war drums, and inharmonic metallic steel clangs — no arcade/chiptune beeps.
 */
class MedievalWarAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastClashAt = 0;
  private lastHornAt = 0;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer) {
      const sr = this.ctx.sampleRate;
      const len = sr * 1.5;
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  private strikeDrum(ctx: AudioContext, startTime: number, volume = 0.38): void {
    // 1. Deep leather membrane resonant body (76Hz -> 34Hz)
    const body = ctx.createOscillator();
    const bodyFilter = ctx.createBiquadFilter();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(76, startTime);
    body.frequency.exponentialRampToValueAtTime(34, startTime + 0.38);

    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(170, startTime);

    bodyGain.gain.setValueAtTime(0.001, startTime);
    bodyGain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.48);

    body.connect(bodyFilter).connect(bodyGain).connect(ctx.destination);
    body.start(startTime);
    body.stop(startTime + 0.5);

    // 2. Leather skin impact transient (filtered noise burst)
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(210, startTime);
      filter.Q.setValueAtTime(1.2, startTime);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(volume * 0.65, startTime);
      nGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);

      noise.connect(filter).connect(nGain).connect(ctx.destination);
      noise.start(startTime);
      noise.stop(startTime + 0.16);
    }
  }

  private blowWarHorn(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume = 0.11,
  ): void {
    // Detuned brass pair through warm resonant low-pass filter
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, startTime);
    filter.frequency.linearRampToValueAtTime(440, startTime + duration * 0.35);
    filter.frequency.linearRampToValueAtTime(240, startTime + duration);
    filter.Q.setValueAtTime(2.4, startTime);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, startTime);
    master.gain.linearRampToValueAtTime(volume, startTime + Math.min(0.24, duration * 0.3));
    master.gain.setValueAtTime(volume * 0.85, startTime + duration * 0.7);
    master.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    filter.connect(master).connect(ctx.destination);

    for (const detune of [-7, 7]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.setValueAtTime(detune, startTime);
      osc.frequency.setValueAtTime(freqStart, startTime);
      osc.frequency.linearRampToValueAtTime(freqEnd, startTime + duration);
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    }

    // Subtle breathy air layer
    if (this.noiseBuffer) {
      const air = ctx.createBufferSource();
      air.buffer = this.noiseBuffer;
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.setValueAtTime(520, startTime);
      airFilter.Q.setValueAtTime(3.0, startTime);
      const airGain = ctx.createGain();
      airGain.gain.setValueAtTime(0.001, startTime);
      airGain.gain.linearRampToValueAtTime(volume * 0.18, startTime + 0.2);
      airGain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
      air.connect(airFilter).connect(airGain).connect(ctx.destination);
      air.start(startTime);
      air.stop(startTime + duration + 0.05);
    }
  }

  /** Battle start: triple war drum + deep open-fifth warhorn call */
  public playWarDrum(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.strikeDrum(ctx, now, 0.34);
    this.strikeDrum(ctx, now + 0.28, 0.38);
    this.strikeDrum(ctx, now + 0.56, 0.44);
    this.blowWarHorn(ctx, now + 0.18, 98, 98, 1.15, 0.09);
    this.blowWarHorn(ctx, now + 0.28, 146.8, 146.8, 1.05, 0.07);
  }

  /** Cavalry charge impact: heavy shield thud + low warhorn burst */
  public playChargeHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastHornAt < 0.7) return;
    this.lastHornAt = now;
    this.strikeDrum(ctx, now, 0.36);
    this.blowWarHorn(ctx, now + 0.04, 110, 123.5, 0.65, 0.085);
  }

  /** Subtle steel-on-steel melee clang during active combat */
  public playSteelClash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    if (now - this.lastClashAt < 0.32) return;
    this.lastClashAt = now;

    // Metallic scrape noise burst
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100 + Math.random() * 1400, now);
    bp.Q.setValueAtTime(6.0, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.11);

    // Subtle inharmonic iron ring partial
    const ring = ctx.createOscillator();
    const ringGain = ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(1750 + Math.random() * 900, now);
    ringGain.gain.setValueAtTime(0.024, now);
    ringGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);
    ring.connect(ringGain).connect(ctx.destination);
    ring.start(now);
    ring.stop(now + 0.12);
  }

  /** Rout / Army Losses: deep descending muffled retreat horn */
  public playRoutAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastHornAt < 0.6) return;
    this.lastHornAt = now;
    this.blowWarHorn(ctx, now, 130.8, 92.5, 0.85, 0.095);
  }

  /** Victory / Defeat: solemn low-passed medieval brass chord + drum */
  public playOutcome(victory: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.strikeDrum(ctx, now, 0.42);
    if (victory) {
      this.blowWarHorn(ctx, now + 0.05, 110, 110, 1.5, 0.09);
      this.blowWarHorn(ctx, now + 0.12, 164.8, 164.8, 1.45, 0.08);
      this.blowWarHorn(ctx, now + 0.22, 220, 220, 1.35, 0.06);
    } else {
      this.blowWarHorn(ctx, now + 0.05, 98, 92.5, 1.6, 0.09);
      this.blowWarHorn(ctx, now + 0.15, 116.5, 110, 1.5, 0.07);
    }
  }
}

export const tacticalAudio = new MedievalWarAudio();
