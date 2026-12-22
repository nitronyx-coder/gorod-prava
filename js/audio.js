// Звук на WebAudio, без файлов: музыка (домбра-подобные щипки и мягкие «пэды», сменяются по месту и времени суток),
// звуки (шаги, двери, успех, ошибка, улика), «голоса» жителей (короткие писки в такт тексту, у каждого свой тембр)
// и необязательное чтение вслух казахским голосом устройства (если он есть). Контекст создаётся после первого жеста.
const midi = m => 440 * Math.pow(2, (m - 69) / 12);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Пентатоника (смещения от тоники в полутонах); prog — смещения основного тона аккордов по тактам.
const PENTA_MAJ = [0, 2, 4, 7, 9];
const PENTA_MIN = [0, 3, 5, 7, 10];
const TRACKS = {
  // день в городе: мажорная пентатоника, живой «галоп» домбры
  town: { bpm: 104, root: 55, scale: PENTA_MAJ, prog: [0, 0, 5, 7, 0, 0, 5, 7], gallop: true, mel: 0.055, bass: 0.05, pad: 0.018, seed: 11 },
  // вечер: ниже, медленнее
  dusk: { bpm: 80, root: 52, scale: PENTA_MIN, prog: [0, 0, 8, 7, 0, 0, 5, 7], gallop: true, mel: 0.05, bass: 0.045, pad: 0.026, seed: 23 },
  // внутри зданий: спокойно, редкие ноты
  indoor: { bpm: 72, root: 60, scale: PENTA_MAJ, prog: [0, 5, 0, 7], gallop: false, mel: 0.04, bass: 0.03, pad: 0.03, seed: 37, sparse: true },
  // вопросы: собранный пульс
  quiz: { bpm: 112, root: 57, scale: PENTA_MIN, prog: [0, 0, 3, 5], gallop: false, mel: 0.032, bass: 0.045, pad: 0.016, seed: 41, sparse: true, pulse: true },
  // меню и вступление: ночь, медленные пэды
  menu: { bpm: 64, root: 50, scale: PENTA_MIN, prog: [0, 8, 5, 7], gallop: false, mel: 0.042, bass: 0.034, pad: 0.035, seed: 53, sparse: true },
  // вступление и ночь расследования: низкий гул, редкое «сердцебиение», тритон и малая секунда, одинокие ноты
  dread: { bpm: 44, root: 50, scale: PENTA_MIN, prog: [0, 0, -2, 0, 0, 1, -2, 0], dread: true, mel: 0.03, bass: 0.075, pad: 0.05, seed: 91 },
  // финал: торжественно
  final: { bpm: 76, root: 50, scale: PENTA_MAJ, prog: [0, 5, 7, 0], gallop: false, mel: 0.05, bass: 0.05, pad: 0.04, seed: 67 },
};

const RHYTHMS = [[0, 2, 4, 6], [0, 3, 4, 6, 7], [0, 2, 3, 4, 6], [0, 4, 6, 7], [0, 1, 2, 4, 6], [0, 2, 4, 5, 6]];

export class Sound {
  constructor() {
    this.ctx = null;
    this._muted = false;
    this.stepAt = 0;
    this.noise = null;
    this.master = null;
    this.musicGain = null;
    this.track = null;            // имя текущей дорожки
    this.want = null;             // какая дорожка нужна (если звук ещё не включён)
    this.timer = null;
    this.mstep = 0;
    this.nextT = 0;
    this.talkAt = 0;
    this.sfxVol = 1;
  }

