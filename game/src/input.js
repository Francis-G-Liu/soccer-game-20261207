// input.js — keyboard and mouse state for Verdant Derby. Movement reads a
// held-key set (WASD and arrows), actions arrive as one-shot presses, and the
// mouse position (in canvas coordinates) aims passes and shots.

export const VIEW_W = 1280;
export const VIEW_H = 720;

const held = new Set();
const pressed = new Set();
const released = new Set();
export const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false, clicked: false, releasedClick: false };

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

export function moveVector() {
  let x = 0, y = 0;
  if (held.has('a') || held.has('left')) x -= 1;
  if (held.has('d') || held.has('right')) x += 1;
  if (held.has('w') || held.has('up')) y -= 1;
  if (held.has('s') || held.has('down')) y += 1;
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
