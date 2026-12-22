// Интерфейс: текст PT Sans (с переносом по словам), кнопки, виртуальные органы управления,
// плашки-сообщения и экран проверки казахских букв. Всё рисуется в логических пикселях.
import { PAL } from './config.js';
import { bitmapFont } from './font.js';
import { TOUCH } from './input.js';

const FONT = '"PT Sans", sans-serif';

export function setFont(ctx, size, bold = false) {
  ctx.font = `${bold ? 700 : 400} ${size}px ${FONT}`;
  ctx.textBaseline = 'top';
}

/** Перенос по словам; текст не сжимается, а переходит на следующую строку. */
export function wrapText(ctx, str, maxW) {
  const lines = [];
  for (const para of str.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const cand = line ? line + ' ' + word : word;
      if (line && ctx.measureText(cand).width > maxW) { lines.push(line); line = word; }
      else line = cand;
    }
    lines.push(line);
  }
  return lines;
}

export function drawText(ctx, str, x, y, { size = 9, bold = false, color = PAL.cream, align = 'left', shadow = null } = {}) {
  setFont(ctx, size, bold);
  ctx.textAlign = align;
  if (shadow) { ctx.fillStyle = shadow; ctx.fillText(str, x + 0.5, y + 0.5); }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.textAlign = 'left';
}

/** Абзац с переносом. Возвращает высоту. */
export function drawParagraph(ctx, str, x, y, maxW, opts = {}) {
  const size = opts.size || 9, lh = Math.round(size * 1.3);
  setFont(ctx, size, !!opts.bold);
  const lines = wrapText(ctx, str, maxW);
  lines.forEach((ln, i) => {
    const lx = opts.align === 'center' ? x + maxW / 2 : x;
    drawText(ctx, ln, lx, y + i * lh, opts);
  });
  return lines.length * lh;
}

export function paragraphHeight(ctx, str, maxW, size = 9, bold = false) {
  setFont(ctx, size, bold);
  return wrapText(ctx, str, maxW).length * Math.round(size * 1.3);
}

/** Пиксельная плашка со срезанными углами. */
export function panel(ctx, x, y, w, h, fill = PAL.ink, border = PAL.panelLight) {
  ctx.fillStyle = border;
  ctx.fillRect(x + 1, y, w - 2, h); ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 2, y + 1, w - 4, h - 2); ctx.fillRect(x + 1, y + 2, w - 2, h - 4);
}

export function pixelCircle(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy + r * 0.6));
    ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
  }
}

export function drawIcon(ctx, rows, x, y, color) {
  ctx.fillStyle = color;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === '#') ctx.fillRect(x + i, y + j, 1, 1);
  });
}

const ICON_SOUND = [
  '...#......',
  '..##.#..#.',
  '####..#.#.',
  '####..#.#.',
  '####..#.#.',
  '####..#.#.',
  '..##.#..#.',
  '...#......',
];
const ICON_MUTE = [
  '...#......',
  '..##.#..#.',
  '####..##..',
  '####..##..',
  '####..##..',
  '####.#..#.',
  '..##......',
  '...#......',
];

export const BTN = 22;
export function topButtons(view) {
  const m = 4;
  return {
    mute: { x: view.lw - BTN - m, y: m, w: BTN, h: BTN },
    book: { x: view.lw - BTN * 2 - m * 2, y: m, w: BTN, h: BTN },
  };
}

const ICON_BOOKLET = [
  '.#######.',
  '.#.....#.',
  '.#.###.#.',
  '.#.....#.',
  '.#.###.#.',
  '.#.....#.',
  '.#.###.#.',
  '.#######.',
];
export function hit(r, x, y, pad = 2) {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export function drawButton(ctx, r, pressed = false, fill = PAL.cream) {
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(r.x + 1, r.y, r.w - 2, r.h); ctx.fillRect(r.x, r.y + 1, r.w, r.h - 2);
  ctx.fillStyle = fill;
  ctx.fillRect(r.x + 2, r.y + 1, r.w - 4, r.h - 2); ctx.fillRect(r.x + 1, r.y + 2, r.w - 2, r.h - 4);
  ctx.fillStyle = PAL.orange;
  ctx.fillRect(r.x + 2, r.y + r.h - 4, r.w - 4, 2);
  if (pressed) { ctx.fillStyle = 'rgba(42,47,74,0.25)'; ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); }
}

