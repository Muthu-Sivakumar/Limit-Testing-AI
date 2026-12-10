import { describe, expect, it } from 'vitest';
import { CLASS_IDS } from '../../src/data/classes';
import { MOBS, type MobType } from '../../src/data/mobs';
import { spawnMob } from '../../src/entities/mob';
import { Game, type KV } from '../../src/game';
import { BULLET_CAP, MOB_CAP } from '../../src/systems/difficulty';
import { CHUNK_W, GROUND_Y } from '../../src/world/worldgen';

/** Scripted keyboard: tests set which keys are held. */
class Keys {
  held = new Set<string>();
  down = (c: string): boolean => this.held.has(c);
}

const DT = 1 / 60;
const memStore = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

function newGame(seed = 7, classId: (typeof CLASS_IDS)[number] = 'gunslinger'): { g: Game; keys: Keys } {
  const g = new Game({ seed, storage: memStore() });
  g.startRun(classId);
  return { g, keys: new Keys() };
}
const run = (g: Game, keys: Keys, seconds: number, each?: (i: number) => void): void => {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n && g.state === 'playing'; i++) { each?.(i); g.step(DT, keys, 0); }
};

describe('movement', () => {
  it('moves, faces and jumps', () => {
    const { g, keys } = newGame();
    keys.held.add('ArrowRight');
    run(g, keys, 0.5);
    expect(g.player.x).toBeGreaterThan(80);
    expect(g.player.facing).toBe(1);
    keys.held.clear();
    keys.held.add('ArrowLeft');
    run(g, keys, 0.2);
    expect(g.player.facing).toBe(-1);
    keys.held.clear();
    keys.held.add('Space');
    g.handleKey('Space');
    run(g, keys, 0.2);
    expect(g.player.y).toBeLessThan(GROUND_Y - 60);
    expect(g.player.onGround).toBe(false);
    run(g, keys, 1.2);
    expect(g.player.y).toBe(GROUND_Y);
  });

  it('double jump and dash share one cooldown and grant i-frames', () => {
    const { g, keys } = newGame();
    g.handleKey('Space');
    run(g, keys, 0.25);
    g.handleKey('Space');
    g.step(DT, keys, 0);
    const p = g.player;
    expect(p.doubleJumps).toBe(1);
    expect(p.iframes).toBeGreaterThan(0.2);
    expect(p.dashCd).toBeGreaterThan(0.4);
    // The dash is refused while the shared cooldown runs...
    g.step(DT, keys, 1);
    expect(p.dashes).toBe(0);
    // ...and a third jump is never available.
    run(g, keys, 0.6);
    g.handleKey('Space');
    g.step(DT, keys, 0);
    expect(p.doubleJumps).toBe(1);
    run(g, keys, 1.5);
    // Grounded dash.
    const x0 = p.x;
    g.step(DT, keys, 1);
    expect(p.dashes).toBe(1);
    expect(p.iframes).toBeGreaterThan(0.2);
    run(g, keys, 0.2);
    expect(p.x - x0).toBeGreaterThan(90);
    // Shared cooldown also blocks the double jump right after a dash.
    g.step(DT, keys, -1);
    expect(p.dashes).toBe(1);
  });

  it('air dash works', () => {
    const { g, keys } = newGame();
    g.handleKey('Space');
    run(g, keys, 0.2);
    g.step(DT, keys, -1);
    expect(g.player.dashes).toBe(1);
    expect(g.player.onGround).toBe(false);
  });

  it('platforms are solid from above, below and the sides, and S drops through', () => {
    const { g, keys } = newGame(11);
    const p = g.player;
    const plat = g.world.collect(-2000, 2000).find((q) => q.tier === 0 && q.w >= 96)!;
    expect(plat).toBeTruthy();
    // From below: jumping straight up under it bumps the head.
    p.x = plat.x + plat.w / 2;
    p.y = GROUND_Y;
    g.mobs.length = 0;
    g.spawnT = 1e9;
    g.handleKey('Space');
    keys.held.add('Space');
    let minY = p.y;
    run(g, keys, 1, () => { minY = Math.min(minY, p.y); });
    keys.held.clear();
    expect(minY - p.h).toBeGreaterThanOrEqual(plat.y + plat.h - 0.5);
    // From above: place over it and land.
    p.y = plat.y - 30; p.vy = 0;
    run(g, keys, 0.5);
    expect(p.y).toBe(plat.y);
    expect(p.surface).toBe(plat);
    // S drops through to the ground.
    g.handleKey('ArrowDown');
    run(g, keys, 0.6);
    expect(p.drops).toBe(1);
    expect(p.y).toBe(GROUND_Y);
    // From the side: walk into its edge at platform height.
    p.x = plat.x - 40; p.y = plat.y + plat.h + p.h - 4; p.vy = 0; p.vx = 0;
    keys.held.add('ArrowRight');
    for (let i = 0; i < 12; i++) { p.vy = -GROUND_Y; p.y = plat.y + plat.h + p.h - 4; g.step(DT, keys, 0); }
    expect(p.x + p.w / 2).toBeLessThanOrEqual(plat.x + 0.01);
  });
});

