// Input: keyboard state plus on-screen touch stick and buttons, merged into one control read.

export const input = {
  mx: 0, my: 0,
  pass: false, through: false, shoot: false, sprint: false, tackle: false,
  passPressed: false, throughPressed: false, tacklePressed: false, shootReleased: false,
  pausePressed: false, statsPressed: false, mutePressed: false, anyPressed: false,
  enterPressed: false, helpPressed: false,
  aimX: 0, aimY: 0, // penalty aim
  usingTouch: false,
};

const keys = new Set();
let stick = { active: false, dx: 0, dy: 0 };
const touchBtn = { pass: false, through: false, shoot: false, sprint: false, tackle: false };
let lastTackleAt = -10;
export let slideArmed = false;

function onKeyDown(e) {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (k === "tab") { e.preventDefault(); input.statsPressed = true; }
  if (!keys.has(k)) {
    if (k === "j") input.passPressed = true;
    if (k === "l") input.throughPressed = true;
    if (k === " ") {
      input.tacklePressed = true;
      const now = performance.now() / 1000;
      slideArmed = now - lastTackleAt < 0.35;
      lastTackleAt = now;
    }
    if (k === "p" || k === "escape") input.pausePressed = true;
    if (k === "m") input.mutePressed = true;
    if (k === "enter") input.enterPressed = true;
    if (k === "h") input.helpPressed = true;
    input.anyPressed = true;
  }
  keys.add(k);
}

function onKeyUp(e) {
  const k = e.key.toLowerCase();
  if (k === "k") input.shootReleased = true;
  keys.delete(k);
}

function bindTouchButton(id, field) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (e) => {
    e.preventDefault();
    input.usingTouch = true;
    touchBtn[field] = true;
    input.anyPressed = true;
    if (field === "pass") input.passPressed = true;
    if (field === "through") input.throughPressed = true;
    if (field === "tackle") {
      input.tacklePressed = true;
      const now = performance.now() / 1000;
      slideArmed = now - lastTackleAt < 0.35;
      lastTackleAt = now;
    }
  };
  const up = (e) => {
    e.preventDefault();
    touchBtn[field] = false;
    if (field === "shoot") input.shootReleased = true;
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("pointerleave", up);
}

function bindStick() {
  const base = document.getElementById("stick");
  const knob = document.getElementById("stick-knob");
  if (!base || !knob) return;
  let pid = null;
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    stick.dx = dx; stick.dy = dy;
    knob.style.left = 41 + dx * 36 + "px";
    knob.style.top = 41 + dy * 36 + "px";
  };
  base.addEventListener("pointerdown", (e) => { pid = e.pointerId; input.usingTouch = true; base.setPointerCapture(pid); move(e); });
  base.addEventListener("pointermove", (e) => { if (e.pointerId === pid) move(e); });
  const end = (e) => {
    if (e.pointerId !== pid) return;
    pid = null; stick.dx = 0; stick.dy = 0;
    knob.style.left = "41px"; knob.style.top = "41px";
  };
  base.addEventListener("pointerup", end);
  base.addEventListener("pointercancel", end);
}

export function initInput(onPauseButton) {
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  bindTouchButton("tb-pass", "pass");
  bindTouchButton("tb-through", "through");
  bindTouchButton("tb-shoot", "shoot");
  bindTouchButton("tb-sprint", "sprint");
  bindTouchButton("tb-tackle", "tackle");
  const pauseBtn = document.getElementById("tb-pause");
  if (pauseBtn) pauseBtn.addEventListener("click", () => onPauseButton());
  bindStick();
  window.addEventListener("touchstart", () => { input.usingTouch = true; }, { passive: true });
}

export function pollInput() {
  let mx = 0, my = 0;
  if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
  if (keys.has("d") || keys.has("arrowright")) mx += 1;
  if (keys.has("w") || keys.has("arrowup")) my -= 1;
  if (keys.has("s") || keys.has("arrowdown")) my += 1;
  if (stick.dx || stick.dy) { mx = stick.dx; my = stick.dy; }
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  input.mx = mx; input.my = my;
  input.aimX = mx; input.aimY = my;
  input.pass = keys.has("j") || touchBtn.pass;
  input.through = keys.has("l") || touchBtn.through;
  input.shoot = keys.has("k") || touchBtn.shoot;
  input.sprint = keys.has("shift") || touchBtn.sprint;
  input.tackle = keys.has(" ") || touchBtn.tackle;
  return input;
}

export function consumeEdges() {
  input.passPressed = false;
  input.throughPressed = false;
  input.tacklePressed = false;
  input.shootReleased = false;
  input.pausePressed = false;
  input.statsPressed = false;
  input.mutePressed = false;
  input.enterPressed = false;
  input.helpPressed = false;
  input.anyPressed = false;
  slideArmed = false;
}