export function drawTopButtons(ctx, view, muted, mistakes = 0, pressedId = null) {
  const b = topButtons(view);
  drawButton(ctx, b.mute, pressedId === 'mute');
  drawIcon(ctx, muted ? ICON_MUTE : ICON_SOUND, b.mute.x + 6, b.mute.y + 7, PAL.ink);
  drawButton(ctx, b.book, pressedId === 'book');
  drawIcon(ctx, ICON_BOOKLET, b.book.x + 7, b.book.y + 6, PAL.ink);
  if (mistakes > 0) {                              // красный значок: сколько ошибок ждёт в дневнике
    const t = mistakes > 9 ? '9+' : String(mistakes);
    const w = bitmapFont.measure(t) + 4;
    const x = b.book.x + b.book.w - w + 2, y = b.book.y - 2;
    ctx.fillStyle = PAL.ink; ctx.fillRect(x - 1, y - 1, w + 2, 11);
    ctx.fillStyle = PAL.red; ctx.fillRect(x, y, w, 9);
    bitmapFont.draw(ctx, t, x + 2, y + 1, PAL.cream);
  }
}

/** Название места слева вверху (растровый шрифт). */
export function drawPlaceLabel(ctx, text) {
  const w = bitmapFont.measure(text) + 10;
  panel(ctx, 4, 4, w, 22, PAL.ink, PAL.panelLight);
  bitmapFont.draw(ctx, text, 9, 9, PAL.gold, PAL.ink);
}

export function drawTouchControls(ctx, input, enabled = true) {
  const c = input.stickCenter();
  ctx.globalAlpha = 0.55;
  pixelCircle(ctx, c.x, c.y, 22, PAL.ink);
  pixelCircle(ctx, c.x, c.y, 20, PAL.panel);
  ctx.globalAlpha = 0.9;
  const kx = c.x + (input.stick.active ? input.stick.vx * TOUCH.stickR : 0);
  const ky = c.y + (input.stick.active ? input.stick.vy * TOUCH.stickR : 0);
  pixelCircle(ctx, Math.round(kx), Math.round(ky), 10, PAL.ink);
  pixelCircle(ctx, Math.round(kx), Math.round(ky), 8, PAL.cream);
  ctx.globalAlpha = 1;
  // стрелки-подсказки на основании джойстика
  ctx.fillStyle = PAL.panelLight;
  ctx.fillRect(c.x - 1, c.y - 18, 3, 1); ctx.fillRect(c.x - 1, c.y + 18, 3, 1);
  ctx.fillRect(c.x - 18, c.y - 1, 1, 3); ctx.fillRect(c.x + 18, c.y - 1, 1, 3);

  const r = input.actRect();
  drawButton(ctx, r, input.act.down, enabled ? PAL.gold : PAL.cream);
  const label = 'Сөйлесу';
  const w = bitmapFont.measure(label);
  bitmapFont.draw(ctx, label, r.x + Math.round((r.w - w) / 2), r.y + 6 + (input.act.down ? 1 : 0), PAL.ink);
}

