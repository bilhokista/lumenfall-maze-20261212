// The maze game's rules and state, with no drawing in it: the perfect maze per level, the
// player's cell and smooth glide between cells, fog-of-war discovery, Moonshard pickups,
// the timed run, hint beacon, win scoring and particles. step() advances one fixed step and
// returns event flags so the caller (main.js) can play sounds and change screens.
import { MOVE_TIME, RULES, levelSpec } from './config.js';
import { braidMaze, cellIndex, chooseExitCell, distancesFrom, findPath, generatePerfectMaze, openDirections, placeShards } from './maze.js';

export const EVENT_STEP = 1;
export const EVENT_BUMP = 2;
export const EVENT_SHARD = 4;
export const EVENT_WIN = 8;
export const EVENT_HINT = 16;

function makeParticles(count, spread) {
  const out = [];
  for (let i = 0; i < count; i += 1) out.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#ffc94d', kind: 'spark' });
  return out;
}

export function createWorld(random) {
  const state = {
    maze: null,
    level: 1,
    spec: levelSpec(1),
    playerIdx: 0,
    fromIdx: 0,
    toIdx: 0,
    glide: 1,
    px: 0,
    py: 0,
    exitIdx: 0,
    exitDistFromPlayer: 0,
    solution: [],
    solutionSteps: 0,
    shards: new Set(),
    shardsCollected: 0,
    seen: new Set(),
    visited: new Set(),
    pathQueue: [],
    heldDir: null,
    bufferedDir: null,
    runTime: 0,
    levelTime: 0,
    moves: 0,
    levelMoves: 0,
    hintsUsed: 0,
    totalShards: 0,
    score: 0,
    boostTime: 0,
    hintTime: 0,
    bumpTime: 0,
    bumpDx: 0,
    bumpDy: 0,
    shake: 0,
    animTime: 0,
    titlePreview: false,
    wonLevel: false,
    lastLevelReport: null,
    sparkles: makeParticles(110, 1),
    confetti: makeParticles(160, 1),
    dust: [],
  };
  for (let i = 0; i < 46; i += 1) {
    state.dust.push({ x: random(), y: random(), s: 1 + random() * 2.4, v: 0.004 + random() * 0.012, tw: random() * 6.28 });
  }

  function cellXY(idx) {
    return { x: idx % state.maze.cols, y: Math.floor(idx / state.maze.cols) };
  }

  function lanternRadius() {
    return state.spec.lantern + (state.boostTime > 0 ? RULES.shardBoostRadius : 0);
  }

  function revealAround(idx) {
    const R = lanternRadius();
    const { x, y } = cellXY(idx);
    const reach = Math.ceil(R);
    for (let gy = y - reach; gy <= y + reach; gy += 1) {
      for (let gx = x - reach; gx <= x + reach; gx += 1) {
        if (gx < 0 || gy < 0 || gx >= state.maze.cols || gy >= state.maze.rows) continue;
        const d = Math.hypot(gx - x, gy - y);
        if (d <= R) state.seen.add(cellIndex(state.maze.cols, gx, gy));
      }
    }
  }

  function spawnConfetti(cx, cy) {
    for (const p of state.confetti) {
      const a = random() * Math.PI * 2;
      const sp = 2.5 + random() * 7.5;
      p.x = cx; p.y = cy;
      p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - 5.5;
      p.maxLife = 1.4 + random() * 1.3; p.life = p.maxLife;
      p.size = 3 + random() * 5;
      p.color = ['#ffc94d', '#ff5fd2', '#2fd3b8', '#7ff5dd', '#ffe9a8', '#ff9d2e'][Math.floor(random() * 6)];
      p.kind = 'confetti';
    }
  }

  function burstAt(fx, fy, color, count = 18) {
    let spawned = 0;
    for (const p of state.sparkles) {
      if (spawned >= count) break;
      if (p.life > 0) continue;
      const a = random() * Math.PI * 2;
      const sp = 0.8 + random() * 2.6;
      p.x = fx; p.y = fy; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
      p.maxLife = 0.45 + random() * 0.5; p.life = p.maxLife;
      p.size = 2 + random() * 3.5; p.color = color; p.kind = 'spark';
      spawned += 1;
    }
  }

  function setupLevel(level) {
    state.level = level;
    state.spec = levelSpec(level);
    const maze = generatePerfectMaze(state.spec.cols, state.spec.rows, random);
    braidMaze(maze, state.spec.braid, random);
    state.maze = maze;
    state.exitIdx = chooseExitCell(maze, random);
    state.solution = findPath(maze, 0, state.exitIdx) || [0];
    state.solutionSteps = state.solution.length - 1;
    state.shards = new Set(placeShards(maze, state.exitIdx, state.spec.shards, random));
    state.shardsCollected = 0;
    state.seen = new Set();
    state.visited = new Set([0]);
    state.playerIdx = 0; state.fromIdx = 0; state.toIdx = 0; state.glide = 1;
    state.px = 0; state.py = 0;
    state.pathQueue = []; state.heldDir = null; state.bufferedDir = null;
    state.levelTime = 0; state.levelMoves = 0;
    state.boostTime = 0; state.hintTime = 0; state.bumpTime = 0; state.shake = 0;
    state.wonLevel = false;
    state.titlePreview = false;
    const exitDist = distancesFrom(maze, state.exitIdx);
    state.exitDistMap = exitDist;
    state.exitDistFromPlayer = exitDist[0];
    revealAround(0);
  }

  function resetRun() {
    state.runTime = 0; state.moves = 0; state.hintsUsed = 0; state.totalShards = 0; state.score = 0;
    state.lastLevelReport = null;
    setupLevel(1);
  }

  function startLevel(level) {
    setupLevel(level);
  }

  function canStep(dx, dy) {
    const { x, y } = cellXY(state.playerIdx);
    if (dx === 1) return !state.maze.cells[state.playerIdx].walls.e;
    if (dx === -1) return !state.maze.cells[state.playerIdx].walls.w;
    if (dy === 1) return !state.maze.cells[state.playerIdx].walls.s;
    if (dy === -1) return !state.maze.cells[state.playerIdx].walls.n;
    return false;
  }

  function arriveAt(idx) {
    state.playerIdx = idx;
    state.fromIdx = idx; state.toIdx = idx; state.glide = 1;
    const { x, y } = cellXY(idx);
    state.px = x; state.py = y;
    state.visited.add(idx);
    revealAround(idx);
    state.exitDistFromPlayer = state.exitDistMap[idx];
  }

  function finishLevel() {
    const timeBonus = Math.max(0, Math.round(RULES.completionBase - state.levelTime * RULES.timeBonusPerSecond));
    const shardBonus = state.shardsCollected * RULES.shardScore;
    const ratio = state.solutionSteps > 0 ? state.levelMoves / state.solutionSteps : 1;
    const stars = ratio <= 1.3 && state.hintsUsed === 0 ? 3 : ratio <= 1.7 ? 2 : 1;
    state.score += timeBonus;
    state.lastLevelReport = {
      level: state.level,
      time: state.levelTime,
      moves: state.levelMoves,
      par: state.solutionSteps,
      shards: state.shardsCollected,
      shardsTotal: state.spec.shards,
      timeBonus,
      shardBonus,
      stars,
      score: state.score,
      runTime: state.runTime,
      totalMoves: state.moves,
    };
    state.wonLevel = true;
    const ec = cellXY(state.exitIdx);
    spawnConfetti(ec.x + 0.5, ec.y + 0.5);
    return EVENT_WIN;
  }

  function onEnterCell(idx) {
    let events = EVENT_STEP;
    if (state.shards.has(idx)) {
      state.shards.delete(idx);
      state.shardsCollected += 1;
      state.totalShards += 1;
      state.score += RULES.shardScore;
      state.boostTime = RULES.shardBoostSeconds;
      revealAround(idx);
      const { x, y } = cellXY(idx);
      burstAt(x + 0.5, y + 0.5, '#ff5fd2', 22);
      events |= EVENT_SHARD;
    }
    if (idx === state.exitIdx && !state.wonLevel) {
      events |= finishLevel();
    }
    return events;
  }

  function beginGlide(dx, dy) {
    const { x, y } = cellXY(state.playerIdx);
    state.fromIdx = state.playerIdx;
    state.toIdx = cellIndex(state.maze.cols, x + dx, y + dy);
    state.glide = 0;
    state.moves += 1;
    state.levelMoves += 1;
    return true;
  }

  /** Try one cell step in direction d ({dx,dy}); returns events. Starts a glide if idle. */
  function tryStep(d) {
    if (!d || state.wonLevel) return 0;
    if (state.glide < 1) { state.bufferedDir = d; return 0; }
    if (!canStep(d.dx, d.dy)) {
      state.bumpTime = 0.18; state.bumpDx = d.dx; state.bumpDy = d.dy; state.shake = 3;
      return EVENT_BUMP;
    }
    state.pathQueue = [];
    state.bufferedDir = null;
    return beginGlide(d.dx, d.dy) ? EVENT_STEP : 0;
  }

  /** Mouse walking: BFS over seen cells only; queue the cell-to-cell directions. */
  function walkToCell(targetIdx) {
    if (state.wonLevel) return false;
    if (!state.seen.has(targetIdx) && targetIdx !== state.playerIdx) return false;
    const path = findPath(state.maze, state.playerIdx, targetIdx, { throughSeen: state.seen });
    if (!path || path.length < 2) return false;
    state.pathQueue = [];
    for (let i = 1; i < path.length; i += 1) {
      const a = cellXY(path[i - 1]);
      const b = cellXY(path[i]);
      state.pathQueue.push({ dx: b.x - a.x, dy: b.y - a.y });
    }
    state.heldDir = null;
    return true;
  }

  function useHint() {
    if (state.wonLevel) return false;
    state.hintTime = RULES.hintSeconds;
    state.hintsUsed += 1;
    state.score = Math.max(0, state.score - RULES.hintCost);
    return true;
  }

  /** Instantly walk a full-maze path (screenshot staging and tests): same rules, no gliding. */
  function walkInstantPath(path) {
    let events = 0;
    for (let i = 1; i < path.length; i += 1) {
      const idx = path[i];
      const a = cellXY(path[i - 1]);
      const b = cellXY(idx);
      if (!canStep(b.x - a.x, b.y - a.y)) break;
      state.moves += 1; state.levelMoves += 1;
      state.levelTime += 0.42; state.runTime += 0.42;
      if (state.boostTime > 0) state.boostTime = Math.max(0, state.boostTime - 0.42);
      if (state.hintTime > 0) state.hintTime = Math.max(0, state.hintTime - 0.42);
      arriveAt(idx);
      events |= onEnterCell(idx);
      if (state.wonLevel) break;
    }
    return events;
  }

  function stepParticles(dt) {
    for (const p of state.sparkles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.96; p.vy *= 0.96;
    }
    for (const p of state.confetti) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 7.5 * dt;
      p.vx *= 0.985;
    }
    for (const d of state.dust) {
      d.y -= d.v * dt;
      d.tw += dt * 1.7;
      if (d.y < -0.02) { d.y = 1.02; d.x = random(); }
    }
  }

  /**
   * One fixed step of play. dir is the currently held keyboard direction or null.
   * When `ambient` is set (title screen) only particles and the clock for the backdrop move.
   */
  function step(dt, dir, ambient) {
    state.animTime += dt;
    stepParticles(dt);
    if (ambient) return 0;
    if (state.wonLevel) return 0;
    let events = 0;
    state.runTime += dt;
    state.levelTime += dt;
    if (state.boostTime > 0) state.boostTime = Math.max(0, state.boostTime - dt);
    if (state.hintTime > 0) state.hintTime = Math.max(0, state.hintTime - dt);
    if (state.bumpTime > 0) state.bumpTime = Math.max(0, state.bumpTime - dt);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 14);

    if (state.wonLevel) return events;

    // Mid-glide: advance the pixel position; on arrival, enter the new cell.
    if (state.glide < 1) {
      state.glide = Math.min(1, state.glide + dt / MOVE_TIME);
      const a = cellXY(state.fromIdx);
      const b = cellXY(state.toIdx);
      const e = state.glide;
      state.px = a.x + (b.x - a.x) * e;
      state.py = a.y + (b.y - a.y) * e;
      if (state.glide >= 1) {
        const arrived = state.toIdx;
        state.playerIdx = arrived;
        state.visited.add(arrived);
        revealAround(arrived);
        state.exitDistFromPlayer = state.exitDistMap[arrived];
        events |= onEnterCell(arrived);
        // small golden footstep sparkle at the feet
        burstAt(b.x + 0.5, b.y + 0.72, '#ffe9a8', 4);
      }
      return events;
    }

    // Idle: prefer a held key, otherwise continue a queued mouse-walk path.
    let next = dir || null;
    if (!next && state.pathQueue.length > 0) next = state.pathQueue[0];
    if (!next && state.bufferedDir) next = state.bufferedDir;
    if (next) {
      if (state.pathQueue.length > 0 && next === state.pathQueue[0] && !dir) state.pathQueue.shift();
      if (!canStep(next.dx, next.dy)) {
        if (dir && state.pathQueue.length === 0) {
          state.bumpTime = 0.18; state.bumpDx = next.dx; state.bumpDy = next.dy; state.shake = 3;
          events |= EVENT_BUMP;
          state.bufferedDir = null;
        } else if (state.pathQueue.length > 0) {
          state.pathQueue.shift();
        }
        return events;
      }
      if (dir) state.pathQueue = [];
      beginGlide(next.dx, next.dy);
      events |= EVENT_STEP;
    }
    return events;
  }

  function setHeldDir(d) {
    if (d) state.pathQueue = [];
    state.heldDir = d || null;
  }

  function setBufferedDir(d) {
    state.bufferedDir = d || null;
  }

  function exploredPercent() {
    if (!state.maze) return 0;
    return state.seen.size / (state.maze.cols * state.maze.rows);
  }

  function solutionPath() {
    return state.solution.slice();
  }

  function pathTo(targetIdx, throughSeenOnly) {
    return findPath(state.maze, state.playerIdx, targetIdx, throughSeenOnly ? { throughSeen: state.seen } : {});
  }

  resetRun();
  return {
    state, resetRun, startLevel, setupLevel, step, tryStep, walkToCell, useHint,
    walkInstantPath, arriveAt, setHeldDir, setBufferedDir, lanternRadius, cellXY,
    exploredPercent, solutionPath, pathTo, burstAt, spawnConfetti,
    canStepDir: (dx, dy) => canStep(dx, dy),
    openDirsAt: (idx) => openDirections(state.maze, state.maze.cells[idx]),
  };
}
