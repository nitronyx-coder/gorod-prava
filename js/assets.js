// Загрузка картинок.
import { WALL_FILES } from './housing.js';

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Не удалось загрузить ' + url));
    img.src = url;
  });
}

export const PREMADE_IDS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10'];

export const EXTRA_IDS = ['x01', 'x02', 'x03', 'x04', 'x05', 'x06', 'x07', 'x08'];   // прохожие, собраны из слоёв пака

export async function loadAssets() {
  const base = 'assets/smallburg/';
  const h = base + 'housing/';
  const walls = {};
  const premades = {};
  const extras = {};
  const [terrain, outside, outsideShadow, stall, stallShadow, roofs, doors, interiors, stairs] = await Promise.all([
    loadImage(base + 'terrain.png'),
    loadImage(base + 'outside.png'),
    loadImage(base + 'outside_shadows.png'),
    loadImage(base + 'market_stall.png'),
    loadImage(base + 'market_stall_shadow.png'),
    loadImage(h + 'roofs.png'),
    loadImage(h + 'doors.png'),
    loadImage(h + 'interiors.png'),
    loadImage(h + '../stairs.png'),
    ...WALL_FILES.map(async n => { walls[n] = await loadImage(h + 'walls/' + n + '.png'); }),
    ...PREMADE_IDS.map(async id => {
      const [idle, walk] = await Promise.all([loadImage(`${base}premades/p${id}_idle.png`), loadImage(`${base}premades/p${id}_walk.png`)]);
      premades[id] = { idle, walk };
    }),
    ...EXTRA_IDS.map(async id => {
      try {
        const [idle, walk] = await Promise.all([loadImage(`${base}extras/${id}_idle.png`), loadImage(`${base}extras/${id}_walk.png`)]);
        extras[id] = { idle, walk };
      } catch (e) { /* прохожие необязательны */ }
    }),
  ]);
  return { terrain, outside, outsideShadow, stall, stallShadow, premades, extras, housing: { roofs, doors, interiors, stairs, walls } };
}
