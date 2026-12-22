// Экраны поверх игры: выбор героя, подтверждение «Жаңа ойын», дневник ошибок и итоговый экран.
// Каждая функция draw* возвращает раскладку с прямоугольниками кнопок — по ним main.js разбирает нажатия.
import { PAL, HERO } from './config.js';
import { bitmapFont } from './font.js';
import { panel, drawText, setFont, wrapText, drawButton, drawIcon, hit, pixelCircle } from './ui.js';

export const HERO_CHOICES = ['01', '02', '03', '04', '05', '06'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const touchMin = view => clamp(Math.ceil(44 * view.dpr / view.S), 16, 30);

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

const ICON_TICK = ['......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'];
const ICON_CROSS = ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'];
const ICON_BOOK = ['.######.', '#.#..#.#', '#.#..#.#', '#.#..#.#', '#.####.#', '.######.'];
const ICON_LEFT = ['...#', '..##', '.###', '####', '.###', '..##', '...#'];
const ICON_RIGHT = ['#...', '##..', '###.', '####', '###.', '##..', '#...'];

function frame(ctx, view, title) {
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(0, 0, view.lw, view.lh);
  panel(ctx, 2, 2, view.lw - 4, view.lh - 4, PAL.ink, PAL.panelLight);
  const close = { x: view.lw - 6 - 24, y: 7, w: 22, h: 22 };
  setFont(ctx, 9, true);
  drawText(ctx, fitText(ctx, title, close.x - 18), 9, 13, { size: 9, bold: true, color: PAL.gold });
  drawButton(ctx, close, false, PAL.cream);
  drawIcon(ctx, ICON_CROSS, close.x + 8, close.y + 7, PAL.ink);
  ctx.fillStyle = PAL.panelLight;
  ctx.fillRect(9, 31, view.lw - 18, 1);
  return close;
}

// ------------------------------------------------------------------------------------
// Выбор героя
export function heroLayout(view) {
  const { lw, lh } = view;
  const wide = lw >= 380;
  const cardW = 58, cardH = 76, gap = 6;
  const cols = wide ? 6 : 3, rows = wide ? 1 : 2;
  const gridW = cols * cardW + (cols - 1) * gap, gridH = rows * cardH + (rows - 1) * gap;
  const total = 26 + gridH + 10 + 12 + 24 + 10 + 26;
  let y = Math.max(6, Math.floor((lh - total) / 2));
  const L = { cards: [], titleY: y };
  y += 26; L.gridY = y;
  for (let i = 0; i < 6; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    L.cards.push({ x: Math.round((lw - gridW) / 2) + c * (cardW + gap), y: y + r * (cardH + gap), w: cardW, h: cardH });
  }
  y += gridH + 10; L.labelY = y;
  y += 12; L.nameBox = { x: Math.round(lw / 2 - 72), y, w: 144, h: 24 };
  y += 24 + 10; L.btn = { x: Math.round(lw / 2 - 48), y, w: 96, h: 26 };
  return L;
}

export function drawHero(ctx, view, sel, premades, now) {
  const L = heroLayout(view);
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(0, 0, view.lw, view.lh);
  panel(ctx, 2, 2, view.lw - 4, view.lh - 4, PAL.ink, PAL.panelLight);
  drawText(ctx, 'Кейіпкеріңді таңда', view.lw / 2, L.titleY + 2, { size: 12, bold: true, color: PAL.gold, align: 'center' });
  HERO_CHOICES.forEach((id, i) => {
    const r = L.cards[i], on = i === sel;
    panel(ctx, r.x, r.y, r.w, r.h, on ? '#4a4f7a' : PAL.panel, on ? PAL.gold : PAL.panelLight);
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x + 2, r.y + 2, r.w - 4, r.h - 4); ctx.clip();
    const sheets = premades[id];
    const walk = on;                                    // выбранный герой шагает на месте
    const img = walk ? sheets.walk : sheets.idle;
    const frames = walk ? HERO.walkFrames : HERO.idleFrames;
    const k = walk ? Math.floor(now / HERO.walkMs) % frames : Math.floor(now / HERO.idleMs) % frames;
    const idx = HERO.DIR_DOWN * frames + k;
    const cols = img.width / HERO.frame;
    // герой крупнее в 2 раза (целое число — пиксели остаются квадратными)
    ctx.drawImage(img, (idx % cols) * HERO.frame, Math.floor(idx / cols) * HERO.frame, HERO.frame, HERO.frame,
      r.x + Math.round(r.w / 2) - HERO.anchorX * 2, r.y + r.h - 10 - HERO.anchorY * 2, HERO.frame * 2, HERO.frame * 2);
    ctx.restore();
  });
  drawText(ctx, 'Атың:', view.lw / 2, L.labelY, { size: 10, bold: true, color: PAL.cream, align: 'center' });
  panel(ctx, L.nameBox.x, L.nameBox.y, L.nameBox.w, L.nameBox.h, PAL.cream, PAL.orange);   // под HTML-полем ввода
  drawButton(ctx, L.btn, false, PAL.gold);
  drawText(ctx, 'Бастау', L.btn.x + L.btn.w / 2, L.btn.y + 6, { size: 12, bold: true, color: PAL.ink, align: 'center' });
  return L;
}

