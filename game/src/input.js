// Keyboard and mouse input. WASD and the arrow keys steer (the most recently pressed held
// key wins); Space/Enter confirm, P/Esc pause, H is a hint, R restarts the run and M mutes.
// Pointer events are converted to logical 1280x720 coordinates by the renderer's transform
// and queued for the loop, so clicks work the same at any window size.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_HINT = 4;
export const ACTION_RESTART = 8;
export const ACTION_MUTE = 16;

const KEY_DIRS = {
  ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
};
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const PREVENT = new Set([...Object.keys(KEY_DIRS), 'Space']);

export function createInput(target, toLogical) {
  const heldStack = [];
  let actions = 0;
  const pointers = [];

  function dirFromStack() {
    for (let i = heldStack.length - 1; i >= 0; i -= 1) {
      if (heldStack[i]) return heldStack[i];
    }
    return null;
  }

  window.addEventListener('keydown', (event) => {
    const dir = KEY_DIRS[event.code];
    if (dir) {
      if (!event.repeat) heldStack.push(dir);
      event.preventDefault();
      return;
    }
    if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (event.code === 'KeyH') { if (!event.repeat) actions |= ACTION_HINT; }
    else if (event.code === 'KeyR') { if (!event.repeat) actions |= ACTION_RESTART; }
    else if (event.code === 'KeyM') { if (!event.repeat) actions |= ACTION_MUTE; }
    else return;
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRS[event.code];
    if (!dir) return;
    for (let i = heldStack.length - 1; i >= 0; i -= 1) {
      if (heldStack[i] === dir) { heldStack.splice(i, 1); break; }
    }
  });

  window.addEventListener('blur', () => { heldStack.length = 0; });

  target.addEventListener('pointerdown', (event) => {
    const p = toLogical(event.clientX, event.clientY);
    if (p) pointers.push({ x: p.x, y: p.y, type: 'down' });
    try { target.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
    event.preventDefault();
  });

  return {
    /** Held steering direction {dx,dy} or null. */
    direction() { return dirFromStack(); },
    /** One-shot key presses since the last call, as ACTION_* flags. */
    takeActions() { const taken = actions; actions = 0; return taken; },
    /** Logical-coordinate pointer taps since the last call. */
    takePointers() { const taken = pointers.slice(); pointers.length = 0; return taken; },
    /** Forget held movement (entering a new screen). */
    clearHeld() { heldStack.length = 0; },
  };
}
