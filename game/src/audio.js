// Synthesized match audio with WebAudio: whistle, kicks, crowd bed and goal roar.
// Everything is generated in code, so the game ships no sound files.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;
  let crowdLevel = 0.12;

  function ensure() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return true;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startCrowdBed();
    return true;
  }

  function noiseBuffer(seconds) {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function startCrowdBed() {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(3);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 700;
    filter.Q.value = 0.45;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = crowdLevel;
    source.connect(filter);
    filter.connect(crowdGain);
    crowdGain.connect(master);
    source.start();
  }

  function blip(freq, seconds, type, volume, slideTo) {
    if (!ensure()) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + seconds);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  function thump(volume, freq) {
    if (!ensure()) return;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(0.12);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = freq || 420;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
  }

  return {
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.55;
    },
    isMuted() {
      return muted;
    },
    setCrowd(level) {
      crowdLevel = Math.max(0.05, Math.min(0.5, level));
      if (crowdGain && ctx) crowdGain.gain.setTargetAtTime(crowdLevel, ctx.currentTime, 0.4);
    },
    whistle(times) {
      if (!ensure()) return;
      const count = times || 1;
      for (let i = 0; i < count; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime + i * 0.28;
        osc.type = "square";
        osc.frequency.value = 2350;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.16, now + 0.015);
        gain.gain.setValueAtTime(0.16, now + 0.16);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.22);
      }
    },
    kick(power) {
      thump(0.25 + (power || 0) * 0.5, 380 + (power || 0) * 500);
    },
    pass() {
      thump(0.16, 520);
    },
    post() {
      blip(880, 0.35, "triangle", 0.2, 660);
    },
    save() {
      thump(0.4, 300);
      blip(320, 0.12, "sine", 0.12, 180);
    },
    goal() {
      if (!ensure()) return;
      this.setCrowd(0.48);
      const notes = [523, 659, 784, 1046];
      notes.forEach((freq, i) => {
        setTimeout(() => blip(freq, 0.3, "triangle", 0.18), i * 110);
      });
      setTimeout(() => this.setCrowd(0.2), 2600);
    },
    groan() {
      blip(220, 0.5, "sawtooth", 0.07, 150);
    },
    card() {
      blip(1180, 0.1, "square", 0.08);
    },
    ui() {
      blip(660, 0.06, "sine", 0.08);
    },
  };
}