  get muted() { return this._muted; }
  set muted(v) {
    this._muted = !!v;
    this._applyMute();
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this._muted ? 0 : 1;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0;
        this.duckGain = this.ctx.createGain();
        this.duckGain.gain.value = 1;
        this.musicGain.connect(this.duckGain);
        this.duckGain.connect(this.master);
        const len = this.ctx.sampleRate * 0.12;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        document.addEventListener('visibilitychange', () => {
          if (!this.ctx) return;
          if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
        });
      }
      if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
      if (this.want && !this.track) this.music(this.want);
    } catch (e) { /* звук необязателен */ }
  }

  _applyMute() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this._muted ? 0 : 1, t, 0.05);
  }

  // ---------- примитивы ----------
  tone(freq, dur, type = 'square', vol = 0.06, delay = 0, slideTo = null) {
    if (this._muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol * this.sfxVol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  /** Щипок в духе домбры: треугольник + пила, фильтр закрывается за время затухания. */
  pluck(freq, t, dur, vol) {
    const c = this.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o1.type = 'triangle'; o2.type = 'sawtooth';
    o1.frequency.value = freq; o2.frequency.value = freq * 1.003;
    f.type = 'lowpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(Math.min(5000, freq * 7), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.5), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = c.createGain(); mix.gain.value = 0.5;
    o1.connect(f); o2.connect(mix).connect(f);
    f.connect(g).connect(this.musicGain);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }

  pad(freq, t, dur, vol) {
    const c = this.ctx;
    const g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const det of [-5, 5]) {
      const o = c.createOscillator();
      o.type = 'sine'; o.frequency.value = freq; o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
    f.connect(g).connect(this.musicGain);
  }

  /** Приглушить музыку, пока звучит голос. */
  duck(on) {
    if (!this.ctx || !this.duckGain) return;
    this.duckGain.gain.setTargetAtTime(on ? 0.28 : 1, this.ctx.currentTime, 0.12);
  }

  // ---------- музыка ----------
  music(name) {
    this.want = name;
    if (!this.ctx || this.track === name) return;
    const prev = this.track;
    this.track = name;
    const t = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(t);
    this.musicGain.gain.setValueAtTime(this.musicGain.gain.value, t);
    this.musicGain.gain.linearRampToValueAtTime(0.0001, t + (prev ? 0.45 : 0.01));
    this.musicGain.gain.linearRampToValueAtTime(0.55, t + (prev ? 0.45 : 0.01) + 1.4);
    this.mstep = 0;
    this.nextT = t + (prev ? 0.5 : 0.15);
    if (!this.timer) this.timer = setInterval(() => this._tick(), 90);
  }

  stopMusic() {
    this.want = null;
    this.track = null;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  _tick() {
    if (!this.ctx || !this.track || this.ctx.state !== 'running') return;
    const tr = TRACKS[this.track];
    if (!tr) return;
    const stepDur = 60 / tr.bpm / 2;
    if (this.nextT < this.ctx.currentTime - 0.5) this.nextT = this.ctx.currentTime + 0.05;   // вкладка стояла: не догоняем
    while (this.nextT < this.ctx.currentTime + 0.35) {
      if (!this._muted) this._playStep(tr, this.mstep, this.nextT, stepDur);
      this.nextT += stepDur;
      this.mstep++;
    }
  }

  /** Тревожный фон: гул, замирающее «сердцебиение», диссонанс, редкие одинокие ноты (фригийский лад). */
  _dread(tr, step, t, sd) {
    const bar = Math.floor(step / 8), s = step % 8;
    const r = rng(tr.seed * 1000 + bar * 131 + s * 17);
    const root = tr.root + tr.prog[bar % tr.prog.length];
    if (s === 0) {
      this.pad(midi(root - 12), t, sd * 8.5, tr.pad * 1.4);
      this.pad(midi(root), t, sd * 8.5, tr.pad * 0.8);
      this.pad(midi(root + (bar % 2 ? 6 : 1)), t, sd * 8.5, tr.pad * 0.4);      // тритон / малая секунда
      this.pad(midi(root + 7), t, sd * 8.5, tr.pad * 0.35);
    }
    if (s === 0) this.pluck(midi(root - 12), t, sd * 1.6, tr.bass);              // «лаб»
    if (s === 1) this.pluck(midi(root - 12), t, sd * 1.4, tr.bass * 0.6);        // «дап»
    if ((s === 3 || s === 6) && r() < 0.4) {
      const PH = [0, 1, 3, 7, 8];
      const m = root + 24 + PH[Math.floor(r() * PH.length)] - (r() < 0.5 ? 12 : 0);
      this.pluck(midi(m), t, sd * 6, tr.mel);
    }
    if (s === 5 && bar % 4 === 3) this.pluck(midi(root + 30), t, sd * 4, tr.mel * 0.5);   // холодный высокий звон
  }

  _playStep(tr, step, t, sd) {
    if (tr.dread) { this._dread(tr, step, t, sd); return; }
    const bar = Math.floor(step / 8), s = step % 8;
    const off = tr.prog[bar % tr.prog.length];
    const root = tr.root + off;
    if (s === 0) {
      this.pad(midi(root), t, sd * 8, tr.pad);
      this.pad(midi(root + 7), t, sd * 8, tr.pad * 0.7);
      if (tr.pad > 0.03) this.pad(midi(root + 12 + (tr.scale === PENTA_MIN ? 3 : 4)), t, sd * 8, tr.pad * 0.5);
    }
    // бас: на сильные доли
    if (s === 0 || s === 4) this.pluck(midi(root - 12 + (s === 4 ? 7 : 0)), t, sd * 3.2, tr.bass);
    // «галоп» домбры: две струны, кварта
    if (tr.gallop && (s === 0 || s === 2 || s === 3 || s === 4 || s === 6 || s === 7)) {
      const strong = s === 0 || s === 4;
      this.pluck(midi(root + (s % 2 ? 7 : 0)), t, sd * 0.9, tr.mel * (strong ? 0.8 : 0.45));
    }
    if (tr.pulse && s % 2 === 0) this.pluck(midi(root - 12), t, sd * 0.8, tr.bass * (s === 0 ? 0.8 : 0.5));
    // мелодия: фразы A A B A, в каждой фразе 2 такта
    const phrase = Math.floor(bar / 2) % 4;
    const r = rng(tr.seed * 1000 + (phrase === 2 ? 7 : 3) * 31 + (bar % 2) * 977);
    const pat = RHYTHMS[Math.floor(r() * RHYTHMS.length)];
    let deg = 2 + Math.floor(r() * 3);
    const notes = pat.map(p => {
      deg = Math.max(0, Math.min(9, deg + [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)]));
      return [p, deg];
    });
    if (tr.sparse && r() < 0.35) notes.splice(1 + Math.floor(r() * (notes.length - 1)), 1);
    for (const [p, d] of notes) {
      if (p !== s) continue;
      const oct = Math.floor(d / 5), idx = d % 5;
      const m = tr.root + 12 + tr.scale[idx] + oct * 12;
      this.pluck(midi(m), t, sd * (tr.sparse ? 3 : 2), tr.mel);
    }
  }

  // ---------- звуки ----------
  step() {
    if (this._muted || !this.ctx || !this.noise) return;
    const now = this.ctx.currentTime;
    if (now < this.stepAt) return;
    this.stepAt = now + 0.27;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = (this.indoor ? 900 : 500) + Math.random() * 300; f.Q.value = 0.8;
    g.gain.setValueAtTime(this.indoor ? 0.06 : 0.05, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    s.connect(f).connect(g).connect(this.master);
    s.start(now); s.stop(now + 0.1);
  }

  click() { this.tone(660, 0.06, 'square', 0.05); }
  success() { this.tone(523, 0.1, 'triangle', 0.08); this.tone(659, 0.1, 'triangle', 0.08, 0.1); this.tone(784, 0.18, 'triangle', 0.08, 0.2); }
  error() { this.tone(220, 0.25, 'sawtooth', 0.06, 0, 110); this.tone(130, 0.3, 'sine', 0.08, 0.02, 70); }
  door() { this.tone(140, 0.16, 'sine', 0.09, 0, 80); this.tone(420, 0.05, 'square', 0.03, 0.02); this.tone(300, 0.12, 'triangle', 0.04, 0.12, 180); }
  coin() { this.tone(988, 0.07, 'square', 0.04); this.tone(1319, 0.16, 'square', 0.04, 0.07); }
  /** Улика найдена: колокольчик с мерцанием. */
  clue() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.06, i * 0.09));
    this.tone(2349, 0.5, 'sine', 0.025, 0.3);
  }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.08, i * 0.14));
    this.tone(1047, 0.8, 'triangle', 0.07, 0.6); this.tone(784, 0.8, 'triangle', 0.05, 0.6); this.tone(523, 0.8, 'sine', 0.05, 0.6);
  }

  /** «Голос» жителя: короткий писк на букву. prof = { f: основной тон, type }, ch — буква. */
  talk(prof, ch) {
    if (this._muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now < this.talkAt) return;
    this.talkAt = now + 0.05;
    const code = ch.toLowerCase().charCodeAt(0);
    const vowel = 'аәеёиіоөуұүыэюя'.includes(ch.toLowerCase());
    const f = prof.f * (1 + ((code % 9) - 4) * 0.055) * (vowel ? 1.12 : 0.92);
    this.tone(f, vowel ? 0.075 : 0.05, prof.type, prof.vol || 0.035, 0, f * (vowel ? 1.04 : 0.9));
  }
}

