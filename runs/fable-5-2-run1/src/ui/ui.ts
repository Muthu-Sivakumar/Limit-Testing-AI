import { CLASSES, CLASS_IDS } from '../data/classes';
import { EQUIP_SLOTS, INVENTORY_SIZE, RARITIES, WEAPON_KINDS, type Item } from '../data/items';
import { VIEW_H, VIEW_W, type Game } from '../game';
import { playerIdx } from '../render/sprites';
import type { Renderer } from '../render/renderer';
import { BULLET_CAP, MOB_CAP } from '../systems/difficulty';
import { xpToNext } from '../systems/leveling';
import { canAllocate } from '../systems/skilltree';
import { STAT_KEYS, STAT_LABELS, formatMod, formatStat, statBreakdown, type StatKey } from '../systems/stats';
import { DASH_CD } from '../entities/player';
import { PARTICLE_CAP } from '../entities/pools';

export interface Perf {
  fps: number;
  /** 1%-low FPS over the rolling window. */
  low1: number;
  /** Mean frame interval (ms). */
  ms: number;
  /** Mean time spent in update + render per frame (ms). */
  work: number;
  /** Worst single update + render time recently (ms). */
  peak: number;
}

const INK = '#14141c';
const PANEL = '#1b1830';
const EDGE = '#5a4f8a';
const DIM = '#8f8ab0';
const TEXT = '#ece8ff';
const GOLD = '#ffd84a';
const GOOD = '#7dff9a';
const BAD = '#ff6a6a';

export const fmtTime = (t: number): string => {
  const s = Math.floor(t);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line.length + w.length + 1 > max && line) { out.push(line); line = w; }
    else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out;
}

const SLOT_LABEL = ['Weapon', 'Armor', 'Helm', 'Accessory', 'Accessory'];
const KEYS = ['Q', 'E', 'R'];

export class Ui {
  private r: Renderer;
  private ctx: CanvasRenderingContext2D;
  private debugLines: string[] = [];
  private debugFrame = 0;

  constructor(r: Renderer) {
    this.r = r;
    this.ctx = r.fx;
  }

  private text(s: string, x: number, y: number, color: string, size = 12, align: CanvasTextAlign = 'left', shadow = true): void {
    const c = this.ctx;
    this.r.font(size);
    c.textAlign = align;
    if (shadow) { c.fillStyle = INK; c.fillText(s, x + 1, y + 1); }
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  private box(x: number, y: number, w: number, h: number, fill: string, edge: string | null = EDGE, lw = 2): void {
    const c = this.ctx;
    c.fillStyle = fill;
    c.fillRect(x, y, w, h);
    if (edge) { c.strokeStyle = edge; c.lineWidth = lw; c.strokeRect(x + lw / 2, y + lw / 2, w - lw, h - lw); }
  }

  private bar(x: number, y: number, w: number, h: number, f: number, color: string, back = '#2a2540'): void {
    const c = this.ctx;
    c.fillStyle = INK;
    c.fillRect(x - 2, y - 2, w + 4, h + 4);
    c.fillStyle = back;
    c.fillRect(x, y, w, h);
    c.fillStyle = color;
    c.fillRect(x, y, Math.round(w * Math.max(0, Math.min(1, f))), h);
  }

  private dim(a: number): void {
    const c = this.ctx;
    c.globalAlpha = a;
    c.fillStyle = '#08061a';
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    c.globalAlpha = 1;
  }

  render(g: Game, perf: Perf): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.textBaseline = 'alphabetic';
    switch (g.state) {
      case 'title': this.title(g); break;
      case 'playing': this.hud(g); break;
      case 'paused': this.hud(g); this.paused(g); break;
      case 'inventory': this.hud(g); this.inventory(g); break;
      case 'skills': this.hud(g); this.skills(g); break;
      case 'sheet': this.hud(g); this.sheet(g); break;
      case 'results': this.results(g); break;
    }
    if (g.debug) this.debug(g, perf);
    c.textAlign = 'left';
  }

