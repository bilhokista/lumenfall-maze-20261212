// Drawing only: state in, pixels out. It paints the fog-lit maze (unseen cells black,
// remembered cells dim, the lantern's neighbourhood warm), the explored-map panel that
// fills in as the player explores, the HUD with time/moves/score and the portal compass,
// the on-screen D-pad and buttons, and the title, paused and level-complete screens.
import { FIELD, FONT, FONT_DISPLAY, LAYOUT, PALETTE as P } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';

export const WIN_BUTTONS = {
  next: { x: 121, y: 508, w: 225, h: 52 },
  restart: { x: 363, y: 508, w: 225, h: 52 },
};

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgbCache = new Map();
function mix(hexA, hexB, t) {
  const k = `${hexA}|${hexB}|${Math.round(t * 20)}`;
  if (rgbCache.has(k)) return rgbCache.get(k);
  const a = hexRgb(hexA);
  const b = hexRgb(hexB);
  const out = `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
  rgbCache.set(k, out);
  return out;
}

export function pointInRect(x, y, r) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function dpadDirectionAt(x, y) {
  const { x: ox, y: oy, cell, gap } = LAYOUT.dpad;
  const step = cell + gap;
  const cx = Math.floor((x - ox) / step);
  const cy = Math.floor((y - oy) / step);
  if (cx < 0 || cy < 0 || cx > 2 || cy > 2) return null;
  const lx = x - (ox + cx * step);
  const ly = y - (oy + cy * step);
  if (lx < 0 || lx > cell || ly < 0 || ly > cell) return null;
  if (cx === 1 && cy === 0) return { dx: 0, dy: -1 };
  if (cx === 1 && cy === 2) return { dx: 0, dy: 1 };
  if (cx === 0 && cy === 1) return { dx: -1, dy: 0 };
  if (cx === 2 && cy === 1) return { dx: 1, dy: 0 };
  return null;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function logicalFromClient(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  const fonts = new Map();
  function fontFor(size, display, weight) {
    const k = `${size}|${display}|${weight}`;
    if (!fonts.has(k)) fonts.set(k, `${weight ? weight + ' ' : ''}${size}px ${display ? FONT_DISPLAY : FONT}`);
    return fonts.get(k);
  }
  function text(value, x, y, size, color, align = 'left', display = false, weight = '') {
    ctx.font = fontFor(size, display, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function panel(x, y, w, h, fill = P.panel, edge = P.panelEdge, r = 14) {
    rr(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function mazeGeometry(state, rect) {
    const { cols, rows } = state.maze;
    const cell = Math.min(rect.w / cols, rect.h / rows);
    const w = cell * cols;
    const h = cell * rows;
    return { cell, ox: rect.x + (rect.w - w) / 2, oy: rect.y + (rect.h - h) / 2, w, h, cols, rows };
  }

  /** 0 = fully lit, 1 = pitch black. Unseen is black; remembered ground stays dimly readable. */
  function darknessAt(state, gx, gy, radius) {
    if (state.titlePreview) return 0.14;
    const idx = gy * state.maze.cols + gx;
    const d = Math.hypot(gx - state.px, gy - state.py);
    if (!state.seen.has(idx)) return d <= radius + 0.4 ? Math.max(0, 1 - (radius + 0.4 - d)) : 1;
    const lit = Math.max(0, Math.min(1, (d - radius * 0.52) / (radius * 0.8)));
    return 0.12 + lit * 0.58;
  }

  function drawPortal(state, g, force) {
    const idx = state.exitIdx;
    const gx = idx % g.cols;
    const gy = Math.floor(idx / g.cols);
    const seen = force || state.seen.has(idx) || state.titlePreview;
    const cx = g.ox + (gx + 0.5) * g.cell;
    const cy = g.oy + (gy + 0.5) * g.cell;
    const pulse = 0.5 + 0.5 * Math.sin(state.animTime * 3.2);
    const hintOn = state.hintTime > 0;
    if (!seen && !hintOn) return;
    const R = g.cell * 0.46;
    ctx.save();
    if (!seen && hintOn) ctx.globalAlpha = 0.35 + pulse * 0.4;
    // light beam + glow
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, R * 2.6);
    grad.addColorStop(0, 'rgba(255,201,77,0.55)');
    grad.addColorStop(0.4, 'rgba(255,157,46,0.22)');
    grad.addColorStop(1, 'rgba(255,157,46,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, R * 2.6, 0, Math.PI * 2); ctx.fill();
    // swirling ring segments
    ctx.lineWidth = Math.max(2, g.cell * 0.09);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      ctx.strokeStyle = i === 0 ? P.gold : i === 1 ? '#ffe9a8' : P.goldDeep;
      ctx.beginPath();
      const a0 = state.animTime * (1.6 + i * 0.5) + i * 2.1;
      ctx.arc(cx, cy, R * (0.95 - i * 0.2), a0, a0 + 1.9);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (seen && g.cell >= 20) {
      text('EXIT', cx, cy - R - 8, Math.max(11, g.cell * 0.34), P.gold, 'center', false, 'bold');
    }
  }

  function drawShard(state, g, gx, gy, idx) {
    const cx = g.ox + (gx + 0.5) * g.cell;
    const bob = Math.sin(state.animTime * 2.6 + idx) * g.cell * 0.05;
    const cy = g.oy + (gy + 0.5) * g.cell + bob;
    const s = g.cell * 0.3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.animTime * 1.4 + idx);
    ctx.shadowColor = P.shard;
    ctx.shadowBlur = 12;
    ctx.fillStyle = P.shard;
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.72, 0);
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = P.shardCore;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.45); ctx.lineTo(s * 0.34, 0); ctx.lineTo(0, s * 0.45); ctx.lineTo(-s * 0.34, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPlayer(state, g) {
    const bump = state.bumpTime > 0 ? Math.sin(state.bumpTime * 40) * g.cell * 0.1 : 0;
    const shakeX = state.shake > 0 ? Math.sin(state.animTime * 60) * state.shake * 0.5 : 0;
    const cx = g.ox + (state.px + 0.5) * g.cell + state.bumpDx * bump + shakeX;
    const cy = g.oy + (state.py + 0.5) * g.cell + state.bumpDy * bump;
    const flick = 1 + Math.sin(state.animTime * 9) * 0.08;
    const R = g.cell * (state.boostTime > 0 ? 0.46 : 0.4);
    ctx.save();
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, R * 3.4);
    glow.addColorStop(0, 'rgba(255,214,120,0.5)');
    glow.addColorStop(0.5, 'rgba(255,170,60,0.16)');
    glow.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, R * 3.4, 0, Math.PI * 2); ctx.fill();
    // wisp body: a bright flame-like orb with a warm halo
    ctx.shadowColor = '#ffcf6b';
    ctx.shadowBlur = 18;
    ctx.fillStyle = P.player;
    ctx.beginPath();
    ctx.moveTo(cx, cy - R * 1.0 * flick);
    ctx.bezierCurveTo(cx + R * 0.72, cy - R * 0.25, cx + R * 0.62, cy + R * 0.55, cx, cy + R * 0.78);
    ctx.bezierCurveTo(cx - R * 0.62, cy + R * 0.55, cx - R * 0.72, cy - R * 0.25, cx, cy - R * 1.0 * flick);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fffbe8';
    ctx.beginPath(); ctx.arc(cx, cy + R * 0.12, R * 0.38, 0, Math.PI * 2); ctx.fill();
    // eyes: two determined dots looking where we glide
    ctx.fillStyle = '#4a2b00';
    const lookX = Math.sign(state.toIdx - state.fromIdx) * 0; // subtle: centre eyes
    ctx.beginPath(); ctx.arc(cx - R * 0.2 + lookX, cy + R * 0.05, R * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + R * 0.2 + lookX, cy + R * 0.05, R * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return { cx, cy };
  }

  function drawMaze(state, rect, radius) {
    panel(rect.x, rect.y, rect.w, rect.h, '#0a0f24', P.panelEdge, 16);
    const g = mazeGeometry(state, rect);
    ctx.save();
    rr(g.ox, g.oy, g.w, g.h, 8);
    ctx.clip();
    const { cols, rows, cells } = state.maze;
    // floors shaded by lantern light
    for (let gy = 0; gy < rows; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) {
        const dark = darknessAt(state, gx, gy, radius);
        const base = (gx + gy) % 2 === 0 ? P.floorA : P.floorB;
        ctx.fillStyle = dark > 0.85 ? '#05070f' : mix(base, '#05070f', dark);
        ctx.fillRect(g.ox + gx * g.cell, g.oy + gy * g.cell, g.cell + 1, g.cell + 1);
      }
    }
    // visited route breadcrumbs
    for (const idx of state.visited) {
      if (state.titlePreview) break;
      const gx = idx % cols;
      const gy = Math.floor(idx / cols);
      const dark = darknessAt(state, gx, gy, radius);
      if (dark > 0.8) continue;
      ctx.fillStyle = `rgba(255,201,77,${0.34 - dark * 0.2})`;
      ctx.beginPath();
      ctx.arc(g.ox + (gx + 0.5) * g.cell, g.oy + (gy + 0.5) * g.cell, Math.max(1.5, g.cell * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
    // walls, drawn per cell edge so fog can dim each side differently
    const lw = Math.max(2, g.cell * 0.16);
    ctx.lineCap = 'round';
    ctx.lineWidth = lw;
    for (let gy = 0; gy < rows; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) {
        const cell = cells[gy * cols + gx];
        const dark = darknessAt(state, gx, gy, radius);
        const col = dark > 0.85 ? '#05070f' : mix(P.wall, '#0a1226', dark * 0.92);
        const x0 = g.ox + gx * g.cell;
        const y0 = g.oy + gy * g.cell;
        const x1 = x0 + g.cell;
        const y1 = y0 + g.cell;
        ctx.strokeStyle = col;
        ctx.beginPath();
        if (cell.walls.n) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
        if (cell.walls.w) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
        if (cell.walls.e && gx === cols - 1) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
        if (cell.walls.s && gy === rows - 1) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
        ctx.stroke();
      }
    }
    // Moonshards where seen (or in the title preview)
    for (const idx of state.shards) {
      const gx = idx % cols;
      const gy = Math.floor(idx / cols);
      if (!state.titlePreview && !state.seen.has(idx)) continue;
      if (darknessAt(state, gx, gy, radius) > 0.82 && !state.titlePreview) continue;
      drawShard(state, g, gx, gy, idx);
    }
    drawPortal(state, g, state.titlePreview);
    // warm lantern light wash centred on the player
    const pcx = g.ox + (state.px + 0.5) * g.cell;
    const pcy = g.oy + (state.py + 0.5) * g.cell;
    const wash = ctx.createRadialGradient(pcx, pcy, 1, pcx, pcy, radius * g.cell * 1.15);
    wash.addColorStop(0, 'rgba(255,190,80,0.20)');
    wash.addColorStop(0.6, 'rgba(255,170,60,0.07)');
    wash.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = state.titlePreview ? 'rgba(255,190,80,0.05)' : wash;
    ctx.fillRect(g.ox, g.oy, g.w, g.h);
    if (!state.titlePreview) drawPlayer(state, g);
    // sparkle particles live in cell coordinates
    for (const p of state.sparkles) {
      if (p.life <= 0) continue;
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(g.ox + p.x * g.cell, g.oy + p.y * g.cell, Math.max(1, p.size * (g.cell / 70)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // hint beacon arrow over the player
    if (state.hintTime > 0 && !state.titlePreview) {
      const ex = (state.exitIdx % cols);
      const ey = Math.floor(state.exitIdx / cols);
      const ang = Math.atan2(ey - state.py, ex - state.px);
      ctx.save();
      ctx.translate(pcx, pcy);
      ctx.rotate(ang);
      ctx.fillStyle = P.gold;
      ctx.shadowColor = P.gold;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(g.cell * 0.85, 0);
      ctx.lineTo(g.cell * 0.45, -g.cell * 0.24);
      ctx.lineTo(g.cell * 0.45, g.cell * 0.24);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    // frame the maze field
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 2;
    rr(g.ox, g.oy, g.w, g.h, 8);
    ctx.stroke();
    return g;
  }

  function drawMap(state, rect, previewAll) {
    panel(rect.x, rect.y, rect.w, rect.h, 'rgba(10,14,32,0.92)', P.panelEdge, 16);
    const pct = previewAll ? 100 : Math.round((state.seen.size / (state.maze.cols * state.maze.rows)) * 100);
    text(previewAll ? 'MAP PREVIEW' : 'EXPLORED MAP', rect.x + 18, rect.y + 34, 19, P.text, 'left', false, 'bold');
    text(`${pct}%`, rect.x + rect.w - 18, rect.y + 34, 19, P.gold, 'right', false, 'bold');
    const inner = { x: rect.x + 14, y: rect.y + 48, w: rect.w - 28, h: rect.h - 62 };
    const g = mazeGeometry(state, inner);
    ctx.save();
    rr(g.ox, g.oy, g.w, g.h, 6);
    ctx.clip();
    ctx.fillStyle = '#070b1a';
    ctx.fillRect(g.ox, g.oy, g.w, g.h);
    const { cols, rows, cells } = state.maze;
    const lw = Math.max(1.4, g.cell * 0.16);
    ctx.lineCap = 'round';
    ctx.lineWidth = lw;
    for (let gy = 0; gy < rows; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) {
        const idx = gy * cols + gx;
        const known = previewAll || state.seen.has(idx);
        if (!known) continue;
        ctx.fillStyle = (gx + gy) % 2 === 0 ? '#1c2a52' : '#182448';
        ctx.fillRect(g.ox + gx * g.cell, g.oy + gy * g.cell, g.cell + 1, g.cell + 1);
        const cell = cells[idx];
        const x0 = g.ox + gx * g.cell;
        const y0 = g.oy + gy * g.cell;
        const x1 = x0 + g.cell;
        const y1 = y0 + g.cell;
        ctx.strokeStyle = '#3fe0c5';
        ctx.beginPath();
        if (cell.walls.n) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
        if (cell.walls.w) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
        if (cell.walls.e && gx === cols - 1) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
        if (cell.walls.s && gy === rows - 1) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
        ctx.stroke();
      }
    }
    // visited dots, shards, exit and player (only where known)
    for (const idx of state.visited) {
      if (previewAll) break;
      const gx = idx % cols;
      const gy = Math.floor(idx / cols);
      ctx.fillStyle = 'rgba(255,201,77,0.65)';
      ctx.beginPath();
      ctx.arc(g.ox + (gx + 0.5) * g.cell, g.oy + (gy + 0.5) * g.cell, Math.max(1.5, g.cell * 0.12), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const idx of state.shards) {
      if (!previewAll && !state.seen.has(idx)) continue;
      const gx = idx % cols;
      const gy = Math.floor(idx / cols);
      ctx.fillStyle = P.shard;
      const s = Math.max(2, g.cell * 0.3);
      const cx = g.ox + (gx + 0.5) * g.cell;
      const cy = g.oy + (gy + 0.5) * g.cell;
      ctx.beginPath();
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.7, cy); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s * 0.7, cy);
      ctx.closePath(); ctx.fill();
    }
    if (previewAll || state.seen.has(state.exitIdx)) {
      const gx = state.exitIdx % cols;
      const gy = Math.floor(state.exitIdx / cols);
      const cx = g.ox + (gx + 0.5) * g.cell;
      const cy = g.oy + (gy + 0.5) * g.cell;
      const pulse = 1 + Math.sin(state.animTime * 3.2) * 0.25;
      ctx.fillStyle = P.gold;
      ctx.shadowColor = P.gold;
      ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, g.cell * 0.34) * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#7a4d00';
      ctx.font = fontFor(Math.max(9, g.cell * 0.4), false, 'bold');
      ctx.textAlign = 'center';
      ctx.fillText('E', cx, cy + g.cell * 0.16);
    }
    // player marker
    const pcx = g.ox + (state.px + 0.5) * g.cell;
    const pcy = g.oy + (state.py + 0.5) * g.cell;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#ffcf6b';
    ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(pcx, pcy, Math.max(3, g.cell * 0.3), 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
    ctx.strokeStyle = P.panelEdge;
    ctx.lineWidth = 1.5;
    rr(g.ox, g.oy, g.w, g.h, 6);
    ctx.stroke();
    return g;
  }

  function drawHud(state) {
    const r = LAYOUT.hud;
    panel(r.x, r.y, r.w, r.h, 'rgba(10,14,32,0.92)', P.panelEdge, 12);
    let x = r.x + 22;
    const col = (label, value, color = P.text, w = 170) => {
      text(label, x, r.y + 21, 12, P.muted, 'left', false, 'bold');
      text(value, x, r.y + 46, 24, color, 'left', false, 'bold');
      x += w;
    };
    col('LEVEL', String(state.level), P.text, 105);
    col('TIME', formatTime(state.runTime), P.gold, 135);
    col('MOVES', String(state.moves), P.text, 130);
    col('MOONSHARDS', `✦ ${state.totalShards}`, P.shard, 180);
    col('SCORE', String(state.score), P.text, 165);
    // portal compass chip on the right of the HUD
    const chip = { x: r.x + r.w - 300, y: r.y + 8, w: 278, h: 36 };
    rr(chip.x, chip.y, chip.w, chip.h, 18);
    ctx.fillStyle = 'rgba(255,201,77,0.14)';
    ctx.fill();
    ctx.strokeStyle = P.goldDeep;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const ex = state.exitIdx % state.maze.cols;
    const ey = Math.floor(state.exitIdx / state.maze.cols);
    const ang = Math.atan2(ey - state.py, ex - state.px);
    ctx.save();
    ctx.translate(chip.x + 26, chip.y + 18);
    ctx.rotate(ang);
    ctx.fillStyle = P.gold;
    ctx.beginPath();
    ctx.moveTo(11, 0); ctx.lineTo(-8, -8); ctx.lineTo(-3, 0); ctx.lineTo(-8, 8);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(state.seen.has(state.exitIdx) ? 'PORTAL IN SIGHT!' : `PORTAL ${state.exitDistFromPlayer} STEPS AWAY`, chip.x + 46, chip.y + 25, 16, P.gold, 'left', false, 'bold');
  }

  function drawButton(r, label, sub, filled) {
    rr(r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = filled ? P.gold : 'rgba(30,42,78,0.95)';
    ctx.fill();
    ctx.strokeStyle = filled ? P.goldDeep : P.panelEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(label, r.x + r.w / 2, r.y + (sub ? 22 : 29), 16, filled ? '#241600' : P.text, 'center', false, 'bold');
    if (sub) text(sub, r.x + r.w / 2, r.y + 38, 11, filled ? '#6b4300' : P.muted, 'center');
  }

  function drawBottom(state) {
    const r = LAYOUT.bottom;
    panel(r.x, r.y, r.w, r.h, 'rgba(10,14,32,0.92)', P.panelEdge, 12);
    text('WASD / Arrows — move', r.x + 20, r.y + 34, 15, P.text, 'left', false, 'bold');
    text('Click explored tile to walk there', r.x + 20, r.y + 60, 14, P.muted, 'left');
    text('H hint · P pause · R restart · M sound', r.x + 20, r.y + 82, 14, P.muted, 'left');
    drawButton(LAYOUT.btnHint, '✦ HINT', '−25 pts', false);
    drawButton(LAYOUT.btnPause, '❚❚ PAUSE', 'P', false);
    drawButton(LAYOUT.btnRestart, '↺ RESTART', 'R', false);
    // D-pad (mouse / touch steering)
    const d = LAYOUT.dpad;
    const step = d.cell + d.gap;
    const cells = [
      [1, 0, '▲', { dx: 0, dy: -1 }],
      [0, 1, '◀', { dx: -1, dy: 0 }],
      [2, 1, '▶', { dx: 1, dy: 0 }],
      [1, 2, '▼', { dx: 0, dy: 1 }],
    ];
    for (const [cx, cy, glyph] of cells) {
      const bx = d.x + cx * step;
      const by = d.y + cy * step - 4;
      // the D-pad is drawn 2 rows tall visually by clipping into the bottom bar height
      rr(bx, by, d.cell, d.cell, 10);
      ctx.fillStyle = 'rgba(30,42,78,0.95)';
      ctx.fill();
      ctx.strokeStyle = P.panelEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (by + d.cell <= r.y + r.h - 2) text(glyph, bx + d.cell / 2, by + d.cell / 2 + 7, 20, P.text, 'center', false, 'bold');
    }
    void state;
  }

  function drawMapInfo(state) {
    const r = LAYOUT.mapInfo;
    panel(r.x, r.y, r.w, r.h, 'rgba(10,14,32,0.92)', P.panelEdge, 14);
    text('FIND THE DAWN PORTAL', r.x + 18, r.y + 27, 16, P.gold, 'left', false, 'bold');
    const lines = [
      [`Portal distance (by maze)`, `${state.exitDistFromPlayer} steps`],
      [`Level par`, `${state.solutionSteps} steps`],
      [`Moonshards here`, `${state.shardsCollected} / ${state.spec.shards}`],
      [`Lantern`, state.boostTime > 0 ? `BRIGHT ${Math.ceil(state.boostTime)}s` : 'normal'],
    ];
    lines.forEach(([k, v], i) => {
      text(k, r.x + 18, r.y + 50 + i * 15, 13, P.muted, 'left');
      text(v, r.x + r.w - 18, r.y + 50 + i * 15, 13, i === 3 && state.boostTime > 0 ? P.gold : P.text, 'right', false, 'bold');
    });
  }

  function drawTitle(state, best) {
    // left title panel over the glowing preview maze
    const x = 36;
    const y = 104;
    const w = 512;
    const h = 470;
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, 'rgba(7,10,24,0.93)');
    grad.addColorStop(1, 'rgba(7,10,24,0.78)');
    rr(x, y, w, h, 20);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = P.goldDeep;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    text('A  L A N T E R N   ·   A   M A Z E   ·   O N E   W A Y   O U T', x + w / 2, y + 42, 13, P.wallEdge, 'center', false, 'bold');
    const tg = ctx.createLinearGradient(x + 60, y, x + w - 60, y);
    tg.addColorStop(0, '#ffe9a8');
    tg.addColorStop(0.55, P.gold);
    tg.addColorStop(1, P.goldDeep);
    ctx.font = fontFor(66, true, 'bold');
    ctx.fillStyle = tg;
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(255,180,60,0.45)';
    ctx.shadowBlur = 18;
    ctx.fillText('LUMENFALL', x + w / 2, y + 118);
    ctx.shadowBlur = 0;
    text('—  T H E   L I V I N G   M A Z E  —', x + w / 2, y + 152, 17, P.wallEdge, 'center', false, 'bold');
    text('Carry your lantern through a maze that is', x + w / 2, y + 188, 17, P.text, 'center');
    text('new every level. Reach the golden Dawn Portal.', x + w / 2, y + 212, 17, P.text, 'center');
    const feats = [
      '✦  Perfect mazes grow each level — bigger, braided',
      '✦  Fog of war: your map fills in as you explore',
      '✦  Moonshards: a detour that widens your light',
    ];
    feats.forEach((f, i) => text(f, x + 34, y + 252 + i * 27, 16, '#cdd8f5', 'left'));
    rr(x + 34, y + 336, w - 68, 62, 10);
    ctx.fillStyle = 'rgba(47,211,184,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(47,211,184,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    text('WASD / Arrows move · Click explored tile to walk', x + 52, y + 360, 14, P.text, 'left', false, 'bold');
    text('H hint · P pause · R restart · M sound', x + 52, y + 382, 14, P.muted, 'left');
    const pulse = 0.82 + Math.sin(state.animTime * 3) * 0.18;
    rr(x + 92, y + 414, w - 184, 44, 12);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = P.gold;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = P.goldDeep;
    ctx.stroke();
    text('▶  BEGIN — SPACE OR CLICK', x + w / 2, y + 414 + 29, 18, '#241600', 'center', false, 'bold');
    if (best > 0) text(`Best score  ${best}`, x + w / 2, y + 452, 14, P.muted, 'center');
  }

  function drawWin(state) {
    ctx.fillStyle = 'rgba(4,6,16,0.45)';
    ctx.fillRect(LAYOUT.maze.x, LAYOUT.maze.y, LAYOUT.maze.w, LAYOUT.maze.h);
    const rep = state.lastLevelReport;
    if (!rep) return;
    const x = 56;
    const y = 120;
    const w = 600;
    const h = 452;
    panel(x, y, w, h, 'rgba(9,12,28,0.96)', P.goldDeep, 20);
    text(`LEVEL ${rep.level} COMPLETE!`, x + w / 2, y + 62, 36, P.gold, 'center', true, 'bold');
    const starStr = '★'.repeat(rep.stars) + '☆'.repeat(3 - rep.stars);
    text(starStr, x + w / 2, y + 108, 40, P.gold, 'center');
    const rows = [
      ['Time this level', formatTime(rep.time)],
      ['Moves (par)', `${rep.moves}  (${rep.par})`],
      ['Moonshards', `${rep.shards} / ${rep.shardsTotal}   +${rep.shardBonus}`],
      ['Time bonus', `+${rep.timeBonus}`],
      ['Run time', formatTime(rep.runTime)],
      ['TOTAL SCORE', `${rep.score}`],
    ];
    rows.forEach(([k, v], i) => {
      const yy = y + 152 + i * 34;
      const last = i === rows.length - 1;
      text(k, x + 52, yy, last ? 20 : 17, last ? P.gold : P.muted, 'left', false, last ? 'bold' : '');
      text(v, x + w - 52, yy, last ? 24 : 18, last ? P.gold : P.text, 'right', false, 'bold');
      if (!last) {
        ctx.strokeStyle = 'rgba(120,140,200,0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + 52, yy + 10); ctx.lineTo(x + w - 52, yy + 10); ctx.stroke();
      }
    });
    drawButton(WIN_BUTTONS.next, `LEVEL ${rep.level + 1}  ▶`, 'Enter', true);
    drawButton(WIN_BUTTONS.restart, '↺ RESTART RUN', 'R', false);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(4,6,16,0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 420;
    const h = 190;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h, 'rgba(9,12,28,0.95)', P.panelEdge, 18);
    text('PAUSED', FIELD.width / 2, y + 72, 38, P.text, 'center', true, 'bold');
    text('Your lantern waits. The timer is stopped.', FIELD.width / 2, y + 108, 16, P.muted, 'center');
    text('Press P, Space or click to resume', FIELD.width / 2, y + 148, 17, P.gold, 'center', false, 'bold');
  }

  function drawConfetti(state, rect) {
    const g = mazeGeometry(state, rect);
    ctx.save();
    rr(g.ox, g.oy, g.w, g.h, 8);
    ctx.clip();
    for (const p of state.confetti) {
      if (p.life <= 0) continue;
      const a = Math.max(0, Math.min(1, p.life / (p.maxLife * 0.5)));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      const fx = g.ox + p.x * g.cell;
      const fy = g.oy + p.y * g.cell;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(p.life * 6 + p.vx);
      ctx.fillRect(-p.size * 0.7, -p.size * 0.4, p.size * 1.4, p.size * 0.8);
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawBackground(state) {
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, '#0d1330');
    grad.addColorStop(0.55, P.ink);
    grad.addColorStop(1, '#060818');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // drifting dust motes
    for (const d of state.dust) {
      const a = 0.25 + 0.2 * Math.sin(d.tw);
      ctx.fillStyle = `rgba(255,220,150,${Math.max(0.05, a)})`;
      ctx.beginPath();
      ctx.arc(d.x * FIELD.width, d.y * FIELD.height, d.s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Paint one frame. screen is one of SCREEN_*; best is the stored best score. */
  function draw(state, screen, best, lanternRadius) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = P.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackground(state);
    const radius = lanternRadius;
    const g = drawMaze(state, LAYOUT.maze, radius);
    drawMap(state, LAYOUT.map, screen === SCREEN_TITLE);
    drawMapInfo(state);
    drawHud(state);
    drawBottom(state);
    if (screen === SCREEN_WIN) drawConfetti(state, LAYOUT.maze);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_WIN) drawWin(state);
    void g;
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, logicalFromClient, view };
}
