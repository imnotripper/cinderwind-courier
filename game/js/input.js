// input.js — keyboard and mouse state for Cinderwind Courier.
// The game polls this every frame: `down` holds the keys currently held,
// `pressed` holds the keys that went down since the last frame (main clears
// it with endFrame), and `mouse` carries the pointer for the menu screens.

export function createInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  const mouse = { x: 0, y: 0, down: false, clicked: false, clickX: 0, clickY: 0 };

  const GAME_CODES = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyR', 'KeyM', 'KeyB',
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Enter', 'Escape',
  ]);

  addEventListener('keydown', (e) => {
    if (GAME_CODES.has(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
  });
  addEventListener('keyup', (e) => { down.delete(e.code); });

  // A window that loses focus must not leave the throttle stuck open.
  addEventListener('blur', () => { down.clear(); pressed.clear(); mouse.down = false; });

  function toLocal(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (canvas.width / r.width),
      y: (e.clientY - r.top) * (canvas.height / r.height),
    };
  }
  canvas.addEventListener('pointermove', (e) => {
    const p = toLocal(e); mouse.x = p.x; mouse.y = p.y;
  });
  canvas.addEventListener('pointerdown', (e) => {
    const p = toLocal(e);
    mouse.down = true; mouse.clicked = true; mouse.clickX = p.x; mouse.clickY = p.y;
  });
  addEventListener('pointerup', () => { mouse.down = false; });

  return {
    down, pressed, mouse,
    isDown: (code) => down.has(code),
    wasPressed: (code) => pressed.has(code),
    anyHeld: (...codes) => codes.some((c) => down.has(c)),
    // Called once at the end of each frame by main: one-shot signals reset.
    endFrame() { pressed.clear(); mouse.clicked = false; },
  };
}

// Builds the per-frame control packet the aircraft understands from raw keys.
// Positive pitch means nose up (arcade convention: ArrowUp climbs).
export function keyboardControls(input) {
  const d = (c) => input.isDown(c);
  return {
    pitch: (d('ArrowUp') ? 1 : 0) - (d('ArrowDown') ? 1 : 0),
    roll: (d('ArrowRight') ? 1 : 0) - (d('ArrowLeft') ? 1 : 0),
    yaw: (d('KeyD') ? 1 : 0) - (d('KeyA') ? 1 : 0),
    throttleDelta: ((d('KeyW') || d('ShiftLeft') || d('ShiftRight')) ? 1 : 0)
      - ((d('KeyS') || d('ControlLeft') || d('ControlRight')) ? 1 : 0),
    throttleTarget: null,
    drop: input.wasPressed('Space'),
    brake: d('Space') || d('KeyB'),
  };
}