// ------------------------------------------------------------------------------------
// Подтверждение «Жаңа ойын»
export function confirmLayout(ctx, view) {
  const { lw, lh } = view;
  const w = Math.min(lw - 16, 220), pad = 8;
  setFont(ctx, 10, false);
  const lines = wrapText(ctx, 'Жаңа ойын бастасаңыз, барлық прогресс өшеді. Жалғастырасыз ба?', w - pad * 2);
  const th = lines.length * 13;
  const bh = Math.max(touchMin(view), 22);
  const h = pad + th + 8 + bh + pad;
  const box = { x: Math.round((lw - w) / 2), y: Math.round((lh - h) / 2), w, h };
  const bw = Math.floor((w - pad * 2 - 6) / 2);
  return {
    box, lines, pad,
    yes: { x: box.x + pad, y: box.y + h - pad - bh, w: bw, h: bh },
    no: { x: box.x + pad + bw + 6, y: box.y + h - pad - bh, w: bw, h: bh },
  };
}

export function drawConfirm(ctx, view) {
  const L = confirmLayout(ctx, view);
  ctx.fillStyle = 'rgba(42,47,74,0.78)';
  ctx.fillRect(0, 0, view.lw, view.lh);
  panel(ctx, L.box.x, L.box.y, L.box.w, L.box.h, PAL.ink, PAL.orange);
  L.lines.forEach((ln, i) => drawText(ctx, ln, L.box.x + L.pad, L.box.y + L.pad + i * 13, { size: 10, color: PAL.cream }));
  drawButton(ctx, L.yes, false, PAL.cream);
  drawText(ctx, 'Иә, бастау', L.yes.x + L.yes.w / 2, L.yes.y + Math.round((L.yes.h - 12) / 2) - 1, { size: 10, bold: true, color: PAL.ink, align: 'center' });
  drawButton(ctx, L.no, false, PAL.gold);
  drawText(ctx, 'Жоқ', L.no.x + L.no.w / 2, L.no.y + Math.round((L.no.h - 12) / 2) - 1, { size: 10, bold: true, color: PAL.ink, align: 'center' });
  return L;
}

