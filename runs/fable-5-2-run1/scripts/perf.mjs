// Measures stress-mode performance against a running preview server.
// Usage: npm run build && npm run preview -- --port 4173 &   then: node scripts/perf.mjs [--gpu --headed] [url]
// SECS=<n> sets the sampling time. --gpu --headed uses the machine's real GPU (needed under WSL,
// where headless Chromium only has software rendering).
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const gpu = args.includes('--gpu');
const url = args.find((a) => a.startsWith('http')) ?? 'http://localhost:4173/?stress=1&seed=3';
const browser = await chromium.launch({
  headless: !args.includes('--headed'),
  args: gpu ? ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'] : [],
  // Under WSL the real GPU is only reachable through Mesa's D3D12 driver.
  env: gpu ? { ...process.env, GALLIUM_DRIVER: 'd3d12' } : process.env,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(url);
await page.waitForFunction(() => typeof window.__game !== 'undefined');
await page.waitForTimeout(2000);
await page.evaluate(() => window.__game.resetPerf());
await page.waitForTimeout(Number(process.env.SECS ?? 10) * 1000);
const s = await page.evaluate(() => window.__game.snapshot());
const prof = await page.evaluate(() => window.__game.profile(120));
console.log(JSON.stringify({
  mobs: s.mobs, bullets: s.bullets, particles: s.particles, frames: s.frames,
  fps: +s.perf.fps.toFixed(1), low1: +s.perf.low1.toFixed(1), workMs: +s.perf.work.toFixed(2), peakWorkMs: +s.perf.peak.toFixed(2),
  profileMs: { update: +prof.update.toFixed(3), world: +prof.world.toFixed(3), ui: +prof.ui.toFixed(3) },
}, null, 1));
const gl = await page.evaluate(() => {
  const c = document.createElement('canvas').getContext('webgl');
  const e = c && c.getExtension('WEBGL_debug_renderer_info');
  return c && e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'no webgl';
});
console.log('renderer:', gl);
await browser.close();
