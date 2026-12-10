import { expect, test, type Page } from '@playwright/test';

type Snap = ReturnType<Window['__game']['snapshot']>;
const snap = (page: Page): Promise<Snap> => page.evaluate(() => window.__game.snapshot());
const tap = async (page: Page, key: string): Promise<void> => {
  await page.keyboard.press(key);
  await page.waitForTimeout(50);
};

/**
 * Plays the production build forward with a scripted bot (the same simulation
 * step the real frame loop calls), so that levels, loot, elites and the boss
 * can be checked without a multi-minute real-time run.
 */
async function fastForward(page: Page, until: number): Promise<Snap> {
  return page.evaluate((until) => {
    const g = window.__game.game;
    const held = new Set<string>(['KeyQ', 'KeyE', 'KeyR']);
    const input = { down: (c: string) => held.has(c) };
    let i = 0;
    while (g.time < until && g.state === 'playing') {
      if (i % 120 === 0) {
        held.delete('ArrowLeft');
        held.delete('ArrowRight');
        held.add(i % 240 === 0 ? 'ArrowLeft' : 'ArrowRight');
      }
      if (i % 70 === 0) g.handleKey('Space');
      g.player.hp = g.player.stats.hp; // the bot does not dodge; keep it alive
      g.step(1 / 60, input, i % 200 === 0 ? 1 : 0);
      i++;
    }
    g.player.iframes = 60;
    return window.__game.snapshot();
  }, until);
}

test('RPG loop: level up, learn a skill, loot and equip gear, boss at 3:00', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?seed=21&class=gunslinger');
  await page.waitForFunction(() => typeof window.__game !== 'undefined');
  await tap(page, 'Enter');

  // Nothing but melee mobs in the opening seconds.
  let s = await fastForward(page, 30);
  expect(Object.keys(s.spawnedByType).sort()).toEqual(['grunt', 'jumper']);
  expect(s.kills).toBeGreaterThan(0);

  s = await fastForward(page, 181);
  expect(s.state).toBe('playing');
  expect(s.bossCount).toBe(1);
  expect(s.mobTypes.boss).toBe(1);
  expect(Object.keys(s.spawnedByType).length).toBe(7); // every archetype + boss has appeared
  expect(s.spawnedLeft).toBeGreaterThan(20);
  expect(s.spawnedRight).toBeGreaterThan(20);
  expect(s.player.level).toBeGreaterThan(2);
  expect(s.player.skillPoints).toBe(s.player.level - 1); // one point per level
  expect(s.enemyBullets).toBeGreaterThan(30);
  expect(s.mobs).toBeLessThanOrEqual(150);
  expect(s.bullets).toBeLessThanOrEqual(3000);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'test-results/shots/09-boss.png' });

  // Skill tree with the real keyboard: learn the first node of the first branch.
  await tap(page, 'KeyK');
  expect((await snap(page)).state).toBe('skills');
  await tap(page, 'Enter');
  let t = await snap(page);
  expect(t.player.learned).toBe(1);
  expect(t.player.skillPoints).toBe(s.player.skillPoints - 1);
  expect(t.player.stats.attack).toBeGreaterThan(s.player.stats.attack); // +10% Attack
  // A locked node (tier 3 while tier 2 is unlearned) is refused.
  await tap(page, 'ArrowDown');
  await tap(page, 'ArrowDown');
  await tap(page, 'Enter');
  expect((await snap(page)).player.learned).toBe(1);
  await page.screenshot({ path: 'test-results/shots/10-skills.png' });
  await tap(page, 'KeyK');

  // Make sure there is gear to manage, then equip from the bag with the keyboard.
  s = await fastForward(page, 260);
  expect(s.player.inventory).toBeGreaterThan(0);
  await tap(page, 'KeyI');
  const before = await snap(page);
  expect(before.state).toBe('inventory');
  await page.screenshot({ path: 'test-results/shots/11-inventory.png' });
  await tap(page, 'Enter'); // cursor starts on the first bag cell
  t = await snap(page);
  const swapped = t.player.inventory === before.player.inventory; // replaced an equipped item
  const filled = t.player.equipped === before.player.equipped + 1; // or filled an empty slot
  expect(swapped || filled).toBe(true);
  expect(JSON.stringify(t.player.stats)).not.toBe(JSON.stringify(before.player.stats));
  // Unequip from the equipment column.
  if (t.player.inventory < 20) {
    await tap(page, 'ArrowLeft');
    await tap(page, 'Enter');
    const u = await snap(page);
    expect(u.player.equipped).toBe(t.player.equipped - 1);
    expect(u.player.inventory).toBe(t.player.inventory + 1);
  }
  await tap(page, 'KeyC');
  expect((await snap(page)).state).toBe('sheet');
  await page.screenshot({ path: 'test-results/shots/12-sheet.png' });
  await tap(page, 'Escape');
  expect((await snap(page)).state).toBe('playing');
  expect(errors).toEqual([]);
});