describe('world streaming', () => {
  it('creates chunks ahead and frees them behind, in both directions', () => {
    const { g, keys } = newGame();
    g.spawnT = 1e9;
    g.player.x = CHUNK_W * 12;
    g.step(DT, keys, 0);
    expect([...g.world.chunks.keys()].sort((a, b) => a - b)).toEqual([10, 11, 12, 13, 14]);
    expect(g.world.freed).toBeGreaterThan(0);
    g.player.x = -CHUNK_W * 9.5;
    g.step(DT, keys, 0);
    expect(g.world.chunks.has(-10)).toBe(true);
    expect(g.world.chunks.has(12)).toBe(false);
    expect(g.world.chunks.size).toBeLessThanOrEqual(7);
  });
});

describe('spawning and scaling', () => {
  it('spawns on both off-screen edges and unlocks archetypes in stages', () => {
    const { g, keys } = newGame();
    const p = g.player;
    const firstSeen: Record<string, number> = {};
    for (let i = 0; i < 60 * 200 && g.state === 'playing'; i++) {
      p.hp = p.stats.hp; // keep the bot alive: this test is about the director
      g.step(DT, keys, 0);
      for (const t of Object.keys(g.spawnedByType)) firstSeen[t] ??= g.time;
      expect(g.mobs.length).toBeLessThanOrEqual(MOB_CAP);
      expect(g.eb.n + g.pb.n).toBeLessThanOrEqual(BULLET_CAP);
    }
    // Staged unlocks: nothing appears before its unlock time.
    for (const [t, at] of Object.entries(firstSeen)) expect(at, t).toBeGreaterThanOrEqual(MOBS[t as MobType].unlockAt);
    expect(firstSeen.boss).toBeGreaterThanOrEqual(180);
    expect(firstSeen.boss).toBeLessThan(181);
    expect(g.spawnedLeft).toBeGreaterThan(10);
    expect(g.spawnedRight).toBeGreaterThan(10);
    for (const t of ['grunt', 'jumper', 'shooter', 'flyer', 'bomber', 'support', 'boss']) {
      expect(g.spawnedByType[t] ?? 0, t).toBeGreaterThan(0);
    }
    expect(firstSeen.grunt).toBeLessThan(5);
    expect(g.bossCount).toBe(1);
    expect(g.kills).toBeGreaterThan(20);
  });

  it('new mobs appear outside the view', () => {
    const { g } = newGame();
    for (const side of [-1, 1]) {
      const m = g.spawnAtEdge('grunt', side, false)!;
      const sx = m.x - g.camX;
      expect(side < 0 ? sx < 0 : sx > 960).toBe(true);
    }
  });
});

describe('permadeath and score', () => {
  it('ends the run on death and stores the best kill count', () => {
    const store = memStore();
    const g = new Game({ seed: 3, storage: store });
    g.startRun('vanguard');
    g.kills = 12;
    g.time = 33;
    g.player.hp = 1;
    g.hurtPlayer(9999, 0);
    expect(g.state).toBe('results');
    expect(g.result).toMatchObject({ kills: 12, classId: 'vanguard', level: 1, newBest: true });
    const g2 = new Game({ seed: 4, storage: store });
    expect(g2.best?.kills).toBe(12);
    // A worse run does not overwrite it.
    g2.startRun('arcanist');
    g2.kills = 5;
    g2.player.iframes = 0;
    g2.hurtPlayer(9999, 0);
    expect(g2.result?.newBest).toBe(false);
    expect(new Game({ seed: 5, storage: store }).best).toMatchObject({ kills: 12, classId: 'vanguard' });
  });
});

