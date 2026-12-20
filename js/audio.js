// Звуки на WebAudio, без файлов: шаги, клик, успех, ошибка. Контекст создаётся после первого жеста пользователя.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.stepAt = 0;
    this.noise = null;
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        const len = this.ctx.sampleRate * 0.12;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { /* звук необязателен */ }
  }

  tone(freq, dur, type = 'square', vol = 0.06, delay = 0, slideTo = null) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  step() {
    if (this.muted || !this.ctx || !this.noise) return;
    const now = this.ctx.currentTime;
    if (now < this.stepAt) return;
    this.stepAt = now + 0.27;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 300; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    s.connect(f).connect(g).connect(this.ctx.destination);
    s.start(now); s.stop(now + 0.1);
  }

  click() { this.tone(660, 0.06, 'square', 0.05); }
  success() { this.tone(523, 0.1, 'triangle', 0.08); this.tone(659, 0.1, 'triangle', 0.08, 0.1); this.tone(784, 0.18, 'triangle', 0.08, 0.2); }
  error() { this.tone(220, 0.25, 'sawtooth', 0.06, 0, 110); }
}
