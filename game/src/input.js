// Harbour Run — input: keyboard, mouse drag, and click-to-start.
// The state is read once per frame by the game loop; the autopilot
// drives the same state through real key events, so what the test
// does is what a player does.

export function makeInput() {
  return {
    keys: new Set(),
    // Stick state, refreshed every frame from the keys / mouse.
    pitch: 0, // +1 = nose up
    roll: 0, // +1 = bank right
    throttleUp: false,
    throttleDown: false,
    brake: false,
    mouseX: 0, // -1..1 across the screen while dragging
    dragging: false,
  };
}

const KEYMAP = {
  ArrowUp: 'pitchUp',
  ArrowDown: 'pitchDown',
  ArrowLeft: 'rollLeft',
  ArrowRight: 'rollRight',
  KeyW: 'throttleUp',
  KeyS: 'throttleDown',
  KeyA: 'rollLeft',
  KeyD: 'rollRight',
  Space: 'brake',
};

export function attachInput(input, canvas, onAction) {
  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code]) {
      input.keys.add(KEYMAP[e.code]);
      e.preventDefault();
    }
    if (['Enter', 'KeyR', 'KeyP', 'KeyM'].includes(e.code)) onAction(e.code);
  });
  window.addEventListener('keyup', (e) => {
    if (KEYMAP[e.code]) input.keys.delete(KEYMAP[e.code]);
  });
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    input.dragging = true;
    input.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
    refresh(input);
    onAction('click');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!input.dragging) return;
    input.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
    refresh(input); // every move recomputes the stick — a drag that
    // only updates a variable and never refreshes steers nothing.
  });
  window.addEventListener('pointerup', () => {
    input.dragging = false;
    input.mouseX = 0;
    refresh(input);
  });
}

// Recompute the stick from the current keys and mouse position.
export function refresh(input) {
  const k = input.keys;
  input.pitch = (k.has('pitchUp') ? 1 : 0) - (k.has('pitchDown') ? 1 : 0);
  let roll = (k.has('rollRight') ? 1 : 0) - (k.has('rollLeft') ? 1 : 0);
  if (input.dragging) {
    // Mouse drag steers: how far the pointer is from the centre,
    // past a deadzone so a resting hand does not bank the plane.
    const dead = 0.08;
    const mx = input.mouseX;
    if (Math.abs(mx) > dead) {
      roll = Math.max(-1, Math.min(1, (Math.abs(mx) - dead) / (1 - dead))) * Math.sign(mx);
    }
  }
  input.roll = roll;
  input.throttleUp = k.has('throttleUp');
  input.throttleDown = k.has('throttleDown');
  input.brake = k.has('brake');
}
