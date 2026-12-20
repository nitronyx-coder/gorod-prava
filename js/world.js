// Сцены: уличная (Town) и интерьеры (Interior). Общая основа World: столкновения, поиск пути (A*),
// статический слой на offscreen canvas и Y-сортировка объектов.
import { TILE, GRASS, WATER_FRAME_MS, WATER_DX } from './config.js';
import { OBJ, FLAT, TREES, INT, INT_SRC } from './sprites.js';
import { buildBuilding, buildInterior } from './housing.js';

export const K_GRASS = 0, K_PATH = 1, K_WATER = 2;

// Автотайл дорожки (оранжевый блок листа terrain.png, начало блока 736,208)
const PATH = {
  single: [784, 208], hL: [736, 208], hM: [752, 208], hR: [768, 208],
  vT: [784, 224], vM: [784, 240], vB: [784, 256],
  tl: [736, 224], t: [752, 224], tr: [768, 224],
  l: [736, 240], c: [752, 240], r: [768, 240],
  bl: [736, 256], b: [752, 256], br: [768, 256],
};
// Пруд 3×3 (блок 256,16); второй кадр воды = тот же лист со сдвигом +240 px по x
const WATER = {
  tl: [256, 16], t: [272, 16], tr: [288, 16],
  l: [256, 32], c: [272, 32], r: [288, 32],
  bl: [256, 48], b: [272, 48], br: [288, 48],
};
const NINE = { tl: 'tl', tc: 't', tr: 'tr', cl: 'l', cc: 'c', cr: 'r', bl: 'bl', bc: 'b', br: 'br' };

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(a, w, h) {
    this.a = a;                                   // загруженные ресурсы
    this.w = w; this.h = h;
    this.pw = w * TILE; this.ph = h * TILE;
    this.kind = new Uint8Array(w * h);
    this.objects = [];                            // { x, y (сортировка), x0,y0,x1,y1 (границы), draw(ctx,camX,camY,now) }
    this.colliders = [];                          // [x, y, w, h]
    this.triggers = [];                           // { type, id, rect:[x,y,w,h], dir }
    this.npcs = [];
    this.bounds = null;                           // [x0,y0,x1,y1] — куда можно ставить ступни
    this.layers = [];
    this.spawn = { x: this.pw / 2, y: this.ph / 2 };
  }

  fill([x, y, w, h], k) {
    for (let ty = Math.max(0, y); ty < Math.min(this.h, y + h); ty++)
      for (let tx = Math.max(0, x); tx < Math.min(this.w, x + w); tx++) this.kind[ty * this.w + tx] = k;
  }

  kindAt(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= this.w || ty >= this.h) return -1;
    return this.kind[ty * this.w + tx];
  }

  /** Спрайт с листа: ножки в (fx, fy); коллайдер col = [dx,dy,w,h] от ножек. */
  addSprite(img, [sx, sy, w, h], fx, fy, col = null, sortY = null) {
    const x = Math.round(fx - (w >> 1)), y = Math.round(fy) - h;
    const o = {
      x: fx, y: sortY ?? fy, x0: x, y0: y, x1: x + w, y1: y + h,
      draw: (ctx, cx, cy) => ctx.drawImage(img, sx, sy, w, h, x - cx, y - cy, w, h),
    };
    this.objects.push(o);
    if (col) this.colliders.push([fx + col[0], fy + col[1], col[2], col[3]]);
    return o;
  }

  addCanvas(canvas, x, y, sortY, col = null) {
    const o = {
      x, y: sortY, x0: x, y0: y, x1: x + canvas.width, y1: y + canvas.height,
      draw: (ctx, cx, cy) => ctx.drawImage(canvas, x - cx, y - cy),
    };
    this.objects.push(o);
    if (col) this.colliders.push(col);
    return o;
  }

  // ---- столкновения ----
  blockedRect(x, y, w, h) {
    const b = this.bounds || [0, 0, this.pw, this.ph];
    if (x < b[0] || y < b[1] || x + w > b[2] || y + h > b[3]) return true;
    const tx0 = Math.floor(x / TILE), tx1 = Math.floor((x + w - 1) / TILE);
    const ty0 = Math.floor(y / TILE), ty1 = Math.floor((y + h - 1) / TILE);
    for (let ty = ty0; ty <= ty1; ty++)
      for (let tx = tx0; tx <= tx1; tx++) if (this.kindAt(tx, ty) === K_WATER) return true;
    for (const [cx, cy, cw, ch] of this.colliders)
      if (x < cx + cw && x + w > cx && y < cy + ch && y + h > cy) return true;
    return false;
  }

  buildWalkGrid() {
    this.walk = new Uint8Array(this.w * this.h);
    const b = this.bounds || [0, 0, this.pw, this.ph];
    for (let ty = 0; ty < this.h; ty++)
      for (let tx = 0; tx < this.w; tx++) {
        const x = tx * TILE, y = ty * TILE;
        let ok = this.kind[ty * this.w + tx] !== K_WATER && x >= b[0] && y >= b[1] && x + TILE <= b[2] && y + TILE <= b[3];
        if (ok) for (const [cx, cy, cw, ch] of this.colliders)
          if (x < cx + cw && x + TILE > cx && y < cy + ch && y + TILE > cy) { ok = false; break; }
        this.walk[ty * this.w + tx] = ok ? 1 : 0;
      }
  }

  nearestWalkable(tx, ty, maxR = 4) {
    for (let r = 0; r <= maxR; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = tx + dx, y = ty + dy;
          if (x >= 0 && y >= 0 && x < this.w && y < this.h && this.walk[y * this.w + x]) return [x, y];
        }
    return null;
  }

  /** A* по клеткам (8 направлений, без срезания углов). Вход и выход в пикселях. Возвращает список точек или null. */
  findPath(sxp, syp, gxp, gyp) {
    const W = this.w, H = this.h;
    const sx = Math.max(0, Math.min(W - 1, Math.floor(sxp / TILE)));
    const sy = Math.max(0, Math.min(H - 1, Math.floor(syp / TILE)));
    const goal = this.nearestWalkable(Math.max(0, Math.min(W - 1, Math.floor(gxp / TILE))), Math.max(0, Math.min(H - 1, Math.floor(gyp / TILE))));
    if (!goal) return null;
    const [gx, gy] = goal;
    const N = W * H;
    const g = new Float32Array(N).fill(Infinity), parent = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const open = [sy * W + sx];
    g[sy * W + sx] = 0;
    const hf = (x, y) => { const dx = Math.abs(x - gx), dy = Math.abs(y - gy); return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (this.walk[y * W + x] || (x === sx && y === sy));
    while (open.length) {
      let bi = 0, bf = Infinity;
      for (let i = 0; i < open.length; i++) {
        const id = open[i], f = g[id] + hf(id % W, (id / W) | 0);
        if (f < bf) { bf = f; bi = i; }
      }
      const cur = open.splice(bi, 1)[0];
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % W, cy = (cur / W) | 0;
      if (cx === gx && cy === gy) {
        const pts = [];
        for (let id = cur; id !== -1; id = parent[id]) pts.push({ x: (id % W) * TILE + TILE / 2, y: ((id / W) | 0) * TILE + TILE / 2 });
        pts.reverse();
        pts.shift();
        const fx = Math.max(6, Math.min(this.pw - 6, gxp)), fy = Math.max(6, Math.min(this.ph - 2, gyp));
        if (Math.floor(fx / TILE) === gx && Math.floor(fy / TILE) === gy && !this.blockedRect(Math.round(fx) - 4, Math.round(fy) - 5, 8, 5)) {
          if (pts.length) pts[pts.length - 1] = { x: fx, y: fy }; else pts.push({ x: fx, y: fy });
        }
        return pts;
      }
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy;
          if (!free(nx, ny)) continue;
          if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
          const nid = ny * W + nx, ng = g[cur] + (dx && dy ? Math.SQRT2 : 1);
          if (ng < g[nid]) { g[nid] = ng; parent[nid] = cur; open.push(nid); }
        }
    }
    return null;
  }

  /** Триггер, в который попали ступни (x,y — точка ног). */
  triggerAt(x, y) {
    const fx = Math.round(x) - 4, fy = Math.round(y) - 5;
    for (const t of this.triggers) {
      const [rx, ry, rw, rh] = t.rect;
      if (fx < rx + rw && fx + 8 > rx && fy < ry + rh && fy + 5 > ry) return t;
    }
    return null;
  }

  finalize() {
    this.objects.sort((p, q) => p.y - q.y);
    this.buildWalkGrid();
  }

  // ---- отрисовка ----
  /** drawables — динамические объекты для Y-сортировки: { y, draw(ctx, camX, camY, now) } */
  draw(ctx, camX, camY, vw, vh, now, drawables = []) {
    const layer = this.layers[Math.floor(now / WATER_FRAME_MS) % this.layers.length];
    const sx = Math.max(0, camX), sy = Math.max(0, camY);
    const ex = Math.min(layer.width, camX + vw), ey = Math.min(layer.height, camY + vh);
    if (ex > sx && ey > sy) ctx.drawImage(layer, sx, sy, ex - sx, ey - sy, sx - camX, sy - camY, ex - sx, ey - sy);
    const list = [];
    for (const o of this.objects) {
      if (o.x1 < camX || o.x0 > camX + vw || o.y1 < camY || o.y0 > camY + vh) continue;
      list.push(o);
    }
    for (const d of drawables) list.push(d);
    list.sort((p, q) => p.y - q.y);
    for (const it of list) it.draw(ctx, camX, camY, now);
  }
}

