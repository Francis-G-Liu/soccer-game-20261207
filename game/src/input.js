// Keyboard, mouse and touch input for Floodlight Final II.
// poll() returns one snapshot per frame: held movement plus edge-triggered
// action presses. Touch gets a virtual stick and PASS / SHOOT buttons,
// drawn by the renderer from the state exposed here.

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  let shootReleased = false;
  let shootHeld = false;
  const state = {
    aimX: null,
    aimY: null,
    mouseDown: false,
    touchActive: false,
    stickX: 0,
    stickY: 0,
    stickId: null,
    stickBaseX: 0,
    stickBaseY: 0,
    touchPass: false,
    touchShoot: false,
  };

  const MOVE_CODES = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

  window.addEventListener("keydown", (event) => {
    if (MOVE_CODES.includes(event.code) || event.code === "Space") event.preventDefault();
    if (!event.repeat) pressed.add(event.code);
    held.add(event.code);
    if (event.code === "Space" || event.code === "KeyL") shootHeld = true;
  });
  window.addEventListener("keyup", (event) => {
    held.delete(event.code);
    if (event.code === "Space" || event.code === "KeyL") {
      shootHeld = false;
      shootReleased = true;
    }
  });
  window.addEventListener("blur", () => {
    held.clear();
    shootHeld = false;
  });

  function setAim(event) {
    const rect = canvas.getBoundingClientRect();
    state.aimX = event.clientX - rect.left;
    state.aimY = event.clientY - rect.top;
  }
  canvas.addEventListener("mousemove", setAim);
  canvas.addEventListener("mousedown", (event) => {
    setAim(event);
    state.mouseDown = true;
    if (event.button === 0) shootHeld = true;
    pressed.add("MousePass");
  });
  window.addEventListener("mouseup", (event) => {
    state.mouseDown = false;
    if (event.button === 0 && shootHeld) {
      shootHeld = false;
      shootReleased = true;
    }
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  canvas.addEventListener("touchstart", (event) => {
    state.touchActive = true;
    for (const touch of event.changedTouches) {
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      if (x < rect.width * 0.45 && state.stickId === null) {
        state.stickId = touch.identifier;
        state.stickBaseX = x;
        state.stickBaseY = y;
        state.stickX = 0;
        state.stickY = 0;
      } else if (x > rect.width * 0.78 && y > rect.height * 0.62) {
        state.touchShoot = true;
        shootHeld = true;
      } else if (x > rect.width * 0.62 && y > rect.height * 0.62) {
        state.touchPass = true;
        pressed.add("KeyJ");
      }
    }
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener("touchmove", (event) => {
    for (const touch of event.changedTouches) {
      if (touch.identifier !== state.stickId) continue;
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      const dx = (x - state.stickBaseX) / 52;
      const dy = (y - state.stickBaseY) / 52;
      const len = Math.hypot(dx, dy) || 1;
      const scale = Math.min(len, 1) / len;
      state.stickX = dx * scale;
      state.stickY = dy * scale;
    }
    event.preventDefault();
  }, { passive: false });
  function endTouch(event) {
    for (const touch of event.changedTouches) {
      if (touch.identifier === state.stickId) {
        state.stickId = null;
        state.stickX = 0;
        state.stickY = 0;
      }
    }
    if (state.touchShoot) {
      state.touchShoot = false;
      shootHeld = false;
      shootReleased = true;
    }
    state.touchPass = false;
    event.preventDefault();
  }
  canvas.addEventListener("touchend", endTouch, { passive: false });
  canvas.addEventListener("touchcancel", endTouch, { passive: false });

  function consumeShootRelease() {
    const was = shootReleased;
    shootReleased = false;
    return was;
  }

  function poll() {
    let moveX = 0;
    let moveY = 0;
    if (held.has("KeyA") || held.has("ArrowLeft")) moveX -= 1;
    if (held.has("KeyD") || held.has("ArrowRight")) moveX += 1;
    if (held.has("KeyW") || held.has("ArrowUp")) moveY -= 1;
    if (held.has("KeyS") || held.has("ArrowDown")) moveY += 1;
    if (state.stickId !== null) {
      moveX = state.stickX;
      moveY = state.stickY;
    }
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }
    const snapshot = {
      moveX,
      moveY,
      sprint: held.has("ShiftLeft") || held.has("ShiftRight"),
      passPressed: pressed.has("KeyJ") || pressed.has("MousePass"),
      throughPressed: pressed.has("KeyK"),
      tacklePressed: pressed.has("KeyJ"),
      shootHeld,
      pressPressed: pressed.has("KeyE"),
      switchPressed: pressed.has("KeyQ"),
      subPressed: pressed.has("KeyT"),
      confirmPressed: pressed.has("Enter") || pressed.has("Space"),
      pausePressed: pressed.has("KeyP") || pressed.has("Escape"),
      mutePressed: pressed.has("KeyM"),
      weatherPressed: pressed.has("KeyN"),
      aimX: state.aimX,
      aimY: state.aimY,
      mousePass: pressed.has("MousePass") ? true : undefined,
    };
    pressed.clear();
    return snapshot;
  }

  return { poll, consumeShootRelease, state };
}
