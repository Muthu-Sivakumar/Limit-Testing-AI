/** All sound is synthesised with WebAudio oscillators and noise; no audio files. */
export type SfxName =
  | 'shoot' | 'magic' | 'shotgun' | 'hit' | 'crit' | 'hurt' | 'death' | 'pickup' | 'gear'
  | 'levelup' | 'boss' | 'explode' | 'dash' | 'jump' | 'ability' | 'ui' | 'select' | 'deny'
  | 'heal' | 'zap' | 'phase' | 'gameover' | 'enemyShot';

/** Minimum seconds between two plays of the same sound, so dense fights don't clip. */
const MIN_GAP: Partial<Record<SfxName, number>> = {
  shoot: 0.07, magic: 0.1, shotgun: 0.1, hit: 0.05, crit: 0.08, death: 0.05, pickup: 0.04,
  explode: 0.09, enemyShot: 0.12, zap: 0.08, hurt: 0.12,
};

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last = new Map<SfxName, number>();
  muted = false;
  /** Count of sounds requested, for tests and the debug overlay. */
  played = 0;

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = 0.32;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp);
      comp.connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.ctx = ctx;
      this.master = master;
      this.noise = buf;
    } catch {
      this.ctx = null;
    }
  }

  toggleMute(): void {
    this.muted = !this.muted;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(dur: number, vol: number, f0: number, f1: number, delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(f0, t);
    filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master!);
    src.start(t, Math.random() * 0.2, dur + 0.02);
  }

  play(name: SfxName): void {
    this.played++;
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const gap = MIN_GAP[name] ?? 0.02;
    if (now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    switch (name) {
      case 'shoot': this.tone('square', 880, 220, 0.07, 0.12); this.burst(0.04, 0.1, 6000, 1500); break;
      case 'magic': this.tone('sine', 420, 980, 0.16, 0.16); this.tone('triangle', 840, 1500, 0.12, 0.06); break;
      case 'shotgun': this.burst(0.16, 0.34, 3800, 300); this.tone('square', 180, 60, 0.12, 0.14); break;
      case 'enemyShot': this.tone('triangle', 520, 300, 0.07, 0.05); break;
      case 'hit': this.burst(0.05, 0.12, 2400, 700); break;
      case 'crit': this.tone('square', 1500, 900, 0.08, 0.1); this.burst(0.06, 0.14, 5000, 1200); break;
      case 'hurt': this.tone('sawtooth', 240, 70, 0.22, 0.26); this.burst(0.12, 0.2, 1500, 200); break;
      case 'death': this.tone('square', 300, 50, 0.16, 0.1); this.burst(0.12, 0.14, 1800, 200); break;
      case 'pickup': this.tone('sine', 900, 1500, 0.06, 0.08); break;
      case 'gear': this.tone('triangle', 660, 660, 0.08, 0.16); this.tone('triangle', 990, 990, 0.14, 0.16, 0.08); break;
      case 'heal': this.tone('sine', 500, 900, 0.2, 0.14); break;
      case 'levelup':
        [523, 659, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.14, 0.13, i * 0.08));
        break;
      case 'boss':
        this.tone('sawtooth', 110, 55, 1.1, 0.32); this.tone('sawtooth', 116, 58, 1.1, 0.24);
        this.burst(0.9, 0.2, 500, 80); this.tone('square', 220, 220, 0.2, 0.1, 0.5); break;
      case 'phase': this.tone('sawtooth', 90, 300, 0.5, 0.28); this.burst(0.5, 0.25, 900, 3000); break;
      case 'explode': this.burst(0.34, 0.42, 2600, 90); this.tone('sine', 130, 36, 0.3, 0.3); break;
      case 'dash': this.burst(0.12, 0.16, 900, 5000); break;
      case 'jump': this.tone('square', 300, 620, 0.09, 0.07); break;
      case 'ability': this.tone('sawtooth', 300, 900, 0.18, 0.14); this.burst(0.1, 0.1, 4000, 800); break;
      case 'zap': this.tone('sawtooth', 1800, 200, 0.14, 0.13); this.burst(0.08, 0.14, 8000, 2000); break;
      case 'ui': this.tone('square', 660, 660, 0.03, 0.06); break;
      case 'select': this.tone('square', 660, 990, 0.09, 0.1); break;
      case 'deny': this.tone('square', 160, 110, 0.12, 0.1); break;
      case 'gameover':
        [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.97, 0.3, 0.2, i * 0.22));
        break;
    }
  }
}
