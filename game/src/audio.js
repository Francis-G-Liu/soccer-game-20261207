// Sound: tiny WebAudio synth for kicks, whistles, tackles and crowd swells. No audio files.

let ctx = null;
let muted = false;
let crowdGain = null;
let unlocked = false;

function ensureCtx() {
  if (!unlocked) return null;
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  // Looping filtered noise as a quiet crowd bed.
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass"; filter.frequency.value = 600; filter.Q.value = 0.4;
  crowdGain = ctx.createGain();
  crowdGain.gain.value = muted ? 0 : 0.012;
  src.connect(filter).connect(crowdGain).connect(ctx.destination);
  src.start();
  return ctx;
}

export function unlockAudio() { unlocked = true; ensureCtx(); }

export function setMuted(m) {
  muted = m;
  if (crowdGain && ctx) crowdGain.gain.setTargetAtTime(m ? 0 : 0.012, ctx.currentTime, 0.1);
}

export function isMuted() { return muted; }

function blip(freq, dur, type, gain, slideTo) {
  if (muted || !ensureCtx()) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, gain, freq) {
  if (muted || !ensureCtx()) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass"; filter.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(t);
}

export const sfx = {
  kick(power) { noiseBurst(0.08, 0.15 + power * 0.25, 900); blip(120, 0.08, "sine", 0.18, 60); },
  pass() { noiseBurst(0.05, 0.1, 1200); },
  tackle() { noiseBurst(0.12, 0.2, 500); },
  post() { blip(660, 0.25, "triangle", 0.2, 620); },
  whistle(n) {
    if (muted || !ensureCtx()) return;
    for (let i = 0; i < n; i++) setTimeout(() => blip(2200, 0.16, "square", 0.05, 2100), i * 220);
  },
  goal() {
    if (muted || !ensureCtx()) return;
    noiseBurst(1.4, 0.35, 1600);
    if (crowdGain) {
      crowdGain.gain.cancelScheduledValues(ctx.currentTime);
      crowdGain.gain.setValueAtTime(0.16, ctx.currentTime);
      crowdGain.gain.exponentialRampToValueAtTime(0.012, ctx.currentTime + 3);
    }
    [392, 523, 659, 784].forEach((f, i) => setTimeout(() => blip(f, 0.3, "triangle", 0.12), i * 90));
  },
  save() { noiseBurst(0.15, 0.2, 800); crowdSwell(0.08, 1.2); },
  card() { blip(880, 0.12, "square", 0.06); },
  click() { blip(700, 0.05, "sine", 0.08); },
  nearMiss() { noiseBurst(0.5, 0.16, 1100); crowdSwell(0.07, 1.4); },
};

// The crowd bed rises for big moments, then settles back to a murmur.
function crowdSwell(level, seconds) {
  if (muted || !ensureCtx() || !crowdGain) return;
  crowdGain.gain.cancelScheduledValues(ctx.currentTime);
  crowdGain.gain.setValueAtTime(level, ctx.currentTime);
  crowdGain.gain.exponentialRampToValueAtTime(0.012, ctx.currentTime + seconds);
}