  // ------------------------------------------------------------------ HUD
  private hud(g: Game): void {
    const c = this.ctx;
    const p = g.player;
    const s = p.stats;
    const hpF = p.hp / s.hp;
    // Damage vignette + low-health pulse
    const low = hpF < 0.3 ? 0.12 + 0.08 * Math.sin(g.time * 8) : 0;
    const v = Math.max(low, p.hurtFlash > 0 ? p.hurtFlash * 1.2 : 0);
    if (v > 0) {
      c.globalAlpha = Math.min(0.5, v);
      c.fillStyle = '#ff2a3a';
      c.fillRect(0, 0, VIEW_W, 10); c.fillRect(0, VIEW_H - 10, VIEW_W, 10);
      c.fillRect(0, 10, 10, VIEW_H - 20); c.fillRect(VIEW_W - 10, 10, 10, VIEW_H - 20);
      c.globalAlpha = 1;
    }

    this.bar(14, 12, 220, 16, hpF, hpF < 0.3 ? '#ff4a4a' : '#e24a4a');
    this.text(`HP ${Math.ceil(p.hp)}/${s.hp}`, 20, 25, '#fff', 12);
    this.bar(14, 34, 220, 7, p.prog.xp / xpToNext(p.prog.level), '#6ee6ff');
    this.text(`LV ${p.prog.level}`, 242, 26, GOLD, 14);
    this.text(p.def.name, 242, 42, DIM, 11);
    if (p.prog.skillPoints > 0 && Math.sin(g.time * 6) > -0.4) {
      this.text(`[K] ${p.prog.skillPoints} skill point${p.prog.skillPoints > 1 ? 's' : ''} to spend`, 14, 60, GOLD, 12);
    }

    this.text(fmtTime(g.time), VIEW_W / 2, 28, '#fff', 22, 'center');
    this.text(`KILLS ${g.kills}`, VIEW_W - 14, 28, '#fff', 22, 'right');
    if (g.best) this.text(`BEST ${g.best.kills}`, VIEW_W - 14, 44, DIM, 11, 'right');

    // Boss bar
    for (const m of g.mobs) {
      if (m.type !== 'boss' || !m.alive) continue;
      this.bar(VIEW_W / 2 - 210, 52, 420, 10, m.hp / m.maxHp, m.invuln > 0 ? '#a4aab4' : '#ff5a5a');
      c.fillStyle = INK;
      c.fillRect(VIEW_W / 2 - 70, 50, 2, 14); c.fillRect(VIEW_W / 2 + 68, 50, 2, 14);
      this.text(`THE WARDEN  -  PHASE ${m.phase}`, VIEW_W / 2, 76, '#ff9a8a', 11, 'center');
      // Off-screen pointer
      const sx = m.x - g.camX;
      if (sx < 0 || sx > VIEW_W) this.text(sx < 0 ? '<< BOSS' : 'BOSS >>', sx < 0 ? 14 : VIEW_W - 14, 250, '#ff5a5a', 14, sx < 0 ? 'left' : 'right');
      break;
    }

    // Abilities + shared dash / double-jump cooldown
    const bx = VIEW_W / 2 - 84;
    const by = VIEW_H - 62;
    for (let i = 0; i < 3; i++) {
      const a = p.def.abilities[i]!;
      const x = bx + i * 58;
      const cd = Math.max(0, p.cds[i]!);
      const total = p.cooldownFor(i);
      this.box(x, by, 48, 48, '#221d3a', cd > 0 ? '#4a4470' : a.color);
      c.drawImage(this.r.art.icons[a.id]!, x + 8, by + 8);
      if (cd > 0) {
        c.globalAlpha = 0.72;
        c.fillStyle = '#08061a';
        c.fillRect(x + 2, by + 2, 44, Math.round(44 * Math.min(1, cd / total)));
        c.globalAlpha = 1;
        this.text(cd >= 10 ? cd.toFixed(0) : cd.toFixed(1), x + 24, by + 30, '#fff', 14, 'center');
      }
      this.text(KEYS[i]!, x + 4, by + 13, cd > 0 ? DIM : '#fff', 11);
    }
    const active = p.stormT > 0 ? p.stormT : p.bulwarkT > 0 ? p.bulwarkT : 0;
    if (active > 0) this.text(`${p.stormT > 0 ? 'BULLET STORM' : 'BULWARK'} ${active.toFixed(1)}s`, VIEW_W / 2, by - 8, GOLD, 12, 'center');
    this.text('DASH', bx - 58, by + 22, p.dashCd > 0 ? DIM : '#9be8ff', 11);
    this.bar(bx - 58, by + 28, 44, 6, 1 - Math.max(0, p.dashCd) / DASH_CD, p.dashCd > 0 ? '#4a6a80' : '#9be8ff');

    // Toasts
    let ty = VIEW_H - 16;
    for (let i = g.toasts.length - 1; i >= 0; i--) {
      const t = g.toasts[i]!;
      c.globalAlpha = Math.min(1, t.life * 2);
      this.text(t.text, 14, ty, t.color, 12);
      ty -= 16;
    }
    c.globalAlpha = 1;

    if (g.bannerT > 0) {
      c.globalAlpha = Math.min(1, g.bannerT * 2) * 0.7;
      c.fillStyle = '#08061a';
      c.fillRect(0, 112, VIEW_W, 44);
      c.globalAlpha = Math.min(1, g.bannerT * 2);
      this.text(g.bannerText, VIEW_W / 2, 142, g.bannerColor, 24, 'center');
      c.globalAlpha = 1;
    }
    if (g.stress) this.text('STRESS MODE  (150 mobs / 3,000 bullets held, player invulnerable)', VIEW_W / 2, VIEW_H - 76, '#ff9a5a', 11, 'center');
    if (g.sfx.muted) this.text('MUTED [M]', VIEW_W - 14, VIEW_H - 14, DIM, 11, 'right');
  }

