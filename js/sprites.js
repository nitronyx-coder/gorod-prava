// Координаты спрайтов на листе assets/smallburg/outside.png (512×478).
// Тот же прямоугольник лежит на листе теней outside_shadows.png.
// foot — нижний центр спрайта; col = [dx, dy, w, h] — прямоугольник столкновения относительно foot.
export const OBJ = {
  treeBig:   { x: 118, y: 144, w: 34, h: 44, col: [-6, -6, 12, 6] },
  treeCone:  { x: 18,  y: 133, w: 13, h: 26, col: [-3, -4, 6, 4] },
  treeCyl:   { x: 50,  y: 134, w: 11, h: 25, col: [-3, -4, 6, 4] },
  treeClus:  { x: 80,  y: 134, w: 16, h: 25, col: [-3, -4, 6, 4] },
  treeTall:  { x: 24,  y: 176, w: 15, h: 31, col: [-3, -4, 6, 4] },
  treeRound: { x: 52,  y: 178, w: 23, h: 29, col: [-4, -5, 8, 5] },
  treeCone2: { x: 87,  y: 176, w: 17, h: 31, col: [-3, -4, 6, 4] },
  bushA:     { x: 96,  y: 80,  w: 16, h: 31, col: [-5, -4, 10, 4] },
  bushB:     { x: 128, y: 80,  w: 16, h: 31, col: [-5, -4, 10, 4] },
  lamp:      { x: 276, y: 372, w: 8,  h: 26, col: [-2, -3, 4, 3] },
  lampB:     { x: 337, y: 374, w: 10, h: 24, col: [-2, -3, 4, 3] },
  signA:     { x: 176, y: 424, w: 11, h: 22, col: [-2, -3, 4, 3] },
  signB:     { x: 240, y: 424, w: 16, h: 22, col: [-2, -3, 4, 3] },
  mailbox:   { x: 372, y: 353, w: 8,  h: 14, col: [-3, -3, 6, 3] },
  potA:      { x: 291, y: 261, w: 11, h: 24, col: [-4, -4, 8, 4] },
  potB:      { x: 323, y: 261, w: 11, h: 24, col: [-4, -4, 8, 4] },
  statue:    { x: 150, y: 371, w: 21, h: 23, col: [-8, -5, 16, 5] },
  // фонтан: 4 кадра анимации, ближний край — колонка кадров по x
  fountain:  { frames: [[20, 372], [52, 372], [84, 372], [116, 372]], w: 24, h: 25, col: [-10, -8, 20, 8], ms: 140 },
};

// Плоские детали на земле (цветы), рисуются в статический слой.
export const FLAT = [
  { x: 226, y: 147, w: 28, h: 11 },
  { x: 226, y: 163, w: 28, h: 11 },
  { x: 226, y: 179, w: 28, h: 11 },
  { x: 226, y: 195, w: 28, h: 11 },
  { x: 293, y: 148, w: 6, h: 7 },
  { x: 293, y: 164, w: 6, h: 7 },
  { x: 309, y: 148, w: 5, h: 6 },
  { x: 309, y: 164, w: 5, h: 6 },
  { x: 293, y: 180, w: 6, h: 6 },
  { x: 293, y: 196, w: 6, h: 7 },
  { x: 293, y: 212, w: 6, h: 7 },
];

// Мебель и предметы: лист assets/smallburg/housing/interiors.png (1024×512). [x, y, w, h]; ножки — нижний центр.
export const INT = {
  sofaBlue: [16, 17, 32, 15], sofaGreen: [48, 17, 32, 15], sofaRed: [16, 33, 32, 15],
  sofaOrange: [48, 33, 32, 15], sofaPurple: [16, 49, 32, 15], sofaGrey: [48, 49, 32, 15],
  deskO: [424, 48, 32, 16], deskW: [504, 48, 32, 16], deskSO: [464, 48, 16, 16], deskSW: [544, 48, 16, 16],
  tableTallO: [432, 77, 16, 35], tableTallW: [512, 77, 16, 35],
  chairBlue: [290, 44, 11, 20], chairGreen: [306, 44, 11, 20], chairPurple: [322, 44, 11, 20],
  chairRed: [355, 44, 11, 20], chairOrange: [371, 44, 11, 20], chairGrey: [387, 44, 11, 20],
  shelfA: [128, 156, 16, 20], shelfB: [128, 188, 16, 20], shelfThin: [96, 156, 9, 20],
  cabinetA: [160, 160, 16, 16], cabinetB: [160, 192, 16, 16], wardrobe: [432, 204, 16, 20], chest: [401, 213, 12, 11],
  monitor: [160, 97, 16, 13],
  bedGreen: [591, 215, 17, 29], bedPurple: [623, 215, 17, 29], bedDouble: [675, 215, 24, 29],
  ladder: [29, 28, 20, 23],          // лист stairs.png
};
export const INT_SRC = { ladder: 'stairs' };

export const TREES =['treeBig', 'treeCone', 'treeCyl', 'treeClus', 'treeTall', 'treeRound', 'treeCone2'];