/** Профиль голоса жителя по имени и полу: устойчивый (не меняется от запуска к запуску). */
export function voiceProfile(id, gender) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const r = (h % 1000) / 1000;
  if (id === 'narrator') return { f: 210, type: 'sine', vol: 0.03 };
  const types = ['square', 'triangle', 'sawtooth'];
  return { f: gender === 'f' ? 300 + r * 90 : 150 + r * 60, type: types[h % 3], vol: 0.03 };
}

/** Чтение вслух средствами устройства: работает, только если в системе есть казахский голос. */
export class Speech {
  constructor() {
    this.voice = null;
    this.on = false;
    this.synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    if (this.synth) {
      this.pick();
      this.synth.addEventListener?.('voiceschanged', () => this.pick());
    }
  }
  pick() {
    try {
      const v = this.synth.getVoices().filter(x => /^kk\b/i.test(x.lang.replace('_', '-')) || /kazakh|қазақ/i.test(x.name));
      this.voice = v[0] || null;
    } catch (e) { this.voice = null; }
  }
  get available() { return !!this.voice; }
  say(text) {
    if (!this.on || !this.voice) return;
    try {
      this.synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = this.voice; u.lang = this.voice.lang; u.rate = 0.95;
      this.synth.speak(u);
    } catch (e) { /* без голоса — не страшно */ }
  }
  stop() { try { this.synth && this.synth.cancel(); } catch (e) { /* ignore */ } }
}

