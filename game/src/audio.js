// Tiny WebAudio synth: whistles, kicks, crowd swells and goal roars. No audio files.
export class SoundBank {
  constructor() { this.ctx = null; this.master = null; this.crowdGain = null; this.enabled = true; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    this.startCrowdBed();
  }
  noiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  startCrowdBed() {
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer(); src.loop = true;
    const filter = this.ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 700; filter.Q.value = 0.6;
    this.crowdGain = this.ctx.createGain(); this.crowdGain.gain.value = 0.035;
    src.connect(filter); filter.connect(this.crowdGain); this.crowdGain.connect(this.master); src.start();
  }
  crowdLevel(v) { if (this.crowdGain) this.crowdGain.gain.setTargetAtTime(0.02 + v * 0.06, this.ctx.currentTime, 0.4); }
  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(this.master); osc.start(t); osc.stop(t + dur + 0.02);
  }
  kick(power = 0.5) { this.tone(90 + power * 60, 0.12, 'sine', 0.25 + power * 0.3, 45); }
  whistle(long = false) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime; const dur = long ? 0.9 : 0.28;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'square'; osc.frequency.value = 2300;
    const lfo = this.ctx.createOscillator(); const lg = this.ctx.createGain();
    lfo.frequency.value = 40; lg.gain.value = 250; lfo.connect(lg); lg.connect(osc.frequency);
    g.gain.setValueAtTime(0.07, t); g.gain.setValueAtTime(0.07, t + dur - 0.05); g.gain.linearRampToValueAtTime(0.001, t + dur);
    osc.connect(g); g.connect(this.master); osc.start(t); lfo.start(t); osc.stop(t + dur); lfo.stop(t + dur);
  }
  post() { this.tone(620, 0.35, 'triangle', 0.3, 300); }
  roar() {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer();
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.5;
    f.frequency.setValueAtTime(600, t); f.frequency.linearRampToValueAtTime(1100, t + 0.3); f.frequency.linearRampToValueAtTime(700, t + 1.6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.55, t + 0.18); g.gain.exponentialRampToValueAtTime(0.05, t + 2.2);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + 2.4);
    this.tone(523, 0.5, 'triangle', 0.12); setTimeout(() => this.tone(659, 0.5, 'triangle', 0.12), 120); setTimeout(() => this.tone(784, 0.8, 'triangle', 0.14), 240);
  }
  ui() { this.tone(660, 0.07, 'triangle', 0.12); }
  card() { this.tone(880, 0.15, 'square', 0.08); }
}