// ------------------------------------------------------------------------------------
// Дневник: прогресс и «Қателер дәптері»
function drawSummary(ctx, G, x, y, w, now) {
  const r = G.rank(), nx = G.nextRank();
  drawText(ctx, r.name, x, y, { size: 11, bold: true, color: PAL.gold });
  setFont(ctx, 9, false);
  const xpText = nx ? `${G.xp} / ${nx.xp} XP` : `${G.xp} XP`;
  drawText(ctx, xpText, x + w, y + 2, { size: 8, color: PAL.cream, align: 'right' });
  y += 15;
  const frac = nx ? clamp((G.xp - r.xp) / (nx.xp - r.xp), 0, 1) : 1;
  ctx.fillStyle = PAL.panel; ctx.fillRect(x, y, w, 4);
  ctx.fillStyle = PAL.green; ctx.fillRect(x, y, Math.round(w * frac), 4);
  y += 10;
  bitmapFont.draw(ctx, 'БЕДЕЛ', x, y, PAL.cream);
  for (let i = 0; i < 10; i++) { ctx.fillStyle = i < G.bedel ? PAL.gold : PAL.panel; ctx.fillRect(x + 36 + i * 5, y + 1, 4, 7); }
  y += 12;
  pixelCircle(ctx, x + 3, y + 4, 3, PAL.orange);
  bitmapFont.draw(ctx, 'АҚША', x + 10, y, PAL.cream);
  bitmapFont.draw(ctx, String(G.aksha), x + 40, y, PAL.gold);
  y += 14;
  drawText(ctx, 'Тақырыптар', x, y, { size: 8, bold: true, color: PAL.orange });
  y += 11;
  const n = G.blocks.length, gap = 2, sq = clamp(Math.floor((w - gap * (n - 1)) / n), 4, 10);
  for (let i = 0; i < n; i++) {
    const st = G.status(i);
    ctx.fillStyle = st === 'done' ? PAL.green : st === 'locked' ? PAL.panel : (st === 'review' ? PAL.red : PAL.gold);
    ctx.fillRect(x + i * (sq + gap), y, sq, sq);
  }
  y += sq + 6;
  const t = G.totals();
  drawText(ctx, `Дұрыс жауап: ${t.ok + t.fixed}/${t.total}`, x, y, { size: 9, color: PAL.cream });
  return y + 12;
}

export function journalState() { return { page: 0, detail: null }; }