// =====================================================================================
export class Town extends World {
  constructor(a, map, bdefs) {
    super(a, map.w, map.h);
    this.name = map.name;
    this.map = map;
    for (const r of map.paths) this.fill(r, K_PATH);
    for (const r of map.water) this.fill(r, K_WATER);
    this.reserved = [...(map.reserved || [])];
    this.buildings = {};
    for (const d of bdefs) this.addBuilding(d);
    for (const o of map.objects || []) {
      const d = OBJ[o.s];
      const rect = d.frames ? [...d.frames[0], d.w, d.h] : [d.x, d.y, d.w, d.h];
      this.addSprite(a.outside, rect, o.x * TILE, o.y * TILE, d.col)._def = d;
    }
    this.fixFountain();
    this.stallShadows = [];
    for (const s of map.stalls || []) this.addStall(s.x * TILE, s.y * TILE);
    this.spawn = { x: map.spawn[0] * TILE, y: map.spawn[1] * TILE };
    this.scatter(map.seed || 1);
    this.finalize();
    this.renderStatic();
  }

  // фонтан: 4 кадра анимации — подменяем draw
  fixFountain() {
    const d = OBJ.fountain;
    for (const o of this.objects) {
      if (o._def !== d) continue;
      const x = o.x0, y = o.y0;
      o.draw = (ctx, cx, cy, now) => {
        const [px, py] = d.frames[Math.floor(now / d.ms) % d.frames.length];
        ctx.drawImage(this.a.outside, px, py, d.w, d.h, x - cx, y - cy, d.w, d.h);
      };
      this.fountain = o;
    }
  }

