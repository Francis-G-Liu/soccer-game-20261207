// audio.js — small WebAudio sound engine: kicks, whistles, crowd and UI feedback.
export class SoundEngine {
  constructor() { this.ctx = null; this.enabled = true; }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  }
  tone(freq, dur, type = "sine", gain = 0.12, slide = 0) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(this.ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  noise(dur, gain = 0.14, freq = 900) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const filter = this.ctx.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter); filter.connect(g); g.connect(this.ctx.destination);
    src.start(t);
  }
  kick(power = 0.5) { this.tone(90 + power * 60, 0.09, "triangle", 0.16, -40); }
  whistle(times = 1) { for (let i = 0; i < times; i++) setTimeout(() => this.tone(2200, 0.16, "square", 0.05), i * 220); }
  goalCheer() { this.noise(1.6, 0.2, 700); this.tone(523, 0.35, "triangle", 0.1); setTimeout(() => this.tone(784, 0.5, "triangle", 0.1), 140); }
  post() { this.tone(1800, 0.18, "square", 0.06); }
  card() { this.whistle(1); this.tone(340, 0.2, "sawtooth", 0.06); }
  click() { this.tone(660, 0.06, "sine", 0.07); }
}