/** Сообщение на тёмной плашке по центру сверху. */
export function drawMessage(ctx, view, text, alpha = 1) {
  const maxW = Math.min(view.lw - 24, 200);
  setFont(ctx, 9, true);
  const lines = wrapText(ctx, text, maxW);
  const lh = 12;
  let tw = 0;
  for (const l of lines) tw = Math.max(tw, ctx.measureText(l).width);
  const w = Math.ceil(tw) + 12, h = lines.length * lh + 8;
  const x = Math.round((view.lw - w) / 2), y = view.lh - h - 66;
  ctx.globalAlpha = 0.92 * alpha;
  panel(ctx, x, y, w, h, PAL.ink, PAL.panelLight);
  ctx.globalAlpha = alpha;
  lines.forEach((l, i) => drawText(ctx, l, Math.round(view.lw / 2), y + 4 + i * lh, { size: 9, bold: true, align: 'center', color: PAL.cream }));
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------------------------
// Экран проверки казахских букв
const ALPHABET = 'А Ә Б В Г Ғ Д Е Ё Ж З И Й К Қ Л М Н Ң О Ө П Р С Т У Ұ Ү Ф Х Һ Ц Ч Ш Щ Ъ Ы І Ь Э Ю Я';
const LETTERS_PT = 'Ә ә   Ғ ғ   Қ қ   Ң ң   Ө ө   Ұ ұ   Ү ү   Һ һ   І і';
const LABELS = 'Сот · Нотариат · Банк · Кітапхана · Базар · Сөйлесу · Бедел · Ақша · Нәтижені көшіру';
const RANKS = 'Тағылымдамашы — Көмекші — Заңгер — Кеңесші — Судья';
const LONG = 'Құқық негіздері: Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І әріптері дұрыс көрсетіледі. Ұзын сөйлем жолға сыймаса, келесі жолға көшеді.';

export function drawTestScreen(ctx, view) {
  const { lw, lh } = view;
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(0, 0, lw, lh);
  panel(ctx, 3, 3, lw - 6, lh - 6, PAL.ink, PAL.panelLight);
  const cols = lw >= 300 ? 2 : 1;
  const pad = 9, gap = 10;
  const colW = Math.floor((lw - pad * 2 - gap * (cols - 1)) / cols);
  const blocks = [
    { h: () => 13, draw: (x, y) => bitmapFont.draw(ctx, 'ҚҰҚЫҚ ҚАЛАСЫ', x, y, PAL.gold, PAL.brown) },
    { h: w => paragraphHeight(ctx, 'Әріптер тексерісі: ҚР әліпбиі', w, 9, true) + 3,
      draw: (x, y, w) => drawParagraph(ctx, 'Әріптер тексерісі: ҚР әліпбиі', x, y, w, { size: 9, bold: true, color: PAL.cream }) },
    { h: w => measureBitmapWrapped(ALPHABET, w) + 4,
      draw: (x, y, w) => bitmapFont.drawWrapped(ctx, ALPHABET, x, y, w, PAL.cream, PAL.panel, 2) },
    { h: w => paragraphHeight(ctx, LETTERS_PT, w, 11, true) + 4,
      draw: (x, y, w) => drawParagraph(ctx, LETTERS_PT, x, y, w, { size: 11, bold: true, color: PAL.gold }) },
    { h: w => paragraphHeight(ctx, LABELS, w, 9, true) + 4,
      draw: (x, y, w) => drawParagraph(ctx, LABELS, x, y, w, { size: 9, bold: true, color: PAL.cream }) },
    { h: w => paragraphHeight(ctx, RANKS, w, 9, false) + 4,
      draw: (x, y, w) => drawParagraph(ctx, RANKS, x, y, w, { size: 9, color: PAL.green }) },
    { h: w => paragraphHeight(ctx, LONG, w, 9, false) + 6,
      draw: (x, y, w) => drawParagraph(ctx, LONG, x, y, w, { size: 9, color: PAL.cream }) },
    { h: () => 26,
      draw: (x, y, w) => {
        const r = { x, y, w: Math.min(w, 100), h: 20 };
        drawButton(ctx, r, false, PAL.gold);
        setFont(ctx, 9, true);
        drawText(ctx, 'Нәтижені көшіру', r.x + r.w / 2, r.y + 5, { size: 9, bold: true, color: PAL.ink, align: 'center' });
      } },
    { h: w => paragraphHeight(ctx, 'Жабу үшін экранды басыңыз.', w, 8),
      draw: (x, y, w) => drawParagraph(ctx, 'Жабу үшін экранды басыңыз.', x, y, w, { size: 8, color: PAL.panelLight }) },
  ];
  let col = 0, y = 9;
  for (const b of blocks) {
    const h = b.h(colW);
    if (y + h > lh - 9 && col < cols - 1) { col++; y = 9; }
    b.draw(pad + col * (colW + gap), y, colW);
    y += h;
  }
}

// ------------------------------------------------------------------------------------
// Значки над жителями и дверями: «!» — есть новое задание, «?» — задание начато
export function drawMarker(ctx, cx, topY, type, now) {
  const bob = Math.round(Math.sin(now / 230) * 1.5);
  const y = Math.round(topY) + bob, x = Math.round(cx);
  const col = type === 'new' ? PAL.gold : PAL.cream;
  pixelCircle(ctx, x, y, 7, PAL.ink);
  pixelCircle(ctx, x, y, 6, col);
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(x - 1, y + 7, 3, 2); ctx.fillRect(x, y + 9, 1, 1);
  ctx.fillStyle = col;
  ctx.fillRect(x, y + 7, 1, 1);
  const ch = type === 'new' ? '!' : '?';
  const w = bitmapFont.measure(ch);
  bitmapFont.draw(ctx, ch, x - (w >> 1), y - 5, PAL.ink);
}

const ICON_SCALES = [
  '....#....',
  '.#######.',
  '....#....',
  '#...#...#',
  '#...#...#',
  '###.#.###',
  '....#....',
  '..#####..',
];

/** Бедел (0–10), Ақша, звание и полоска опыта до следующего звания. g — объект Game. */
export function drawHud(ctx, g, now = 0) {
  panel(ctx, 4, 28, 84, 43, PAL.ink, PAL.panelLight);
  bitmapFont.draw(ctx, 'БЕДЕЛ', 9, 31, PAL.cream);
  const low = g.bedel <= 2 && Math.floor(now / 350) % 2 === 0;
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i < g.bedel ? (low ? PAL.red : PAL.gold) : PAL.panel;
    ctx.fillRect(43 + i * 4, 33, 3, 6);
  }
  pixelCircle(ctx, 12, 47, 3, PAL.orange);
  ctx.fillStyle = PAL.gold; ctx.fillRect(11, 45, 2, 4);
  bitmapFont.draw(ctx, 'АҚША', 19, 42, PAL.cream);
  bitmapFont.draw(ctx, String(g.aksha), 48, 42, PAL.gold);
  const r = g.rank(), nx = g.nextRank();
  setFont(ctx, 8, true);
  drawText(ctx, r.name, 9, 53, { size: 8, bold: true, color: PAL.gold });
  const frac = nx ? clampFrac((g.xp - r.xp) / (nx.xp - r.xp)) : 1;
  ctx.fillStyle = PAL.panel; ctx.fillRect(9, 65, 74, 3);
  ctx.fillStyle = PAL.green; ctx.fillRect(9, 65, Math.round(74 * frac), 3);
}
const clampFrac = v => Math.max(0, Math.min(1, v));

