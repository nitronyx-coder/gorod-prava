// Управление: клавиатура (WASD / стрелки, E / Пробел), виртуальный джойстик слева,
// кнопка действия справа, тап по карте — идти в точку. Всё считается в логических пикселях.
const KEYS = {
  KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
};

export const TOUCH = {
  stickMargin: 34,    // центр джойстика от левого и нижнего края
  stickR: 18,         // ход ручки
  stickZone: 36,      // зона захвата (≥ 44 px на экране при масштабе ×2)
  actW: 58, actH: 26, // кнопка действия (≥ 44 px на экране)
  actMarginX: 8, actMarginY: 12,
};

export class Input {
  constructor(canvas, view, { forceTouch = false } = {}) {
    this.canvas = canvas;
    this.view = view;                       // { S, offX, offY, dpr, lw, lh, camX, camY }
    this.keys = { u: false, d: false, l: false, r: false };
    this.touchMode = forceTouch || (window.matchMedia && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
    this.stick = { active: false, id: null, vx: 0, vy: 0 };
    this.act = { down: false, id: null };
    this.actionQueued = false;
    this.keyQueue = [];                     // коды нажатых клавиш (для окна задания: цифры, Escape)
    this.tap = null;                        // { x, y, t } — мировая точка последнего тапа
    this.onToggleTest = null;
    this.bind();
  }

  bind() {
    const c = this.canvas;
    // пока игрок печатает имя в поле ввода, клавиши игре не нужны (иначе буквы W, A, S, D, E, L не набрать)
    const typing = e => e.target && e.target.tagName === 'INPUT';
    window.addEventListener('keydown', e => {
      if (typing(e)) return;
      if (!e.repeat && this.keyQueue.length < 8) this.keyQueue.push(e.code);
      if (KEYS[e.code]) { this.keys[KEYS[e.code]] = true; this.tap = null; e.preventDefault(); }
      else if ((e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') && !e.repeat) { this.actionQueued = true; e.preventDefault(); }
      else if (e.code === 'KeyL' && !e.repeat && this.onToggleTest) this.onToggleTest();
    });
    window.addEventListener('keyup', e => { if (typing(e)) return; if (KEYS[e.code]) this.keys[KEYS[e.code]] = false; });
    window.addEventListener('blur', () => { this.keys = { u: false, d: false, l: false, r: false }; this.stick.active = false; this.act.down = false; });

    c.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') this.touchMode = true;
      const p = this.toLogical(e);
      if (this.touchMode && this.hitAct(p)) { this.act.down = true; this.act.id = e.pointerId; this.actionQueued = true; c.setPointerCapture(e.pointerId); e.preventDefault(); return; }
      if (this.touchMode && this.stick.id === null && this.hitStick(p)) {
        this.stick.id = e.pointerId; this.stick.active = true; this.moveStick(p); c.setPointerCapture(e.pointerId); e.preventDefault(); return;
      }
      this.tap = { x: p.x + this.view.camX, y: p.y + this.view.camY, sx: p.x, sy: p.y, t: performance.now() };
      if (this.onAnyPress) this.onAnyPress();
      e.preventDefault();
    });
    c.addEventListener('pointermove', e => { if (e.pointerId === this.stick.id) this.moveStick(this.toLogical(e)); });
    const up = e => {
      if (e.pointerId === this.stick.id) { this.stick.id = null; this.stick.active = false; this.stick.vx = this.stick.vy = 0; }
      if (e.pointerId === this.act.id) { this.act.id = null; this.act.down = false; }
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);

    // страницу нельзя масштабировать и прокручивать
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'dblclick']) c.addEventListener(ev, e => e.preventDefault());
    window.addEventListener('wheel', e => e.preventDefault(), { passive: false });
    window.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  }

  toLogical(e) {
    const v = this.view;
    const rect = this.canvas.getBoundingClientRect();
    const dx = (e.clientX - rect.left) * (this.canvas.width / rect.width);
    const dy = (e.clientY - rect.top) * (this.canvas.height / rect.height);
    return { x: (dx - v.offX) / v.S, y: (dy - v.offY) / v.S };
  }

  stickCenter() { return { x: TOUCH.stickMargin, y: this.view.lh - TOUCH.stickMargin }; }
  actRect() {
    const v = this.view;
    return { x: v.lw - TOUCH.actW - TOUCH.actMarginX, y: v.lh - TOUCH.actH - TOUCH.actMarginY, w: TOUCH.actW, h: TOUCH.actH };
  }
  hitStick(p) { const c = this.stickCenter(); return Math.hypot(p.x - c.x, p.y - c.y) <= TOUCH.stickZone; }
  hitAct(p) {
    const r = this.actRect(), pad = 4;
    return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
  }

  moveStick(p) {
    const c = this.stickCenter();
    let dx = p.x - c.x, dy = p.y - c.y;
    const d = Math.hypot(dx, dy);
    if (d > TOUCH.stickR) { dx = dx / d * TOUCH.stickR; dy = dy / d * TOUCH.stickR; }
    this.stick.vx = dx / TOUCH.stickR; this.stick.vy = dy / TOUCH.stickR;
  }

  /** Вектор движения от клавиатуры или джойстика (длина ≤ 1). */
  vector() {
    let x = (this.keys.r ? 1 : 0) - (this.keys.l ? 1 : 0);
    let y = (this.keys.d ? 1 : 0) - (this.keys.u ? 1 : 0);
    if (x || y) { const m = Math.hypot(x, y); return { x: x / m, y: y / m }; }
    if (this.stick.active) {
      const m = Math.hypot(this.stick.vx, this.stick.vy);
      if (m < 0.2) return { x: 0, y: 0 };
      return { x: this.stick.vx, y: this.stick.vy };
    }
    return { x: 0, y: 0 };
  }

  consumeAction() { const a = this.actionQueued; this.actionQueued = false; return a; }
  consumeKeys() { const k = this.keyQueue; this.keyQueue = []; return k; }
  consumeTap() { const t = this.tap; this.tap = null; return t; }
}