  addStall(fx, fy) {
    const rect = [27, 26, 78, 60];
    this.addSprite(this.a.stall, rect, fx, fy, [-34, -10, 68, 10]);
    this.stallShadows.push({ rect, fx, fy });
    this.reserved.push([Math.floor(fx / TILE) - 5, Math.floor(fy / TILE) - 5, 11, 6]);
  }

  addBuilding(d) {
    const b = buildBuilding(this.a.housing, d);
    const roofH = d.roofRows * 16, wallH = d.wallRows * 16;
    const px = d.x * TILE - 2, baseY = d.y * TILE;
    const topY = baseY - roofH - wallH;
    this.addCanvas(b.canvas, px, topY, baseY, [d.x * TILE, topY, d.tw * TILE, roofH + wallH]);
    const cx = d.x * TILE + (d.tw * TILE) / 2;
    const doorW = 16 * (d.doors ?? 1);
    this.triggers.push({ type: 'door', id: d.id, dir: 'up', rect: [cx - doorW / 2, baseY, doorW, 12] });
    this.buildings[d.id] = { def: d, cx, baseY, topY, signY: topY + roofH + 6, doorW, spawn: { x: cx, y: baseY + 18 } };
    this.reserved.push([d.x - 1, d.y - d.roofRows - d.wallRows - 1, d.tw + 2, d.roofRows + d.wallRows + 4]);
    if (d.path) this.fill(d.path, K_PATH);
  }

  inReserved(tx, ty) { return this.reserved.some(([x, y, w, h]) => tx >= x && ty >= y && tx < x + w && ty < y + h); }