export const ROOF_DARK = ['#f2a65e', '#3ca370', '#4b5bab', '#57294b', '#ff9166', '#b0305c', '#bd4882', '#73392e', '#7e7e8f', '#40916c', '#890027', '#033e5e'];

/** Миникарта: 1 пиксель = 1 клетка. Рисуется один раз. */
export function buildMinimap(town, roofOf) {
  const c = document.createElement('canvas');
  c.width = town.w; c.height = town.h;
  const g = c.getContext('2d');
  const colors = ['#6fbf4e', '#f2a65e', '#4da6ff'];
  for (let y = 0; y < town.h; y++)
    for (let x = 0; x < town.w; x++) { g.fillStyle = colors[town.kind[y * town.w + x]]; g.fillRect(x, y, 1, 1); }
  for (const b of Object.values(town.buildings)) {
    const d = b.def;
    g.fillStyle = ROOF_DARK[roofOf[d.wall]];
    g.fillRect(d.x, d.y - d.roofRows - d.wallRows, d.tw, d.roofRows + d.wallRows);
    g.fillStyle = PAL.cream;
    g.fillRect(Math.floor(b.cx / 16) - 1, d.y - 1, 2, 1);
  }
  g.fillStyle = '#2f7fc4';
  for (const s of town.stallShadows) g.fillRect(Math.round(s.fx / 16) - 2, Math.round(s.fy / 16) - 3, 5, 3);
  return c;
}

export function minimapRect(view, mm) {
  return { x: view.lw - mm.width - 8, y: 30, w: mm.width + 4, h: mm.height + 4 };
}

