// Логика игры без рисования: блоки заданий (по жителям), проверка ответов, Бедел / Ақша / XP,
// звания, журнал ошибок, итоговый заседание и сохранение. Все тексты и числа — в content/quests.json.

/** Проверка ответа. sel: single/multi — индексы исходных вариантов; match — для каждой пары индекс правого варианта. */
export function judge(q, sel) {
  if (q.type === 'match') return q.answer.every((a, i) => sel[i] === a);
  const a = [...q.answer].sort((x, y) => x - y);
  const s = [...sel].sort((x, y) => x - y);
  return a.length === s.length && a.every((v, i) => v === s[i]);
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Game {
  constructor(data) {
    this.data = data;
    this.rules = data.rules;
    this.text = data.text;
    this.blocks = data.blocks;
    this.ranks = data.ranks;
    this.qs = new Map(data.questions.map(q => [q.id, q]));
    this.byBlock = {};
    for (const q of data.questions) (this.byBlock[q.block] ||= []).push(q);
    this.finalIndex = this.blocks.findIndex(b => b.final);
    this.reset();
  }

  reset() {
    this.hero = null;           // { id, name }
    this.bedel = 10;            // репутация, 0–10
    this.aksha = 0;
    this.xp = 0;
    this.ans = {};              // id вопроса → 'ok' | 'wrong' | 'fixed'
    this.mist = {};             // id вопроса → сколько раз ошибся (для итогового списка тем)
    this.final = null;          // { qids, pos, correct, done }
    this.rev = 0;               // счётчик изменений — для сохранения
    this.inv = { hint: 0 };     // купленные предметы
    this.seen = {};             // id блока → игрок уже услышал дозу сюжета (улику); 'epilogue' — эпилог
  }

  /** Покупка в дневном базаре: 'ok' | 'poor' | 'full' | 'none'. */
  buy(id) {
    const it = ((this.story && this.story.shop && this.story.shop.items) || []).find(x => x.id === id);
    if (!it) return 'none';
    if (this.aksha < it.price) return 'poor';
    if ((id === 'tea' || id === 'meal') && this.bedel >= 10) return 'full';
    this.aksha -= it.price;
    if (id === 'tea') this.bedel = Math.min(10, this.bedel + 1);
    else if (id === 'meal') this.bedel = 10;
    else if (id === 'hint') this.inv.hint = (this.inv.hint || 0) + 1;
    this.rev++;
    return 'ok';
  }

  /** Потратить предмет (кеңес): true, если был. */
  useItem(id) {
    if (!(this.inv[id] > 0)) return false;
    this.inv[id]--; this.rev++;
    return true;
  }

  /** Отметить сюжетную реплику показанной. */
  markSeen(key) { if (!this.seen[key]) { this.seen[key] = 1; this.rev++; } }

  /** Сколько улик найдено (пройденные блоки без финала). */
  cluesFound() {
    let n = 0;
    for (let i = 0; i < this.blocks.length; i++) if (!this.blocks[i].final && this.passed(i)) n++;
    return n;
  }
  cluesTotal() { return this.blocks.filter(b => !b.final).length; }

  // ---------- блоки ----------
  questionsOf(i) { return this.byBlock[this.blocks[i].id] || []; }

  stats(i) {
    if (this.blocks[i].final) {
      const f = this.final;
      return { total: this.rules.finalCount, answered: f ? f.pos : 0, good: f ? f.correct : 0 };
    }
    const qs = this.questionsOf(i);
    let answered = 0, good = 0;
    for (const q of qs) {
      const a = this.ans[q.id];
      if (a) answered++;
      if (a === 'ok' || a === 'fixed') good++;
    }
    return { total: qs.length, answered, good };
  }

  passed(i) {
    if (this.blocks[i].final) return !!(this.final && this.final.done);
    const s = this.stats(i);
    return s.total > 0 && s.answered === s.total && s.good / s.total >= this.rules.passRatio;
  }

  /** 'locked' | 'available' | 'partial' | 'review' | 'done' */
  status(i) {
    if (i > 0 && !this.passed(i - 1)) return 'locked';
    if (this.passed(i)) return 'done';
    const s = this.stats(i);
    if (s.answered === 0) return 'available';
    if (s.answered < s.total) return 'partial';
    return 'review';              // всё отвечено, но меньше 70% — нужно исправить ошибки в дневнике
  }

  /** Индекс первого непройденного блока (цель), −1 если всё пройдено. */
  currentIndex() {
    for (let i = 0; i < this.blocks.length; i++) if (!this.passed(i)) return i;
    return -1;
  }

  /** Блоки, которые ведёт этот житель в этой сцене. */
  blocksFor(npcId, sceneId) {
    const out = [];
    this.blocks.forEach((b, i) => { if (b.npc === npcId && b.scene === sceneId) out.push(i); });
    return out;
  }

  /** Какой блок обсуждать с жителем: первый непройденный, иначе последний из его блоков. */
  pickBlock(npcId, sceneId) {
    const list = this.blocksFor(npcId, sceneId);
    if (!list.length) return -1;
    return list.find(i => !this.passed(i)) ?? list[list.length - 1];
  }

  /** Значок над жителем/зданием: 'new' | 'progress' | null. */
  markerFor(i) {
    if (i < 0) return null;
    const st = this.status(i);
    if (st === 'available') return 'new';
    if (st === 'partial' || st === 'review') return 'progress';
    return null;
  }

  markerForBuilding(buildingId) {
    for (let i = 0; i < this.blocks.length; i++) {
      if (this.blocks[i].building !== buildingId || this.passed(i)) continue;
      return this.markerFor(i);
    }
    return null;
  }

  nextQuestion(i) {
    if (this.blocks[i].final) return this.nextFinalQuestion();
    return this.questionsOf(i).find(q => !this.ans[q.id]) || null;
  }

  // ---------- ответы ----------
  rankIndex(xp = this.xp) {
    let r = 0;
    this.ranks.forEach((k, i) => { if (xp >= k.xp) r = i; });
    return r;
  }
  rank() { return this.ranks[this.rankIndex()]; }
  nextRank() { return this.ranks[this.rankIndex() + 1] || null; }

  _gain(xp, aksha) {
    const before = this.rankIndex();
    this.xp += xp; this.aksha += aksha;
    const after = this.rankIndex();
    return after > before ? this.ranks[after].name : null;
  }

  /** Ответ на вопрос блока. Возвращает подробности для показа. */
  answer(i, q, correct) {
    const R = this.rules, b = this.blocks[i];
    const res = { correct, dBedel: 0, dAksha: 0, dXp: 0, rankUp: null, passedNow: false, flavor: null };
    const wasPassed = this.passed(i);
    if (correct) {
      this.ans[q.id] = 'ok';
      res.dXp = R.rewardXp; res.dAksha = R.rewardAksha;
      res.rankUp = this._gain(R.rewardXp, R.rewardAksha);
    } else {
      this.ans[q.id] = 'wrong';
      this.mist[q.id] = (this.mist[q.id] || 0) + 1;
      res.dBedel = -Math.min(this.bedel, R.wrongBedel);
      this.bedel += res.dBedel;
      if (b.id === 'b5b') {                       // в банке ошибка замораживает счёт
        const loss = Math.min(this.aksha, R.bankWrongAksha);
        this.aksha -= loss; res.dAksha = -loss;
      }
      res.flavor = b.flavor;
    }
    if (!wasPassed && this.passed(i)) {
      res.passedNow = true;
      const gain = Math.min(10 - this.bedel, R.passBonusBedel);
      this.bedel += gain; res.dBedel += gain;
      res.dAksha += R.passBonusAksha;
      res.rankUp = this._gain(0, R.passBonusAksha) || res.rankUp;
    }
    this.rev++;
    return res;
  }

  /** Повтор ошибочного вопроса из дневника. */
  retry(q, correct) {
    const R = this.rules;
    const res = { correct, dBedel: 0, dAksha: 0, dXp: 0, rankUp: null, passedNow: false, flavor: null, retry: true };
    if (correct) {
      this.ans[q.id] = 'fixed';
      res.dXp = R.fixXp; res.dAksha = R.fixAksha;
      const gain = Math.min(10 - this.bedel, R.fixBedel);
      this.bedel += gain; res.dBedel = gain;
      res.rankUp = this._gain(R.fixXp, R.fixAksha);
    } else {
      this.mist[q.id] = (this.mist[q.id] || 0) + 1;
    }
    this.rev++;
    return res;
  }

  mistakes() { return this.data.questions.filter(q => this.ans[q.id] === 'wrong'); }

  // ---------- итоговое заседание ----------
  allDoneBeforeFinal() {
    for (let i = 0; i < this.blocks.length; i++) if (!this.blocks[i].final && !this.passed(i)) return false;
    return true;
  }

  startFinal() {
    const R = this.rules;
    const all = this.data.questions;
    const weak = shuffle(all.filter(q => this.mist[q.id])).slice(0, 4);
    const taken = new Set(weak.map(q => q.id));
    const rest = shuffle(all.filter(q => !taken.has(q.id))).slice(0, R.finalCount - weak.length);
    this.final = { qids: shuffle([...weak, ...rest]).map(q => q.id), pos: 0, correct: 0, done: false };
    this.rev++;
  }

  nextFinalQuestion() {
    const f = this.final;
    if (!f || f.pos >= f.qids.length) return null;
    return this.qs.get(f.qids[f.pos]);
  }

  answerFinal(q, correct) {
    const R = this.rules, f = this.final;
    const res = { correct, dBedel: 0, dAksha: 0, dXp: 0, rankUp: null, passedNow: false, flavor: null, final: true };
    if (correct) {
      f.correct++;
      res.dXp = R.finalXp; res.dAksha = R.finalAksha;
      res.rankUp = this._gain(R.finalXp, R.finalAksha);
    } else {
      this.mist[q.id] = (this.mist[q.id] || 0) + 1;
      res.dBedel = -Math.min(this.bedel, R.wrongBedel);
      this.bedel += res.dBedel;
      res.flavor = this.blocks[this.finalIndex].flavor;
    }
    f.pos++;
    if (f.pos >= f.qids.length) f.done = true;
    this.rev++;
    return res;
  }

  // ---------- итоги ----------
  totals() {
    const qs = this.data.questions;
    const ok = qs.filter(q => this.ans[q.id] === 'ok').length;
    const fixed = qs.filter(q => this.ans[q.id] === 'fixed').length;
    return { total: qs.length, ok, fixed, final: this.final ? this.final.correct : 0, finalTotal: this.rules.finalCount };
  }

  /** Темы для повторения: где была ошибка (хотя бы раз), без повторов по странице. */
  reviewTopics() {
    const seen = new Set(), out = [];
    for (const q of this.data.questions) {
      if (!this.mist[q.id]) continue;
      const key = q.topic + '|' + q.ref;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ topic: q.topic, ref: q.ref });
    }
    return out;
  }

  summaryText() {
    const t = this.totals(), name = this.hero ? this.hero.name : '';
    const lines = [
      `⚖️ Құқық қаласы — ${name}`,
      `Атақ: ${this.rank().name}`,
      `Дұрыс жауап: ${t.ok + t.fixed}/${t.total} (бірден дұрыс: ${t.ok})`,
      `Қорытынды отырыс: ${t.final}/${t.finalTotal}`,
      `Бедел ${this.bedel}/10 · Ақша ${this.aksha} · XP ${this.xp}`,
    ];
    const rev = this.reviewTopics();
    if (rev.length) {
      lines.push('Қайталау керек:');
      for (const r of rev.slice(0, 8)) lines.push(`• ${r.topic} (${r.ref})`);
    } else {
      lines.push('Қайталау керек тақырып жоқ!');
    }
    return lines.join('\n');
  }

  // ---------- сохранение ----------
  toJSON() {
    return { bedel: this.bedel, aksha: this.aksha, xp: this.xp, ans: this.ans, mist: this.mist, final: this.final, seen: this.seen, inv: this.inv };
  }

  fromJSON(d) {
    if (!d || typeof d !== 'object') return;
    const num = (v, lo, hi, def) => (Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : def);
    this.bedel = num(d.bedel, 0, 10, 10);
    this.aksha = num(d.aksha, 0, 1e6, 0);
    this.xp = num(d.xp, 0, 1e6, 0);
    this.ans = {};
    if (d.ans && typeof d.ans === 'object') {
      for (const [k, v] of Object.entries(d.ans)) if (this.qs.has(k) && (v === 'ok' || v === 'wrong' || v === 'fixed')) this.ans[k] = v;
    }
    this.mist = {};
    if (d.mist && typeof d.mist === 'object') {
      for (const [k, v] of Object.entries(d.mist)) if (this.qs.has(k) && Number.isFinite(v) && v > 0) this.mist[k] = v;
    }
    this.inv = { hint: num(d.inv && d.inv.hint, 0, 99, 0) };
    this.seen = {};
    if (d.seen && typeof d.seen === 'object') for (const k of Object.keys(d.seen)) if (d.seen[k]) this.seen[String(k).slice(0, 16)] = 1;
    const f = d.final;
    if (f && Array.isArray(f.qids) && f.qids.every(id => this.qs.has(id))) {
      this.final = { qids: f.qids, pos: num(f.pos, 0, f.qids.length, 0), correct: num(f.correct, 0, f.qids.length, 0), done: !!f.done };
    } else this.final = null;
  }
}
