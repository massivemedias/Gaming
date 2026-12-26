// Mode Orbite : chaque flèche sortie prend une place dans l'anneau, trois de la même couleur fusionnent.
// Sept places seulement. Les niveaux sont coloriés à partir d'une solution, donc toujours gagnables.
import { Sim, generate, mechanics, fit, STYLES, OTHER, rng, hash } from './gen.js';

export const CAP = 7;
const SAFE = ['two', 'gold', 'turns', 'gates', 'ice'];

export function solution(L, seed) { // un ordre de sortie valide, au hasard
  const s = new Sim(L), R = rng(seed), o = [];
  while (s.left) { const f = s.free(), i = f[(R() * f.length) | 0], r = s.test(i); if (r.kind === 'park') s.park(i, r.steps); else { s.remove(i, false); o.push(i); } }
  return o;
}
function colorize(L, K, open, seed) {
  const R = rng(hash(seed, 'couleurs')), order = solution(L, seed), col = new Array(L.arrows.length).fill(-1);
  // Les flèches à cristal ne prennent pas de place ; leur nombre rend le reste divisible par trois
  let g = 1 + (L.spec.tier > 0); while ((order.length - g) % 3) g++;
  const free = new Set(); while (free.size < g) free.add(order[(R() * order.length) | 0]);
  const cnt = new Map(); let trios = (order.length - g) / 3, size = 0;
  for (const i of order) {
    if (free.has(i)) continue;
    const act = [...cnt.keys()], can = trios > 0 && act.length < Math.min(K, open) && size + 1 <= CAP - 1;
    if (!act.length || (can && R() < .55)) { const l = []; for (let x = 0; x < K; x++) if (!cnt.has(x)) l.push(x); const c = l[(R() * l.length) | 0]; cnt.set(c, 1); trios--; size++; col[i] = c; }
    else {
      const two = act.filter(x => cnt.get(x) === 2), l = size >= CAP - 1 && two.length ? two : act, c = l[(R() * l.length) | 0], n = cnt.get(c) + 1;
      if (n === 3) { cnt.delete(c); size -= 2; } else { cnt.set(c, n); size++; } col[i] = c;
    }
  }
  return col;
}
// Meilleur coup selon l'anneau : complète un trio, sinon prépare le suivant
export function advise(s, col, tray, deep = true, R = Math.random) {
  const f = s.free(), t = {}, av = {}; for (const c of tray) t[c] = (t[c] || 0) + 1; for (const j of f) if (col[j] >= 0) av[col[j]] = (av[col[j]] || 0) + 1;
  const opens = {}; if (deep) for (let x = 0; x < s.n; x++) if (!s.st[x].gone) { const r = s.test(x); if (r.kind === 'blocked') opens[r.by] = (opens[r.by] || 0) + (t[col[x]] ? 3 : 1); }
  let b = -1e9, best = f[0];
  for (const j of f) { const c = col[j], k = t[c] || 0; let v = c < 0 ? 50 : k === 2 ? 40 : k === 1 ? 10 : 0; if (deep) { if (c >= 0 && (av[c] || 0) + k >= 3) v += 15; v += (opens[j] || 0) * 1.2; } v += R(); if (v > b) { b = v; best = j; } }
  return best;
}
export function add(tray, c) { // ajoute à côté de ses semblables ; renvoie vrai si un trio fusionne
  const k = tray.lastIndexOf(c); if (k < 0) tray.push(c); else tray.splice(k + 1, 0, c);
  const n = tray.filter(x => x === c).length; if (n < 3) return false; tray.splice(tray.indexOf(c), 3); return true;
}
function trial(L, col, deep, seed) {
  const s = new Sim(L), R = rng(seed), tray = [];
  while (s.left) { const i = advise(s, col, tray, deep, R), r = s.test(i); if (r.kind === 'park') { s.park(i, r.steps); continue; } s.remove(i, false); if (col[i] >= 0) add(tray, col[i]); if (tray.length >= CAP && s.left) return 0; }
  return 1;
}
export const orbTier = lv => lv < 4 ? 0 : lv % 10 === 0 ? 3 : lv % 5 === 0 ? 2 : 1;
export function orbit(lv) {
  const R = rng(hash('orbite', lv)), tier = orbTier(lv), n = Math.round(5 + Math.min(4, lv / 14) + [0, 0, .7, 1.2][tier] + (lv > 3 ? R() * .8 : 0));
  const spec = fit({ tier, n, shape: lv < 4 || R() < .5 ? 'cube' : OTHER[(R() * OTHER.length) | 0], cover: .97, ...STYLES[lv < 4 ? 1 : (R() * STYLES.length) | 0], deep: .8, tangle: .5 + tier * .15, picks: 3, wrap: true });
  mechanics(R, lv < 10 ? 0 : lv < 30 ? 1 : 2, n, m => SAFE.includes(m), spec);
  const L = generate(spec, hash('orbite', lv, 1)), K = lv < 4 ? 4 : lv < 12 || (tier < 2 && lv % 2) ? 5 : 6, open = Math.min(K, 3 + (lv > 3) + (lv > 15 || tier > 1));
  const want = [1, .7, .35, .15][tier]; let best = null, bs = 9; // L.way : graine de la solution qui a servi au coloriage
  for (let k = 0; k < 10; k++) { // garde le coloriage dont la difficulté colle au palier, et qu'un bon joueur gagne
    const way = hash('orbite', lv, k, 'c'), col = colorize(L, K, open, way); let easy = 0, ok = 0; for (let x = 0; x < 4; x++) easy += trial(L, col, false, x + 1) / 4; for (let x = 0; x < 2; x++) ok += trial(L, col, true, x + 9) / 2;
    const e = Math.abs(easy - want) + (1 - ok) * 2; if (e < bs) { bs = e; best = col; L.way = way; } if (bs < .13) break;
  }
  L.arrows.forEach((a, i) => { a.oc = best[i]; a.color = best[i] < 0 ? 6 : best[i]; a.gem = best[i] < 0; });
  L.K = K; return L;
}

// Six couleurs bien distinctes à partir d'un thème, plus une teinte neutre pour les flèches libres
const POOL = ['#e4572e', '#f2b134', '#2a9d8f', '#3d6fd6', '#8e5bc9', '#e0558f', '#7fb23c', '#5b3a29', '#ffffff', '#1d2b3a', '#4cc3e0'];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), gap = (a, b) => { const m = (a[0] + b[0]) / 2, d = a.map((v, i) => v - b[i]); return Math.sqrt((2 + m / 256) * d[0] * d[0] + 4 * d[1] * d[1] + (3 - m / 256) * d[2] * d[2]); };
export function palette(gl) {
  const wall = rgb(gl.glass), out = [], far = h => Math.min(...out.map(x => gap(rgb(x), rgb(h))), gap(wall, rgb(h)) * 1.15);
  for (const h of gl.arrows) if (gap(wall, rgb(h)) > 130 && out.every(x => gap(rgb(x), rgb(h)) > 165)) out.push(h);
  while (out.length < 6) { const l = POOL.filter(h => !out.includes(h)); out.push(l.reduce((a, b) => far(b) > far(a) ? b : a)); }
  return [...out, gl.shade];
}