export function drawMinimap(ctx, view, mm, px, py, goal, now) {
  const r = minimapRect(view, mm);
  panel(ctx, r.x, r.y, r.w, r.h, PAL.ink, PAL.panelLight);
  ctx.drawImage(mm, r.x + 2, r.y + 2);
  if (goal) {
    const gx = r.x + 2 + Math.round(goal.x / 16), gy = r.y + 2 + Math.round(goal.y / 16);
    const k = Math.floor(now / 350) % 2;
    ctx.fillStyle = PAL.ink; ctx.fillRect(gx - 3 - k, gy - 3 - k, 7 + 2 * k, 7 + 2 * k);
    ctx.fillStyle = PAL.gold; ctx.fillRect(gx - 2 - k, gy - 2 - k, 5 + 2 * k, 5 + 2 * k);
    ctx.fillStyle = PAL.ink; ctx.fillRect(gx - 1 - k, gy - 1 - k, 3 + 2 * k, 3 + 2 * k);
    ctx.fillStyle = PAL.gold; ctx.fillRect(gx, gy, 1, 1);
  }
  if (Math.floor(now / 300) % 2 === 0) {
    const x = r.x + 2 + Math.round(px / 16), y = r.y + 2 + Math.round(py / 16);
    ctx.fillStyle = PAL.ink; ctx.fillRect(x - 2, y - 2, 5, 5);
    ctx.fillStyle = '#ff5a5a'; ctx.fillRect(x - 1, y - 1, 3, 3);
  }
}

