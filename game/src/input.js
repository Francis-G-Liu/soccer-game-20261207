// Keyboard, mouse-aim and touch controls, normalised into one intent object.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: 640, y: 360, down: false };
    this.touch = { active: false, jx: 0, jy: 0, buttons: {} };
    this.pressed = new Set();
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', () => { this.mouse.down = true; this.pressed.add('mouse'); });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('touchstart', (e) => this.onTouch(e), { passive: false });
    canvas.addEventListener('touchmove', (e) => this.onTouch(e), { passive: false });
    canvas.addEventListener('touchend', (e) => { e.preventDefault(); if (e.touches.length === 0) { this.touch.active = false; this.touch.jx = 0; this.touch.jy = 0; this.touch.buttons = {}; } }, { passive: false });
  }
  onTouch(e) {
    e.preventDefault();
    const r = this.canvas.getBoundingClientRect();
    this.touch.active = true; this.touch.buttons = {};
    for (const t of e.touches) {
      const x = (t.clientX - r.left) / r.width, y = (t.clientY - r.top) / r.height;
      if (x < 0.42 && y > 0.45) { this.touch.jx = (x - 0.16) * 4; this.touch.jy = (y - 0.72) * 4; }
      else if (x > 0.62) {
        const names = ['pass', 'shoot', 'through', 'tackle'];
        const idx = Math.min(3, Math.floor(((x - 0.62) / 0.38) * 4));
        this.touch.buttons[names[idx]] = true;
      }
    }
    const m = Math.hypot(this.touch.jx, this.touch.jy);
    if (m > 1) { this.touch.jx /= m; this.touch.jy /= m; }
  }
  axis() {
    let x = 0, y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (this.touch.active) { x += this.touch.jx; y += this.touch.jy; }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }
  down(...ks) { return ks.some((k) => this.keys.has(k)); }
  hit(...ks) { return ks.some((k) => this.pressed.has(k)); }
  get sprint() { return this.down('shift'); }
  get pass() { return this.hit('j', 'z') || !!this.touch.buttons.pass; }
  get through() { return this.hit('k', 'x') || !!this.touch.buttons.through; }
  get shootHeld() { return this.down('l', 'c', ' ') || this.mouse.down || !!this.touch.buttons.shoot; }
  get tackle() { return this.hit('j', 'z') || !!this.touch.buttons.tackle; }
  get switchPlayer() { return this.hit('q', 'e'); }
  get confirm() { return this.hit('enter', ' '); }
  endFrame() { this.pressed.clear(); }
}
