// Every tuning number, layout rectangle and colour in one place. The field is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule depends on screen size.

export const FIELD = { width: 1280, height: 720 };

export const STEP = 1 / 60;
export const MOVE_TIME = 0.16;
export const BEST_KEY = 'lumenfall.best';
export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_DISPLAY = 'Georgia, "Times New Roman", serif';

/** Screen-space rectangles in logical coordinates, shared by the renderer, input and shots. */
export const LAYOUT = {
  hud: { x: 16, y: 12, w: 1248, h: 52 },
  maze: { x: 16, y: 76, w: 832, h: 500 },
  map: { x: 864, y: 76, w: 400, h: 380 },
  mapInfo: { x: 864, y: 468, w: 400, h: 108 },
  bottom: { x: 16, y: 588, w: 1248, h: 120 },
  dpad: { x: 1112, y: 594, cell: 34, gap: 4 },
  btnHint: { x: 470, y: 627, w: 150, h: 42 },
  btnPause: { x: 632, y: 627, w: 120, h: 42 },
  btnRestart: { x: 764, y: 627, w: 150, h: 42 },
};

/** How each level grows: bigger maze, tighter lantern, more braided loops and shards. */
export function levelSpec(level) {
  const t = level - 1;
  return {
    cols: Math.min(27, 11 + 2 * t),
    rows: Math.min(20, 8 + t + Math.floor(t / 2)),
    lantern: Math.max(2.1, 2.7 - 0.08 * t),
    braid: Math.min(0.2, Math.max(0, 0.05 * (level - 2))),
    shards: Math.min(6, 2 + Math.floor(level / 2)),
    parPerStep: 0.9,
  };
}

export const RULES = {
  shardScore: 150,
  shardBoostSeconds: 12,
  shardBoostRadius: 1.4,
  hintCost: 25,
  hintSeconds: 6,
  completionBase: 800,
  timeBonusPerSecond: 4,
};

export const PALETTE = {
  backdrop: '#070a18',
  ink: '#0b1026',
  floorA: '#182444',
  floorB: '#141e3a',
  wall: '#2fd3b8',
  wallDark: '#177e70',
  wallEdge: '#7ff5dd',
  text: '#f4f1e4',
  muted: '#9aa7c7',
  gold: '#ffc94d',
  goldDeep: '#ff9d2e',
  amber: '#ffb347',
  shard: '#ff5fd2',
  shardCore: '#ffd7f4',
  player: '#ffe9a8',
  panel: 'rgba(10,14,32,0.88)',
  panelEdge: '#3b4a7a',
  danger: '#ff7a6b',
};
