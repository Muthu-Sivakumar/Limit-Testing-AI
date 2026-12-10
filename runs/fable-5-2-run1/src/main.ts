import { Input } from './core/input';
import { CLASS_IDS, type ClassId } from './data/classes';
import { Game, VIEW_H, VIEW_W, type KV } from './game';
import { Renderer } from './render/renderer';
import { buildArt } from './render/sprites';
import { Ui, type Perf } from './ui/ui';

const el = (id: string): HTMLCanvasElement => document.getElementById(id) as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLDivElement;
const params = new URLSearchParams(location.search);

/** ?seed=<n> reproduces a world; without it each visit gets a random seed. */
function readSeed(): number {
  const raw = params.get('seed');
  if (raw !== null && raw.trim() !== '') {
    const n = Number(raw);
    if (Number.isFinite(n)) return Math.floor(n) | 0;
    // Non-numeric seeds are hashed so any string works.
    let h = 0;
    for (let i = 0; i < raw.length; i++) h = (Math.imul(h, 31) + raw.charCodeAt(i)) | 0;
    return h;
  }
  return (Math.random() * 0x7fffffff) | 0;
}

function safeStorage(): KV | null {
  try {
    const k = '__bhp_probe';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    return null;
  }
}

const cls = params.get('class');
const classId = CLASS_IDS.includes(cls as ClassId) ? (cls as ClassId) : undefined;
const game = new Game({ seed: readSeed(), stress: params.get('stress') === '1', storage: safeStorage(), classId });
const renderer = new Renderer(el('game'), el('bullets'), el('fx'), buildArt());
const ui = new Ui(renderer);
const input = new Input(window);
input.onFirstKey = () => game.sfx.unlock();

/** Scale the fixed 960x540 canvas to fill the window while keeping 16:9. */
function fit(): void {
  const s = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  stage.style.width = `${Math.floor(VIEW_W * s)}px`;
  stage.style.height = `${Math.floor(VIEW_H * s)}px`;
}
window.addEventListener('resize', fit);
fit();

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing' && !game.stress) game.state = 'paused';
});

// --------------------------------------------------------------- frame stats
const WINDOW = 600; // frames in the rolling window (~10s at 60fps)
const times = new Float32Array(WINDOW);
const sorted = new Float32Array(WINDOW);
let ti = 0;
let filled = 0;
let workAcc = 0;
let workN = 0;
let statT = 0;
const perf: Perf = { fps: 0, low1: 0, ms: 0, work: 0, peak: 0 };
let peakRun = 0;
let peakT = 0;

function updatePerf(): void {
  if (filled === 0) return;
  // Current FPS: mean of the most recent ~0.5s of frame intervals.
  let sum = 0;
  let n = 0;
  for (let k = 1; k <= Math.min(filled, 30); k++) {
    sum += times[(ti - k + WINDOW) % WINDOW]!;
    n++;
  }
  perf.ms = sum / n;
  perf.fps = 1000 / perf.ms;
  // 1% low: mean of the slowest 1% of frames in the window, expressed as FPS.
  sorted.set(times);
  const view = sorted.subarray(0, filled).sort();
  const worst = Math.max(1, Math.floor(filled / 100));
  let w = 0;
  for (let k = 0; k < worst; k++) w += view[filled - 1 - k]!;
  perf.low1 = 1000 / (w / worst);
  perf.work = workN ? workAcc / workN : 0;
  workAcc = 0;
  workN = 0;
}

function resetPerf(): void {
  ti = 0;
  filled = 0;
  perf.peak = 0;
  peakRun = 0;
  peakT = 0;
}

let last = performance.now();
function frame(now: number): void {
  const elapsed = now - last;
  last = now;
  if (elapsed > 0 && elapsed < 1000) {
    times[ti] = elapsed;
    ti = (ti + 1) % WINDOW;
    if (filled < WINDOW) filled++;
  }
  const t0 = performance.now();
  game.update(Math.min(elapsed / 1000, 1 / 30), input);
  renderer.renderWorld(game);
  ui.render(game, perf);
  const work = performance.now() - t0;
  workAcc += work;
  workN++;
  if (work > peakRun) peakRun = work;
  // Peak update+render time, held for ~10s so spikes are visible in the overlay.
  peakT += elapsed;
  if (work > perf.peak || peakT > 10000) { perf.peak = peakT > 10000 ? peakRun : work; if (peakT > 10000) { peakT = 0; peakRun = 0; } }
  statT += elapsed;
  if (statT >= 250) {
    statT = 0;
    updatePerf();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for the Playwright tests and for poking at the game from the console.
declare global {
  interface Window {
    __game: {
      game: Game;
      renderer: Renderer;
      ui: Ui;
      snapshot: () => ReturnType<Game['snapshot']> & { perf: Perf; frames: number };
      resetPerf: () => void;
      /** Times n simulation steps and n renders separately (ms per call). */
      profile: (n: number) => { update: number; world: number; ui: number };
    };
  }
}
window.__game = {
  game,
  renderer,
  ui,
  snapshot: () => {
    updatePerf();
    return { ...game.snapshot(), perf: { ...perf }, frames: filled };
  },
  resetPerf,
  profile: (n: number) => {
    const none = { down: () => false };
    let t = performance.now();
    for (let i = 0; i < n; i++) game.step(1 / 60, none, 0);
    const update = (performance.now() - t) / n;
    t = performance.now();
    for (let i = 0; i < n; i++) renderer.renderWorld(game);
    const world = (performance.now() - t) / n;
    t = performance.now();
    for (let i = 0; i < n; i++) ui.render(game, perf);
    return { update, world, ui: (performance.now() - t) / n };
  },
};
