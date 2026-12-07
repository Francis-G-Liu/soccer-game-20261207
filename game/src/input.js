// input.js — keyboard, mouse and touch state for Verdant Derby. Movement
// reads a held-key set (WASD and arrows) or a virtual touch joystick,
// actions arrive as one-shot presses, the mouse position (in canvas
// coordinates) aims passes and shots, and on-screen touch buttons mirror
// pass / shoot / sprint / switch for phones and tablets.

export const VIEW_W = 1280;
export const VIEW_H = 720;

const held = new Set();
const pressed = new Set();
const released = new Set();
export const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false, clicked: false, releasedClick: false };

// Touch state: a left-side joystick vector plus button presses that feed
// the same one-shot channels as the keyboard.
export const touch = {
  active: false,          // a touch has been seen: show the controls
  joyId: null, joyX: 0, joyY: 0, joyBaseX: 0, joyBaseY: 0,
  buttons: { pass: false, shoot: false, sprint: false, switch: false },
};

let canvasEl = null;

export function attachInput(canvas) {
  canvasEl = canvas;
  window.addEventListener('keydown', (e) => {
    const key = normalizeKey(e);
    if (key) {
      if (!held.has(key)) pressed.add(key);
      held.add(key);
      if (['space', 'up', 'down', 'left', 'right'].includes(key)) e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    const key = normalizeKey(e);
    if (key) { held.delete(key); released.add(key); }
  });
  window.addEventListener('blur', () => { held.clear(); mouse.down = false; });
  canvas.addEventListener('mousemove', (e) => updateMouse(e));
  canvas.addEventListener('mousedown', (e) => {
    updateMouse(e);
    if (e.button === 0) { mouse.down = true; mouse.clicked = true; }
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) { mouse.down = false; mouse.releasedClick = true; }
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  attachTouch(canvas);
}

function normalizeKey(e) {
  const k = e.key.toLowerCase();
  if (k === ' ') return 'space';
  if (k === 'arrowup') return 'up';
  if (k === 'arrowdown') return 'down';
  if (k === 'arrowleft') return 'left';
  if (k === 'arrowright') return 'right';
  if (k === 'shift') return 'shift';
  if (k === 'escape') return 'esc';
  if (k.length === 1) return k;
  return null;
}

function updateMouse(e) {
  const rect = canvasEl.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * VIEW_W;
  mouse.y = ((e.clientY - rect.top) / rect.height) * VIEW_H;
}

// Touch buttons drawn by the HUD; hit-tested here in canvas coordinates.
export const TOUCH_BUTTONS = [
  { id: 'shoot', label: 'SHOOT', x: 1152, y: 548, r: 44 },
  { id: 'pass', label: 'PASS', x: 1046, y: 596, r: 38 },
  { id: 'sprint', label: 'RUN', x: 1152, y: 442, r: 34 },
  { id: 'switch', label: 'SWAP', x: 1046, y: 492, r: 30 },
];

function touchPoint(t) {
  const rect = canvasEl.getBoundingClientRect();
  return {
    x: ((t.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((t.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

function attachTouch(canvas) {
  const onStart = (e) => {
    touch.active = true;
    for (const t of e.changedTouches) {
      const pt = touchPoint(t);
      mouse.x = pt.x; mouse.y = pt.y;
      const btn = TOUCH_BUTTONS.find((b) => Math.hypot(pt.x - b.x, pt.y - b.y) < b.r + 8);
      if (btn) {
        touch.buttons[btn.id] = true;
        if (btn.id === 'pass') pressed.add('x');
        if (btn.id === 'shoot') pressed.add('space');
        if (btn.id === 'switch') pressed.add('q');
        if (btn.id === 'sprint') held.add('shift');
      } else if (pt.x < VIEW_W * 0.45 && touch.joyId === null) {
        touch.joyId = t.identifier;
        touch.joyBaseX = pt.x; touch.joyBaseY = pt.y;
        touch.joyX = 0; touch.joyY = 0;
      } else {
        mouse.clicked = true; // a tap on the pitch aims and passes
      }
    }
    e.preventDefault();
  };
  const onMove = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier !== touch.joyId) continue;
      const pt = touchPoint(t);
      let dx = pt.x - touch.joyBaseX, dy = pt.y - touch.joyBaseY;
      const l = Math.hypot(dx, dy);
      const max = 52;
      if (l > max) { dx = (dx / l) * max; dy = (dy / l) * max; }
      touch.joyX = dx / max; touch.joyY = dy / max;
    }
    e.preventDefault();
  };
  const onEnd = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === touch.joyId) { touch.joyId = null; touch.joyX = 0; touch.joyY = 0; }
    }
    // Any button lift releases the shoot charge and sprint.
    if (touch.buttons.shoot) released.add('space');
    touch.buttons = { pass: false, shoot: false, sprint: false, switch: false };
    held.delete('shift');
    e.preventDefault();
  };
  canvas.addEventListener('touchstart', onStart, { passive: false });
  canvas.addEventListener('touchmove', onMove, { passive: false });
  canvas.addEventListener('touchend', onEnd, { passive: false });
  canvas.addEventListener('touchcancel', onEnd, { passive: false });
}

export function moveVector() {
  let x = 0, y = 0;
  if (held.has('a') || held.has('left')) x -= 1;
  if (held.has('d') || held.has('right')) x += 1;
  if (held.has('w') || held.has('up')) y -= 1;
  if (held.has('s') || held.has('down')) y += 1;
  if (x === 0 && y === 0 && (touch.joyX !== 0 || touch.joyY !== 0)) {
    return { x: touch.joyX, y: touch.joyY };
  }
  const l = Math.hypot(x, y);
  return l > 0 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

export const isHeld = (key) => held.has(key);
export const wasPressed = (key) => pressed.has(key);
export const wasReleased = (key) => released.has(key);

// Called once per simulated frame, after the game has read the input.
export function clearFrameInput() {
  pressed.clear();
  released.clear();
  mouse.clicked = false;
  mouse.releasedClick = false;
}

export function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
