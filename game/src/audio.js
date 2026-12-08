// Synthesized match audio for Floodlight Final II — no files, no network.
// Crowd bed, whistles, kicks, saves and a goal roar are all WebAudio.
// The crowd swells with the on-screen Mexican wave after goals.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      startCrowd();
      return true;
    } catch (err) {
      return false;
    }
  }

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  function startCrowd() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(3);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 700;
    filter.Q.value = 0.4;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.05;
    src.connect(filter);
    filter.connect(crowdGain);
    crowdGain.connect(master);
    src.start();
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), t + dur);
    gain.gain.setValueAtTime(vol || 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function thump(dur, vol, freq) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.25);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = freq || 420;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  return {
    unlock() {
      if (ensure() && ctx.state === "suspended") ctx.resume();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    setCrowd(level) {
      if (crowdGain && ctx) {
        crowdGain.gain.setTargetAtTime(0.035 + level * 0.11, ctx.currentTime, 0.6);
      }
    },
    crowdSwell() {
      if (!crowdGain || !ctx) return;
      const t = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t);
      crowdGain.gain.setValueAtTime(0.22, t);
      crowdGain.gain.exponentialRampToValueAtTime(0.07, t + 4.5);
    },
    whistle(count) {
      for (let i = 0; i < (count || 1); i++) {
        setTimeout(() => tone(2350, 0.16, "square", 0.06, 2250), i * 210);
      }
    },
    kick(power) {
      thump(0.14, 0.25 + (power || 0.5) * 0.3, 380);
    },
    pass() {
      thump(0.09, 0.16, 520);
    },
    touch() {
      thump(0.05, 0.07, 700);
    },
    tackle() {
      thump(0.12, 0.22, 300);
    },
    bounce() {
      thump(0.06, 0.08, 600);
    },
    post() {
      tone(1240, 0.35, "triangle", 0.16, 900);
    },
    save() {
      thump(0.16, 0.28, 350);
      tone(660, 0.18, "sine", 0.1, 880);
    },
    goal() {
      tone(523, 0.16, "triangle", 0.16);
      setTimeout(() => tone(659, 0.16, "triangle", 0.16), 120);
      setTimeout(() => tone(784, 0.3, "triangle", 0.18), 240);
      setTimeout(() => tone(1046, 0.45, "triangle", 0.16), 380);
    },
    card() {
      tone(880, 0.12, "square", 0.07);
      setTimeout(() => tone(880, 0.12, "square", 0.07), 160);
    },
    ui() {
      tone(740, 0.07, "sine", 0.1);
    },
  };
}
