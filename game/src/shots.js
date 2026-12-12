// The screenshot scenes behind ?shot=start|play|end|level. Each stages a real moment by
// playing the game's own rules: reset a run, then walk the player's lantern along genuine
// maze paths with walkInstantPath, so fog, explored map, timer and counters in the frame
// are exactly what play produces. The same seed always gives the same frame.
import { SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

function nearestShardPath(world, throughSeenOnly) {
  let best = null;
  for (const idx of world.state.shards) {
    const path = world.pathTo(idx, throughSeenOnly);
    if (path && (!best || path.length < best.length)) best = path;
  }
  return best;
}

/** Walk a fraction of the solution, detour to a shard, then finish the route to the portal. */
function stageWalk(world, { solutionFraction, detour }) {
  const solution = world.solutionPath();
  const stopAt = Math.max(1, Math.floor(solution.length * solutionFraction));
  world.walkInstantPath(solution.slice(0, stopAt + 1));
  if (detour) {
    const toShard = nearestShardPath(world, false);
    if (toShard) world.walkInstantPath(toShard);
  }
  const rest = world.pathTo(world.state.exitIdx, false);
  if (rest) world.walkInstantPath(rest);
}

/**
 * Walk the full path to the nearest Moonshard and collect it (score > 0, lantern boosted
 * wide), then step a few cells back toward the portal. On the bigger mid-level mazes this
 * leaves the explored fraction mid-range with thick fog still ahead.
 */
function stageCollectShard(world, towardPortalSteps) {
  const toShard = nearestShardPath(world, false);
  if (toShard) world.walkInstantPath(toShard);
  if (towardPortalSteps > 0) {
    const rest = world.pathTo(world.state.exitIdx, false);
    if (rest) world.walkInstantPath(rest.slice(0, towardPortalSteps + 1));
  }
}

function settle(world, steps) {
  for (let i = 0; i < steps; i += 1) world.step(1 / 60, null, true);
}

/**
 * Set the world to the named scene and return the screen to draw.
 * start: the title over a fully lit preview maze. play: mid-level fog + filled map.
 * end: the level-complete screen with confetti. level: a bigger, later level mid-run.
 */
export function stageShot(name, world) {
  if (name === 'play') {
    world.resetRun();
    world.startLevel(5);
    stageCollectShard(world, 5);
    settle(world, 40);
    world.state.runTime += 13;
    return SCREEN_PLAY;
  }
  if (name === 'end') {
    world.resetRun();
    stageWalk(world, { solutionFraction: 0.45, detour: true });
    settle(world, 38);
    return SCREEN_WIN;
  }
  if (name === 'level') {
    world.resetRun();
    world.startLevel(7);
    stageCollectShard(world, 12);
    settle(world, 40);
    world.state.runTime += 118;
    world.state.score += 5200;
    return SCREEN_PLAY;
  }
  // start / anything else: title preview with the whole maze lit behind the panel.
  // Seen stays as it is at the entry (the renderer previews everything on this screen).
  world.resetRun();
  world.state.titlePreview = true;
  settle(world, 30);
  return SCREEN_TITLE;
}