/** Стрелка к цели у края экрана, если цель за кадром. */
export function drawGoalArrow(ctx, view, gx, gy) {
  const sx = gx - view.camX, sy = gy - view.camY;
  const m = 12;
  if (sx > m && sx < view.lw - m && sy > m + 20 && sy < view.lh - m - 30) return;
  const cx = view.lw / 2, cy = view.lh / 2;
  let dx = sx - cx, dy = sy - cy;
  const k = Math.min((view.lw / 2 - m) / Math.max(1, Math.abs(dx)), (view.lh / 2 - m - 14) / Math.max(1, Math.abs(dy)));
  let ax = Math.round(cx + dx * k), ay = Math.round(cy + dy * k);
  // не заезжаем под HUD (слева сверху) и под миникарту с кнопками (справа сверху)
  if (ax < 100 && ay < 80) ay = 80;
  if (ax > view.lw - 80 && ay < 90) ay = 90;
  const a = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(a);
  ctx.fillStyle = PAL.ink;
  ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -7); ctx.lineTo(-2, 0); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PAL.gold;
  ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-3, -5); ctx.lineTo(-1, 0); ctx.lineTo(-3, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** Диалоговое окно с печатающимся текстом. Возвращает true, когда текст показан целиком. */
export function drawDialog(ctx, view, dlg, now, voice = null) {
  const w = view.lw - 12, pad = 7, size = 10, lh = 13;
  setFont(ctx, size, false);
  const lines = wrapText(ctx, dlg.text, w - pad * 2);
  const h = lines.length * lh + pad * 2 + 4;
  const x = 6, y = view.lh - h - 8;
  const shown = Math.floor((now - dlg.t0) / (dlg.rate || 26));
  const total = dlg.text.length;
  panel(ctx, x, y, w, h, PAL.ink, PAL.orange);
  // табличка с именем
  const nameW = Math.min(w - 8, Math.max(60, Math.ceil(ctx.measureText(dlg.name).width) + 16));
  panel(ctx, x + 6, y - 14, nameW, 18, PAL.gold, PAL.ink);
  drawText(ctx, dlg.name, x + 12, y - 11, { size: 10, bold: true, color: PAL.ink });
  if (dlg.role) drawText(ctx, dlg.role, x + 12, y + 7, { size: 8, color: PAL.orange });
  // кнопка чтения вслух (есть, только если на устройстве найден казахский голос)
  dlg._vbtn = null;
  if (voice) {
    const r = { x: x + w - 26, y: y - 17, w: 22, h: 16 };
    drawButton(ctx, r, false, voice.on ? PAL.gold : PAL.cream);
    drawIcon(ctx, voice.on ? ICON_SOUND : ICON_MUTE, r.x + 6, r.y + 4, PAL.ink);
    dlg._vbtn = r;
  }
  const top = dlg.role ? y + 17 : y + pad;
  let n = shown;
  setFont(ctx, size, false);
  lines.forEach((ln, i) => {
    const part = ln.slice(0, Math.max(0, Math.min(ln.length, n)));
    n -= ln.length + 1;
    if (part) drawText(ctx, part, x + pad, top + i * lh, { size, color: PAL.cream });
  });
  const done = shown >= total;
  if (done && Math.floor(now / 350) % 2 === 0) {
    ctx.fillStyle = PAL.gold;
    ctx.fillRect(x + w - 14, y + h - 10, 7, 1); ctx.fillRect(x + w - 13, y + h - 9, 5, 1);
    ctx.fillRect(x + w - 12, y + h - 8, 3, 1); ctx.fillRect(x + w - 11, y + h - 7, 1, 1);
  }
  return done;
}

export function dialogRect(view, ctx, text) {
  const w = view.lw - 12, pad = 7, lh = 13;
  setFont(ctx, 10, false);
  const lines = wrapText(ctx, text, w - pad * 2);
  const h = lines.length * lh + pad * 2 + 4;
  return { x: 6, y: view.lh - h - 8 - 14, w, h: h + 14 };
}

// ------------------------------------------------------------------------------------
// Стартовый экран (главное меню) в духе тёмных «титульных» экранов: вечерняя площадь, здание суда,
// герой перед дверью, светлячки, виньетка; слева (на телефоне — сверху) крупный логотип, ниже меню текстом.
export const AUTHOR = 'Молдабек Амир, Құқық кураторы';
export const CREDIT = 'Графика: SmallBurg village pack, almostapixel (itch.io)';
const SUBTITLE = 'Құқық негіздері бойынша ойын';
const LOGO = ['ҚҰҚЫҚ', 'ҚАЛАСЫ'];
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isLand = view => view.lw >= view.lh * 1.15;

/** Куда на экране нужно поставить дверь здания суда (камера главного цикла двигает карту так, чтобы она там оказалась). */
export function startFocus(view) {
  if (isLand(view)) return { fx: Math.min(Math.round(view.lw * 0.7), view.lw - 104), fy: Math.round(view.lh * 0.72) };
  return { fx: Math.round(view.lw / 2), fy: Math.round(view.lh * 0.58) };
}

export function startLayout(ctx, view, hasSave = false) {
  const { lw, lh } = view;
  const land = isLand(view);
  const labels = hasSave ? ['ЖАЛҒАСТЫРУ', 'ЖАҢА ОЙЫН'] : ['БАСТАУ'];
  const rowH = Math.max(18, Math.ceil(46 * view.dpr / view.S));          // ≥ 44 px на экране
  const margin = lw < 260 ? 8 : Math.round(clampN(lw * 0.05, 10, 26));
  const vm = land ? Math.round(clampN(lh * 0.05, 6, 14)) : margin;           // верхний и нижний отступ
  const colW = land ? Math.round(lw * 0.46) : lw - margin * 2;
  const L = { land, labels, items: [], focus: startFocus(view), margin, colW };
  // нижний блок: автор и источник графики
  const authH = paragraphHeight(ctx, AUTHOR, colW, 8, true);
  const credH = paragraphHeight(ctx, CREDIT, land ? colW : lw - 12, 7, false);
  const bottomH = 9 + authH + 2 + credH;
  const subH = paragraphHeight(ctx, SUBTITLE, colW, 8, false);
  const menuH = labels.length * rowH + (labels.length - 1) * 2;
  // кегль логотипа: как можно крупнее, но чтобы всё поместилось
  const widest = Math.max(...LOGO.map(s => bitmapFont.measure(s)));
  let s = clampN(Math.floor((colW - 4) / widest), 2, 7);
  const logoH = k => LOGO.length * (bitmapFont.cellH * k + 2);
  const gaps = land ? 6 + 10 + 8 : 6;
  if (land) while (s > 2 && vm + logoH(s) + gaps + subH + menuH + bottomH + vm > lh) s--;
  else while (s > 2 && (logoH(s) > lh * 0.3 || margin + logoH(s) + 6 + subH > lh * 0.36)) s--;
  L.logo = { s, w: widest * s, h: logoH(s), x: land ? margin : Math.round((lw - widest * s) / 2), y: vm };
  L.subY = L.logo.y + L.logo.h + 9;
  const textW = lab => bitmapFont.measureScaled(lab, 2);
  if (land) {
    // всё слева сверху вниз; автор прижат к низу
    let y = L.subY + subH + 10;
    labels.forEach((lab, i) => { L.items.push({ lab, rect: { x: margin - 4, y, w: textW(lab) + 30, h: rowH } }); y += rowH + 2; });
    L.authY = lh - vm - bottomH + 2;
  } else {
    // меню и подпись — внизу, середина экрана свободна под сцену
    L.authY = lh - 6 - bottomH;
    let y = L.authY - 8 - menuH;
    const bw = Math.min(colW, 190);
    labels.forEach((lab, i) => { L.items.push({ lab, rect: { x: Math.round((lw - bw) / 2), y, w: bw, h: rowH } }); y += rowH + 2; });
  }
  L.credY = L.authY + 9 + authH + 2;
  L.btn = L.items[0].rect;
  L.btn2 = hasSave ? L.items[1].rect : null;
  return L;
}

function disc(ctx, cx, cy, rx, ry) {          // «пиксельный» эллипс строками по 2 px
  for (let dy = -ry; dy < ry; dy += 2) {
    const w = Math.round(rx * Math.sqrt(1 - Math.pow((dy + 1) / ry, 2)));
    ctx.fillRect(Math.round(cx - w), Math.round(cy + dy), w * 2, 2);
  }
}
const frac = v => v - Math.floor(v);

/** Вечерний свет: холодный оттенок, тёплый свет у двери суда, светлячки, ступенчатая виньетка. */
function drawNight(ctx, view, now, L, door) {
  const { lw, lh } = view;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#8190d2'; ctx.fillRect(0, 0, lw, lh);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(14,18,60,0.30)'; ctx.fillRect(0, 0, lw, lh);
  if (door) {
    ctx.globalCompositeOperation = 'lighter';
    const fl = 0.82 + 0.18 * Math.sin(now / 420) + 0.05 * Math.sin(now / 97);
    ctx.fillStyle = `rgba(255,168,76,${0.07 * fl})`;
    for (let k = 0; k < 7; k++) disc(ctx, door.x, door.y + 6, 12 + k * 10, 9 + k * 7);
    ctx.fillStyle = `rgba(255,190,110,${0.1 * fl})`;                // луч света из двери на дорожку
    for (let k = 0; k < 7; k++) ctx.fillRect(door.x - 9 - k * 2, door.y + 12 + k * 6, 18 + k * 4, 6);
    ctx.fillStyle = `rgba(255,224,150,${0.2 * fl})`;
    ctx.fillRect(door.x - 9, door.y - 4, 18, 22);                // сам проём двери
  }
  // светлячки: жёлто-зелёные огоньки с мягким ореолом
  ctx.globalCompositeOperation = 'lighter';
  const n = lw * lh > 90000 ? 30 : 20, core = view.S <= 2 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const r1 = frac(Math.sin(i * 12.9898) * 43758.5453), r2 = frac(Math.sin(i * 78.233) * 43758.5453), r3 = frac(Math.sin(i * 37.719) * 43758.5453);
    const x = Math.round(r1 * lw + Math.sin(now * 0.00055 * (0.6 + r2) + i * 2.1) * 12);
    const y = Math.round(lh * (0.2 + 0.76 * r2) + Math.cos(now * 0.00047 * (0.5 + r3) + i) * 9);
    const a = clampN(Math.sin(now * 0.0016 * (0.7 + r3) + i * 1.7) * 1.4, 0, 1);
    if (a <= 0.02) continue;
    ctx.fillStyle = `rgba(170,255,90,${0.1 * a})`;
    ctx.fillRect(x - 3, y - 2, 6 + core, 4 + core);
    ctx.fillRect(x - 2, y - 3, 4 + core, 6 + core);
    ctx.fillStyle = `rgba(200,255,120,${0.3 * a})`;
    ctx.fillRect(x - 1, y - 1, 2 + core, 2 + core);
    ctx.fillStyle = `rgba(255,255,190,${a})`;
    ctx.fillRect(x, y, core, core);
  }
  ctx.restore();
  // затемнение под текст (слева или сверху и снизу) и виньетка ступенями
  ctx.fillStyle = 'rgba(8,10,30,0.09)';
  if (L.land) { for (let k = 0; k < 7; k++) ctx.fillRect(0, 0, Math.round(lw * 0.56 * (1 - k / 7)), lh); }
  else {
    for (let k = 0; k < 6; k++) { const h = Math.round(lh * 0.3 * (1 - k / 6)); ctx.fillRect(0, 0, lw, h); }
    for (let k = 0; k < 6; k++) { const h = Math.round(lh * 0.36 * (1 - k / 6)); ctx.fillRect(0, lh - h, lw, h); }
  }
  ctx.fillStyle = 'rgba(8,10,28,0.12)';
  const st = Math.max(3, Math.round(Math.min(lw, lh) * 0.045));
  for (let k = 1; k <= 6; k++) {
    const ins = k * st;
    ctx.beginPath(); ctx.rect(0, 0, lw, lh); ctx.rect(ins, ins, Math.max(0, lw - 2 * ins), Math.max(0, lh - 2 * ins)); ctx.fill('evenodd');
  }
}