describe('classes in play', () => {
  it.each(CLASS_IDS)('%s kills mobs with its primary and all three abilities', (cls) => {
    const { g, keys } = newGame(5, cls);
    const p = g.player;
    g.spawnT = 1e9;
    for (let i = 0; i < 6; i++) spawnMob(g, 'grunt', 120 + i * 30, GROUND_Y, false);
    keys.held.add('KeyQ'); keys.held.add('KeyE'); keys.held.add('KeyR');
    for (let i = 0; i < 60 * 12 && g.state === 'playing'; i++) {
      p.hp = p.stats.hp;
      g.spawnT = 1e9;
      if (g.mobs.length < 3) spawnMob(g, 'grunt', p.x + 140, GROUND_Y, false);
      g.step(DT, keys, 0);
    }
    expect(g.kills).toBeGreaterThan(3);
    // Kills dropped XP orbs that were collected inside the pickup radius.
    expect(p.prog.xp + p.prog.level).toBeGreaterThan(1);
  });

  it('auto-fire only targets mobs in the facing direction', () => {
    const { g, keys } = newGame();
    g.spawnT = 1e9;
    const m = spawnMob(g, 'grunt', -200, GROUND_Y, false)!;
    m.speed = 0;
    g.player.facing = 1;
    run(g, keys, 0.3);
    expect(g.pb.n).toBe(0);
    g.player.facing = -1;
    run(g, keys, 0.3);
    expect(m.hp).toBeLessThan(m.maxHp);
  });
});

describe('jumper pathing in the live world', () => {
  it('climbs to the platform the player stands on', () => {
    let climbed = 0;
    let tried = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { g, keys } = newGame(seed);
      const p = g.player;
      const plat = g.world.collect(-900, 900).find((q) => q.tier === 1) ?? g.world.collect(-900, 900).find((q) => q.tier === 0);
      if (!plat) continue;
      tried++;
      p.x = plat.x + plat.w / 2;
      p.y = plat.y;
      p.vy = 0;
      g.step(DT, keys, 0);
      expect(p.surface).toBe(plat);
      const m = spawnMob(g, 'jumper', p.x - 500, GROUND_Y, false)!;
      m.atkT = 1e9; // no pouncing: it has to path there
      let reached = false;
      for (let i = 0; i < 60 * 14; i++) {
        g.spawnT = 1e9;
        p.hp = p.stats.hp;
        p.atkT = 1e9;
        p.iframes = 1;
        g.step(DT, keys, 0);
        if (!m.alive) break;
        if (m.onGround && m.surface === plat) { reached = true; break; }
      }
      if (reached) climbed++;
      else expect(m.planReached, `seed ${seed}: path existed but jumper failed`).toBe(false);
    }
    expect(tried).toBeGreaterThan(3);
    expect(climbed).toBeGreaterThan(tried / 2);
  });
});

describe('stress mode', () => {
  it('holds both hard caps', () => {
    const g = new Game({ seed: 1, stress: true, storage: null });
    const keys = new Keys();
    for (let i = 0; i < 240; i++) {
      g.step(DT, keys, 0);
      expect(g.mobs.length).toBeLessThanOrEqual(MOB_CAP);
      expect(g.eb.n + g.pb.n).toBeLessThanOrEqual(BULLET_CAP);
    }
    expect(g.state).toBe('playing');
    expect(g.eb.n + g.pb.n).toBe(BULLET_CAP);
    expect(g.mobs.length).toBe(MOB_CAP);
  });
});

