// Общие константы игры.
export const TILE = 16;                 // размер клетки пака в пикселях
export const GRASS = '#8FDE5D';         // цвет травы пака
export const MIN_LOGICAL_PHONE = 176;   // минимальная логическая сторона на телефоне (экран < 600 px)
export const MIN_LOGICAL = 190;         // то же на больших экранах
export const WATER_FRAME_MS = 600;      // смена кадров воды (кадр 2 = лист со сдвигом +240 px)
export const WATER_DX = 240;

export const HERO = {
  speed: 58,          // px/с
  walkFrames: 6,      // кадров ходьбы на направление
  idleFrames: 2,
  walkMs: 105,        // мс на кадр ходьбы
  idleMs: 520,
  footW: 8,           // ширина «ступней» для столкновений
  footH: 5,
  frame: 64,          // размер кадра в листе
  anchorX: 31,        // точка ног в кадре
  anchorY: 41,
  // порядок рядов листа: 0 — вправо, 1 — влево, 2 — вниз, 3 — вверх
  DIR_RIGHT: 0, DIR_LEFT: 1, DIR_DOWN: 2, DIR_UP: 3,
};

// Палитра интерфейса (подобрана под пак: оранжевая дорожка, зелень, синяя вода)
export const PAL = {
  ink: '#2a2f4a',
  panel: '#3b4166',
  panelLight: '#5b6396',
  cream: '#FFF1D6',
  gold: '#FFD166',
  orange: '#F2A65E',
  brown: '#8a4b3a',
  red: '#d9534f',
  green: '#6fcf6a',
  blue: '#4DA6FF',
};
