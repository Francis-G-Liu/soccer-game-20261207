// tutorial.js — the first-ten-seconds coach: one-key start plus a short,
// contextual onboarding sequence that teaches move, pass, shoot and tackle
// by watching what the player actually does, then gets out of the way.

export const TUTORIAL_STEPS = [
  { id: "move", text: "Move with WASD or the arrow keys — take your first touch!", done: "Nice first touch!" },
  { id: "pass", text: "Press J to pass — aim the pass with your movement keys.", done: "Sharp passing! Build the move." },
  { id: "shoot", text: "Hold L (or the mouse button) to charge a shot — release to strike!", done: "That's the strike! Bend it with A / D." },
  { id: "defend", text: "Defending? Space tackles or switches player. Shift sprints.", done: "You have the full toolkit — go win it!" },
];

export function createTutorial() {
  return { step: 0, t: 0, done: false, toast: "", toastT: 0, moved: 0, passed: false, shot: false, defended: false };
}

export function tutorialActive(state) {
  return state.tutorial && !state.tutorial.done && state.phase !== "fulltime";
}

// Called every simulation step with the input frame and simple event flags
// the match layer sets (state.tutorialEvents.pass / .shot / .tackle).
export function stepTutorial(state, input, dt) {
  const tut = state.tutorial;
  if (!tut || tut.done) return;
  tut.t += dt;
  if (tut.toastT > 0) tut.toastT -= dt;
  const ev = state.tutorialEvents || {};
  if (Math.hypot(input.axis.x, input.axis.y) > 0.2) tut.moved += dt;
  if (ev.pass) tut.passed = true;
  if (ev.shot) tut.shot = true;
  if (ev.tackle || ev.switched) tut.defended = true;

  const satisfied = [tut.moved > 0.6, tut.passed, tut.shot, tut.defended];
  while (tut.step < TUTORIAL_STEPS.length && satisfied[tut.step]) {
    tut.toast = TUTORIAL_STEPS[tut.step].done;
    tut.toastT = 2.4;
    tut.step += 1;
    state.testFlags.tutorialAdvanced = true;
  }
  if (tut.step >= TUTORIAL_STEPS.length || tut.t > 45) {
    tut.done = true;
    tut.toast = "Coach: shape a move — pass, move, then shoot. Good luck!";
    tut.toastT = 3;
  }
}

export function tutorialPrompt(state) {
  const tut = state.tutorial;
  if (!tut) return "";
  if (tut.toastT > 0 && tut.toast) return tut.toast;
  if (tut.done) return "";
  const step = TUTORIAL_STEPS[tut.step];
  return step ? `Coach (${tut.step + 1}/${TUTORIAL_STEPS.length}): ${step.text}` : "";
}
