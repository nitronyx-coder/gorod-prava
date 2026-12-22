// Точка входа: загрузка, целочисленный масштаб, сцены (город / интерьеры), экраны и главный цикл.
import { MIN_LOGICAL, MIN_LOGICAL_PHONE, PAL, HERO } from './config.js';
import { loadAssets, PREMADE_IDS, EXTRA_IDS } from './assets.js';
import { Ambient, Walker, pathSpots, isEvening } from './ambient.js';
import { Town, Interior } from './world.js';
import { ROOF_OF } from './housing.js';
import { Player } from './player.js';
import { Npc, assignResidents } from './npc.js';
import { Input } from './input.js';
import { Sound, Speech, VoiceFiles, voiceProfile } from './audio.js';
import { loadSave, writeSave } from './save.js';
import { Game } from './game.js';
import { Quiz } from './quiz.js';
import {
  HERO_CHOICES, heroLayout, drawHero, confirmLayout, drawConfirm, journalState, drawJournal, drawFinal, drawShop, drawIntro,
} from './screens.js';
import {
  drawTopButtons, drawTouchControls, drawPlaceLabel, drawMessage, drawTestScreen, topButtons, hit,
  drawHud, drawMinimap, buildMinimap, minimapRect, drawMarker, drawGoalArrow, drawDialog, drawStart, startLayout, startFocus,
} from './ui.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const nameEl = document.getElementById('name');

// ---------- целочисленный масштаб ----------
// Масштаб — целое число физических пикселей на пиксель игры (при dpr 2 это ×4 = «×2 в CSS-пикселях»):
// наибольшее, при котором короткая сторона логического экрана не меньше порога (176 на телефоне, 190 на ПК).
// Остаток (до sd−1 физ. пикселей) делится поровну по краям, поэтому пиксели всегда квадратные и чёткие.
const view = { S: 2, offX: 0, offY: 0, dpr: 1, lw: 195, lh: 422, camX: 0, camY: 0 };

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.max(1, window.innerWidth), cssH = Math.max(1, window.innerHeight);
  const cw = Math.max(1, Math.floor(cssW * dpr)), ch = Math.max(1, Math.floor(cssH * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  canvas.style.width = cw / dpr + 'px';
  canvas.style.height = ch / dpr + 'px';
  const threshold = Math.min(cssW, cssH) < 600 ? MIN_LOGICAL_PHONE : MIN_LOGICAL;
  let sd = 1;
  for (let s = 16; s >= 1; s--) {
    if (Math.min(Math.floor(cw / s), Math.floor(ch / s)) >= threshold) { sd = s; break; }
  }
  view.dpr = dpr;
  view.S = sd;
  view.lw = Math.floor(cw / sd);
  view.lh = Math.floor(ch / sd);
  view.offX = Math.floor((cw - view.lw * sd) / 2);
  view.offY = Math.floor((ch - view.lh * sd) / 2);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

function fail(err) {
  console.error(err);
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:#FFF1D6;font:700 18px "PT Sans",sans-serif;background:#2a2f4a';
  d.textContent = 'Ойын жүктелмеді. Бетті жаңартып көріңіз.';
  document.body.appendChild(d);
}

async function loadFonts() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('400 10px "PT Sans"', 'ӘәҒғ'),
        document.fonts.load('700 10px "PT Sans"', 'ӘәҒғ'),
      ]),
      new Promise(r => setTimeout(r, 4000)),
    ]);
  } catch (e) { /* шрифт всё равно подставится системный */ }
}

const getJson = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
const cleanName = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);

