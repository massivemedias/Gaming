// Identifiants de niveau : "c:12" campagne ("c:12:2" : deuxième table, "c:12:6" : Expert), "f:3:81273" partie libre, "j:2026-12-25" défi du jour, "o:7" Orbite
import { make, generate, freeSpec, mechanics, fit, tierOf, STYLES, OTHER, rng, hash } from './gen.js';
import TABLE from './niveaux.js';
import V1 from './niveaux-1.js';
import V2 from './niveaux-2.js';
import X1 from './niveaux-expert.js';
import X2 from './niveaux-expert-2.js';
import EXPERT from './niveaux-expert-3.js';
import { orbit } from './orbite.js';

export const dayTier = d => [4, 1, 2, 2, 3, 2, 3][new Date(d + 'T12:00').getDay()];
// Changer la table des niveaux : garder l'ancienne ici et monter VER. Une partie commencée se finit toujours sur son cube.
// EXP : la table du mode Expert. À partir de 4, ce sont des cubes Expert.
export const VER = 3, EXP = 6; const TABLES = { 1: V1, 2: V2, [VER]: TABLE, 4: X1, 5: X2, [EXP]: EXPERT };
export const lvTier = (lv, v = VER) => (TABLES[v] || TABLE)[lv - 1]?.tier ?? tierOf(lv);
function campaign(lv, v) {
  const e = (TABLES[v] || TABLE)[lv - 1];
  if (e?.maze) { const { sd, ...s } = e; return make(s, sd); }
  if (e) { const { st, sd, ...s } = e, l1 = { cover: .97, deep: .8, wrap: true }; return make({ ...s, ...STYLES[st], ...l1 }, sd); }
  // Après 200 : toujours neuf, au niveau de difficulté le plus haut
  const R = rng(hash('suite', lv)), tier = tierOf(lv), n = [12, 12, 13, 15, 16][tier];
  if (+v === EXP || +v === 5) { const s = { tier, n: 27 + (tier > 2), shape: ['cube', 'cube', 'cube', 'brique', 'tour'][(R() * 5) | 0], maze: 1, long: 9 + ((R() * 3) | 0), straight: .1, free: .04, mix: 6, ease: [.4, .4, .3, .2, 0][tier], picks: 3 }; if (+v === EXP) s.cross = .55; mechanics(R, Math.max(0, tier - 1), s.n, m => ['ice', 'locks', 'bombs', 'chain'].includes(m), s); return generate(s, hash('suite-t', lv)); }
  if (+v === 4) { const s = { tier, n: 21 + (tier > 1) + (tier > 3), shape: ['cube', 'tour', 'brique', 'equerre', 'marche'][(R() * 5) | 0], cover: .97, ...STYLES[R() < .6 ? 0 : 5], deep: .8, tangle: 1, wrap: true, knot: 1, picks: 2 }; mechanics(R, 4 + (tier > 2), s.n, () => true, s); return generate(s, hash('suite-x', lv)); }
  const s = fit({ tier, n, shape: R() < .4 ? 'cube' : OTHER[(R() * OTHER.length) | 0], cover: .97, ...STYLES[(R() * STYLES.length) | 0], deep: .8, tangle: 1.2, wrap: true, picks: 3 });
  mechanics(R, 3 + (tier > 2), n, () => true, s); return generate(s, hash('suite', lv, 1));
}
export function build(id) {
  const [k, a, b] = id.split(':');
  if (k === 'c') return campaign(+a, b);
  if (k === 'o') return orbit(+a);
  if (k === 'f') return generate(freeSpec(+a, b), hash('libre', a, b));
  return generate(freeSpec(dayTier(a), 'jour' + a), hash('jour', a));
}

let w = null; const waiting = new Map(), cache = new Map(), jobs = new Map();
if (typeof Worker !== 'undefined' && typeof document !== 'undefined') try {
  w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.onmessage = e => { waiting.get(e.data.id)?.(e.data.level); waiting.delete(e.data.id); };
  w.onerror = () => { w = null; for (const [id, f] of waiting) f(build(id)); waiting.clear(); };
} catch { w = null; }

export function load(id) {
  if (cache.has(id)) return Promise.resolve(cache.get(id));
  if (jobs.has(id)) return jobs.get(id);
  const p = w ? new Promise(r => { waiting.set(id, r); w.postMessage({ id }); }) : Promise.resolve().then(() => build(id));
  jobs.set(id, p); p.then(L => { cache.set(id, L); jobs.delete(id); if (cache.size > 3) cache.delete(cache.keys().next().value); });
  return p;
}
