// audio.js — every Verdant Derby sound is synthesized with WebAudio: the
// referee's whistle (short for fouls, long at full time), boot-on-ball
// thumps, the clang of a post, card and shootout stings, UI clicks and a
// crowd that swells when the ball crosses the line. No audio files.

let ctx = null;
let master = null;
let crowdGain = null;
let muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  startCrowdBed();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.55;
  return muted;
}

export function isMuted() { return muted; }

function noiseBuffer(seconds) {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function startCrowdBed() {
  // A quiet, looping wash of filtered noise stands in for the terrace murmur.
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(3);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900;
  filter.Q.value = 0.6;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = 0.035;
  src.connect(filter).connect(crowdGain).connect(master);
  src.start();
}

export function crowdSwell(amount = 1) {
  if (!ctx || !crowdGain) return;
  const t = ctx.currentTime;
  crowdGain.gain.cancelScheduledValues(t);
  crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
  crowdGain.gain.linearRampToValueAtTime(0.035 + 0.22 * amount, t + 0.25);
  crowdGain.gain.exponentialRampToValueAtTime(0.035, t + 2.6);
}

export function crowdDip() {
  if (!ctx || !crowdGain) return;
  const t = ctx.currentTime;
  crowdGain.gain.cancelScheduledValues(t);
  crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
  crowdGain.gain.linearRampToValueAtTime(0.015, t + 0.2);
  crowdGain.gain.exponentialRampToValueAtTime(0.035, t + 1.4);
}

function tone(freq, seconds, type, gainValue, slideTo) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
  gain.gain.setValueAtTime(gainValue, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + seconds + 0.02);
}

function noiseHit(seconds, freq, gainValue, q = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(seconds);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainValue, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

export function playWhistle(long = false) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = 2200;
  const trem = ctx.createOscillator();
  const tremGain = ctx.createGain();
  trem.frequency.value = 38;
  tremGain.gain.value = 350;
  trem.connect(tremGain).connect(osc.frequency);
  const dur = long ? 0.85 : 0.32;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
  gain.gain.setValueAtTime(0.12, t + dur - 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t); trem.start(t);
  osc.stop(t + dur + 0.02); trem.stop(t + dur + 0.02);
}

// Two short peeps and a low sting: the referee reaching for a card.
export function playCard(red = false) {
  playWhistle(false);
  if (red) {
    tone(196, 0.5, 'sawtooth', 0.1, 131);
    crowdDip();
  } else {
    tone(330, 0.22, 'triangle', 0.08);
  }
}

export function playKick(power = 0.5) {
  noiseHit(0.09, 240, 0.25 + 0.3 * power, 0.8);
  tone(95, 0.1, 'sine', 0.2 + 0.25 * power, 55);
}

export function playPostClang() {
  tone(1240, 0.35, 'triangle', 0.18);
  tone(1860, 0.22, 'sine', 0.1);
  noiseHit(0.05, 2600, 0.12, 4);
}

export function playTackle() {
  noiseHit(0.12, 420, 0.22, 0.9);
}

export function playSave() {
  noiseHit(0.1, 700, 0.2, 1.2);
  crowdSwell(0.45);
}

export function playGoalHorn() {
  tone(392, 0.5, 'sawtooth', 0.1);
  tone(523, 0.55, 'sawtooth', 0.09);
  tone(659, 0.7, 'sawtooth', 0.08);
  crowdSwell(1);
}

// The shootout heartbeat: a low pulse under each kick.
export function playShootoutPulse() {
  tone(82, 0.3, 'sine', 0.16, 60);
  tone(123, 0.24, 'sine', 0.08, 92);
}

export function playClick() {
  tone(660, 0.06, 'triangle', 0.12, 880);
}

export function playBounce() {
  noiseHit(0.05, 520, 0.08, 1.4);
}