export function drawJournal(ctx, view, G, js, now) {
  const L = { items: [], close: null, prev: null, next: null, retry: null, back: null };
  const wide = view.lw >= 380;
  const touch = touchMin(view);
  L.close = frame(ctx, view, js.detail ? 'Қате талдауы' : 'Қателер дәптері');
  const x0 = 9, W = view.lw - 18;

  if (js.detail) {
    const q = G.qs.get(js.detail);
    const bh = Math.max(touch, 22);
    const btnY = view.lh - 8 - bh;
    let used = null, pick = 10;
    for (const fs of [10, 9, 8, 7]) {
      const lh = Math.round(fs * 1.3);
      let y = 36;
      setFont(ctx, fs, true);
      y += wrapText(ctx, q.q, W).length * lh + 6;
      y += lh + 2;
      setFont(ctx, fs, false);
      const ans = answerLines(ctx, q, W - 10);
      y += ans.length * lh + 6;
      y += wrapText(ctx, 'Түсіндірме: ' + q.why, W).length * lh + 4;
      y += lh;
      if (y <= btnY - 4 || fs === 7) { used = { fs, lh }; pick = fs; break; }
    }
    const { fs, lh } = used;
    let y = 36;
    setFont(ctx, fs, true);
    for (const ln of wrapText(ctx, q.q, W)) { drawText(ctx, ln, x0, y, { size: fs, bold: true, color: PAL.cream }); y += lh; }
    y += 6;
    drawText(ctx, 'Дұрыс жауап:', x0, y, { size: fs, bold: true, color: PAL.orange }); y += lh + 2;
    setFont(ctx, fs, false);
    for (const ln of answerLines(ctx, q, W - 10)) {
      if (ln.head) drawIcon(ctx, ICON_TICK, x0, y + 2, PAL.green);
      drawText(ctx, ln.text, x0 + 10, y, { size: fs, color: PAL.cream });
      y += lh;
    }
    y += 6;
    setFont(ctx, fs, false);
    for (const ln of wrapText(ctx, 'Түсіндірме: ' + q.why, W)) { drawText(ctx, ln, x0, y, { size: fs, color: PAL.cream }); y += lh; }
    y += 4;
    drawIcon(ctx, ICON_BOOK, x0, y + 1, PAL.orange);
    drawText(ctx, q.ref, x0 + 12, y, { size: fs, color: PAL.orange });
    const bw = Math.min(Math.floor((W - 6) / 2), 120);
    L.back = { x: x0, y: btnY, w: bw, h: bh };
    L.retry = { x: x0 + W - bw, y: btnY, w: bw, h: bh };
    drawButton(ctx, L.back, false, PAL.cream);
    drawText(ctx, 'Артқа', L.back.x + bw / 2, L.back.y + Math.round((bh - 12) / 2) - 1, { size: 11, bold: true, color: PAL.ink, align: 'center' });
    drawButton(ctx, L.retry, false, PAL.gold);
    drawText(ctx, 'Қайталау', L.retry.x + bw / 2, L.retry.y + Math.round((bh - 12) / 2) - 1, { size: 11, bold: true, color: PAL.ink, align: 'center' });
    return L;
  }

  // сводка + список
  let listX = x0, listW = W, listY = 38;
  if (wide) {
    const sw = 170;
    drawSummary(ctx, G, x0, 38, sw, now);
    listX = x0 + sw + 12; listW = W - sw - 12;
    ctx.fillStyle = PAL.panelLight; ctx.fillRect(listX - 6, 36, 1, view.lh - 48);
  } else {
    listY = drawSummary(ctx, G, x0, 38, W, now) + 2;
    ctx.fillStyle = PAL.panelLight; ctx.fillRect(x0, listY - 3, W, 1);
  }
  const list = G.mistakes();
  drawText(ctx, `Қателер: ${list.length}`, listX, listY, { size: 10, bold: true, color: PAL.orange });
  listY += 15;
  const navH = Math.max(touch, 22);
  const itemH = Math.max(touch, 30), gap = 3;
  const area = view.lh - 8 - listY - (list.length ? navH + 4 : 0);
  const per = Math.max(1, Math.floor(area / (itemH + gap)));
  const pages = Math.max(1, Math.ceil(list.length / per));
  js.page = clamp(js.page, 0, pages - 1);
  if (!list.length) {
    const msg = Object.keys(G.ans).length ? 'Қате жоқ — тамаша жұмыс!' : 'Әзірге қате жоқ.';
    drawText(ctx, msg, listX, listY + 4, { size: 10, color: PAL.green });
    return L;
  }
  list.slice(js.page * per, js.page * per + per).forEach((q, i) => {
    const r = { x: listX, y: listY + i * (itemH + gap), w: listW, h: itemH };
    panel(ctx, r.x, r.y, r.w, r.h, PAL.panel, PAL.panelLight);
    setFont(ctx, 8, true);
    drawText(ctx, fitText(ctx, q.topic, r.w - 22), r.x + 6, r.y + 4, { size: 8, bold: true, color: PAL.orange });
    setFont(ctx, 9, false);
    drawText(ctx, fitText(ctx, q.q, r.w - 22), r.x + 6, r.y + 4 + 11, { size: 9, color: PAL.cream });
    drawIcon(ctx, ICON_RIGHT, r.x + r.w - 10, r.y + Math.round((r.h - 7) / 2), PAL.gold);
    L.items.push({ rect: r, id: q.id });
  });
  if (pages > 1) {
    const y = view.lh - 8 - navH;
    L.prev = { x: listX, y, w: 34, h: navH };
    L.next = { x: listX + listW - 34, y, w: 34, h: navH };
    drawButton(ctx, L.prev, false, js.page > 0 ? PAL.cream : '#8e93b8');
    drawIcon(ctx, ICON_LEFT, L.prev.x + 15, L.prev.y + Math.round((navH - 7) / 2), PAL.ink);
    drawButton(ctx, L.next, false, js.page < pages - 1 ? PAL.cream : '#8e93b8');
    drawIcon(ctx, ICON_RIGHT, L.next.x + 15, L.next.y + Math.round((navH - 7) / 2), PAL.ink);
    drawText(ctx, `${js.page + 1}/${pages}`, listX + listW / 2, y + Math.round((navH - 12) / 2), { size: 10, bold: true, color: PAL.cream, align: 'center' });
  }
  return L;
}

