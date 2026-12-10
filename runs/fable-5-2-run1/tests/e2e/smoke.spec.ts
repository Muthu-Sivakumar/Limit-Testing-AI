import { expect, test, type Page } from '@playwright/test';

type Snap = ReturnType<Window['__game']['snapshot']>;

const snap = (page: Page): Promise<Snap> => page.evaluate(() => window.__game.snapshot());

/** Collects console errors and uncaught exceptions; every test asserts there are none. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function boot(page: Page, query = '?seed=42'): Promise<void> {
  await page.goto(`/${query}`);
  await expect(page.locator('canvas#game')).toBeVisible();
  await page.waitForFunction(() => typeof window.__game !== 'undefined');
}

async function tap(page: Page, key: string): Promise<void> {
  await page.keyboard.press(key);
  await page.waitForTimeout(60);
}

test('smoke: title -> pick a class -> move, jump, dash -> mobs spawn', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page);
  let s = await snap(page);
  expect(s.state).toBe('title');
  expect(s.seed).toBe(42);
  await page.screenshot({ path: 'test-results/shots/01-title.png' });

  // Choose the second class (Arcanist) with the keyboard and start.
  await tap(page, 'ArrowRight');
  s = await snap(page);
  expect(s.titleSel).toBe(1);
  await tap(page, 'Enter');
  s = await snap(page);
  expect(s.state).toBe('playing');
  expect(s.classId).toBe('arcanist');
  const x0 = s.player.x;

  // Move right.
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight');
  s = await snap(page);
  expect(s.player.x).toBeGreaterThan(x0 + 80);
  expect(s.player.facing).toBe(1);

  // Move left: facing flips.
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(250);
  await page.keyboard.up('ArrowLeft');
  s = await snap(page);
  expect(s.player.facing).toBe(-1);

  // Jump, then double jump in the air.
  const jumps0 = s.player.jumps;
  await page.keyboard.down('Space');
  await page.waitForTimeout(160);
  s = await snap(page);
  expect(s.player.onGround).toBe(false);
  expect(s.player.jumps).toBe(jumps0 + 1);
  await page.keyboard.up('Space');
  await page.keyboard.press('Space');
  await page.waitForTimeout(80);
  s = await snap(page);
  expect(s.player.doubleJumps).toBe(1);
  await page.waitForFunction(() => window.__game.snapshot().player.onGround);

  // The Up arrow jumps too: Up, then Up again in the air, is a double jump.
  await page.waitForTimeout(600);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(120);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(80);
  s = await snap(page);
  expect(s.player.jumps).toBe(jumps0 + 2);
  expect(s.player.doubleJumps).toBe(2);
  await page.waitForFunction(() => window.__game.snapshot().player.onGround);

  // Dash: double-tap D.
  await page.waitForTimeout(600);
  const before = await snap(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  s = await snap(page);
  expect(s.player.dashes).toBe(before.player.dashes + 1);
  expect(s.player.x).toBeGreaterThan(before.player.x + 60);

  // Mobs spawn (from off-screen) and the clock runs.
  await page.waitForFunction(() => {
    const q = window.__game.snapshot();
    return q.spawnedLeft + q.spawnedRight >= 3 && q.time > 3;
  }, undefined, { timeout: 20_000 });
  s = await snap(page);
  expect(s.state === 'playing' || s.state === 'results').toBe(true);
  expect(s.perf.fps).toBeGreaterThan(10);
  await page.screenshot({ path: 'test-results/shots/02-playing.png' });
  expect(errors).toEqual([]);
});

test('panels pause the game; pause and debug overlay work', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, '?seed=7&class=vanguard');
  await tap(page, 'Enter');
  expect((await snap(page)).classId).toBe('vanguard');
  for (const [key, state, shot] of [['KeyI', 'inventory', '03-inventory'], ['KeyK', 'skills', '04-skills'], ['KeyC', 'sheet', '05-sheet']] as const) {
    await tap(page, key);
    const a = await snap(page);
    expect(a.state).toBe(state);
    await page.waitForTimeout(250);
    const b = await snap(page);
    expect(b.time).toBe(a.time); // simulation frozen while a panel is open
    await page.screenshot({ path: `test-results/shots/${shot}.png` });
    await tap(page, key);
    expect((await snap(page)).state).toBe('playing');
  }
  await tap(page, 'Escape');
  const p1 = await snap(page);
  expect(p1.state).toBe('paused');
  await page.waitForTimeout(200);
  expect((await snap(page)).time).toBe(p1.time);
  await tap(page, 'Escape');
  await tap(page, 'F3');
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/shots/06-debug.png' });
  expect((await snap(page)).state).toBe('playing');
  expect(errors).toEqual([]);
});

test('?seed reproduces the world; different seeds differ', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, '?seed=1234');
  const a = (await snap(page)).worldSig;
  await boot(page, '?seed=1234');
  const b = (await snap(page)).worldSig;
  await boot(page, '?seed=99');
  const c = (await snap(page)).worldSig;
  expect(a).toBe(b);
  expect(a).not.toBe(c);
  expect(errors).toEqual([]);
});

test('permadeath shows results and the high score persists in localStorage', async ({ page }) => {
  const errors = watchErrors(page);
  await boot(page, '?seed=5');
  await tap(page, 'Enter');
  // Give up the run from the pause menu to reach the results screen quickly.
  await page.evaluate(() => { window.__game.game.kills = 17; });
  await tap(page, 'Escape');
  await tap(page, 'Backspace');
  const s = await snap(page);
  expect(s.state).toBe('results');
  expect(s.result).toMatchObject({ kills: 17, classId: 'gunslinger', newBest: true });
  await page.screenshot({ path: 'test-results/shots/07-results.png' });
  const stored = await page.evaluate(() => localStorage.getItem('bhp.best.v1'));
  expect(JSON.parse(stored ?? '{}').kills).toBe(17);
  await tap(page, 'Enter');
  expect((await snap(page)).state).toBe('title');
  await page.reload();
  await page.waitForFunction(() => typeof window.__game !== 'undefined');
  expect((await snap(page)).best?.kills).toBe(17);
  expect(errors).toEqual([]);
});

test('?stress=1 fills and holds both hard caps', async ({ page }, info) => {
  const errors = watchErrors(page);
  await boot(page, '?stress=1&seed=3');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__game.resetPerf());
  const samples: Snap[] = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(500);
    samples.push(await snap(page));
  }
  for (const s of samples) {
    expect(s.mobs).toBe(150);
    expect(s.bullets).toBe(3000);
    expect(s.state).toBe('playing');
  }
  const last = samples[samples.length - 1]!;
  info.annotations.push({ type: 'perf', description: `fps ${last.perf.fps.toFixed(1)}, 1% low ${last.perf.low1.toFixed(1)}, work ${last.perf.work.toFixed(2)}ms (headless)` });
  console.log(`[stress] fps ${last.perf.fps.toFixed(1)}  1%low ${last.perf.low1.toFixed(1)}  work ${last.perf.work.toFixed(2)}ms/frame  frames ${last.frames}`);
  // The per-frame CPU cost is the machine-independent part: it must leave ample headroom in a 16.7ms frame.
  expect(last.perf.work).toBeLessThan(10);
  await page.screenshot({ path: 'test-results/shots/08-stress.png' });
  expect(errors).toEqual([]);
});
