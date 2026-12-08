// Keyboard, mouse and touch input gathered into one plain state object.
// The game loop reads this object each fixed step; nothing here touches the match.

export function createInput(canvas) {
  const state = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    passPressed: false,
    throughPressed: false,
    shootHeld: false,
    shootReleased: false,
    tacklePressed: false,
    pressPressed: false,
    switchPressed: false,
    subPressed: false,
    confirmPressed: false,
    pausePressed: false,
    mutePressed: false,
    weatherPressed: false,
    aimX: null,
    aimY: null,
    mousePass: false,
    mouseShootHeld: false,
    touchMode: false,
    joyX: 0,
    joyY: 0,
    touchPass: false,
    touchShoot: false,
    touchSprint: false,
  };

  const keys = new Set();
  const pressed = new Set();

  function onKeyDown(event) {
    const code = event.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) event.preventDefault();
    if (!keys.has(code)) pressed.add(code);
    keys.add(code);
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, w: rect.width, h: rect.height };
  }
  canvas.addEventListener("mousemove", (event) => {
    const p = canvasPoint(event);
    state.aimX = p.x / p.w;
    state.aimY = p.y / p.h;
  });
  canvas.addEventListener("mousedown", (event) => {
    canvas.focus();
    if (event.button === 0) {
      state.mousePass = true;
      const p = canvasPoint(event);
      state.aimX = p.x / p.w;
      state.aimY = p.y / p.h;
    }
    if (event.button === 2) state.mouseShootHeld = true;
  });
  window.addEventListener("mouseup", (event) => {
    if (event.button === 2) {
      if (state.mouseShootHeld) state.shootReleased = true;
      state.mouseShootHeld = false;
    }
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  let joyId = null;
  let joyOrigin = null;
  canvas.addEventListener("touchstart", (event) => {
    state.touchMode = true;
    for (const touch of event.changedTouches) {
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      if (x < rect.width * 0.45 && joyId === null) {
        joyId = touch.identifier;
        joyOrigin = { x, y };
      } else if (x > rect.width * 0.78 && y > rect.height * 0.62) {
        state.touchShoot = true;
      } else if (x > rect.width * 0.6) {
        state.touchPass = true;
      }
    }
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener("touchmove", (event) => {
    for (const touch of event.changedTouches) {
      if (touch.identifier === joyId && joyOrigin) {
        const rect = canvas.getBoundingClientRect();
        const x = touch.clientX - rect.left;
        const y = touch.clientY - rect.top;
        state.joyX = Math.max(-1, Math.min(1, (x - joyOrigin.x) / 46));
        state.joyY = Math.max(-1, Math.min(1, (y - joyOrigin.y) / 46));
        state.touchSprint = Math.hypot(state.joyX, state.joyY) > 0.92;
      }
    }
    event.preventDefault();
  }, { passive: false });
  function endTouch(event) {
    for (const touch of event.changedTouches) {
      if (touch.identifier === joyId) {
        joyId = null;
        joyOrigin = null;
        state.joyX = 0;
        state.joyY = 0;
        state.touchSprint = false;
      }
    }
    state.touchShoot = false;
  }
  canvas.addEventListener("touchend", endTouch);
  canvas.addEventListener("touchcancel", endTouch);

  function poll() {
    let mx = 0;
    let my = 0;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
    if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
    if (state.touchMode && (state.joyX !== 0 || state.joyY !== 0)) {
      mx = state.joyX;
      my = state.joyY;
    }
    const len = Math.hypot(mx, my);
    state.moveX = len > 1 ? mx / len : mx;
    state.moveY = len > 1 ? my / len : my;
    state.sprint = keys.has("ShiftLeft") || keys.has("ShiftRight") || state.touchSprint;
    state.passPressed = pressed.has("KeyJ") || pressed.has("KeyX") || state.mousePass || state.touchPass;
    state.throughPressed = pressed.has("KeyK") || pressed.has("KeyC");
    state.tacklePressed = pressed.has("KeyJ") || pressed.has("KeyX") || state.touchPass;
    const shootNow = keys.has("Space") || keys.has("KeyL") || state.mouseShootHeld || state.touchShoot;
    if (state.shootHeld && !shootNow) state.shootReleased = true;
    state.shootHeld = shootNow;
    state.pressPressed = pressed.has("KeyE");
    state.switchPressed = pressed.has("KeyQ") || pressed.has("Tab");
    state.subPressed = pressed.has("KeyT");
    state.confirmPressed = pressed.has("Enter") || pressed.has("NumpadEnter") || pressed.has("Space");
    state.pausePressed = pressed.has("KeyP") || pressed.has("Escape");
    state.mutePressed = pressed.has("KeyM");
    state.weatherPressed = pressed.has("KeyN");
    pressed.clear();
    state.mousePass = false;
    state.touchPass = false;
    return state;
  }

  function consumeShootRelease() {
    const was = state.shootReleased;
    state.shootReleased = false;
    return was;
  }

  return { state, poll, consumeShootRelease };
}
