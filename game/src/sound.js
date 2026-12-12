// Synthesized sound effects with WebAudio: soft footsteps, a wall bump, a Moonshard chime,
// the hint ping and a rising win arpeggio. No audio files and no network. The context is only
// created after a real user gesture (unlock()), so headless screenshot runs stay silent.

let ctx = null;
let master = null;
let muted = false;

export function unlockSound() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    ctx = null;
  }
}

export function setMuted(value) { muted = !!value; }
export function isMuted() { return muted; }

function tone(freq, start, dur, type = 'sine', vol = 1, glideTo = null) {
  if (!ctx || !master || muted) return;
  try {
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch {
    // Audio unavailable: the game plays silently.
  }
}

export function soundStep() { tone(180 + Math.random() * 30, 0, 0.07, 'triangle', 0.25, 120); }
export function soundBump() { tone(95, 0, 0.13, 'square', 0.35, 55); }
export function soundShard() {
  tone(880, 0, 0.22, 'sine', 0.5);
  tone(1318, 0.07, 0.26, 'sine', 0.45);
  tone(1760, 0.14, 0.3, 'sine', 0.35);
}
export function soundHint() { tone(1174, 0, 0.18, 'sine', 0.4); tone(1568, 0.1, 0.22, 'sine', 0.3); }
export function soundClick() { tone(523, 0, 0.08, 'triangle', 0.4); }
export function soundWin() {
  const notes = [523, 659, 784, 1046, 1318, 1568];
  notes.forEach((f, i) => tone(f, i * 0.09, 0.42, 'triangle', 0.5));
  tone(2093, 0.55, 0.7, 'sine', 0.4);
}
export function soundLevelStart() {
  tone(392, 0, 0.16, 'triangle', 0.4);
  tone(587, 0.08, 0.2, 'triangle', 0.4);
}
