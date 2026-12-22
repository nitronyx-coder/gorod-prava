// Окно задания в формате ЕНТ: один ответ (single), несколько ответов (multi), соответствия (match).
// Варианты перемешиваются при каждом показе. После ответа — разбор: верно/неверно, последствия, объяснение и страница учебника.
// Раскладка: на узком/высоком экране всё в одну колонку; на низком широком (телефон лёжа, окно ПК) слева вопрос и варианты,
// справа заголовок, подсказка/разбор и кнопка.
import { PAL } from './config.js';
import { panel, drawText, setFont, wrapText, drawButton, hit, drawIcon } from './ui.js';
import { judge, shuffle } from './game.js';

const LETTERS = 'ABCDEF';
const BADGE = ['#FFD166', '#4DA6FF', '#6fcf6a'];   // цвета пар в «соответствиях»

const ICON_TICK = ['......#', '.....##', '#...##.', '##.##..', '.###...', '..#....'];
const ICON_CROSS = ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'];
const ICON_BOOK = ['.######.', '#.#..#.#', '#.#..#.#', '#.#..#.#', '#.####.#', '.######.'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

export class Quiz {
  constructor() {
    this.active = false;
    this.L = null;
    this.cache = null;
  }

  /** opts: { q, title, index, total, onSubmit(correct, sel) → info, onNext(), onClose(), onDeny() } */
  open(opts) {
    Object.assign(this, { onSubmit: null, onNext: null, onClose: null, onDeny: null, onVoice: null, index: 0, total: 0, hintRef: null }, opts);
    this.active = true;
    this.phase = 'ask';
    if (this.onVoice) this.onVoice('q-' + this.q.id);          // озвучка вопроса
    this.info = null;
    this.correct = false;
    this.fx = null;
    this.cache = null;
    const q = this.q;
    if (q.type === 'match') {
      this.perm = shuffle(q.right.map((_, i) => i));      // позиция на экране → исходный индекс
      this.pairs = q.left.map(() => -1);                 // строка слева → позиция справа
      this.selLeft = 0;
    } else {
      this.perm = shuffle(q.options.map((_, i) => i));
      this.sel = [];
    }
  }

  close() { this.active = false; this.cache = null; }

  need() { return this.q.type === 'multi' ? this.q.answer.length : 1; }

  canSubmit() {
    if (this.phase !== 'ask') return false;
    if (this.q.type === 'match') return this.pairs.every(p => p >= 0);
    return this.sel.length === this.need();
  }

  // ---------- действия ----------
  toggle(d) {
    if (this.phase !== 'ask') return;
    if (this.q.type === 'single') { this.sel = [d]; return; }
    const at = this.sel.indexOf(d);
    if (at >= 0) this.sel.splice(at, 1);
    else if (this.sel.length < this.need()) this.sel.push(d);
    else if (this.onDeny) this.onDeny();
  }

  link(j) {
    const i = this.selLeft;
    for (let k = 0; k < this.pairs.length; k++) if (this.pairs[k] === j) this.pairs[k] = -1;
    this.pairs[i] = j;
    const next = this.pairs.findIndex(p => p < 0);
    if (next >= 0) this.selLeft = next;
  }

  submit(now) {
    if (!this.canSubmit()) return false;
    const q = this.q;
    const selOrig = q.type === 'match' ? this.pairs.map(j => this.perm[j]) : this.sel.map(d => this.perm[d]);
    this.correct = judge(q, selOrig);
    this.phase = 'result';
    this.info = this.onSubmit ? this.onSubmit(this.correct, selOrig) : null;
    this.fx = { t0: now ?? performance.now(), ok: this.correct };
    this.cache = null;
    if (this.onVoice) this.onVoice('why-' + q.id);             // озвучка разбора
    return true;
  }

  next() { if (this.phase === 'result' && this.onNext) this.onNext(); }

  /** Кнопка действия (E / Пробел / Enter). */
  action(now) {
    if (this.phase === 'ask') this.submit(now);
    else this.next();
  }

  key(code) {
    if (code === 'Escape') { if (this.onClose) this.onClose(); return; }
    const m = /^(?:Digit|Numpad)([1-6])$/.exec(code);
    if (m && this.phase === 'ask') {
      const n = Number(m[1]) - 1;
      if (this.q.type === 'match') {
        if (n < this.q.right.length) this.link(n);
      } else if (n < this.perm.length) this.toggle(n);
    }
  }

  tap(x, y, now) {
    const L = this.L;
    if (!L) return;
    if (hit(L.close, x, y, 3)) { if (this.onClose) this.onClose(); return; }
    if (this.phase === 'result') {
      if (hit(L.btn, x, y, 3)) this.next();
      return;
    }
    if (this.q.type === 'match') {
      for (const it of L.left) if (hit(it.rect, x, y, 1)) { this.selLeft = it.i; return; }
      for (const it of L.opts) if (hit(it.rect, x, y, 1)) { this.link(it.j); return; }
    } else {
      for (const it of L.opts) if (hit(it.rect, x, y, 1)) { this.toggle(it.j); return; }
    }
    if (hit(L.btn, x, y, 3)) this.submit(now);
  }

  // ---------- раскладка ----------
  resultRows(lite = false, hide = false) {
    const q = this.q, info = this.info || {}, rows = [];
    rows.push({ text: this.correct ? 'Дұрыс!' : 'Қате', color: this.correct ? PAL.green : PAL.red, bold: true, grow: 1 });
    if (!this.correct && q.type === 'match' && (!lite || hide)) {      // в «лёгком» режиме верные пары видны по значкам справа
      rows.push({ text: 'Дұрыс сәйкестік:', color: PAL.orange, bold: true });
      q.answer.forEach((a, i) => {
        const pos = this.perm.indexOf(a);
        rows.push({ text: hide ? `${i + 1} → ${q.right[a]}` : `${i + 1} → ${LETTERS[pos]}: ${q.right[a]}`, color: PAL.cream });
      });
    }
    if (info.flavor) rows.push({ text: info.flavor, color: PAL.orange, bold: true });
    const parts = [];
    if (info.dBedel) parts.push(`Бедел ${info.dBedel > 0 ? '+' : '−'}${Math.abs(info.dBedel)}`);
    if (info.dAksha) parts.push(`${info.dAksha > 0 ? '+' : '−'}${Math.abs(info.dAksha)} ақша`);
    if (info.dXp) parts.push(`+${info.dXp} XP`);
    if (parts.length) rows.push({ text: parts.join(' · '), color: PAL.gold, bold: true });
    const done = [info.passedNow ? 'Бөлім аяқталды!' : null, info.rankUp ? `Жаңа атақ: ${info.rankUp}!` : null].filter(Boolean);
    if (done.length) rows.push({ text: done.join(' · '), color: info.rankUp ? PAL.gold : PAL.green, bold: true });
    rows.push({ text: 'Түсіндірме: ' + q.why, color: PAL.cream, gap: 3 });
    rows.push({ text: q.ref, color: PAL.orange, book: true });
    return rows;
  }

  hintText() {
    const q = this.q;
    const tip = this.hintRef ? ` Кеңес: ${this.hintRef}.` : '';
    if (q.type === 'single') return 'Бір жауапты таңдаңыз.' + tip;
    if (q.type === 'multi') return `${this.need()} жауапты таңдаңыз.` + tip;
    return 'Сол жақтағы жолды таңдап, оған сәйкес жауапты басыңыз.' + tip;
  }

  /** Раскладка при заданном кегле fs; compact — минимальные размеры кнопок (последняя попытка). */
  build(ctx, view, fs, compact, lite, wide, hide) {
    const q = this.q, pad = 6, lh = Math.round(fs * 1.3);
    const result = this.phase === 'result';
    hide = !!hide && result;     // крайний случай: в разборе скрыть лишние варианты (остаются выбранные и верные)
    const touchFull = clamp(Math.ceil(44 * view.dpr / view.S), 16, 30);
    const tiny = fs <= 6;                                           // самый мелкий кегль — для низкого альбомного экрана телефона
    const touch = result ? 0 : (compact ? (tiny ? 14 : 18) : touchFull);        // после ответа варианты уже не нажимаются
    const split = view.lw >= 300 && view.lw > view.lh * 1.25 && view.lh < 300;
    const L = { fs, lh, touch, split, hide, opts: [], left: [], rows: [] };
    const btnH = Math.max(compact ? 20 : touchFull, 22);
    L.close = { x: view.lw - pad - 24, y: pad + 1, w: 22, h: 22 };

    let xL = pad + 3, WL, yTop, rightTop = 0;
    if (split) {
      const cut = Math.round(view.lw * (wide ? 0.66 : 0.56));
      WL = cut - xL - 4;
      const xR = cut + 4;
      L.rx = xR; L.rw = view.lw - xR - pad - 3;
      L.title = { x: xR, y: 13, w: L.close.x - xR - 4 };
      L.line = { x: xR, y: 31, w: L.rw };
      L.vline = { x: cut, y: 8, h: view.lh - 16 };
      yTop = pad + 3; rightTop = 36;
    } else {
      WL = view.lw - xL * 2;
      L.rx = xL; L.rw = WL;
      L.title = { x: xL, y: 13, w: L.close.x - xL - 6 };
      L.line = { x: xL, y: 31, w: WL };
      yTop = pad + 28;
    }
    L.x0 = xL; L.W = WL;
    let y = yTop;

    L.qfs = fs >= 9 ? fs + 1 : fs;
    L.qlh = Math.round(L.qfs * 1.3);
    setFont(ctx, L.qfs, true);
    L.qLines = wrapText(ctx, q.q, WL);
    if (lite && result && L.qLines.length > 2) { L.qLines = L.qLines.slice(0, 2); L.qLines[1] += '…'; }   // вопрос уже прочитан
    L.qY = y;
    y += L.qLines.length * L.qlh + 5;

    setFont(ctx, fs, false);
    const cols = !split && view.lw >= 380 ? 2 : 1;
    const inner = cw => cw - 16 - 14 - 12;               // ширина текста: минус значок, отметка и поля
    const hOf = ls => Math.max(touch, ls.length * lh + (tiny ? 5 : 7));
    const gapY = compact ? 3 : 4;
    if (q.type === 'match') {
      const cw = cols === 2 ? Math.floor((WL - 8) / 2) : WL;
      const lefts = q.left.map(t => wrapText(ctx, t, inner(cw)));
      const rights = hide ? [] : this.perm.map(oi => wrapText(ctx, q.right[oi], inner(cw)));
      let yl = y, yr = y;
      lefts.forEach((ls, i) => { const h = hOf(ls); L.left.push({ rect: { x: xL, y: yl, w: cw, h }, lines: ls, i }); yl += h + gapY; });
      if (cols === 1) { yl += gapY; yr = yl; }
      rights.forEach((ls, j) => {
        const h = hOf(ls);
        L.opts.push({ rect: { x: cols === 2 ? xL + cw + 8 : xL, y: yr, w: cw, h }, lines: ls, j });
        yr += h + gapY;
      });
      y = Math.max(yl, yr);
    } else {
      const cw = Math.floor((WL - 8 * (cols - 1)) / cols);
      let all = this.perm.map((oi, j) => ({ ls: wrapText(ctx, q.options[oi], inner(cw)), j }));
      if (hide) all = all.filter(o => this.sel.includes(o.j) || q.answer.includes(this.perm[o.j]));
      for (let r = 0; r < all.length; r += cols) {
        const row = all.slice(r, r + cols);
        const h = Math.max(...row.map(o => hOf(o.ls)));
        row.forEach((o, c) => L.opts.push({ rect: { x: xL + c * (cw + 8), y, w: cw, h }, lines: o.ls, j: o.j }));
        y += h + gapY;
      }
    }
    const leftEnd = y;

    // правая часть (или продолжение колонки): подсказка или разбор
    let ry = split ? rightTop : y + 2;
    if (result) {
      const info = this.info || {};
      this.resultRows(lite, hide).forEach((r, k) => {
        r.size = fs + (r.grow || 0) + (k === 0 ? 1 : 0);
        r.lh = Math.round(r.size * 1.3);
        setFont(ctx, r.size, !!r.bold);
        r.lines = wrapText(ctx, r.text, L.rw - (r.book ? 12 : 0));
        r.y = ry;
        ry += r.lines.length * r.lh + (r.gap ?? 2);
        if (k === 0 && info.dBedel < 0) {
          // шкала Бедел: в «лёгком» режиме рядом с «Қате», иначе строкой ниже
          const beside = lite && L.rw >= 110;
          L.pips = { y: beside ? r.y + 3 : ry, x: beside ? L.rx + L.rw - 59 : L.rx, from: (info.bedelAfter ?? 0) - info.dBedel, to: info.bedelAfter ?? 0 };
          if (!beside) ry += 9;
        }
        L.rows.push(r);
      });
    } else if (split) {
      setFont(ctx, fs, false);
      L.hintLines = wrapText(ctx, this.hintText(), L.rw);
      ry += L.hintLines.length * lh;
    }

    const bw = split ? Math.min(L.rw, 200) : Math.min(WL, 220);
    L.btn = split
      ? { x: L.rx + Math.round((L.rw - bw) / 2), y: view.lh - pad - 4 - btnH, w: bw, h: btnH }
      : { x: Math.round((view.lw - bw) / 2), y: view.lh - pad - 4 - btnH, w: bw, h: btnH };
    L.endY = split ? Math.max(leftEnd, ry) : ry;
    L.fits = split ? (leftEnd <= view.lh - pad - 2 && ry <= L.btn.y - 4) : (ry <= L.btn.y - 4);
    return L;
  }

  layout(ctx, view) {
    const key = [view.lw, view.lh, view.S, view.dpr, this.phase, this.q.id, this.perm.join('')].join('|');
    if (this.cache && this.cache.key === key) return this.cache.L;
    let L = null;
    // последние две попытки — с более широкой левой колонкой (альбомный экран низкого телефона)
    for (const [fs, compact, lite, wide, hide] of [[10, false, false], [9, false, false], [8, false, true], [8, true, true], [7, true, true], [8, true, true, true], [7, true, true, true], [6, true, true], [6, true, true, true],
      [6, true, true, false, true], [6, true, true, true, true]]) {       // последние две — только для разбора: лишние варианты скрываются
      L = this.build(ctx, view, fs, compact, lite, wide, hide);
      if (L.fits) break;
    }
    this.cache = { key, L };
    return L;
  }

  // ---------- отрисовка ----------
  drawOpt(ctx, L, r, lines, badgeText, badgeColor, style, markIcon, tag) {
    const fills = {
      normal: [PAL.panel, PAL.panelLight], sel: ['#6b5a2e', PAL.gold], ok: ['#2f5d3f', PAL.green],
      bad: ['#6a2f39', PAL.red], dim: ['#2f3454', '#434a78'], miss: ['#2f5d3f', '#4c9a5c'],
    };
    const [fill, border] = fills[style];
    panel(ctx, r.x, r.y, r.w, r.h, fill, border);
    // значок
    const bx = r.x + 3, by = r.y + Math.round((r.h - 12) / 2);
    ctx.fillStyle = badgeColor || PAL.panelLight;
    ctx.fillRect(bx, by, 12, 12);
    drawText(ctx, badgeText, bx + 6, by + 1, { size: 9, bold: true, color: PAL.ink, align: 'center' });
    // текст
    const ty = r.y + Math.round((r.h - lines.length * L.lh) / 2) + 1;
    lines.forEach((ln, i) => drawText(ctx, ln, r.x + 20, ty + i * L.lh, { size: L.fs, color: style === 'dim' ? '#a9b0e0' : PAL.cream }));
    // отметка справа
    if (markIcon === 'tick') drawIcon(ctx, ICON_TICK, r.x + r.w - 11, r.y + Math.round((r.h - 6) / 2), style === 'miss' ? '#7fd08a' : PAL.green);
    else if (markIcon === 'cross') drawIcon(ctx, ICON_CROSS, r.x + r.w - 11, r.y + Math.round((r.h - 7) / 2), PAL.red);
    else if (tag) drawText(ctx, tag.text, r.x + r.w - 7, r.y + Math.round((r.h - 10) / 2), { size: 9, bold: true, color: tag.color, align: 'center' });
  }

  draw(ctx, view, now) {
    const q = this.q, L = this.layout(ctx, view);
    this.L = L;
    const age = this.fx ? now - this.fx.t0 : 1e9;
    ctx.save();
    if (this.fx && !this.fx.ok && age < 380) ctx.translate(Math.round((Math.random() * 2 - 1) * 2.5), Math.round((Math.random() * 2 - 1) * 2));
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(-4, -4, view.lw + 8, view.lh + 8);
    panel(ctx, 2, 2, view.lw - 4, view.lh - 4, PAL.ink, PAL.panelLight);

    // заголовок и кнопка закрытия
    setFont(ctx, 9, true);
    const baseTitle = this.title + (this.index ? ` · ${this.index}/${this.total}` : '');
    // купленный «Кітап кеңесі»: пока вопрос не отвечен, в заголовке — страница учебника
    const tipOn = this.hintRef && this.phase === 'ask';
    const title = tipOn ? `Кеңес: ${this.hintRef}` : baseTitle;
    drawText(ctx, fitText(ctx, title, L.title.w), L.title.x, L.title.y, { size: 9, bold: true, color: tipOn ? PAL.green : PAL.gold });
    drawButton(ctx, L.close, false, PAL.cream);
    drawIcon(ctx, ICON_CROSS, L.close.x + 8, L.close.y + 7, PAL.ink);
    ctx.fillStyle = PAL.panelLight;
    ctx.fillRect(L.line.x, L.line.y, L.line.w, 1);
    if (L.vline) ctx.fillRect(L.vline.x, L.vline.y, 1, L.vline.h);

    // вопрос
    L.qLines.forEach((ln, i) => drawText(ctx, ln, L.x0, L.qY + i * L.qlh, { size: L.qfs, bold: true, color: PAL.cream }));

    const result = this.phase === 'result';
    if (q.type === 'match') {
      for (const it of L.left) {
        const j = this.pairs[it.i];
        const chosen = j >= 0 ? LETTERS[j] : '?';
        let style = it.i === this.selLeft && !result ? 'sel' : 'normal', mark = null;
        if (result) {
          const ok = j >= 0 && this.perm[j] === q.answer[it.i];
          style = ok ? 'ok' : 'bad'; mark = ok ? 'tick' : 'cross';
        }
        this.drawOpt(ctx, L, it.rect, it.lines, String(it.i + 1), BADGE[it.i % 3], style, mark, mark ? null : { text: chosen, color: style === 'sel' ? PAL.gold : PAL.cream });
        if (mark && !L.hide) drawText(ctx, chosen, it.rect.x + it.rect.w - 17, it.rect.y + Math.round((it.rect.h - 10) / 2), { size: 9, bold: true, color: PAL.cream, align: 'center' });
      }
      for (const it of L.opts) {
        // до ответа — какую строку слева игрок связал с этим вариантом; после ответа — какая строка на самом деле к нему относится
        const owner = result ? q.answer.indexOf(this.perm[it.j]) : this.pairs.indexOf(it.j);
        this.drawOpt(ctx, L, it.rect, it.lines, LETTERS[it.j], owner >= 0 ? BADGE[owner % 3] : PAL.panelLight, result ? 'dim' : 'normal', null,
          owner >= 0 ? { text: String(owner + 1), color: result ? PAL.green : BADGE[owner % 3] } : null);
      }
    } else {
      for (const it of L.opts) {
        const orig = this.perm[it.j], chosen = this.sel.includes(it.j), isAns = q.answer.includes(orig);
        let style = chosen ? 'sel' : 'normal', mark = null;
        if (result) {
          if (chosen && isAns) { style = 'ok'; mark = 'tick'; }
          else if (chosen) { style = 'bad'; mark = 'cross'; }
          else if (isAns) { style = 'miss'; mark = 'tick'; }
          else style = 'dim';
        }
        this.drawOpt(ctx, L, it.rect, it.lines, LETTERS[it.j], chosen && !result ? PAL.ink : PAL.panelLight, style, mark, null);
        if (chosen && !result) drawText(ctx, LETTERS[it.j], it.rect.x + 9, it.rect.y + Math.round((it.rect.h - 12) / 2) + 1, { size: 9, bold: true, color: PAL.gold, align: 'center' });
      }
    }

    if (result) {
      for (const r of L.rows) {
        r.lines.forEach((ln, i) => drawText(ctx, ln, L.rx + (r.book ? 12 : 0), r.y + i * r.lh, { size: r.size, bold: !!r.bold, color: r.color }));
        if (r.book) drawIcon(ctx, ICON_BOOK, L.rx, r.y + 1, PAL.orange);
      }
      if (L.pips) {
        for (let i = 0; i < 10; i++) {
          const px = L.pips.x + i * 6, lost = i >= L.pips.to && i < L.pips.from;
          ctx.fillStyle = i < L.pips.to ? PAL.gold : lost ? (Math.floor(now / 200) % 2 ? PAL.red : '#8c3a3f') : PAL.panel;
          ctx.fillRect(px, L.pips.y + 1, 5, 6);
        }
      }
    } else if (L.hintLines) {
      L.hintLines.forEach((ln, i) => drawText(ctx, ln, L.rx, 36 + i * L.lh, { size: L.fs, color: '#a9b0e0' }));
    }

    // кнопка внизу
    const can = result || this.canSubmit();
    drawButton(ctx, L.btn, false, can ? PAL.gold : '#8e93b8');
    let label = result ? 'Әрі қарай' : 'Жауап беру';
    if (!result && q.type === 'multi') label += ` (${this.sel.length}/${this.need()})`;
    if (!result && q.type === 'match') label += ` (${this.pairs.filter(p => p >= 0).length}/${this.pairs.length})`;
    drawText(ctx, label, L.btn.x + L.btn.w / 2, L.btn.y + Math.round((L.btn.h - 12) / 2) - 1, { size: 11, bold: true, color: PAL.ink, align: 'center' });
    ctx.restore();

    // вспышка: золотая — верно, красная — ошибка
    if (this.fx && age < 320) {
      ctx.fillStyle = this.fx.ok ? `rgba(255,209,102,${0.22 * (1 - age / 320)})` : `rgba(217,83,79,${0.3 * (1 - age / 320)})`;
      ctx.fillRect(0, 0, view.lw, view.lh);
    }
  }
}