  // ---------------------------------------------------------------- title
  private title(g: Game): void {
    const c = this.ctx;
    this.dim(0.62);
    this.text('WARDENFALL', VIEW_W / 2, 62, GOLD, 46, 'center');
    this.text('a bullet-hell platformer  -  how many can you take down?', VIEW_W / 2, 86, DIM, 13, 'center');
    const sel = g.ui.titleSel;
    CLASS_IDS.forEach((id, i) => {
      const d = CLASSES[id];
      const on = i === sel;
      const x = 36 + i * 300;
      const y = on ? 106 : 114;
      this.box(x, y, 288, 304, on ? '#262046' : PANEL, on ? d.color : '#3a3460', on ? 3 : 2);
      const spr = this.r.art.player[id][playerIdx(on ? 1 + ((performance.now() / 140) & 1) : 0, false, false)]!;
      c.drawImage(spr, x + 14, y + 14, 72, 96);
      this.text(`${i + 1}  ${d.name.toUpperCase()}`, x + 98, y + 38, on ? d.color : TEXT, 19);
      this.text(d.tagline, x + 98, y + 58, DIM, 12);
      const b = d.base;
      this.text(`HP ${b.hp}   ATK ${b.attack}   DEF ${b.defense}`, x + 98, y + 80, TEXT, 11);
      this.text(`RATE ${b.attackSpeed}/s  SPD ${b.moveSpeed}`, x + 98, y + 96, TEXT, 11);
      this.text(`AUTO  ${d.primary.name}`, x + 14, y + 134, GOLD, 12);
      this.text(d.primary.desc, x + 14, y + 150, DIM, 11);
      d.abilities.forEach((a, k) => {
        const ay = y + 172 + k * 44;
        c.drawImage(this.r.art.icons[a.id]!, x + 14, ay - 12, 24, 24);
        this.text(`${KEYS[k]}  ${a.name}`, x + 46, ay - 1, a.color, 12);
        wrap(a.desc, 36).slice(0, 2).forEach((ln, li) => this.text(ln, x + 46, ay + 12 + li * 12, DIM, 10));
      });
    });
    const blink = Math.sin(performance.now() / 200) > -0.3;
    if (blink) this.text('LEFT / RIGHT  choose class      ENTER  start', VIEW_W / 2, 452, '#fff', 15, 'center');
    const best = g.best;
    this.text(
      best ? `HIGH SCORE  ${best.kills} kills   (${CLASSES[best.classId].name}, level ${best.level}, ${fmtTime(best.time)})` : 'HIGH SCORE  none yet',
      VIEW_W / 2, 480, GOLD, 14, 'center',
    );
    this.text('LEFT/RIGHT move   SPACE or UP jump, again to double jump   double-tap LEFT/RIGHT dash   DOWN drop   Q/E/R abilities', VIEW_W / 2, 506, DIM, 11, 'center');
    this.text(`I inventory   K skills   C character   ESC pause   F3 debug   M mute      seed ${g.seed}`, VIEW_W / 2, 522, DIM, 11, 'center');
  }

