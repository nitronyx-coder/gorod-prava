// Жители: 9 готовых персонажей пака (10 минус герой). Имя зависит от пола персонажа: в казахском языке
// грамматического рода нет, поэтому реплики не меняются, а у «лишнего» жителя берётся запасное имя.
import { HERO } from './config.js';

/** Раздаёт жителям персонажей: сначала по полу, остаток — с запасными именами. */
export function assignResidents(data, heroId, allIds) {
  const free = { f: [], m: [] };
  for (const id of allIds) if (id !== heroId) free[data.genders[id]].push(id);
  const out = [];
  const rest = [];
  for (const slot of data.slots) {
    const id = free[slot.gender].shift();
    if (id) out.push({ ...slot, premade: id, shownName: slot.name });
    else rest.push(slot);
  }
  const left = [...free.f, ...free.m];
  for (const slot of rest) out.push({ ...slot, premade: left.shift(), shownName: slot.alt });
  const order = new Map(data.slots.map((s, i) => [s.id, i]));
  return out.sort((a, b) => order.get(a.id) - order.get(b.id));
}

export class Npc {
  constructor(res, sheets, x, y) {
    this.res = res;                       // { id, place, shownName, role, hello, premade }
    this.id = res.id;
    this.name = res.shownName;
    this.img = sheets[res.premade].idle;
    this.x = x; this.y = y;
    this.dir = HERO.DIR_DOWN;
    this.time = Math.random() * 1000;
    this.marker = null;                   // 'new' | 'progress' | null
    this.drawable = { y, draw: (c, cx, cy) => this.draw(c, cx, cy) };
  }

  update(dtMs, px, py) {
    this.time += dtMs;
    const dx = px - this.x, dy = py - this.y;
    if (Math.hypot(dx, dy) < 70) {
      this.dir = Math.abs(dx) > Math.abs(dy) * 1.2 ? (dx > 0 ? HERO.DIR_RIGHT : HERO.DIR_LEFT) : (dy > 0 ? HERO.DIR_DOWN : HERO.DIR_UP);
    }
  }

  near(px, py, r = 30) { return Math.hypot(px - this.x, (py - this.y) * 1.2) < r; }

  draw(ctx, camX, camY) {
    const frames = 2;
    const k = Math.floor(this.time / 520) % frames;
    const idx = this.dir * frames + k;
    const cols = this.img.width / HERO.frame;
    const sx = (idx % cols) * HERO.frame, sy = Math.floor(idx / cols) * HERO.frame;
    ctx.drawImage(this.img, sx, sy, HERO.frame, HERO.frame,
      Math.round(this.x) - HERO.anchorX - camX, Math.round(this.y) - HERO.anchorY - camY, HERO.frame, HERO.frame);
  }
}
