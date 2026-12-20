// Сохранение в localStorage. Любая ошибка (приватный режим, запрет) не должна ломать игру.
const KEY = 'kuquk-qalasy-v2';

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) || {} : {};
  } catch (e) {
    return {};
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}
