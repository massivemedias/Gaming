// Sons synthétisés à la volée : aucun fichier audio
let ctx, out, on = true;
export const setSound = v => { on = v; };
export function wakeAudio() {
  if (!on) return;
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ctx = new A(); const c = ctx.createDynamicsCompressor(); out = ctx.createGain(); out.gain.value = .5; out.connect(c); c.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
function tone(f, t, dur, vol, type = 'sine', to) {
  const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .006); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
  o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + .02);
}
function noise(t, dur, vol, f0, f1) {
  const n = ctx.sampleRate * dur | 0, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), g = ctx.createGain(), at = ctx.currentTime + t; s.buffer = b; q.type = 'bandpass'; q.Q.value = .8;
  q.frequency.setValueAtTime(f0, at); q.frequency.exponentialRampToValueAtTime(f1, at + dur); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.0001, at + dur);
  s.connect(q); q.connect(g); g.connect(out); s.start(at);
}
const SCALE = [0, 2, 4, 7, 9], note = k => 392 * 2 ** ((SCALE[k % 5] + 12 * Math.floor(k / 5)) / 12);
const S = {
  go: k => { const f = note(Math.min(k, 13)); tone(f, 0, .32, .26, 'triangle'); tone(f * 2, 0, .18, .08); noise(0, .16, .05, 900, 3800); },
  park: () => { tone(330, 0, .16, .22, 'triangle'); tone(262, .07, .2, .2, 'triangle'); },
  bump: () => { tone(150, 0, .2, .42, 'triangle', 70); noise(0, .07, .2, 500, 200); },
  deny: () => { tone(220, 0, .09, .16, 'square', 190); },
  free: () => { [880, 1175, 1568].forEach((f, i) => tone(f, i * .05, .3, .1)); },
  hint: () => { tone(660, 0, .2, .16); tone(990, .09, .3, .14); },
  boom: () => { noise(0, .7, .7, 900, 60); tone(90, 0, .7, .6, 'sine', 32); },
  win: () => { [0, 2, 4, 5, 7, 9].forEach((k, i) => { tone(note(k), i * .075, .6, .2, 'triangle'); tone(note(k) * 2, i * .075, .4, .05); }); },
  lose: () => { [392, 330, 262].forEach((f, i) => tone(f, i * .14, .4, .2, 'triangle')); },
  tap: () => tone(520, 0, .06, .1, 'triangle'),
  fuse: k => { const f = note(Math.min(4 + k * 2, 14)); [1, 1.25, 1.5, 2].forEach((m, i) => tone(f * m, i * .035, .42, .13, 'triangle')); noise(0, .22, .09, 1400, 5200); },
  slot: k => tone(300 + k * 46, 0, .1, .14, 'triangle'),
  coin: () => { tone(988, 0, .08, .12, 'triangle'); tone(1319, .06, .25, .12, 'triangle'); },
};
export function play(n, a = 0) { if (on && ctx && ctx.state === 'running') S[n](a); }
let hap = true; export const setHaptics = v => { hap = v; };
export const canVibrate = 'vibrate' in navigator && /Android/i.test(navigator.userAgent);
export const buzz = p => { if (hap && canVibrate) navigator.vibrate(p); };
