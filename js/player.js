// Герой: ходьба в 4 стороны (листы premade: ряд 0 — вправо, 1 — влево, 2 — вниз, 3 — вверх),
// столкновения по прямоугольнику «ступней», движение по джойстику / клавишам / по пути от тапа.
import { HERO } from './config.js';

export class Player {
  constructor(img, x, y) {
    this.walkImg = img.walk;               // img = { walk, idle } — листы выбранного персонажа
    this.idleImg = img.idle;
    this.x = x; this.y = y;          // точка ног
    this.dir = HERO.DIR_DOWN;
    this.moving = false;
    this.time = 0;                   // время анимации, мс
    this.path = null;                // путь от тапа: [{x,y}]
  }

  setPath(path) { this.path = path && path.length ? path : null; }

  update(dtMs, vec, world) {
    const dt = dtMs / 1000;
    let vx = vec.x, vy = vec.y;
    const mag = Math.hypot(vx, vy);
    if (mag > 0.12) {
      this.path = null;
      if (mag > 1) { vx /= mag; vy /= mag; }
    } else if (this.path) {
      const p = this.path[0];
      const dx = p.x - this.x, dy = p.y - this.y, d = Math.hypot(dx, dy);
      if (d < 1.5) { this.path.shift(); if (!this.path.length) this.path = null; vx = vy = 0; }
      else { vx = dx / d; vy = dy / d; }
    } else { vx = vy = 0; }

    const mx = vx * HERO.speed * dt, my = vy * HERO.speed * dt;
    const before = { x: this.x, y: this.y };
    if (mx || my) this.move(mx, my, world);
    const moved = Math.hypot(this.x - before.x, this.y - before.y) > 0.01;
    // застрял на пути (дерево, угол) — путь сбрасываем
    if (this.path && !moved) { this.stuck = (this.stuck || 0) + dtMs; if (this.stuck > 350) { this.path = null; this.stuck = 0; } }
    else this.stuck = 0;

    if (moved) {
      if (Math.abs(vx) > Math.abs(vy)) this.dir = vx > 0 ? HERO.DIR_RIGHT : HERO.DIR_LEFT;
      else this.dir = vy > 0 ? HERO.DIR_DOWN : HERO.DIR_UP;
    }
    if (moved !== this.moving) { this.moving = moved; this.time = 0; }
    this.time += dtMs;
  }

  blocked(x, y, world) {
    return world.blockedRect(Math.round(x) - (HERO.footW >> 1), Math.round(y) - HERO.footH, HERO.footW, HERO.footH);
  }

  /** Шаги ≤ 1 px; скольжение вдоль стен; обход углов на 3 px, если идём строго по оси. */
  move(mx, my, world) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(my))));
    const sx = mx / steps, sy = my / steps;
    for (let i = 0; i < steps; i++) {
      if (sx) {
        if (!this.blocked(this.x + sx, this.y, world)) this.x += sx;
        else if (!sy) this.nudge(sx, 0, world);
      }
      if (sy) {
        if (!this.blocked(this.x, this.y + sy, world)) this.y += sy;
        else if (!sx) this.nudge(0, sy, world);
      }
    }
  }

  nudge(sx, sy, world) {
    for (let k = 1; k <= 3; k++)
      for (const s of [1, -1]) {
        const ox = sy ? s * k * 0.5 : 0, oy = sx ? s * k * 0.5 : 0;
        if (!this.blocked(this.x + sx + ox, this.y + sy + oy, world)) {
          this.x += ox * 0.6; this.y += oy * 0.6;
          return;
        }
      }
  }

  draw(ctx, camX, camY) {
    const img = this.moving ? this.walkImg : this.idleImg;
    const frames = this.moving ? HERO.walkFrames : HERO.idleFrames;
    const ms = this.moving ? HERO.walkMs : HERO.idleMs;
    const k = Math.floor(this.time / ms) % frames;
    const idx = this.dir * frames + k;
    const cols = img.width / HERO.frame;       // листы 06_walk и 08_idle имеют нестандартную раскладку
    const sx = (idx % cols) * HERO.frame, sy = Math.floor(idx / cols) * HERO.frame;
    ctx.drawImage(img, sx, sy, HERO.frame, HERO.frame,
      Math.round(this.x) - HERO.anchorX - camX, Math.round(this.y) - HERO.anchorY - camY, HERO.frame, HERO.frame);
  }
}