/** Строки с верным ответом для разбора. head — первая строка варианта (рисуется галочка). */
function answerLines(ctx, q, maxW) {
  const out = [];
  if (q.type === 'match') {
    q.answer.forEach((a, i) => {
      wrapText(ctx, `${q.left[i]} → ${q.right[a]}`, maxW).forEach((t, k) => out.push({ text: t, head: k === 0 }));
    });
  } else {
    for (const a of q.answer) wrapText(ctx, q.options[a], maxW).forEach((t, k) => out.push({ text: t, head: k === 0 }));
  }
  return out;
}

// ------------------------------------------------------------------------------------
// Итоговый экран
export function drawFinal(ctx, view, G, now) {
  const L = { copy: null, back: null };
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(0, 0, view.lw, view.lh);
  panel(ctx, 2, 2, view.lw - 4, view.lh - 4, PAL.ink, PAL.gold);
  const x0 = 10, W = view.lw - 20;
  const touch = touchMin(view), bh = Math.max(touch, 24);
  const wide = view.lw >= 380;
  let y = 10;
  const title = 'ҚОРЫТЫНДЫ';
  const tw = bitmapFont.measureScaled(title, 2);
  bitmapFont.drawScaled(ctx, title, Math.round((view.lw - tw) / 2), y, PAL.gold, PAL.brown, 2);
  y += bitmapFont.cellH * 2 + 6;
  drawText(ctx, G.hero ? G.hero.name : '', view.lw / 2, y, { size: 11, bold: true, color: PAL.cream, align: 'center' });
  y += 16;
  const rank = G.rank().name.toUpperCase();
  const scale = bitmapFont.measureScaled(rank, 2) <= W ? 2 : 1;
  const rw = bitmapFont.measureScaled(rank, scale);
  panel(ctx, Math.round((view.lw - rw) / 2) - 8, y - 4, rw + 16, bitmapFont.cellH * scale + 12, '#4a4f7a', PAL.gold);
  bitmapFont.drawScaled(ctx, rank, Math.round((view.lw - rw) / 2), y + 2, PAL.gold, PAL.brown, scale);
  y += bitmapFont.cellH * scale + 18;

  const t = G.totals();
  const stats = [
    `Дұрыс жауап: ${t.ok + t.fixed}/${t.total}`,
    `Қорытынды отырыс: ${t.final}/${t.finalTotal}`,
    `Бедел ${G.bedel}/10 · Ақша ${G.aksha} · XP ${G.xp}`,
  ];
  for (const s of stats) { drawText(ctx, s, view.lw / 2, y, { size: 10, color: PAL.cream, align: 'center' }); y += 14; }
  y += 4;

  // кнопки внизу
  const bw = wide ? Math.min(150, Math.floor((W - 6) / 2)) : W;
  const by2 = view.lh - 8 - bh;
  if (wide) {
    L.copy = { x: Math.round(view.lw / 2) - bw - 3, y: by2, w: bw, h: bh };
    L.back = { x: Math.round(view.lw / 2) + 3, y: by2, w: bw, h: bh };
  } else {
    L.back = { x: x0, y: by2, w: W, h: bh };
    L.copy = { x: x0, y: by2 - bh - 5, w: W, h: bh };
  }
  const listBottom = (wide ? by2 : L.copy.y) - 6;

  const rev = G.reviewTopics();
  if (rev.length) {
    drawText(ctx, 'Қайталау керек тақырыптар:', x0, y, { size: 9, bold: true, color: PAL.orange });
    y += 13;
    let fs = 9;
    const lines = (size) => { setFont(ctx, size, false); return rev.map(r => wrapText(ctx, `• ${r.topic} (${r.ref})`, W)); };
    let all = lines(fs);
    const height = () => all.reduce((s, l) => s + l.length * Math.round(fs * 1.3), 0);
    while (y + height() > listBottom && fs > 7) { fs--; all = lines(fs); }
    const lh = Math.round(fs * 1.3);
    let shown = 0;
    for (const ls of all) {
      if (y + ls.length * lh > listBottom - lh) break;
      setFont(ctx, fs, false);
      ls.forEach(ln => { drawText(ctx, ln, x0, y, { size: fs, color: PAL.cream }); y += lh; });
      shown++;
    }
    if (shown < rev.length) drawText(ctx, `… тағы ${rev.length - shown}`, x0, y, { size: fs, color: PAL.panelLight });
  } else {
    drawText(ctx, 'Қайталау керек тақырып жоқ!', view.lw / 2, y, { size: 10, bold: true, color: PAL.green, align: 'center' });
  }

  drawButton(ctx, L.copy, false, PAL.gold);
  drawText(ctx, 'Нәтижені көшіру', L.copy.x + L.copy.w / 2, L.copy.y + Math.round((bh - 12) / 2) - 1, { size: 11, bold: true, color: PAL.ink, align: 'center' });
  drawButton(ctx, L.back, false, PAL.cream);
  drawText(ctx, 'Қалаға оралу', L.back.x + L.back.w / 2, L.back.y + Math.round((bh - 12) / 2) - 1, { size: 11, bold: true, color: PAL.ink, align: 'center' });
  return L;
}

