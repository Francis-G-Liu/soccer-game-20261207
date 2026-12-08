// input.js — keyboard and touch controls, unified into one per-step input frame.
export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.joy = { x: 0, y: 0, active: false };
    this.touchBtn = {};
    this.shootHeld = false;
    this.shootReleased = false;
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
      if (k === "l" || k === "c") this.shootHeld = true;
    });
    window.addEventListener("keyup", (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === "l" || k === "c") { this.shootHeld = false; this.shootReleased = true; }
    });
    this.bindTouch();
  }
  bindTouch() {
    const joy = document.getElementById("joystick");
    const stick = document.getElementById("stick");
    if (joy) {
      const move = (e) => {
        const r = joy.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const t = e.touches ? e.touches[0] : e;
        let dx = (t.clientX - cx) / (r.width / 2), dy = (t.clientY - cy) / (r.height / 2);
        const m = Math.hypot(dx, dy);
        if (m > 1) { dx /= m; dy /= m; }
        this.joy = { x: dx, y: dy, active: true };
        if (stick) stick.style.transform = `translate(${dx * 28}px, ${dy * 28}px)`;
      };
      const end = () => { this.joy = { x: 0, y: 0, active: false }; if (stick) stick.style.transform = ""; };
      joy.addEventListener("touchstart", move, { passive: true });
      joy.addEventListener("touchmove", move, { passive: true });
      joy.addEventListener("touchend", end);
    }
    document.querySelectorAll("[data-btn]").forEach((b) => {
      const name = b.dataset.btn;
      b.addEventListener("touchstart", (e) => { e.preventDefault(); this.touchBtn[name] = true; this.pressed.add("touch:" + name); if (name === "shoot") this.shootHeld = true; }, { passive: false });
      b.addEventListener("touchend", () => { this.touchBtn[name] = false; if (name === "shoot") { this.shootHeld = false; this.shootReleased = true; } });
    });
  }
  axis() {
    let x = 0, y = 0;
    if (this.keys.has("a") || this.keys.has("arrowleft")) x -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) x += 1;
    if (this.keys.has("w") || this.keys.has("arrowup")) y -= 1;
    if (this.keys.has("s") || this.keys.has("arrowdown")) y += 1;
    if (this.joy.active) { x = this.joy.x; y = this.joy.y; }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }
  get sprint() { return this.keys.has("shift"); }
  wasPressed(...names) { return names.some((n) => this.pressed.has(n) || this.pressed.has("touch:" + n)); }
  frame() {
    const f = {
      axis: this.axis(),
      sprint: this.sprint,
      pass: this.wasPressed("j", "z", "pass"),
      through: this.wasPressed("k", "x", "through"),
      tackle: this.wasPressed(" ", "tackle"),
      shootHeld: this.shootHeld,
      shootReleased: this.shootReleased,
      sub: this.wasPressed("t"),
      pause: this.wasPressed("p", "escape"),
      restart: this.wasPressed("r"),
      skip: this.wasPressed("enter", " "),
    };
    this.pressed.clear();
    this.shootReleased = false;
    return f;
  }
}