  grassAround(tx, ty, r = 1) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if (this.kindAt(tx + dx, ty + dy) !== K_GRASS) return false;
    return true;
  }

  scatter(seed) {
    const rnd = mulberry32(seed);
    const pick = arr => arr[Math.floor(rnd() * arr.length)];
    const trees = [];
    const clearAt = (fx, fy) => {
      const tx = Math.floor(fx / TILE), ty = Math.floor((fy - 1) / TILE);
      for (let dx = -1; dx <= 1; dx++) {
        const k = this.kindAt(Math.max(0, Math.min(this.w - 1, tx + dx)), Math.max(0, Math.min(this.h - 1, ty)));
        if (k !== K_GRASS) return false;
      }
      return !this.inReserved(tx, ty);
    };
    const placeTree = (fx, fy) => {
      if (!clearAt(fx, fy)) return;
      trees.push([fx, fy]);
      const d = OBJ[pick(TREES)];
      this.addSprite(this.a.outside, [d.x, d.y, d.w, d.h], fx, fy, d.col)._def = d;
    };
    // рамка из деревьев по краю карты: два смещённых ряда, кроны уходят за границу экрана
    for (let x = 6; x < this.pw; x += 13 + Math.floor(rnd() * 7)) {
      placeTree(x, 12 + Math.floor(rnd() * 8));
      placeTree(x + 6, 30 + Math.floor(rnd() * 8));
      placeTree(x + 2, this.ph - 3 - Math.floor(rnd() * 5));
      placeTree(x + 8, this.ph - 20 - Math.floor(rnd() * 6));
    }
    for (let y = 44; y < this.ph - 24; y += 13 + Math.floor(rnd() * 7)) {
      placeTree(6 + Math.floor(rnd() * 5), y);
      placeTree(22 + Math.floor(rnd() * 5), y + 6);
      placeTree(this.pw - 6 - Math.floor(rnd() * 5), y + 3);
      placeTree(this.pw - 22 - Math.floor(rnd() * 5), y + 9);
    }
    // деревья внутри: вне дорожек, воды, зон зданий и рынка
    for (let i = 0; i < 500; i++) {
      const tx = 3 + Math.floor(rnd() * (this.w - 6));
      const ty = 3 + Math.floor(rnd() * (this.h - 6));
      if (!this.grassAround(tx, ty, 1) || this.inReserved(tx, ty)) continue;
      const fx = tx * TILE + 8, fy = ty * TILE + 15;
      if (Math.hypot(fx - this.spawn.x, fy - this.spawn.y) < 56) continue;
      if (trees.some(([x, y]) => Math.hypot(x - fx, y - fy) < 34)) continue;
      placeTree(fx, fy);
      if (trees.length > 140) break;
    }
    // цветы на траве
    this.flat = [];
    for (let i = 0; i < 500; i++) {
      const tx = 2 + Math.floor(rnd() * (this.w - 4));
      const ty = 2 + Math.floor(rnd() * (this.h - 4));
      if (!this.grassAround(tx, ty, 1) || this.inReserved(tx, ty)) continue;
      const f = pick(FLAT);
      const x = tx * TILE + Math.floor(rnd() * 4), y = ty * TILE + Math.floor(rnd() * 4);
      if (this.colliders.some(([cx, cy, cw, ch]) => x < cx + cw && x + f.w > cx && y < cy + ch && y + f.h > cy)) continue;
      this.flat.push({ f, x, y });
    }
  }

  // ---- статический слой ----
  // за границей карты считаем «как у ближайшей клетки внутри»: дорога без обрезанного края
  isPath(x, y) {
    x = Math.max(0, Math.min(this.w - 1, x));
    y = Math.max(0, Math.min(this.h - 1, y));
    return this.kind[y * this.w + x] === K_PATH;
  }

  pathTile(x, y) {
    const n = this.isPath(x, y - 1), s = this.isPath(x, y + 1), w = this.isPath(x - 1, y), e = this.isPath(x + 1, y);
    if (!n && !s && !e && !w) return PATH.single;
    if (!n && !s) return !w ? PATH.hL : !e ? PATH.hR : PATH.hM;
    if (!e && !w) return !n ? PATH.vT : !s ? PATH.vB : PATH.vM;
    const col = !w ? 'l' : !e ? 'r' : 'c';
    const row = !n ? 't' : !s ? 'b' : 'c';
    return PATH[NINE[row + col]];
  }

  renderStatic() {
    const { terrain, outside, outsideShadow, stallShadow } = this.a;
    const rects = [];
    const seen = new Uint8Array(this.w * this.h);
    for (let ty = 0; ty < this.h; ty++)
      for (let tx = 0; tx < this.w; tx++) {
        if (this.kind[ty * this.w + tx] !== K_WATER || seen[ty * this.w + tx]) continue;
        let w = 0, h = 0;
        while (this.kindAt(tx + w, ty) === K_WATER && !seen[ty * this.w + tx + w]) w++;
        while (this.kindAt(tx, ty + h) === K_WATER) h++;
        for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) seen[y * this.w + x] = 1;
        rects.push([tx, ty, w, h]);
      }
    this.layers = [0, 1].map(frame => {
      const c = document.createElement('canvas');
      c.width = this.pw; c.height = this.ph;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.fillStyle = GRASS;
      g.fillRect(0, 0, this.pw, this.ph);
      for (const { f, x, y } of this.flat) g.drawImage(outside, f.x, f.y, f.w, f.h, x, y, f.w, f.h);
      for (let ty = 0; ty < this.h; ty++)
        for (let tx = 0; tx < this.w; tx++)
          if (this.kind[ty * this.w + tx] === K_PATH) {
            const [sx, sy] = this.pathTile(tx, ty);
            g.drawImage(terrain, sx, sy, TILE, TILE, tx * TILE, ty * TILE, TILE, TILE);
          }
      for (const [rx, ry, rw, rh] of rects)
        for (let y = 0; y < rh; y++)
          for (let x = 0; x < rw; x++) {
            const col = x === 0 ? 'l' : x === rw - 1 ? 'r' : 'c';
            const row = y === 0 ? 't' : y === rh - 1 ? 'b' : 'c';
            const [sx, sy] = WATER[NINE[row + col]];
            g.drawImage(terrain, sx + (frame ? WATER_DX : 0), sy, TILE, TILE, (rx + x) * TILE, (ry + y) * TILE, TILE, TILE);
          }
      // тени деревьев и предметов с листа
      for (const o of this.objects) {
        const d = o._def;
        if (!d) continue;
        const [sx, sy] = d.frames ? d.frames[0] : [d.x, d.y];
        g.drawImage(outsideShadow, sx, sy, d.w, d.h, o.x0, o.y0, d.w, d.h);
      }
      for (const s of this.stallShadows) {
        const [sx, sy, w, h] = s.rect;
        g.drawImage(stallShadow, sx, sy, w, h, Math.round(s.fx - (w >> 1)), Math.round(s.fy) - h, w, h);
      }
      return c;
    });
  }
}