  private paused(g: Game): void {
    this.dim(0.6);
    this.box(280, 120, 400, 300, PANEL);
    this.text('PAUSED', VIEW_W / 2, 164, GOLD, 30, 'center');
    const rows: [string, string][] = [
      ['LEFT / RIGHT', 'move (sets facing)'], ['SPACE / UP', 'jump, again in air: double jump'], ['DOUBLE-TAP', 'left / right: dash'],
      ['DOWN', 'drop through platform'], ['Q / E / R', 'abilities (auto-target)'], ['I  K  C', 'inventory, skills, character'],
      ['F3 / M', 'debug overlay / mute'],
    ];
    rows.forEach(([k, d], i) => {
      this.text(k, 304, 200 + i * 22, '#fff', 12);
      this.text(d, 420, 200 + i * 22, DIM, 12);
    });
    this.text('ESC resume        BACKSPACE give up run', VIEW_W / 2, 384, TEXT, 12, 'center');
    this.text(`seed ${g.seed}`, VIEW_W / 2, 404, DIM, 11, 'center');
  }

  private results(g: Game): void {
    const r = g.result;
    this.dim(0.72);
    if (!r) return;
    this.box(270, 96, 420, 348, PANEL, '#8a3a4a');
    this.text('YOU DIED', VIEW_W / 2, 150, '#ff5a5a', 38, 'center');
    this.text(`${r.kills}`, VIEW_W / 2, 222, GOLD, 56, 'center');
    this.text('KILLS', VIEW_W / 2, 244, DIM, 14, 'center');
    const rows: [string, string][] = [
      ['Class', CLASSES[r.classId].name], ['Time survived', fmtTime(r.time)], ['Level reached', `${r.level}`],
      ['Best', g.best ? `${g.best.kills} kills` : '-'],
    ];
    rows.forEach(([k, v], i) => {
      this.text(k, 330, 284 + i * 24, DIM, 14);
      this.text(v, 630, 284 + i * 24, TEXT, 14, 'right');
    });
    if (r.newBest) this.text('NEW HIGH SCORE!', VIEW_W / 2, 392, GOLD, 18, 'center');
    if (Math.sin(performance.now() / 200) > -0.3) this.text('ENTER  back to title', VIEW_W / 2, 424, '#fff', 14, 'center');
  }

  // ------------------------------------------------------------ inventory
  private itemIcon(it: Item, x: number, y: number): void {
    this.ctx.drawImage(this.r.art.gearBig[it.slot]![it.rarity]!, x + 8, y + 8);
  }