describe('combat rules in the live game', () => {
  it('i-frames block damage; defense reduces it', () => {
    const { g } = newGame(2, 'vanguard');
    const p = g.player;
    const hp = p.hp;
    expect(g.hurtPlayer(50, 0)).toBe(true);
    const taken = hp - p.hp;
    expect(taken).toBeLessThan(50); // defense applied
    expect(taken).toBeGreaterThan(0);
    expect(p.iframes).toBeGreaterThan(0);
    expect(g.hurtPlayer(50, 0)).toBe(false); // invulnerable right after a hit
    expect(p.hp).toBe(hp - taken);
  });

  it('dash i-frames let the player pass through a bullet', () => {
    const { g, keys } = newGame(2);
    const p = g.player;
    g.spawnT = 1e9;
    g.step(DT, keys, 1); // dash
    expect(p.iframes).toBeGreaterThan(0);
    g.eb.spawn(p.x, p.y - 20, 0, 0, 30, 7, 4, 5);
    const hp = p.hp;
    g.step(DT, keys, 0);
    expect(p.hp).toBe(hp);
    // Once the i-frames run out the same bullet connects.
    run(g, keys, 0.5, () => { g.eb.x[0] = p.x; g.eb.y[0] = p.y - 20; });
    expect(p.hp).toBeLessThan(hp);
  });

  it('kills raise the score and drop XP; gear stays on the ground when the bag is full', () => {
    const { g, keys } = newGame(4);
    const p = g.player;
    g.spawnT = 1e9;
    const m = spawnMob(g, 'grunt', p.x + 60, GROUND_Y, false)!;
    g.damageMob(m, 9999, false, 1, 0);
    expect(m.alive).toBe(false);
    expect(g.kills).toBe(1);
    expect(g.pickups.some((k) => k.kind === 0)).toBe(true);
    // Boss kill: guaranteed gear.
    g.bossCount = 1;
    const boss = spawnMob(g, 'boss', p.x, 200, false)!;
    boss.invuln = 0;
    g.damageMob(boss, 1e9, false, 1, 0);
    const gear = g.pickups.filter((k) => k.kind === 1);
    expect(gear.length).toBe(2);
    while (!p.invFull) p.pickup({ ...gear[0]!.item!, id: 5000 + p.inv.length });
    for (const k of gear) { k.x = p.x; k.vx = 0; }
    run(g, keys, 1.5, () => { g.spawnT = 1e9; });
    expect(g.pickups.filter((k) => k.kind === 1).length).toBe(2); // bag full: still lying there
    p.discard(0);
    p.discard(0);
    run(g, keys, 0.5, () => { g.spawnT = 1e9; });
    expect(g.pickups.filter((k) => k.kind === 1).length).toBe(0);
    expect(p.inv.length).toBe(20);
  });

  it('the boss moves through three phases as its health drops', () => {
    const { g, keys } = newGame(6);
    g.spawnT = 1e9;
    g.time = 180;
    g.bossCount = 1;
    const boss = spawnMob(g, 'boss', g.player.x + 200, 200, false)!;
    const phases = new Set<number>();
    for (let i = 0; i < 60 * 8; i++) {
      g.spawnT = 1e9;
      g.player.hp = g.player.stats.hp;
      g.player.atkT = 1e9;
      if (i === 60) boss.hp = boss.maxHp * 0.6;
      if (i === 240) boss.hp = boss.maxHp * 0.3;
      g.step(DT, keys, 0);
      phases.add(boss.phase);
    }
    expect([...phases]).toEqual([1, 2, 3]);
    expect(g.eb.n).toBeGreaterThan(40); // it is a bullet-hell fight
    expect(g.mobs.length).toBeGreaterThan(1); // phase changes summon adds
  });

  it('every archetype acts: shooters and flyers fire, bombers explode, supports heal', () => {
    const { g, keys } = newGame(8);
    const p = g.player;
    g.time = 200;
    const hold = (): void => { g.spawnT = 1e9; p.hp = p.stats.hp; p.atkT = 1e9; p.iframes = 1; };
    spawnMob(g, 'shooter', p.x + 300, GROUND_Y, false);
    spawnMob(g, 'flyer', p.x - 200, 150, false);
    for (let i = 0; i < 60 * 5; i++) { hold(); g.step(DT, keys, 0); }
    expect(g.eb.n).toBeGreaterThan(5);
    g.mobs.length = 0;
    g.eb.clear();
    const b = spawnMob(g, 'bomber', p.x + 250, GROUND_Y, false)!;
    for (let i = 0; i < 60 * 4 && b.alive; i++) { hold(); g.step(DT, keys, 0); }
    expect(b.alive).toBe(false);
    expect(g.kills).toBe(0); // a bomber blowing itself up is not a kill
    expect(g.eb.n).toBeGreaterThan(6);
    g.mobs.length = 0;
    const s = spawnMob(g, 'support', p.x + 420, GROUND_Y, false)!;
    const hurt = spawnMob(g, 'grunt', p.x + 400, GROUND_Y, false)!;
    hurt.hp = hurt.maxHp * 0.3;
    hurt.speed = 0;
    s.atkT = 0;
    for (let i = 0; i < 60 * 2; i++) { hold(); g.step(DT, keys, 0); }
    expect(hurt.hp).toBeGreaterThan(hurt.maxHp * 0.3);
    expect(hurt.buff).toBeGreaterThan(0);
  });
});