export { hit };

// ------------------------------------------------------------------------------------
// Базар: за ақша покупаем беделі, дастархан и «Кітап кеңесі»
export function drawShop(ctx, view, G, shop, now) {
  const S = G.story.shop;
  const L = { rows: [], close: null };
  ctx.fillStyle = PAL.ink;
  ctx.fillRect(0, 0, view.lw, view.lh);
  panel(ctx, 2, 2, view.lw - 4, view.lh - 4, PAL.ink, PAL.gold);
  const x0 = 10, W = view.lw - 20;
  const bh = Math.max(touchMin(view), 24);
  let y = 10;
  const tw = bitmapFont.measureScaled(S.title.toUpperCase(), 1);
  bitmapFont.drawScaled(ctx, S.title.toUpperCase(), Math.round((view.lw - tw) / 2), y, PAL.gold, PAL.brown, 1);
  y += bitmapFont.cellH + 8;
  drawText(ctx, S.money.replace('{n}', G.aksha) + ' · Бедел ' + G.bedel + '/10', view.lw / 2, y, { size: 10, bold: true, color: PAL.cream, align: 'center' });
  y += 16;
  const bottom = view.lh - 8 - bh - 6;
  const rowH = Math.max(34, Math.min(50, Math.floor((bottom - y - 4 * 4) / S.items.length)));
  for (const it of S.items) {
    const r = { x: x0, y, w: W, h: rowH };
    const full = (it.id === 'tea' || it.id === 'meal') && G.bedel >= 10;
    const can = G.aksha >= it.price && !full;
    panel(ctx, r.x, r.y, r.w, r.h, can ? '#4a4f7a' : '#33375a', can ? PAL.gold : PAL.panelLight);
    drawText(ctx, it.name, r.x + 6, r.y + 4, { size: 11, bold: true, color: can ? PAL.cream : PAL.panelLight });
    drawText(ctx, it.price + ' ақша', r.x + r.w - 6, r.y + 4, { size: 11, bold: true, color: can ? PAL.gold : PAL.panelLight, align: 'right' });
    setFont(ctx, 9, false);
    const lines = wrapText(ctx, it.desc + (it.id === 'hint' ? ' · ' + S.owned.replace('{n}', G.inv.hint || 0) : ''), r.w - 12);
    lines.slice(0, 2).forEach((ln, i) => drawText(ctx, ln, r.x + 6, r.y + 19 + i * 11, { size: 9, color: PAL.orange }));
    L.rows.push({ id: it.id, rect: r });
    y += rowH + 4;
  }
  L.close = { x: x0, y: view.lh - 8 - bh, w: W, h: bh };
  drawButton(ctx, L.close, false, PAL.cream);
  drawText(ctx, S.close, L.close.x + L.close.w / 2, L.close.y + Math.round((bh - 12) / 2) - 1, { size: 11, bold: true, color: PAL.ink, align: 'center' });
  return L;
}
// ------------------------------------------------------------------------------------
// Кинематографичное вступление: плавная смена кадров над городом, печатающийся текст, точки-прогресс, «Өткізу ›»
export function drawIntro(ctx, view, G, slide, shown, i, n, now) {
  const L = { skip: null };
  const { lw, lh } = view;
  const bandH = Math.round(lh * 0.62);
  for (let k = 0; k < 12; k++) {                       // ступенчатый градиент снизу
    ctx.fillStyle = `rgba(20,22,40,${(0.04 + k * 0.07).toFixed(3)})`;
    const y0 = lh - bandH + Math.round(bandH * k / 12), y1 = lh - bandH + Math.round(bandH * (k + 1) / 12); ctx.fillRect(0, y0, lw, y1 - y0);
  }
  ctx.fillStyle = 'rgba(20,22,40,0.5)';
  ctx.fillRect(0, 0, lw, 3);
  const W = lw - 24;
  setFont(ctx, 10, false);
  const body = wrapText(ctx, slide.text, W);
  const lhn = 13;
  const dotsY = lh - 12;
  const bodyY = dotsY - 10 - body.length * lhn;
  const titleY = bodyY - 22;
  const kickY = titleY - 13;
  drawText(ctx, slide.kicker.toUpperCase(), lw / 2, kickY, { size: 9, bold: true, color: PAL.orange, align: 'center' });
  const tw = bitmapFont.measureScaled(slide.title.toUpperCase(), lw >= 300 ? 2 : 1);
  const sc = bitmapFont.measureScaled(slide.title.toUpperCase(), 2) <= W ? 2 : 1;
  bitmapFont.drawScaled(ctx, slide.title.toUpperCase(), Math.round((lw - bitmapFont.measureScaled(slide.title.toUpperCase(), sc)) / 2), titleY, PAL.gold, PAL.brown, sc);
  let left = shown;
  body.forEach((ln, k) => {
    const part = ln.slice(0, Math.max(0, Math.min(ln.length, left)));
    left -= ln.length + 1;
    if (part) drawText(ctx, part, lw / 2, bodyY + k * lhn, { size: 10, color: PAL.cream, align: 'center' });
  });
  for (let d = 0; d < n; d++) {                          // точки прогресса
    ctx.fillStyle = d === i ? PAL.gold : 'rgba(255,241,214,0.4)';
    ctx.fillRect(Math.round(lw / 2 - (n * 8) / 2) + d * 8, dotsY, d === i ? 5 : 3, 3);
  }
  // автор (как в примере: подпись проекта в углу) и кнопка пропуска
  const cred = G.story.ui.credit + ': МОЛДАБЕК АМИР';
  const cw = bitmapFont.measure(cred) + 8;
  panel(ctx, 4, 4, cw, 14, 'rgba(42,47,74,0.85)', PAL.panelLight);
  bitmapFont.draw(ctx, cred, 8, 6, PAL.cream, PAL.ink);
  const bh = Math.max(touchMin(view), 20);
  L.skip = { x: lw - 64, y: 4, w: 60, h: bh };
  drawButton(ctx, L.skip, false, PAL.cream);
  drawText(ctx, G.story.ui.skip, L.skip.x + L.skip.w / 2, L.skip.y + Math.round((bh - 12) / 2) - 1, { size: 10, bold: true, color: PAL.ink, align: 'center' });
  return L;
}