  private inventory(g: Game): void {
    const c = this.ctx;
    const p = g.player;
    const ui = g.ui;
    this.dim(0.6);
    this.box(50, 44, 860, 452, PANEL);
    this.text('INVENTORY', 74, 80, GOLD, 22);
    this.text(`${p.inv.length}/${INVENTORY_SIZE}`, 214, 80, p.invFull ? BAD : DIM, 13);
    this.text('EQUIPPED', 74, 108, DIM, 11);
    this.text('BAG', 208, 108, DIM, 11);

    let selected: Item | null = null;
    let selectedEquipped = false;
    for (let i = 0; i < EQUIP_SLOTS.length; i++) {
      const x = 74, y = 116 + i * 62;
      const it = p.equip[i] ?? null;
      const on = ui.invCol === 0 && ui.invRow === i;
      this.box(x, y, 48, 48, '#141127', on ? '#fff' : it ? RARITIES[it.rarity]!.color : '#3a3460', on ? 3 : 2);
      if (it) this.itemIcon(it, x, y);
      this.text(SLOT_LABEL[i]!, x + 54, y + 28, DIM, 10);
      if (on) { selected = it; selectedEquipped = true; }
    }
    for (let i = 0; i < INVENTORY_SIZE; i++) {
      const col = i % 5, row = Math.floor(i / 5);
      const x = 208 + col * 56, y = 116 + row * 56;
      const it = p.inv[i] ?? null;
      const on = ui.invCol === col + 1 && ui.invRow === row;
      this.box(x, y, 48, 48, '#141127', on ? '#fff' : it ? RARITIES[it.rarity]!.color : '#2c2850', on ? 3 : 2);
      if (it) this.itemIcon(it, x, y);
      if (on) selected = it;
    }

    // Detail + comparison pane
    const dx = 506;
    this.box(dx - 12, 100, 404, 348, '#141127', '#3a3460');
    let y = 126;
    if (!selected) {
      this.text(selectedEquipped ? 'Empty slot' : 'Empty', dx, y, DIM, 13);
    } else {
      const it = selected;
      const rar = RARITIES[it.rarity]!;
      this.text(it.name, dx, y, rar.color, 16);
      y += 18;
      this.text(`${rar.name} ${it.slot}  -  item level ${it.ilvl}`, dx, y, DIM, 11);
      y += 18;
      if (it.weaponKind) {
        this.text(`${WEAPON_KINDS[it.weaponKind].name}: ${WEAPON_KINDS[it.weaponKind].desc}`, dx, y, '#ffb86a', 11);
        y += 18;
      }
      it.mods.forEach((m, i) => {
        this.text(formatMod(m), dx, y, i < it.implicits ? TEXT : '#8ec8ff', 12);
        y += 15;
      });
      y += 8;
      if (!selectedEquipped) {
        // Comparison: final stats with this item swapped in vs. the current loadout.
        const slot = p.targetSlot(it);
        const cur = p.equip[slot] ?? null;
        const trial = p.equip.slice();
        trial[slot] = it;
        const after = p.statsWith(trial);
        this.text(cur ? `IF EQUIPPED (replaces ${cur.name})` : 'IF EQUIPPED (empty slot)', dx, y, GOLD, 11);
        y += 16;
        let any = false;
        for (const k of STAT_KEYS) {
          const d = after[k] - p.stats[k];
          if (Math.abs(d) < 1e-6) continue;
          any = true;
          this.text(STAT_LABELS[k], dx, y, DIM, 12);
          this.text(`${formatStat(k, p.stats[k])} > ${formatStat(k, after[k])}`, dx + 250, y, TEXT, 12, 'right');
          this.text(d > 0 ? '+' : '-', dx + 262, y, d > 0 ? GOOD : BAD, 14);
          y += 15;
        }
        if (cur?.weaponKind && it.weaponKind && cur.weaponKind !== it.weaponKind) {
          this.text(`Attack style: ${WEAPON_KINDS[cur.weaponKind].name} > ${WEAPON_KINDS[it.weaponKind].name}`, dx, y, '#ffb86a', 11);
          y += 15;
          any = true;
        }
        if (!any) this.text('No change to your stats', dx, y, DIM, 12);
      } else {
        this.text('Currently equipped', dx, y, GOOD, 11);
      }
    }
    if (ui.msgT > 0) this.text(ui.msg, VIEW_W / 2, 468, BAD, 13, 'center');
    this.text('ARROWS move    ENTER equip / unequip    X discard    I or ESC close    K skills    C character', VIEW_W / 2, 486, DIM, 11, 'center');
    c.textAlign = 'left';
  }

