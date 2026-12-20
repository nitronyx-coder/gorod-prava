// Сборка зданий и интерьеров из модульной системы housing пака SmallBurg:
// крыша — из листа roofs.png, стена — из набора стен, двери и фрамуги — из doors.png, полы и мебель — из interiors.png.
// Кусочки режутся «девятью частями»: углы берутся как есть, середина растягивается (повтор пикселей).
// Вывеска (доска + текст растровым шрифтом) — единственная собственная деталь, в палитре пака.
import { INT } from './sprites.js';
import { bitmapFont } from './font.js';

export const WALL_FILES = ['blue', 'brown', 'brown_light', 'green', 'green_light', 'grey', 'orange', 'pink', 'red', 'red_light', 'teal', 'yellow'];
// какой блок листа крыш соответствует цвету стены (цвета совпадают по палитре)
export const ROOF_OF = { yellow: 0, green: 1, blue: 2, brown: 3, orange: 4, red_light: 5, pink: 6, brown_light: 7, grey: 8, green_light: 9, red: 10, teal: 11 };

export const FLOORS = {
  woodDark: [608, 16], woodOrange: [688, 16], checkGrey: [784, 16], checkSmall: [864, 16],
  woodBrown: [608, 48], woodWine: [688, 48], checkBlue: [784, 48], pinkCheck: [864, 80], greenCheck: [688, 80],
};

const OUTLINE = '#33264a', INK_FILL = '#57294b', BORDER = '#ffb570', GOLD = '#ffe478';

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

/** Горизонтальная полоса: левый край lw пикселей из src, середина (1 столбец) растягивается, правый край — зеркало левого. */
function hband(g, img, sx, sy, sh, lw, midX, dx, dy, dw, dh) {
  g.drawImage(img, sx, sy, lw, sh, dx, dy, lw, dh);
  g.drawImage(img, midX, sy, 1, sh, dx + lw, dy, dw - lw * 2, dh);
  g.save();
  g.translate(dx + dw, dy);
  g.scale(-1, 1);
  g.drawImage(img, sx, sy, lw, sh, 0, 0, lw, dh);
  g.restore();
}

function roofBand(g, roofs, ox, oy, srcY, srcH, dy, dh, w) {
  hband(g, roofs, ox + 20, oy + srcY, srcH, 2, ox + 40, 0, dy, w, dh);
}

/** Крыша шириной w и высотой h: светлый скат сверху, тёмный передний скат снизу. */
export function buildRoof(roofs, colorIdx, w, h) {
  const [c, g] = mk(w, h);
  const ox = (colorIdx % 3) * 400, oy = Math.floor(colorIdx / 3) * 176;
  const fixed = 3 + 5 + 16 + 5;
  const mid = Math.max(2, h - fixed);
  const aMid = Math.floor(mid * 0.45), cMid = mid - aMid;
  let y = 0;
  // светлый скат: верх (3 строки), середина (повтор), низ (5 строк)
  roofBand(g, roofs, ox, oy, 37, 3, y, 3, w); y += 3;
  roofBand(g, roofs, ox, oy, 45, 1, y, aMid, w); y += aMid;
  roofBand(g, roofs, ox, oy, 71, 5, y, 5, w); y += 5;
  // передний скат: верх с карнизом (16 строк), середина, низ (5 строк)
  roofBand(g, roofs, ox, oy, 112, 16, y, 16, w); y += 16;
  roofBand(g, roofs, ox, oy, 145, 1, y, cMid, w); y += cMid;
  roofBand(g, roofs, ox, oy, 165, 5, y, 5, w);
  return c;
}

/** Передняя стена (лицевая грань набора стен) w×h. */
export function buildWall(kit, w, h) {
  const [c, g] = mk(w, h);
  hband(g, kit, 21, 137, 3, 3, 40, 0, 0, w, 3);
  hband(g, kit, 21, 148, 1, 3, 40, 0, 3, w, h - 3 - 2);
  hband(g, kit, 21, 158, 2, 3, 40, 0, h - 2, w, 2);
  return c;
}