/** Готовая озвучка: файлы assets/voice/<ключ>.mp3 (список — assets/voice/index.json). Нет файла — играют «писки»/голос устройства. */
export class VoiceFiles {
  constructor(sound) {
    this.sound = sound;
    this.index = null;
    this.on = true;
    this.cur = null;
  }
  async load() {
    try {
      const r = await fetch('assets/voice/index.json');
      if (r.ok) this.index = await r.json();
    } catch (e) { this.index = null; }
  }
  get available() { return !!this.index && Object.keys(this.index).length > 0; }
  has(key) { return !!(key && this.index && this.index[key]); }
  get playing() { return !!this.cur; }
  play(key) {
    this.stop();
    if (!this.on || !this.has(key) || this.sound.muted) return false;
    try {
      const a = new Audio('assets/voice/' + this.index[key]);
      a.volume = 1;
      a.onended = a.onerror = () => { if (this.cur === a) { this.cur = null; this.sound.duck(false); } };
      a.addEventListener('loadedmetadata', () => { if (this.cur === a && this.onDuration) this.onDuration(a.duration); });
      this.cur = a;
      this.sound.duck(true);
      const p = a.play();
      if (p && p.catch) p.catch(() => { if (this.cur === a) { this.cur = null; this.sound.duck(false); } });
      return true;
    } catch (e) { this.cur = null; return false; }
  }
  stop() {
    if (this.cur) { try { this.cur.pause(); } catch (e) { /* ignore */ } this.cur = null; this.sound.duck(false); }
  }
}