// =====================================================================================
export class Interior extends World {
  constructor(a, id, spec) {
    super(a, spec.fw + 2, spec.fh + 4);
    this.id = id;
    this.spec = spec;
    const it = buildInterior(a.housing, spec);
    this.floor = it.floor;
    this.exit = it.exit;
    this.layers = [it.canvas];
    this.bounds = [it.floor.x, it.floor.y, it.floor.x + it.floor.w, it.floor.y + it.floor.h];
    this.spawn = { x: it.exit.x, y: it.exit.y - 24 };
    for (const item of spec.items || []) this.addItem(item);
    // триггер выхода: нижний край пола у двери
    if (!spec.noExit) this.triggers.push({ type: 'exit', id, dir: 'down', rect: [it.exit.x - 10, it.floor.y + it.floor.h - 14, 20, 16] });
    for (const t of spec.triggers || []) {
      this.triggers.push({
        type: t.type, id: t.to, dir: t.dir || 'up', arrive: t.arrive,
        rect: [this.floor.x + t.x - t.w / 2, this.floor.y + t.y, t.w, t.h],
      });
    }
    this.finalize();
  }

  /** Предмет из каталога INT: x, y — ножки в координатах пола. */
  addItem({ s, x, y, z = 0, solid = true }) {
    const rect = INT[s];
    const img = this.a.housing[INT_SRC[s] || 'interiors'];
    const [, , w, h] = rect;
    const fx = this.floor.x + x, fy = this.floor.y + y;
    const col = solid ? [-(w >> 1) + 1, -Math.min(h, 10), w - 2, Math.min(h, 10)] : null;
    return this.addSprite(img, rect, fx, fy, col, fy + z);
  }

  /** Столкновение с жителем внутри (x, y — ножки в координатах пола). */
  addBlocker(x, y) { this.colliders.push([this.floor.x + x - 5, this.floor.y + y - 4, 10, 4]); }
}