  // --------------------------------------------------------------- skills
  private skills(g: Game): void {
    const c = this.ctx;
    const p = g.player;
    const ui = g.ui;
    const tree = p.tree;
    this.dim(0.6);
    this.box(50, 44, 860, 452, PANEL);
    this.text(`${p.def.name.toUpperCase()} SKILLS`, 74, 80, GOLD, 22);
    this.text(`Skill points: ${p.prog.skillPoints}`, 886, 80, p.prog.skillPoints > 0 ? GOLD : DIM, 15, 'right');
    let sel = tree.nodes[0]!;
    for (let b = 0; b < 3; b++) {
      const x = 80 + b * 272;
      this.text(tree.branches[b]!.toUpperCase(), x + 124, 110, TEXT, 13, 'center');
      for (let t = 0; t < 5; t++) {
        const node = tree.nodes.find((n) => n.branch === b && n.tier === t)!;
        const y = 120 + t * 54;
        const learned = p.allocated.has(node.id);
        const avail = canAllocate(tree, p.allocated, 1, node.id).ok;
        const on = ui.skillB === b && ui.skillT === t;
        if (on) sel = node;
        if (t > 0) {
          c.fillStyle = learned ? GOLD : avail ? '#8f8ab0' : '#3a3460';
          c.fillRect(x + 122, y - 10, 4, 10);
        }
        this.box(x, y, 248, 44, learned ? '#3d3418' : avail ? '#241f40' : '#151226', on ? '#fff' : learned ? GOLD : avail ? '#8f8ab0' : '#3a3460', on ? 3 : 2);
        this.text(node.name, x + 12, y + 19, learned ? GOLD : avail ? TEXT : '#6a6590', 13);
        this.text(node.ability ? 'ABILITY MOD' : 'STAT', x + 12, y + 35, node.ability ? '#ffb86a' : '#8ec8ff', 9);
        this.text(learned ? 'LEARNED' : avail ? (p.prog.skillPoints > 0 ? 'AVAILABLE' : 'NEED POINT') : 'LOCKED', x + 236, y + 35, learned ? GOLD : avail ? GOOD : '#6a6590', 9, 'right');
      }
    }
    this.box(74, 396, 812, 60, '#141127', '#3a3460');
    this.text(sel.name, 88, 418, GOLD, 15);
    this.text(sel.desc, 88, 438, TEXT, 12);
    const chk = canAllocate(tree, p.allocated, p.prog.skillPoints, sel.id);
    this.text(chk.ok ? 'ENTER to learn (1 point)' : chk.reason ?? '', 872, 418, chk.ok ? GOOD : DIM, 12, 'right');
    if (ui.msgT > 0) this.text(ui.msg, 872, 438, GOLD, 12, 'right');
    this.text('ARROWS move    ENTER learn    K or ESC close    I inventory    C character', VIEW_W / 2, 482, DIM, 11, 'center');
  }