function sign(text) {
  const tw = bitmapFont.measure(text);
  const w = Math.max(30, tw + 10), h = 13;
  const [c, g] = mk(w, h);
  g.fillStyle = OUTLINE;
  g.fillRect(1, 0, w - 2, h); g.fillRect(0, 1, w, h - 2);
  g.fillStyle = BORDER;
  g.fillRect(2, 1, w - 4, h - 2); g.fillRect(1, 2, w - 2, h - 4);
  g.fillStyle = INK_FILL;
  g.fillRect(3, 2, w - 6, h - 4);
  bitmapFont.draw(g, text, Math.round((w - tw) / 2), 2, GOLD, OUTLINE);
  return c;
}

/**
 * Здание: spec = { tw, roofRows, wallRows, wall, door (0..6), doors (1|2), sign }.
 * Возвращает { canvas, w, h, baseY, doorCx, doorW }: baseY — строка земли в canvas (ниже — только тень).
 */
export function buildBuilding(a, spec) {
  const wallPx = spec.tw * 16, w = wallPx + 4;
  const roofH = spec.roofRows * 16, wallH = spec.wallRows * 16;
  const shadow = 3, h = roofH + wallH + shadow;
  const [c, g] = mk(w, h);
  // тень у основания
  g.fillStyle = 'rgba(30,20,50,0.22)';
  g.fillRect(3, roofH + wallH, wallPx, shadow);
  g.drawImage(buildWall(a.walls[spec.wall], wallPx, wallH), 2, roofH);
  g.drawImage(buildRoof(a.roofs, ROOF_OF[spec.wall] !== undefined ? (spec.roofColor ?? ROOF_OF[spec.wall]) : 0, w, roofH), 0, 0);
  const baseY = roofH + wallH;
  const cx = Math.floor(w / 2);
  const dk = spec.door ?? 0, dn = spec.doors ?? 1;
  const dx0 = cx - 8 * dn;
  for (let i = 0; i < dn; i++) {
    g.drawImage(a.doors, 16 + 32 * dk, 13, 16, 19, dx0 + i * 16, baseY - 19, 16, 19);
    g.drawImage(a.doors, 16 + 32 * dk, 197, 16, 9, dx0 + i * 16, baseY - 28, 16, 9);
  }
  if (spec.sign) {
    const s = sign(spec.sign);
    g.drawImage(s, cx - (s.width >> 1), baseY - 28 - 2 - s.height);
  }
  return { canvas: c, w, h, baseY, doorCx: cx, doorW: 16 * dn };
}

/**
 * Интерьер: spec = { fw, fh, floor, wall, items:[{s,x,y}], exitX? }.
 * Пол начинается с (16,32): все координаты кратны 16, поэтому сетка поиска пути совпадает.
 */
export function buildInterior(a, spec) {
  const fw = spec.fw * 16, fh = spec.fh * 16;
  const W = fw + 32, H = fh + 64;
  const [c, g] = mk(W, H);
  const kit = a.walls[spec.wall];
  const [fx, fy] = FLOORS[spec.floor] || FLOORS.woodBrown;
  // пол
  for (let y = 0; y < fh; y += 16) for (let x = 0; x < fw; x += 16) g.drawImage(a.interiors, fx, fy, 16, 16, 16 + x, 32 + y, 16, 16);
  // боковые стенки: вертикальная кромка
  const side = (x, mirror) => {
    g.save();
    if (mirror) { g.translate(x + 8, 0); g.scale(-1, 1); } else g.translate(x, 0);
    for (let y = 0; y < fh; y += 16) g.drawImage(kit, 20, 112, 8, 16, 0, 32 + y, 8, 16);
    g.restore();
  };
  side(8, false); side(W - 16, true);
  // задняя стена (кромка + внутренняя грань) и передняя
  hband(g, kit, 20, 20, 28, 8, 40, 8, 4, W - 16, 28);
  hband(g, kit, 20, 132, 28, 8, 40, 8, H - 32, W - 16, 28);
  // дверь выхода на лицевой стене
  const ex = spec.exitX != null ? spec.exitX * 16 : Math.floor(W / 2);
  if (!spec.noExit) g.drawImage(a.doors, 16 + 32 * (spec.exitDoor ?? 2), 13, 16, 19, ex - 8, H - 4 - 19, 16, 19);
  return { canvas: c, W, H, floor: { x: 16, y: 32, w: fw, h: fh }, exit: { x: ex, y: 32 + fh } };
}

export function drawInt(g, img, name, x, y) {
  const [sx, sy, w, h] = INT[name];
  g.drawImage(img, sx, sy, w, h, Math.round(x - (w >> 1)), Math.round(y - h), w, h);
}
