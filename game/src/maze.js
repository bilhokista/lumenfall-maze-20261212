// Maze generation and pathfinding. generatePerfectMaze carves a perfect maze (exactly one
// route between any two cells) with an iterative recursive backtracker, then braidMaze opens
// a few extra walls on later levels so loops and shortcuts appear. findPath is a breadth-first
// search over open walls; with {throughSeen} it may only cross cells the player has already
// seen, which is what mouse click-to-walk uses, so the fog is never cheated.

const DIRS = [
  { dx: 0, dy: -1, wall: 'n' },
  { dx: 1, dy: 0, wall: 'e' },
  { dx: 0, dy: 1, wall: 's' },
  { dx: -1, dy: 0, wall: 'w' },
];

export function cellIndex(cols, x, y) {
  return y * cols + x;
}

export function generatePerfectMaze(cols, rows, random) {
  const cells = [];
  for (let i = 0; i < cols * rows; i += 1) {
    cells.push({ x: i % cols, y: Math.floor(i / cols), walls: { n: true, e: true, s: true, w: true }, visited: false });
  }
  const stack = [cells[0]];
  cells[0].visited = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!cells[cellIndex(cols, nx, ny)].visited) options.push({ d, nx, ny });
    }
    if (options.length === 0) { stack.pop(); continue; }
    const pick = options[Math.floor(random() * options.length)];
    const next = cells[cellIndex(cols, pick.nx, pick.ny)];
    cur.walls[pick.d.wall] = false;
    const opp = { n: 's', s: 'n', e: 'w', w: 'e' }[pick.d.wall];
    next.walls[opp] = false;
    next.visited = true;
    stack.push(next);
  }
  return { cols, rows, cells };
}

/** Remove a fraction of interior walls so the maze gains loops (harder levels braid more). */
export function braidMaze(maze, fraction, random) {
  if (fraction <= 0) return;
  const removals = Math.floor(maze.cols * maze.rows * fraction);
  let done = 0;
  let guard = removals * 40;
  while (done < removals && guard > 0) {
    guard -= 1;
    const x = 1 + Math.floor(random() * (maze.cols - 2));
    const y = 1 + Math.floor(random() * (maze.rows - 1));
    const cell = maze.cells[cellIndex(maze.cols, x, y)];
    const east = maze.cells[cellIndex(maze.cols, x + 1, y)];
    if (cell.walls.e) { cell.walls.e = false; east.walls.w = false; done += 1; }
  }
}

export function openDirections(maze, cell) {
  const ok = [];
  for (const d of DIRS) {
    if (!cell.walls[d.wall]) ok.push({ dx: d.dx, dy: d.dy });
  }
  return ok;
}

/** BFS distances from a start cell over open walls (used for exit choice, par and the compass). */
export function distancesFrom(maze, startIdx) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [startIdx];
  dist[startIdx] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const idx = queue[head];
    const cell = maze.cells[idx];
    for (const d of openDirections(maze, cell)) {
      const nIdx = cellIndex(maze.cols, cell.x + d.dx, cell.y + d.dy);
      if (dist[nIdx] === -1) { dist[nIdx] = dist[idx] + 1; queue.push(nIdx); }
    }
  }
  return dist;
}

/**
 * Breadth-first path as a list of cell indices from startIdx to goalIdx (inclusive), or null.
 * Options: throughSeen (a Set of allowed cell indices; endpoints always allowed) restricts the
 * route to explored ground for mouse walking.
 */
export function findPath(maze, startIdx, goalIdx, options = {}) {
  if (startIdx === goalIdx) return [startIdx];
  const total = maze.cols * maze.rows;
  const prev = new Int32Array(total).fill(-2);
  prev[startIdx] = -1;
  const queue = [startIdx];
  const allowed = options.throughSeen || null;
  for (let head = 0; head < queue.length; head += 1) {
    const idx = queue[head];
    const cell = maze.cells[idx];
    for (const d of openDirections(maze, cell)) {
      const nIdx = cellIndex(maze.cols, cell.x + d.dx, cell.y + d.dy);
      if (prev[nIdx] !== -2) continue;
      if (allowed && nIdx !== goalIdx && !allowed.has(nIdx)) continue;
      prev[nIdx] = idx;
      if (nIdx === goalIdx) {
        const path = [goalIdx];
        let cur = goalIdx;
        while (prev[cur] !== -1) { cur = prev[cur]; path.push(cur); }
        return path.reverse();
      }
      queue.push(nIdx);
    }
  }
  return null;
}

/** Pick the exit: the start-farthest cell on the opposite side of the maze from the entry. */
export function chooseExitCell(maze, random) {
  const dist = distancesFrom(maze, 0);
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < maze.cells.length; i += 1) {
    const c = maze.cells[i];
    if (i === 0) continue;
    const score = dist[i] + (c.x + c.y) * 2 + random() * 3;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

/** Place Moonshards on far dead ends (worth detouring for), falling back to far cells. */
export function placeShards(maze, exitIdx, count, random) {
  const dist = distancesFrom(maze, 0);
  const exitDist = distancesFrom(maze, exitIdx);
  const scored = maze.cells
    .map((c) => ({ idx: cellIndex(maze.cols, c.x, c.y), c, opens: openDirections(maze, c).length, d: dist[cellIndex(maze.cols, c.x, c.y)], ed: exitDist[cellIndex(maze.cols, c.x, c.y)] }))
    .filter((s) => s.idx !== 0 && s.idx !== exitIdx)
    .sort((a, b) => {
      const deadA = a.opens === 1 ? 60 : 0;
      const deadB = b.opens === 1 ? 60 : 0;
      return (b.d + deadB - Math.min(b.ed, 14)) - (a.d + deadA - Math.min(a.ed, 14)) + (random() - 0.5) * 6;
    });
  const picks = [];
  for (const s of scored) {
    if (picks.length >= count) break;
    if (picks.some((p) => Math.abs(p % maze.cols - s.idx % maze.cols) + Math.abs(Math.floor(p / maze.cols) - Math.floor(s.idx / maze.cols)) < 4)) continue;
    picks.push(s.idx);
  }
  return picks;
}