  // ---------------------------------------------------------------- sheet
  private sheet(g: Game): void {
    const p = g.player;
    this.dim(0.6);
    this.box(50, 44, 860, 452, PANEL);
    this.text('CHARACTER', 74, 80, GOLD, 22);
    this.text(`${p.def.name}  -  level ${p.prog.level}`, 886, 72, TEXT, 15, 'right');
    this.text(`XP ${Math.floor(p.prog.xp)} / ${xpToNext(p.prog.level)}     kills ${g.kills}     ${fmtTime(g.time)}`, 886, 90, DIM, 11, 'right');
    this.text('STAT', 74, 116, DIM, 10);
    this.text('FINAL', 300, 116, DIM, 10, 'right');
    this.text('(BASE+LEVEL  +FLAT)  x  %', 320, 116, DIM, 10);
    const parts = statBreakdown(p.def.base, p.def.growth, p.prog.level, [...p.gearMods(p.equip), ...p.tree.nodes.filter((n) => p.allocated.has(n.id)).flatMap((n) => n.mods ?? [])]);
    STAT_KEYS.forEach((k: StatKey, i) => {
      const y = 138 + i * 26;
      const part = parts[k];
      if (i % 2 === 0) { this.ctx.fillStyle = '#211c3a'; this.ctx.fillRect(66, y - 16, 500, 24); }
      this.text(STAT_LABELS[k], 74, y, TEXT, 13);
      this.text(formatStat(k, p.stats[k]), 300, y, GOLD, 14, 'right');
      const flat = part.flat !== 0 ? `  ${part.flat > 0 ? '+' : '-'}${formatStat(k, Math.abs(part.flat))}` : '';
      const pct = part.pct !== 0 ? `   x ${Math.round((1 + part.pct) * 100)}%` : '';
      this.text(`(${formatStat(k, part.base)}${flat})${pct}`, 320, y, DIM, 11);
    });
    // Right column: loadout summary
    const x = 596;
    this.text('PRIMARY', x, 116, DIM, 10);
    this.text(p.def.primary.name, x, 134, TEXT, 13);
    const wk = p.weapon();
    this.text(`${wk.name}: ${wk.desc}`, x, 150, '#ffb86a', 10);
    this.text('EQUIPMENT', x, 178, DIM, 10);
    p.equip.forEach((it, i) => {
      this.text(it ? it.name : `- ${SLOT_LABEL[i]} -`, x, 196 + i * 16, it ? RARITIES[it.rarity]!.color : '#5a5580', 11);
    });
    this.text('ABILITY MODIFIERS', x, 292, DIM, 10);
    const mods = p.tree.nodes.filter((n) => p.allocated.has(n.id) && n.ability);
    if (mods.length === 0) this.text('none learned yet', x, 310, '#5a5580', 11);
    mods.slice(0, 9).forEach((n, i) => this.text(n.name, x, 310 + i * 15, '#ffb86a', 11));
    this.text('Final = (class base + level growth + flat bonuses) x (1 + percent bonuses)', VIEW_W / 2, 462, DIM, 11, 'center');
    this.text('C or ESC close    I inventory    K skills', VIEW_W / 2, 482, DIM, 11, 'center');
  }

  // ---------------------------------------------------------------- debug
  private debug(g: Game, perf: Perf): void {
    const c = this.ctx;
    // Rebuilt a few times a second, not every frame (string building is garbage).
    if (g.frame - this.debugFrame >= 10 || g.frame < this.debugFrame || this.debugLines.length === 0 || g.state !== 'playing') {
      this.debugFrame = g.frame;
      this.debugLines = this.buildDebug(g, perf);
    }
    const lines = this.debugLines;
    c.globalAlpha = 0.78;
    c.fillStyle = '#000';
    c.fillRect(VIEW_W - 498, 84, 490, lines.length * 15 + 10);
    c.globalAlpha = 1;
    lines.forEach((l, i) => this.text(l, VIEW_W - 490, 100 + i * 15, i === 0 ? (perf.low1 >= 50 ? '#7dff9a' : '#ff6a6a') : '#d8ffd8', 11, 'left', false));
  }

  private buildDebug(g: Game, perf: Perf): string[] {
    const p = g.player;
    return [
      `FPS ${perf.fps.toFixed(0)}   1% low ${perf.low1.toFixed(0)}   frame ${perf.ms.toFixed(1)}ms   work ${perf.work.toFixed(1)}ms (peak ${perf.peak.toFixed(1)})`,
      `mobs ${g.mobs.length}/${MOB_CAP}   bullets ${g.eb.n + g.pb.n}/${BULLET_CAP} (enemy ${g.eb.n}, player ${g.pb.n})`,
      `particles ${g.parts.n}/${PARTICLE_CAP}   pickups ${g.pickups.length}`,
      `chunks [${[...g.world.chunks.keys()].sort((a, b) => a - b).join(' ')}]  made ${g.world.created}  freed ${g.world.freed}`,
      `F3 again: ${g.debug > 1 ? 'hide' : 'hitboxes + jumper routes'}`,
      `seed ${g.seed}   pos ${p.x.toFixed(0)},${p.y.toFixed(0)}   t ${g.time.toFixed(1)}s   spawned L${g.spawnedLeft} R${g.spawnedRight}`,
    ];
  }
}