/** opts: { hasSave, sel (0 — основной пункт, 1 — «Жаңа ойын»), door: {x, y} — дверь суда на экране } */
export function drawStart(ctx, view, now, opts = {}) {
  const { hasSave = false, sel = 0, door = null } = opts;
  const L = startLayout(ctx, view, hasSave);
  drawNight(ctx, view, now, L, door);
  // логотип: крупные белые буквы с тёмной «тенью»
  let y = L.logo.y;
  for (const line of LOGO) {
    const w = bitmapFont.measureScaled(line, L.logo.s);
    const x = L.land ? L.logo.x : Math.round((view.lw - w) / 2);
    bitmapFont.drawScaled(ctx, line, x, y, '#fff6e2', '#141836', L.logo.s);
    y += bitmapFont.cellH * L.logo.s + 2;
  }
  const al = L.land ? 'left' : 'center';
  const cx = L.land ? L.margin : view.lw / 2;
  drawText(ctx, SUBTITLE, cx, L.subY, { size: 8, color: '#d3d8f7', align: al, shadow: PAL.ink });
  // пункты меню — просто текст; выбранный горит золотом и помечен стрелкой
  L.items.forEach((it, i) => {
    const on = i === sel, r = it.rect;
    const tw = bitmapFont.measureScaled(it.lab, 2);
    const tx = L.land ? r.x + 4 + 14 : Math.round((view.lw - tw) / 2);
    const ty = r.y + Math.round((r.h - 14) / 2);
    bitmapFont.drawScaled(ctx, it.lab, tx, ty, on ? PAL.gold : '#c9cff5', '#141836', 2);
    if (on) {                                                  // пиксельная стрелка ►
      const ax = tx - 11 + (Math.floor(now / 380) % 2), ay = ty + 2;
      for (const [dx, col] of [[1, '#141836'], [0, PAL.gold]]) {
        ctx.fillStyle = col;
        for (let k = 0; k < 9; k++) ctx.fillRect(ax + dx, ay + k + dx, k <= 4 ? k + 1 : 9 - k, 1);
      }
    }
  });
  drawText(ctx, 'Ойынның авторы', cx, L.authY, { size: 7, color: PAL.orange, align: al, shadow: PAL.ink });
  drawParagraph(ctx, AUTHOR, L.land ? L.margin : 6, L.authY + 9, L.land ? L.colW : view.lw - 12, { size: 8, bold: true, color: PAL.cream, align: al === 'center' ? 'center' : 'left' });
  drawParagraph(ctx, CREDIT, L.land ? L.margin : 6, L.credY, L.land ? L.colW : view.lw - 12, { size: 7, color: '#9aa2d8', align: al === 'center' ? 'center' : 'left' });
}
function measureBitmapWrapped(text, maxW) {
  const words = text.split(' ');
  let line = '', n = 0;
  for (const w of words) {
    const cand = line ? line + ' ' + w : w;
    if (bitmapFont.measure(cand) > maxW && line) { n++; line = w; } else line = cand;
  }
  if (line) n++;
  return n * (bitmapFont.cellH + 2);
}
