// Живой мир: время суток по ходу расследования (утро → день → закат → ночь), свет фонарей и дверей,
// тени облаков, лепестки днём и светлячки вечером, блики на воде и прохожие, гуляющие по городу.
import { HERO, TILE } from './config.js';
import { K_PATH } from './world.js';

const clamp01 = v => Math.max(0, Math.min(1, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Цвет «умножения» по времени суток 0..1: утро почти без окраски, закат золотой, ночь синяя.
const KEYS = [
  [0.0, [255, 252, 244]],
  [0.35, [255, 255, 255]],
  [0.6, [255, 222, 178]],
  [0.8, [182, 150, 208]],
  [1.0, [86, 102, 176]],
];
export function todColor(p) {
  p = clamp01(p);
  for (let i = 1; i < KEYS.length; i++) {
    if (p <= KEYS[i][0]) {
      const [p0, c0] = KEYS[i - 1], [p1, c1] = KEYS[i], t = (p - p0) / (p1 - p0);
      return c0.map((v, k) => Math.round(lerp(v, c1[k], t)));
    }
  }
  return KEYS[KEYS.length - 1][1];
}
/** Название периода для выбора музыки. */
export const isEvening = p => p >= 0.6;

export class Ambient {
  constructor(town, lamps, doors) {
    this.w = town.pw; this.h = town.ph;
    this.lamps = lamps;          // [{x, y}] — верх лампы, мировые пиксели
    this.doors = doors;          // [{x, y}]
    this.water = (town.map.water || []).map(([x, y, w, h]) => [x * TILE, y * TILE, w * TILE, h * TILE]);
    this.petals = Array.from({ length: 34 }, (_, i) => this._petal(i, true));
    this.flies = Array.from({ length: 26 }, (_, i) => ({ x: (i * 97) % this.w, y: (i * 61) % this.h, ph: i * 1.7, sp: 6 + (i % 5) * 2 }));
    this.clouds = [[0.1, 0.25, 150, 54], [0.55, 0.62, 190, 62], [0.82, 0.18, 120, 44]].map(([fx, fy, rw, rh], i) => ({ x: fx * this.w, y: fy * this.h, rw, rh, v: 4 + i * 1.5 }));
    this.sparks = Array.from({ length: 26 }, (_, i) => ({ ph: i * 0.9, wi: i % Math.max(1, this.water.length) }));
  }

  _petal(i, init = false) {
    const r = Math.sin(i * 12.9898) * 43758.5453;
    const f = r - Math.floor(r);
    return { x: f * this.w, y: init ? ((i * 37) % this.h) : -6, sp: 7 + (i % 6) * 2.2, sw: 0.8 + (i % 4) * 0.5, ph: i, c: ['#FFB0C8', '#FFF1D6', '#FFD166', '#F2A65E'][i % 4] };
  }

  update(dt) {
    const s = dt / 1000;
    for (const [i, p] of this.petals.entries()) {
      p.y += p.sp * s; p.x += Math.sin(p.ph + p.y * 0.04) * p.sw * 10 * s + 3 * s;
      if (p.y > this.h + 6 || p.x > this.w + 6) this.petals[i] = this._petal(i + Math.floor(p.ph * 7) % 11 + 1);
    }
    for (const c of this.clouds) { c.x += c.v * s; if (c.x - c.rw > this.w) c.x = -c.rw; }
  }

  /** Тень облаков и тонировка по времени суток, свет фонарей. Рисуется после предметов, до значков. */
  drawLight(ctx, camX, camY, vw, vh, tod, now) {
    // тени облаков (днём)
    const dayK = clamp01(1 - Math.abs(tod - 0.25) * 3.2);
    if (dayK > 0.02) {
      ctx.fillStyle = `rgba(40,70,60,${(0.1 * dayK).toFixed(3)})`;
      for (const c of this.clouds) {
        const cx = c.x - camX, cy = c.y - camY;
        if (cx + c.rw < 0 || cx - c.rw > vw || cy + c.rh < 0 || cy - c.rh > vh) continue;
        for (let k = -c.rh; k <= c.rh; k += 4) {
          const half = Math.round(Math.sqrt(1 - (k / c.rh) ** 2) * c.rw / 4) * 4;
          ctx.fillRect(Math.round(cx - half), Math.round(cy + k), half * 2, 4);
        }
      }
    }
    // тонировка (умножение)
    const col = todColor(tod);
    if (col[0] < 254 || col[1] < 254 || col[2] < 254) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      ctx.fillRect(0, 0, vw, vh);
      ctx.globalCompositeOperation = 'source-over';
    }
    // свет: фонари и двери, когда темнеет
    const on = clamp01((tod - 0.55) / 0.3);
    if (on > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      const flick = 1 + Math.sin(now / 430) * 0.04;
      const glow = (x, y, r, rgb, a) => {
        if (x + r < 0 || x - r > vw || y + r < 0 || y - r > vh) return;
        for (let i = 4; i >= 1; i--) {
          ctx.fillStyle = `rgba(${rgb},${(a * on * (5 - i) / 4).toFixed(3)})`;
          const rr = Math.round(r * i / 4 * flick);
          for (let k = -rr; k <= rr; k += 2) {
            const half = Math.round(Math.sqrt(rr * rr - k * k));
            ctx.fillRect(Math.round(x - half), Math.round(y + k), half * 2, 2);
          }
        }
      };
      for (const l of this.lamps) glow(l.x - camX, l.y - camY, 38, '255,196,100', 0.11);
      for (const d of this.doors) glow(d.x - camX, d.y - camY, 26, '255,170,90', 0.12);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /** Лепестки, светлячки, блики воды. */
  drawParticles(ctx, camX, camY, vw, vh, tod, now) {
    if (tod < 0.7) {
      for (const p of this.petals) {
        const x = Math.round(p.x - camX), y = Math.round(p.y - camY);
        if (x < -2 || y < -2 || x > vw || y > vh) continue;
        ctx.fillStyle = p.c;
        ctx.fillRect(x, y, 2, 1);
        ctx.fillRect(x + (Math.floor(now / 300 + p.ph) % 2), y + 1, 1, 1);
      }
    }
    if (tod > 0.55) {
      const k = clamp01((tod - 0.55) / 0.3);
      for (const f of this.flies) {
        const x = Math.round(f.x + Math.sin(now / 1100 * (f.sp / 8) + f.ph) * 14 - camX);
        const y = Math.round(f.y + Math.cos(now / 900 * (f.sp / 8) + f.ph * 1.3) * 10 - camY);
        if (x < 0 || y < 0 || x > vw || y > vh) continue;
        const bl = (Math.sin(now / 420 + f.ph) + 1) / 2;
        ctx.fillStyle = `rgba(214,255,120,${(0.25 + bl * 0.7) * k})`;
        ctx.fillRect(x, y, 1, 1);
        if (bl > 0.7) { ctx.fillStyle = `rgba(214,255,120,${0.25 * k})`; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
      }
    }
    for (const s of this.sparks) {
      const w = this.water[s.wi];
      if (!w) continue;
      const t = (now / 900 + s.ph) % 4;
      if (t > 0.5) continue;
      const x = Math.round(w[0] + 6 + ((s.ph * 53) % (w[2] - 12)) - camX), y = Math.round(w[1] + 6 + ((s.ph * 29) % (w[3] - 12)) - camY);
      if (x < 0 || y < 0 || x > vw || y > vh) continue;
      ctx.fillStyle = t < 0.25 ? '#FFFFFF' : '#BFE3FF';
      ctx.fillRect(x, y, t < 0.25 ? 2 : 1, 1);
    }
  }
}

// ---------- гуляющие жители ----------
export class Walker {
  constructor(sheet, x, y, seed) {
    this.walk = sheet.walk; this.idle = sheet.idle;
    this.x = x; this.y = y;
    this.dir = HERO.DIR_DOWN;
    this.path = null;
    this.wait = 800 + (seed * 997) % 3000;
    this.time = seed * 331;
    this.speed = 20 + (seed % 3) * 3;
    this.drawable = { y, draw: (c, cx, cy) => this.draw(c, cx, cy) };
  }

  update(dtMs, town, spots, px, py, rnd) {
    this.time += dtMs;
    const near = Math.hypot(px - this.x, (py - this.y) * 1.3) < 18;
    if (!this.path) {
      this.wait -= dtMs;
      if (this.wait <= 0) {
        for (let tries = 0; tries < 5 && !this.path; tries++) {
          const g = spots[Math.floor(rnd() * spots.length)];
          if (Math.hypot(g.x - this.x, g.y - this.y) < 80) continue;
          const p = town.findPath(this.x, this.y, g.x, g.y);
          if (p && p.length > 3) this.path = p;
        }
        this.wait = 1500 + rnd() * 4500;
      }
      return;
    }
    if (near) return;                                   // пропускаем игрока
    const p = this.path[0], dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy);
    if (d < 1.2) { this.path.shift(); if (!this.path.length) { this.path = null; this.wait = 1500 + rnd() * 4000; } return; }
    const step = Math.min(d, this.speed * dtMs / 1000);
    this.x += dx / d * step; this.y += dy / d * step;
    this.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? HERO.DIR_RIGHT : HERO.DIR_LEFT) : (dy > 0 ? HERO.DIR_DOWN : HERO.DIR_UP);
  }

  draw(ctx, camX, camY) {
    const moving = !!this.path;
    const img = moving ? this.walk : this.idle;
    const frames = moving ? HERO.walkFrames : HERO.idleFrames;
    const k = Math.floor(this.time / (moving ? 140 : HERO.idleMs)) % frames;
    ctx.drawImage(img, k * HERO.frame, this.dir * HERO.frame, HERO.frame, HERO.frame,
      Math.round(this.x) - HERO.anchorX - camX, Math.round(this.y) - HERO.anchorY - camY, HERO.frame, HERO.frame);
  }
}

/** Клетки дорожек, где можно ходить (центры, мировые пиксели). */
export function pathSpots(town) {
  const out = [];
  for (let ty = 0; ty < town.h; ty++)
    for (let tx = 0; tx < town.w; tx++)
      if (town.kind[ty * town.w + tx] === K_PATH && town.walk[ty * town.w + tx] && tx % 2 === 0 && ty % 2 === 0)
        out.push({ x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 });
  return out;
}