async function boot() {
  const [a, map, bdefs, idefs, npcData, quests, story] = await Promise.all([
    loadAssets(),
    getJson('content/map_town.json'),
    getJson('content/buildings.json'),
    getJson('content/interiors.json'),
    getJson('content/npcs.json'),
    getJson('content/quests.json'),
    getJson('content/story.json'),
    loadFonts(),
  ]);
  const save = loadSave();

  // ---------- состояние игры ----------
  const G = new Game(quests);
  if (save.hero && HERO_CHOICES.includes(save.hero.id) && cleanName(save.hero.name)) {
    G.hero = { id: save.hero.id, name: cleanName(save.hero.name) };
    G.fromJSON(save.game);
  }
  if (params.has('skip') && !G.hero) {                    // для проверок: без выбора героя
    const id = HERO_CHOICES.includes(params.get('hero')) ? params.get('hero') : HERO_CHOICES[0];
    G.hero = { id, name: cleanName(params.get('name')) || 'Тест' };
  }
  const hadSave = !!(save.hero && G.hero && save.hero.id === G.hero.id);

  const town = new Town(a, map, bdefs);
  const minimap = buildMinimap(town, ROOF_OF);
  const interiors = {};
  let residents = [], resOf = {}, worldReady = false;

  const player = new Player(a.premades[G.hero ? G.hero.id : HERO_CHOICES[0]], town.spawn.x, town.spawn.y);

  // ---------- живой мир: время суток, свет, прохожие ----------
  const lampPts = (map.objects || []).filter(o => o.s === 'lamp' || o.s === 'lampB').map(o => ({ x: o.x * 16, y: o.y * 16 - 22 }));
  const doorPts = Object.values(town.buildings).map(b => ({ x: b.cx, y: b.baseY - 6 }));
  const ambient = new Ambient(town, lampPts, doorPts);
  const walkers = [];
  let spots = [];
  let todForce = null;                                   // только для проверок и ролика (?dev)
  const todTarget = () => (todForce !== null ? todForce : G.hero ? Math.min(1, G.cluesFound() / Math.max(1, G.cluesTotal())) : 0);
  let tod = todTarget();
  spots = pathSpots(town);
  EXTRA_IDS.forEach((id, i) => {
    if (!a.extras[id] || !spots.length) return;
    const s = spots[Math.floor(Math.random() * spots.length)];
    walkers.push(new Walker(a.extras[id], s.x, s.y, i + 1));
  });

  /** Жители зависят от выбранного героя (герой — один из 10 готовых персонажей). Вызывается один раз. */
  function setupWorld(heroId) {
    if (worldReady) return;
    worldReady = true;
    residents = assignResidents(npcData, heroId, PREMADE_IDS);
    resOf = Object.fromEntries(residents.map(r => [r.id, r]));
    for (const r of residents) if (r.place === 'town') town.npcs.push(new Npc(r, a.premades, r.x * 16, r.y * 16));
    for (const n of town.npcs) town.colliders.push([n.x - 5, n.y - 4, 10, 4]);
    town.buildWalkGrid();
    player.walkImg = a.premades[heroId].walk;
    player.idleImg = a.premades[heroId].idle;
  }

  function getInterior(id) {
    if (interiors[id]) return interiors[id];
    const spec = idefs[id];
    const it = new Interior(a, id, spec);
    // второй этаж (akimat2, library2): тот же житель, что и на первом
    const res = residents.find(r => r.place === id || (/2$/.test(id) && r.place === id.slice(0, -1)));
    if (res && spec.npc) {
      const n = new Npc(res, a.premades, it.floor.x + spec.npc.x, it.floor.y + spec.npc.y);
      it.npcs.push(n);
      it.colliders.push([n.x - 5, n.y - 4, 10, 4]);
      it.buildWalkGrid();
    }
    interiors[id] = it;
    return it;
  }

  // ---------- сцена ----------
  let scene = town;
  const sceneId = () => (scene === town ? 'town' : scene.id);
  if (G.hero) {
    setupWorld(G.hero.id);
    const sv = save.scene;
    if (hadSave && sv && sv !== 'town' && idefs[sv]) scene = getInterior(sv);
    if (hadSave && save.pos && Number.isFinite(save.pos.x) && Number.isFinite(save.pos.y) && !player.blocked(save.pos.x, save.pos.y, scene)) {
      player.x = save.pos.x; player.y = save.pos.y; player.dir = save.pos.dir ?? player.dir;
    } else {
      player.x = scene.spawn.x; player.y = scene.spawn.y;
    }
    if (params.has('at') && town.buildings[params.get('at')]) {   // для проверок: ?at=court
      const b = town.buildings[params.get('at')];
      scene = town; player.x = b.spawn.x; player.y = b.spawn.y + 10;
    }
  }

  const input = new Input(canvas, view, { forceTouch: params.has('touch') });
  const sound = new Sound();
  sound.muted = !!save.muted;
  const speech = new Speech();
  const vfiles = new VoiceFiles(sound);                  // готовая озвучка (Piper, казахский): assets/voice/*.mp3
  vfiles.load();
  const voiceOn = save.voice === undefined ? true : !!save.voice;
  speech.on = voiceOn;                                   // речь устройства — только если нет файлов и есть казахский голос
  vfiles.on = voiceOn;
  const voiceAvail = () => vfiles.available || speech.available;
  /** Сказать реплику: сначала готовая запись по ключу, иначе голос устройства. */
  function sayLine(key, text) {
    if (vfiles.available) { if (vfiles.play(key)) return; vfiles.stop(); }
    speech.say(text);
  }
  const stopVoice = () => { vfiles.stop(); speech.stop(); };
  G.story = story;
  const unlock = () => sound.unlock();
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);

  const ui = {
    screen: params.has('skip') ? 'world' : 'start',        // start | hero | world | journal | final
    testOpen: params.has('test'), msg: null, marker: null, dialog: null, fade: null,
    lock: false, confirm: false, resetting: false, menuSel: 0,
  };
  // на стартовом экране фоном всегда площадь; сохранённое место вернём при нажатии «Жалғастыру»
  let resume = null;
  if (ui.screen === 'start') {
    resume = { scene, x: player.x, y: player.y, dir: player.dir };
    // герой стоит спиной к зрителю перед дверью суда (камера на стартовом экране ставит дверь в нужную точку)
    const cb = town.buildings.court;
    scene = town; player.x = cb.spawn.x; player.y = cb.spawn.y + 14; player.dir = HERO.DIR_UP;
  }
  const hs = { sel: 0 };
  const js = journalState();
  const quiz = new Quiz();
  let journalL = null, finalL = null, talkNpc = null;

  const showMsg = (text, ms = 2200) => { ui.msg = { text, until: performance.now() + ms }; };
  const hint = () => showMsg(input.touchMode ? 'Жүру үшін экранды басыңыз' : 'WASD — жүру · E — сөйлесу · J — дәптер', 6500);
  // экран проверки казахских букв (клавиша L) — только для разработчика: ?test или ?dev в адресе
  if (params.has('test') || params.has('dev')) input.onToggleTest = () => { if (ui.screen === 'world' && !quiz.active) { ui.testOpen = !ui.testOpen; sound.click(); } };
  if (ui.screen === 'world') hint();

  // ---------- сохранение ----------
  let lastSavedKey = '', lastSaveAt = 0;
  const persist = (now, force = false) => {
    if (ui.resetting || !G.hero || ui.screen === 'start' || ui.screen === 'hero') return;
    if (!force && now - lastSaveAt < 1500) return;
    lastSaveAt = now;
    const key = [sceneId(), Math.round(player.x), Math.round(player.y), sound.muted, speech.on, G.rev, G.hero.id].join();
    if (!force && key === lastSavedKey) return;
    lastSavedKey = key;
    writeSave({
      muted: sound.muted, voice: speech.on, hero: G.hero, game: G.toJSON(),
      scene: sceneId(), pos: { x: Math.round(player.x), y: Math.round(player.y), dir: player.dir },
    });
  };
  window.addEventListener('pagehide', () => persist(performance.now(), true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(performance.now(), true); });

  // ---------- переходы между сценами (затемнение) ----------
  function goTo(next, x, y, dir) {
    if (ui.fade) return;
    ui.fade = { t0: performance.now(), dur: 180, phase: 'out', next, x, y, dir };
    player.path = null;
  }
  function updateFade(now) {
    const f = ui.fade;
    if (!f) return 0;
    const p = Math.min(1, (now - f.t0) / f.dur);
    if (f.phase === 'out') {
      if (p >= 1) {
        scene = f.next; player.x = f.x; player.y = f.y; player.dir = f.dir; player.moving = false; player.path = null;
        ui.dialog = null; ui.marker = null;
        ui.lock = true;                    // следующий переход — только после того, как игрок отпустит управление
        persist(now, true);
        f.phase = 'in'; f.t0 = now;
      }
      return p;
    }
    if (p >= 1) { ui.fade = null; return 0; }
    return 1 - p;
  }

  function checkTriggers() {
    if (ui.fade || ui.dialog || ui.lock || !player.moving) return;
    const t = scene.triggerAt(player.x, player.y);
    if (!t) return;
    if (t.dir === 'up' && player.dir !== HERO.DIR_UP) return;
    if (t.dir === 'down' && player.dir !== HERO.DIR_DOWN) return;
    sound.door();
    if (t.type === 'door') {
      const it = getInterior(t.id);
      goTo(it, it.spawn.x, it.spawn.y, HERO.DIR_UP);
    } else if (t.type === 'exit') {
      const b = town.buildings[t.id];
      goTo(town, b.spawn.x, b.spawn.y, HERO.DIR_DOWN);
    } else if (t.type === 'stairs') {
      const it = getInterior(t.id);
      goTo(it, it.floor.x + t.arrive.x, it.floor.y + t.arrive.y, HERO.DIR_DOWN);
    }
  }

  // ---------- диалоги ----------
  // {name} — имя героя; {court}, {library} … — имена жителей (зависят от выбранного героя)
  const sub = (s, extra = {}) => String(s).replace(/\{(\w+)\}/g, (m, k) => {
    if (k === 'name') return G.hero ? G.hero.name : '';
    if (extra[k] !== undefined) return extra[k];
    if (resOf[k]) return resOf[k].shownName;
    return m;
  });
  const genderOf = r => npcData.genders[r.premade] || 'f';

  /** Страница сюжета с говорящим: n = 'narrator' или id жителя. */
  function spk(n, t, vk = null) {
    const r = resOf[n];
    if (n === 'narrator' || !r) return { text: sub(t), name: story.ui.narrator, role: null, prof: voiceProfile('narrator', 'f'), vk };
    return { text: sub(t), name: r.shownName, role: r.role, prof: voiceProfile(r.id, genderOf(r)), vk };
  }

  function setDialogPage(d, now) {
    const p = d.pages[d.page];
    let vk = d.keys ? d.keys[d.page] : null;
    if (typeof p === 'string') { d.text = p; d.name = d.baseName; d.role = d.baseRole; d.prof = d.baseProf; }
    else { d.text = p.text; d.name = p.name; d.role = p.role; d.prof = p.prof; if (p.vk) vk = p.vk; }
    d.t0 = now; d.vi = 0; d.rate = 26;
    // текст печатается в темпе голоса, чтобы реплика не обрывалась, пока игрок дочитывает
    vfiles.onDuration = sec => { if (ui.dialog === d && d.text.length) d.rate = Math.max(26, Math.min(110, (sec * 1000 * 0.92 - 300) / d.text.length)); };
    sayLine(vk, d.text);
  }
  function openDialogPages(name, role, pages, onClose = null, npc = null, keys = null) {
    const prof = npc ? voiceProfile(npc.id, genderOf(npc.res)) : voiceProfile('narrator', 'f');
    ui.dialog = { name, role, baseName: name, baseRole: role, baseProf: prof, pages, keys, page: 0, text: '', npc, onClose };
    setDialogPage(ui.dialog, performance.now());
    player.path = null;
    sound.click();
  }
  function advanceDialog(now) {
    const d = ui.dialog;
    if (!d) return;
    const rate = d.rate || 26;
    if ((now - d.t0) / rate < d.text.length) { d.t0 = now - d.text.length * rate; return; }   // допечатать
    if (d.page + 1 < d.pages.length) { d.page++; setDialogPage(d, now); sound.click(); return; }
    ui.dialog = null; sound.click(); stopVoice();
    if (d.onClose) d.onClose();
  }

  /** Вступление: четыре кадра над городом (день → вечер → ночь), затем разговор с судьёй. */
  let introL = null;
  function startIntro() {
    ui.screen = 'intro';
    ui.intro = { i: 0, t0: performance.now(), doneAt: 0 };
    todForce = story.intro[0].tod; tod = todForce;
    scene = town;
    sayLine('intro-0', story.intro[0].text);
  }
  function introNext(now) {
    const it = ui.intro;
    if (!it) return;
    if (it.i + 1 >= story.intro.length) { endIntro(); return; }
    it.i++; it.t0 = now; it.doneAt = 0;
    todForce = story.intro[it.i].tod;
    sound.click();
    sayLine('intro-' + it.i, story.intro[it.i].text);
  }
  function endIntro() {
    ui.intro = null; todForce = null; stopVoice();
    ui.screen = 'world';
    sound.click();
    openStory();
  }
  function introTap(x, y, now) {
    const it = ui.intro, sl = it && story.intro[it.i];
    if (!sl) return;
    if (introL && introL.skip && hit(introL.skip, x, y, 3)) { endIntro(); return; }
    if ((now - it.t0) / 30 < sl.text.length) { it.t0 = now - sl.text.length * 30; return; }   // допечатать
    introNext(now);
  }

  /** Предыстория: что случилось и что делать. */
  function openStory() {
    G.markSeen('prologue');
    openDialogPages(story.ui.narrator, null, story.prologue.map((p, i) => spk(p.n, p.t, 'pro-' + i)), hint);
    if (ui.dialog) ui.dialog.story = true;                 // пока идёт предыстория — тревожная музыка
  }

  /** Улика блока: реплика жителя и строка «Дәлел n/12». */
  function cluePages(idx) {
    const b = G.blocks[idx], c = story.clues[b.id];
    if (!c || !resOf[b.npc]) return [];
    const head = sub(story.ui.clue, { n: G.cluesFound(), total: G.cluesTotal(), title: c.title });
    return [spk(b.npc, c.t, 'clue-' + b.id), spk('narrator', head)];
  }

  // ---------- дүкен ----------
  let shopL = null;
  function openShop() { ui.screen = 'shop'; sound.click(); }
  function shopTap(x, y) {
    if (!shopL) return;
    if (hit(shopL.close, x, y, 3)) { ui.screen = 'world'; sound.click(); persist(performance.now(), true); return; }
    for (const r of shopL.rows) {
      if (!hit(r.rect, x, y, 1)) continue;
      const res = G.buy(r.id);
      if (res === 'ok') { sound.coin(); showMsg(story.shop.bought, 1400); persist(performance.now(), true); }
      else { sound.error(); showMsg(res === 'poor' ? story.shop.poor : story.shop.full, 1600); }
      return;
    }
  }

  // ---------- задания ----------
  // задания (вопросы и разборы) не озвучиваются — только диалоги и вступление
  function openJournal() { ui.screen = 'journal'; js.detail = null; js.page = 0; sound.click(); }

  function runBlock(idx) {
    const b = G.blocks[idx];
    if (b.final && !G.final) G.startFinal();
    const ask = () => {
      const q = G.nextQuestion(idx);
      if (!q) { finishBlock(idx); return; }
      const st = G.stats(idx);
      const tip = G.useItem('hint');                       // купленный «Кітап кеңесі»: покажет страницу учебника
      quiz.open({
        q, hintRef: tip ? q.ref : null, title: b.final ? 'Қорытынды отырыс' : b.title, index: st.answered + 1, total: st.total,
        onSubmit: correct => {
          const info = b.final ? G.answerFinal(q, correct) : G.answer(idx, q, correct);
          info.bedelAfter = G.bedel;
          if (correct) sound.success(); else sound.error();
          persist(performance.now(), true);
          return info;
        },
        onNext: ask,
        onClose: () => quiz.close(),
        onDeny: () => sound.error(),
      });
    };
    ask();
  }

  function finishBlock(idx) {
    quiz.close();
    const b = G.blocks[idx], T = G.text, npc = talkNpc;
    if (b.final) {
      // эпилог: судья подводит итог, затем экран результата
      sound.fanfare();
      G.markSeen('epilogue');
      openDialogPages(story.ui.narrator, null, story.epilogue.map((p, i) => spk(p.n, p.t, 'epi-' + i)), () => { ui.screen = 'final'; });
      return;
    }
    const st = G.stats(idx), passed = G.passed(idx);
    let text, after = null, extra = [];
    if (passed) {
      const ni = G.currentIndex();
      const nb = ni >= 0 ? G.blocks[ni] : null;
      text = nb && nb.final ? sub(T.passFinal, { good: st.good, total: st.total })
        : sub(T.pass, { good: st.good, total: st.total, next: nb ? nb.title : '' });
      sound.success();
      extra = cluePages(idx);
      if (extra.length) { G.markSeen(b.id); setTimeout(() => sound.clue(), 500); }
    } else {
      text = sub(T.review, { good: st.good, total: st.total });
      after = openJournal;
    }
    if (npc) openDialogPages(npc.name, npc.res.role, [text, ...extra], after, npc);
    else if (after) after();
  }

  function retryQuestion(qid) {
    const q = G.qs.get(qid);
    quiz.open({
      q, title: 'Қателерді түзету', index: 0, total: 0,
      onSubmit: correct => {
        const info = G.retry(q, correct);
        info.bedelAfter = G.bedel;
        if (correct) sound.success(); else sound.error();
        persist(performance.now(), true);
        return info;
      },
      onNext: () => { quiz.close(); js.detail = null; },
      onClose: () => quiz.close(),
      onDeny: () => sound.error(),
    });
  }

  /** Разговор с жителем: решает, что он скажет — приветствие, отказ, вопросы или итоговая реплика. */
  function talkTo(npc) {
    talkNpc = npc;
    const res = npc.res, T = G.text;
    const idx = G.pickBlock(npc.id, sceneId());
    const say = (pages, onClose = null, keys = null) => openDialogPages(npc.name, res.role, pages.map(p => (typeof p === 'string' ? sub(p, extra) : p)), onClose, npc, keys);
    let extra = {};
    const hk = 'hello-' + npc.id;
    if (idx < 0) { say([res.hello], null, [hk]); return; }
    const b = G.blocks[idx], st = G.status(idx);
    // торговка: пока её задание закрыто или уже пройдено — открывает дүкен (покупки за ақша)
    if (npc.id === 'market' && (st === 'locked' || (st === 'done' && G.seen[b.id]))) { say([story.shop.hello], openShop, ['shop-hello']); return; }
    if (st === 'locked') {
      const cur = G.blocks[G.currentIndex()];
      extra = { prev: cur ? cur.title : '' };
      say([b.final ? T.finalLocked : T.locked]);
      return;
    }
    if (st === 'done') {
      if (b.final) say([T.finalDone], () => { ui.screen = 'final'; });
      else {
        // тот же житель ждёт и на другом этаже (например, библиотекарь — на втором): подсказываем подняться
        const up = G.blocks.findIndex((x, i) => i !== idx && !x.final && x.npc === b.npc && x.scene !== b.scene && G.status(i) === 'available');
        // улика могла не прозвучать, если блок закрыт через исправление ошибок в дневнике
        const late = !G.seen[b.id] ? cluePages(idx) : [];
        if (late.length) { G.markSeen(b.id); setTimeout(() => sound.clue(), 400); }
        const base = up >= 0 && T.upstairs && !/қабат/.test(b.done) ? [b.done, T.upstairs] : [b.done];
        say([...base, ...late], null, ['bd-' + b.id]);
      }
      return;
    }
    if (st === 'review') {
      const s = G.stats(idx);
      extra = { good: s.good, total: s.total };
      say([T.review], openJournal);
      return;
    }
    if (G.bedel <= 0 && !b.final) { say([T.noBedel], openJournal); return; }
    const pages = st === 'available' ? [res.hello, b.final ? T.finalIntro : b.intro] : [T.resume];
    say(pages, () => runBlock(idx), st === 'available' ? [hk, 'bi-' + b.id] : null);
  }

  const nearestNpc = () => scene.npcs.find(n => n.near(player.x, player.y)) || null;

  // ---------- выбор героя ----------
  function openHero() {
    ui.screen = 'hero'; hs.sel = 0; nameEl.value = '';
    sound.unlock(); sound.click();
  }
  function confirmHero() {
    const id = HERO_CHOICES[hs.sel];
    const name = cleanName(nameEl.value) || 'Студент';
    G.reset();
    G.hero = { id, name };
    setupWorld(id);
    nameEl.blur();
    nameEl.style.display = 'none';
    scene = town; player.x = town.spawn.x; player.y = town.spawn.y; player.dir = HERO.DIR_DOWN; player.path = null;
    resume = null;
    ui.screen = 'world';
    sound.unlock(); sound.click();
    persist(performance.now(), true);
    startIntro();
  }
  nameEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); if (ui.screen === 'hero') confirmHero(); }
  });
  function syncNameInput() {
    if (ui.screen !== 'hero' || ui.fade) { if (nameEl.style.display !== 'none') nameEl.style.display = 'none'; return; }
    const r = heroLayout(view).nameBox, k = view.S / view.dpr;
    nameEl.style.display = 'block';
    nameEl.style.left = (view.offX + r.x * view.S) / view.dpr + 'px';
    nameEl.style.top = (view.offY + r.y * view.S) / view.dpr + 'px';
    nameEl.style.width = r.w * k + 'px';
    nameEl.style.height = r.h * k + 'px';
    nameEl.style.fontSize = Math.max(16, Math.round(r.h * k * 0.55)) + 'px';
  }

  // ---------- старт, новая игра, копирование ----------
  function onStart() {
    if (G.hero) {
      if (resume) { scene = resume.scene; player.x = resume.x; player.y = resume.y; player.dir = resume.dir; resume = null; }
      ui.screen = 'world';
      sound.unlock(); sound.click();
      hint();
    } else openHero();
  }
  function newGame() {
    ui.resetting = true;
    writeSave({ muted: sound.muted, voice: speech.on });
    location.reload();
  }
  async function copyResult() {
    const text = G.summaryText();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { /* запасной способ ниже */ }
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-1000px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
    }
    showMsg(ok ? 'Көшірілді! WhatsApp-қа қойыңыз' : 'Көшіру мүмкін болмады', 3200);
  }

  // ---------- нажатия ----------
  const buttons = () => topButtons(view);
  function handleTap(tap) {
    const now = performance.now(), x = tap.sx, y = tap.sy;
    if (ui.testOpen) { ui.testOpen = false; sound.click(); return; }
    if (ui.confirm) {
      const L = confirmLayout(ctx, view);
      if (hit(L.yes, x, y)) newGame();
      else if (hit(L.no, x, y) || !hit(L.box, x, y, 0)) { ui.confirm = false; sound.click(); }
      return;
    }
    if (quiz.active) { quiz.tap(x, y, now); sound.click(); return; }
    if (ui.screen === 'start') {
      const L = startLayout(ctx, view, !!G.hero);
      if (hit(L.btn, x, y, 2)) { ui.menuSel = 0; onStart(); }
      else if (L.btn2 && hit(L.btn2, x, y, 2)) { ui.menuSel = 1; ui.confirm = true; sound.click(); }
      return;
    }
    if (ui.screen === 'hero') {
      const L = heroLayout(view);
      L.cards.forEach((c, i) => { if (hit(c, x, y, 1)) { hs.sel = i; sound.click(); } });
      if (hit(L.btn, x, y, 4)) confirmHero();
      return;
    }
    if (ui.screen === 'journal') {
      const L = journalL;
      if (!L) return;
      if (hit(L.close, x, y, 3)) { if (js.detail) js.detail = null; else ui.screen = 'world'; sound.click(); return; }
      if (js.detail) {
        if (L.back && hit(L.back, x, y, 2)) { js.detail = null; sound.click(); }
        else if (L.retry && hit(L.retry, x, y, 2)) retryQuestion(js.detail);
        return;
      }
      for (const it of L.items) if (hit(it.rect, x, y, 1)) { js.detail = it.id; sound.click(); return; }
      if (L.prev && hit(L.prev, x, y, 2) && js.page > 0) { js.page--; sound.click(); }
      else if (L.next && hit(L.next, x, y, 2)) { js.page++; sound.click(); }
      return;
    }
    if (ui.screen === 'shop') { shopTap(x, y); return; }
    if (ui.screen === 'intro') { introTap(x, y, now); return; }
    if (ui.screen === 'final') {
      const L = finalL;
      if (!L) return;
      if (hit(L.copy, x, y, 2)) { sound.click(); copyResult(); }
      else if (hit(L.back, x, y, 2)) { ui.screen = 'world'; sound.click(); }
      return;
    }
    // ---- мир ----
    if (ui.dialog) {
      const vb = ui.dialog._vbtn;
      if (vb && hit(vb, x, y, 2)) {                         // озвучка: вкл/выкл
        speech.on = !speech.on; vfiles.on = speech.on;
        if (speech.on) { const d = ui.dialog, p = d.pages[d.page]; sayLine((p && p.vk) || (d.keys && d.keys[d.page]), d.text); } else stopVoice();
        sound.click(); persist(now, true);
        return;
      }
      advanceDialog(now);
      return;
    }
    const b = buttons();
    if (hit(b.mute, x, y)) { sound.muted = !sound.muted; sound.click(); persist(now, true); return; }
    if (hit(b.book, x, y)) { openJournal(); return; }
    if (scene === town) {
      const r = minimapRect(view, minimap);
      if (hit(r, x, y, 0)) return;
    }
    // тап по жителю рядом — заговорить
    const npc = scene.npcs.find(n => Math.abs(tap.x - n.x) < 12 && tap.y > n.y - 36 && tap.y < n.y + 4);
    if (npc && npc.near(player.x, player.y, 40)) { talkTo(npc); return; }
    // тап по двери или лестнице: идём к ней и входим
    let tx = tap.x, ty = tap.y;
    for (const t of scene.triggers) {
      const [rx, ry, rw, rh] = t.rect;
      const down = t.dir === 'down';
      const y0 = down ? ry : ry - 34, y1 = down ? ry + rh + 36 : ry + rh;
      if (tap.x >= rx - 6 && tap.x <= rx + rw + 6 && tap.y >= y0 && tap.y <= y1) { tx = rx + rw / 2; ty = ry + rh - 6; break; }
    }
    const path = scene.findPath(player.x, player.y, tx, ty);
    if (path) {
      player.setPath(path);
      ui.marker = { x: path[path.length - 1].x, y: path[path.length - 1].y, t: now };
    }
  }

  function handleAction(now) {
    if (ui.testOpen) { ui.testOpen = false; return; }
    if (ui.confirm) return;
    if (quiz.active) { quiz.action(now); return; }
    if (ui.screen === 'start') { if (ui.menuSel === 1 && G.hero) { ui.confirm = true; sound.click(); } else onStart(); return; }
    if (ui.screen === 'hero') { confirmHero(); return; }
    if (ui.screen === 'intro') { introTap(0, 0, now); return; }
    if (ui.screen === 'journal') { if (js.detail) retryQuestion(js.detail); return; }
    if (ui.screen === 'final') { copyResult(); return; }
    if (ui.dialog) { advanceDialog(now); return; }
    if (ui.fade) return;
    const n = nearestNpc();
    if (n) talkTo(n);
    else { sound.click(); showMsg('Жақын жерде ешкім жоқ'); }
  }

  function handleKey(code) {
    if (quiz.active) { quiz.key(code); return; }
    if (ui.confirm) { if (code === 'Escape') ui.confirm = false; return; }
    if (ui.screen === 'start') {
      if (G.hero && ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(code)) { ui.menuSel = 1 - ui.menuSel; sound.click(); }
      return;
    }
    if (ui.screen === 'intro') { if (code === 'Escape') endIntro(); return; }
    if (code === 'Escape') {
      if (ui.screen === 'journal') { if (js.detail) js.detail = null; else ui.screen = 'world'; }
      else if (ui.screen === 'final' || ui.screen === 'shop') ui.screen = 'world';
    } else if (code === 'KeyJ') {
      if (ui.screen === 'journal') ui.screen = 'world';
      else if (ui.screen === 'world' && !ui.dialog && !ui.fade) openJournal();
    }
  }

  // ---------- цикл ----------
  let last = performance.now(), fps = 60, fpsAcc = 0, fpsN = 0;
  let cost = 0, costAcc = 0, costN = 0;
  const debug = params.has('debug');
  const playerDrawable = { y: 0, draw: (c, cx, cy) => player.draw(c, cx, cy) };

  function goalPoint() {
    if (!G.hero || !worldReady) return null;
    const i = G.currentIndex();
    if (i < 0) return null;
    const b = G.blocks[i];
    if (b.scene === 'town') { const r = resOf[b.npc]; return r ? { x: r.x * 16, y: r.y * 16 } : null; }
    const bd = town.buildings[b.building];
    return bd ? { x: bd.cx, y: bd.baseY } : null;
  }

  function drawWorld(now) {
    playerDrawable.y = player.y;
    const drawables = [playerDrawable];
    for (const n of scene.npcs) { n.drawable.y = n.y; drawables.push(n.drawable); }
    if (scene === town) for (const w of walkers) { w.drawable.y = w.y; drawables.push(w.drawable); }
    // свет и частицы: поверх предметов, под значками (на стартовом экране у меню своя «ночь»)
    drawables.push({ y: 9e6, draw: (c, camX, camY) => {
      if (ui.screen === 'start' || scene !== town) return;
      ambient.drawLight(c, camX, camY, view.lw, view.lh, tod, now);
      ambient.drawParticles(c, camX, camY, view.lw, view.lh, tod, now);
    } });
    // значки над жителями и над зданиями (поверх всего)
    drawables.push({ y: 1e7, draw: (c, camX, camY) => {
      if (ui.screen === 'start' || ui.screen === 'intro') return;
      for (const n of scene.npcs) if (n.marker) drawMarker(c, Math.round(n.x) - camX, n.y - 42 - camY, n.marker, now);
      if (scene === town && G.hero) {
        for (const id of Object.keys(town.buildings)) {
          const st = G.markerForBuilding(id);
          if (st) { const b = town.buildings[id]; drawMarker(c, Math.round(b.cx) - camX, b.topY - 12 - camY, st, now); }
        }
      }
    } });
    scene.draw(ctx, view.camX, view.camY, view.lw, view.lh, now, drawables);

    if (ui.marker) {
      const age = now - ui.marker.t;
      if (age > 700 || !player.path) ui.marker = null;
      else {
        const r = 3 + Math.floor(age / 120) % 3, mx = Math.round(ui.marker.x) - view.camX, my = Math.round(ui.marker.y) - view.camY;
        ctx.fillStyle = PAL.cream;
        for (const [dx, dy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) ctx.fillRect(mx + dx, my + dy, 2, 1);
      }
    }
  }

  function frame(now) {
    const t0 = performance.now();
    const dt = Math.min(50, now - last);
    last = now;
    fpsAcc += dt; fpsN++;
    if (fpsAcc >= 500) { fps = Math.round(1000 / (fpsAcc / fpsN)); fpsAcc = 0; fpsN = 0; }

    const tap = input.consumeTap();
    if (tap) handleTap(tap);
    for (const code of input.consumeKeys()) handleKey(code);
    if (input.consumeAction()) handleAction(now);

    const fadeA = updateFade(now);
    const inWorld = ui.screen === 'world' && !quiz.active;
    const frozen = !inWorld || ui.testOpen || ui.dialog || ui.fade || ui.confirm;
    if (ui.lock && !ui.fade) {
      const v = input.vector();
      if (Math.hypot(v.x, v.y) < 0.2 && !player.path) ui.lock = false;
    }
    if (!frozen) {
      player.update(dt, input.vector(), scene);
      if (player.moving) sound.step();
      checkTriggers();
    } else if (ui.screen === 'start') {
      player.time += dt;
    }
    for (const n of scene.npcs) n.update(dt, player.x, player.y);
    // живой мир: время суток плавно догоняет ход расследования; прохожие гуляют по дорожкам
    tod += (todTarget() - tod) * Math.min(1, dt / 2500);
    ambient.update(dt);
    if (scene === town && ui.screen !== 'final') for (const w of walkers) w.update(dt, town, spots, player.x, player.y, Math.random);
    // музыка по месту и времени суток; «голос» жителя — писк на буквы печатающегося текста
    sound.indoor = scene !== town;
    if (vfiles.playing && !ui.dialog && !quiz.active && ui.screen !== 'intro') stopVoice();   // голос не «залипает» после закрытия окна
    const mname = (ui.screen === 'start' || ui.screen === 'hero') ? 'menu' : ui.screen === 'intro' || (ui.dialog && ui.dialog.story) ? 'dread'
      : quiz.active ? 'quiz' : ui.screen === 'final' ? 'final'
      : scene !== town ? 'indoor' : tod >= 0.85 ? 'dread' : isEvening(tod) ? 'dusk' : 'town';
    if (sound.want !== mname) sound.music(mname);
    const dl = ui.dialog;
    if (dl && dl.prof) {
      const shown = Math.min(dl.text.length, Math.floor((now - dl.t0) / (dl.rate || 26)));
      while (dl.vi < shown) {
        const ch = dl.text[dl.vi];
        if (!vfiles.playing && dl.vi % 2 === 0 && /\p{L}/u.test(ch)) sound.talk(dl.prof, ch);   // «писки» — только если нет настоящей записи
        dl.vi++;
      }
    }
    // значки над жителями: есть новое задание («!») или задание начато («?»)
    if (G.hero) { const sid = sceneId(); for (const n of scene.npcs) n.marker = G.markerFor(G.pickBlock(n.id, sid)); }
    syncNameInput();

    // камера: следует за героем, не выходит за карту; если сцена меньше экрана — по центру
    let startDoor = null;
    if (ui.screen === 'start') {
      // стартовый экран: камера держит дверь суда в заданной точке экрана (слева — меню, справа — здание)
      const f = startFocus(view), bd = town.buildings.court;
      view.camX = Math.max(0, Math.min(Math.max(0, scene.pw - view.lw), Math.round(bd.cx - f.fx)));
      view.camY = Math.max(0, Math.min(Math.max(0, scene.ph - view.lh), Math.round(bd.baseY - f.fy)));
      startDoor = { x: Math.round(bd.cx - view.camX), y: Math.round(bd.baseY - 14 - view.camY) };
    } else if (ui.screen === 'intro' && ui.intro) {
      // вступление: камера плывёт к точке кадра (площадь, дверь суда, герой); картинка — в верхней половине экрана
      const sl = story.intro[ui.intro.i], bd = town.buildings.court;
      const f = sl.focus === 'court' ? { x: bd.cx, y: bd.baseY - 30 } : sl.focus === 'hero' ? { x: player.x, y: player.y - 10 } : { x: 32 * 16, y: 23 * 16 };
      const tx = Math.max(0, Math.min(Math.max(0, scene.pw - view.lw), Math.round(f.x - view.lw / 2)));
      const ty = Math.max(0, Math.min(Math.max(0, scene.ph - view.lh), Math.round(f.y - view.lh * 0.34)));
      if (ui.intro.camX === undefined) { ui.intro.camX = tx; ui.intro.camY = ty; }
      ui.intro.camX += (tx - ui.intro.camX) * Math.min(1, dt / 450);
      ui.intro.camY += (ty - ui.intro.camY) * Math.min(1, dt / 450);
      view.camX = Math.round(ui.intro.camX); view.camY = Math.round(ui.intro.camY);
      const sh = (now - ui.intro.t0) / 30;
      if (sh >= sl.text.length && !vfiles.playing) { if (!ui.intro.doneAt) ui.intro.doneAt = now; else if (now - ui.intro.doneAt > (vfiles.available && vfiles.on ? 1100 : 4200)) introNext(now); }
    } else {
      const cx = player.x - view.lw / 2, cy = player.y - 20 - view.lh / 2;
      view.camX = scene.pw <= view.lw ? -Math.floor((view.lw - scene.pw) / 2) : Math.max(0, Math.min(scene.pw - view.lw, Math.round(cx)));
      view.camY = scene.ph <= view.lh ? -Math.floor((view.lh - scene.ph) / 2) : Math.max(0, Math.min(scene.ph - view.lh, Math.round(cy)));
    }

    // отрисовка
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = PAL.ink;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.S, 0, 0, view.S, view.offX, view.offY);
    ctx.imageSmoothingEnabled = false;
    ctx.beginPath(); ctx.rect(0, 0, view.lw, view.lh); ctx.clip();

    if (ui.testOpen) {
      drawTestScreen(ctx, view);
    } else if (quiz.active) {
      quiz.draw(ctx, view, now);
    } else if (ui.screen === 'hero') {
      drawHero(ctx, view, hs.sel, a.premades, now);
    } else if (ui.screen === 'journal') {
      journalL = drawJournal(ctx, view, G, js, now);
    } else if (ui.screen === 'shop') {
      shopL = drawShop(ctx, view, G, null, now);
    } else if (ui.screen === 'intro' && ui.intro) {
      drawWorld(now);
      const sl = story.intro[ui.intro.i];
      introL = drawIntro(ctx, view, G, sl, Math.floor((now - ui.intro.t0) / 30), ui.intro.i, story.intro.length, now);
    } else if (ui.screen === 'final') {
      finalL = drawFinal(ctx, view, G, now);
    } else {
      drawWorld(now);
      if (ui.screen === 'start') {
        drawStart(ctx, view, now, { hasSave: !!G.hero, sel: ui.menuSel, door: startDoor });
      } else {
        const goal = scene === town ? goalPoint() : null;
        drawPlaceLabel(ctx, scene === town ? 'ҚҰҚЫҚ ҚАЛАСЫ' : scene.spec.title.toUpperCase());
        drawHud(ctx, G, now);
        drawTopButtons(ctx, view, sound.muted, G.mistakes().length);
        if (scene === town) {
          drawMinimap(ctx, view, minimap, player.x, player.y, goal, now);
          if (goal) drawGoalArrow(ctx, view, goal.x, goal.y - 20);
        }
        if (input.touchMode && !ui.dialog) drawTouchControls(ctx, input, !!nearestNpc());
        if (ui.dialog) drawDialog(ctx, view, ui.dialog, now, voiceAvail() ? { on: speech.on } : null);
      }
    }
    if (ui.confirm) drawConfirm(ctx, view);
    if (ui.msg && !ui.testOpen) {
      const left = ui.msg.until - now;
      if (left <= 0) ui.msg = null;
      else drawMessage(ctx, view, ui.msg.text, Math.min(1, left / 400));
    }
    if (fadeA > 0) {
      ctx.fillStyle = `rgba(42,47,74,${fadeA})`;
      ctx.fillRect(0, 0, view.lw, view.lh);
    }
    if (debug) {
      ctx.fillStyle = PAL.cream;
      ctx.font = '8px "PT Sans"';
      ctx.textBaseline = 'top';
      ctx.fillText(`${fps} fps · ${cost.toFixed(1)} ms · ×${view.S} · ${view.lw}×${view.lh} · ${sceneId()} ${Math.round(player.x)},${Math.round(player.y)}`, 4, view.lh - 12);
    }
    persist(now);
    costAcc += performance.now() - t0;
    if (++costN >= 30) { cost = costAcc / costN; costAcc = 0; costN = 0; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // для автоматической проверки (только при ?dev в адресе; игрокам консоль не нужна)
  if (params.has('dev')) {
    window.__gp = {
      get scene() { return scene; }, town, player, view, input, ui, sound, G, quiz, js, hs, getInterior, goTo, talkTo, runBlock,
      openJournal, retryQuestion, advanceDialog, confirmHero, onStart, copyResult, residents: () => residents, a,
      speech, vfiles, story, walkers, ambient, setTod: v => { tod = v; }, forceTod: v => { todForce = v; },
      openDialogPages, spk, cluePages, openStory, openShop, startIntro, setHero: h => { G.hero = h; }, get tod() { return tod; },
      get game() { return G; },
    };
  }
}

boot().catch(fail);