describe('up arrow', () => {
  it('jumps, and a second press in the air double jumps', () => {
    const { g, keys } = newGame();
    const p = g.player;
    g.spawnT = 1e9;
    keys.held.add('ArrowUp');
    g.handleKey('ArrowUp');
    run(g, keys, 0.25);
    expect(p.jumps).toBe(1);
    expect(p.onGround).toBe(false);
    g.handleKey('ArrowUp');
    g.step(DT, keys, 0);
    expect(p.doubleJumps).toBe(1);
    expect(p.iframes).toBeGreaterThan(0.2);
    expect(p.dashCd).toBeGreaterThan(0.4);
  });
});

describe('projectiles and platforms', () => {
  const setup = (): { g: Game; keys: Keys; plat: { x: number; y: number; w: number; h: number } } => {
    const { g, keys } = newGame(11);
    g.spawnT = 1e9;
    g.player.atkT = 1e9;
    const plat = g.world.collect(-900, 900).find((q) => q.tier === 0 && q.w >= 96)!;
    g.player.x = plat.x + plat.w / 2;
    g.step(DT, keys, 0);
    return { g, keys, plat };
  };

  it('enemy bullets disappear when they hit a platform, from above, below or the side', () => {
    const { g, keys, plat } = setup();
    const cx = plat.x + plat.w / 2;
    const cy = plat.y + plat.h / 2;
    g.eb.spawn(cx, plat.y - 30, 0, 200, 5, 7, 4, 5); // falling onto it
    g.eb.spawn(cx, plat.y + plat.h + 30, 0, -200, 5, 7, 4, 5); // rising into it
    g.eb.spawn(plat.x - 30, cy, 200, 0, 5, 7, 4, 5); // from the left
    g.eb.spawn(plat.x - 60, plat.y - 60, 200, 0, 5, 7, 4, 5); // passes over the top: survives
    run(g, keys, 0.4, () => { g.spawnT = 1e9; g.player.atkT = 1e9; g.player.iframes = 1; });
    expect(g.eb.n).toBe(1);
    expect(g.eb.y[0]).toBeCloseTo(plat.y - 60);
  });

  it('player shots are stopped by a platform, even fast ones', () => {
    const { g, keys, plat } = setup();
    const cx = plat.x + plat.w / 2;
    g.playerShot(cx, plat.y + plat.h + 60, 0, -1100, 5, 0, 4, 2, 0, 0, 0, 0); // fast, straight up
    g.playerShot(cx, plat.y + plat.h + 60, 600, 0, 5, 0, 4, 0.5, 0, 0, 0, 0); // flies underneath
    let above = false;
    run(g, keys, 0.2, () => {
      g.spawnT = 1e9; g.player.atkT = 1e9;
      for (let i = 0; i < g.pb.n; i++) if (g.pb.y[i]! < plat.y) above = true;
    });
    expect(above).toBe(false);
    expect(g.pb.n).toBe(1);
  });

  it('explosive shots detonate on the platform; shockwaves pass through', () => {
    const { g, keys, plat } = setup();
    const cx = plat.x + plat.w / 2;
    const m = spawnMob(g, 'grunt', cx, plat.y, false)!; // standing on top
    m.speed = 0;
    g.playerShot(cx, plat.y + plat.h + 40, 0, -400, 50, 1, 7, 2, 0, 0, 54, 0); // orb from below
    g.playerShot(plat.x - 40, plat.y + 8, 300, 0, 5, 4, 16, 0.3, 64, 999, 0, 0); // F_HUG wave through it
    run(g, keys, 0.2, () => { g.spawnT = 1e9; g.player.atkT = 1e9; g.player.iframes = 1; });
    expect(m.hp).toBeLessThan(m.maxHp); // the blast still reached over the platform
    expect(g.pb.n).toBe(1); // the wave is still travelling
  });
});
