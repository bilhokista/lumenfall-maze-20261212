// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), sound effects fire on world events,
// and the renderer paints what is there. Screens: title, play, paused, level complete (win).
// Mouse: on the title/win screens a click starts or advances; in play, D-pad buttons steer,
// HINT/PAUSE/RESTART buttons act, and clicking an explored maze or map tile pathfind-walks
// the lantern there through seen ground only.
//
// ?seed=N fixes the maze pattern. ?shot=start|play|end|level (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, LAYOUT, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_BUMP, EVENT_HINT, EVENT_SHARD, EVENT_STEP, EVENT_WIN } from './world.js';
import { ACTION_CONFIRM, ACTION_HINT, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN, WIN_BUTTONS, dpadDirectionAt, pointInRect } from './render.js';
import { stageShot } from './shots.js';
import { isMuted, setMuted, soundBump, soundClick, soundHint, soundLevelStart, soundShard, soundStep, soundWin, unlockSound } from './sound.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; } catch { return 0; }
}
function saveBest(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); } catch { /* storage can be off */ }
}

function runShot(name) {
  const screen = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, screen, 0, world.lanternRadius());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  // Test/debug readout (used by the maker's headless playthrough): live state and the
  // current level's solution cells, so a script can drive real keyboard/mouse input.
  window.__lumenfall = {
    state: world.state,
    solutionPath: () => world.solutionPath(),
    pathTo: (idx, seenOnly) => world.pathTo(idx, seenOnly),
    screen: () => screenRef.value,
  };
  const screenRef = { value: SCREEN_TITLE };
  const input = createInput(canvas, (x, y) => renderer.logicalFromClient(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) { status.textContent = message; }

  function startRun() {
    unlockSound();
    world.resetRun();
    accumulator = 0;
    screen = SCREEN_PLAY;
    soundLevelStart();
    announce(`Level 1. Find the Dawn Portal. ${world.state.spec.cols} by ${world.state.spec.rows} maze.`);
  }

  function nextLevel() {
    unlockSound();
    world.startLevel(world.state.level + 1);
    screen = SCREEN_PLAY;
    soundLevelStart();
    announce(`Level ${world.state.level}. Bigger maze, dimmer lantern.`);
  }

  function toTitlePreview() {
    world.resetRun();
    world.state.titlePreview = true;
    screen = SCREEN_TITLE;
  }

  function onWorldEvents(events) {
    if (events & EVENT_WIN) {
      screen = SCREEN_WIN;
      soundWin();
      if (world.state.score > best) { best = world.state.score; saveBest(best); }
      const r = world.state.lastLevelReport;
      announce(r ? `Level ${r.level} complete in ${Math.round(r.time)} seconds, ${r.moves} moves. Score ${r.score}.` : 'Level complete.');
      input.clearHeld();
      return;
    }
    if (events & EVENT_SHARD) { soundShard(); announce('Moonshard! Your lantern burns brighter.'); }
    if (events & EVENT_BUMP) soundBump();
    else if (events & EVENT_STEP) soundStep();
    if (events & EVENT_HINT) soundHint();
  }

  function useHintAction() {
    if (screen !== SCREEN_PLAY) return;
    unlockSound();
    if (world.useHint()) {
      soundHint();
      announce('Hint beacon lit. The gold arrow points to the portal. Minus 25 points.');
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      setMuted(!isMuted());
      announce(isMuted() ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART) {
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_WIN) { startRun(); return; }
    }
    if (actions & ACTION_CONFIRM) {
      unlockSound();
      if (screen === SCREEN_TITLE) { startRun(); return; }
      if (screen === SCREEN_WIN) { nextLevel(); return; }
      if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); return; }
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
      return;
    }
    if (actions & ACTION_HINT) useHintAction();
  }

  /** Logical-coordinate tap: buttons and D-pad first, then maze/map click-to-walk. */
  function handlePointer(p) {
    unlockSound();
    if (screen === SCREEN_TITLE) { startRun(); return; }
    if (screen === SCREEN_WIN) {
      if (pointInRect(p.x, p.y, WIN_BUTTONS.next)) { soundClick(); nextLevel(); }
      else if (pointInRect(p.x, p.y, WIN_BUTTONS.restart)) { soundClick(); startRun(); }
      return;
    }
    if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); return; }
    // play screen
    if (pointInRect(p.x, p.y, LAYOUT.btnHint)) { useHintAction(); return; }
    if (pointInRect(p.x, p.y, LAYOUT.btnPause)) { screen = SCREEN_PAUSED; announce('Paused.'); return; }
    if (pointInRect(p.x, p.y, LAYOUT.btnRestart)) { soundClick(); startRun(); return; }
    const dpad = dpadDirectionAt(p.x, p.y);
    if (dpad) {
      world.state.pathQueue = [];
      world.setBufferedDir(dpad);
      // nudge immediately: a buffered direction is consumed by the next world step
      onWorldEvents(world.tryStep(dpad));
      return;
    }
    const target = mazeCellAt(p.x, p.y, LAYOUT.maze) || mazeCellAt(p.x, p.y, LAYOUT.map);
    if (target !== null && target !== undefined) {
      if (world.walkToCell(target)) {
        soundClick();
        announce('Walking to the marked tile.');
      } else {
        soundBump();
        announce('That tile is still lost in the fog. Explore closer first.');
      }
    }
  }

  function mazeCellAt(x, y, rect) {
    const st = world.state;
    if (!st.maze) return null;
    const { cols, rows } = st.maze;
    const cell = Math.min(rect.w / cols, rect.h / rows);
    const w = cell * cols;
    const h = cell * rows;
    const ox = rect.x + (rect.w - w) / 2;
    const oy = rect.y + (rect.h - h) / 2;
    if (screen !== SCREEN_TITLE && rect === LAYOUT.map) {
      // the map panel has a header; its maze starts 48px into the panel
      return mapCellAt(x, y, rect, cell, ox, oy);
    }
    const gx = Math.floor((x - ox) / cell);
    const gy = Math.floor((y - oy) / cell);
    if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return null;
    return gy * cols + gx;
  }

  function mapCellAt(x, y, rect, cell, ox, oy) {
    const inner = { x: rect.x + 14, y: rect.y + 48, w: rect.w - 28, h: rect.h - 62 };
    const c2 = Math.min(inner.w / world.state.maze.cols, inner.h / world.state.maze.rows);
    const w2 = c2 * world.state.maze.cols;
    const h2 = c2 * world.state.maze.rows;
    const ox2 = inner.x + (inner.w - w2) / 2;
    const oy2 = inner.y + (inner.h - h2) / 2;
    void cell; void ox; void oy;
    const gx = Math.floor((x - ox2) / c2);
    const gy = Math.floor((y - oy2) / c2);
    if (gx < 0 || gy < 0 || gx >= world.state.maze.cols || gy >= world.state.maze.rows) return null;
    return gy * world.state.maze.cols + gx;
  }

  function stepWorld() {
    const dir = screen === SCREEN_PLAY ? input.direction() : null;
    if (dir) world.state.pathQueue = [];
    const events = world.step(STEP, dir, screen === SCREEN_TITLE);
    if (events) onWorldEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    for (const p of input.takePointers()) handlePointer(p);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_WIN) {
      if (screen === SCREEN_TITLE) world.state.titlePreview = true;
      let guard = 0;
      while (accumulator >= STEP && guard < 8) {
        if (screen === SCREEN_PAUSED) break;
        stepWorld();
        accumulator -= STEP;
        guard += 1;
        if (screen === SCREEN_WIN) {
          // confetti keeps falling behind the panel, but the run clock has stopped
          // (world.step already returns early for particles besides timers only in play;
          //  stepping in win advances particles through the wonLevel guard paths)
          while (accumulator >= STEP && guard < 12) { world.step(STEP, null, true); accumulator -= STEP; guard += 1; }
          break;
        }
      }
      if (screen === SCREEN_PAUSED) accumulator = 0;
    } else {
      accumulator = 0;
    }
    screenRef.value = screen;
    renderer.draw(world.state, screen, best, world.lanternRadius());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // The title screen is a live, fully lit preview of level 1 behind the panel.
  toTitlePreview();
  announce('Lumenfall. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
