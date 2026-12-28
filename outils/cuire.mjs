// Choisit les 200 niveaux de la campagne : pour chacun, essaie des centaines de cubes et garde
// celui dont la difficulté mesurée colle à la courbe. Écrit js/niveaux.js. Un processus par cœur.
// Usage : node outils/cuire.mjs [essais par niveau]          campagne normale, js/niveaux.js
//         node outils/cuire.mjs [essais par niveau] expert   mode Expert, js/niveaux-expert-3.js
import { writeFileSync, readFileSync } from 'fs';
import { spawn } from 'child_process';
import { cpus, tmpdir } from 'os';
import { fileURLToPath } from 'url';
import { SHAPES, Sim, makeGrid, make, measure, sure, mechanics, fit, tierOf, palier, STEP, STYLES, OTHER, UNLOCK, rng, hash } from '../js/gen.js';

const MULT = [1, 1, 1.35, 1.7, 2.05], TRIES = +process.argv[2] || 260, EXPERT = process.argv[3] === 'expert', only = process.argv[4], part = p => `${tmpdir()}/palier-${EXPERT ? 'x' : ''}${p}.json`;
// Le niveau 1 est déjà moyen à difficile. Dans un palier la pente est douce ; en changeant de palier on saute les deux tiers de l'écart d'un coup
const line = lv => 130 + 292 * Math.pow(lv / 200, 1.05);
export const base = lv => { const p = palier(lv), a = line(p ? p * STEP + 14 : 1), b = line((p + 1) * STEP); return a + (b - a) * ((lv - 1) % STEP) / (STEP - 1); };
export const target = lv => base(lv) * MULT[tierOf(lv)];
// Expert : toujours plus de 350 flèches, environ 500 au milieu (comme « Cube Away » vers le niveau 110), 650 à la fin
const PLUS = [1, 1, 1.06, 1.12, 1.2], count = lv => { const p = palier(lv); return (400 + 15.5 * p + 7 * ((lv - 1) % STEP) / (STEP - 1)) * PLUS[tierOf(lv)]; };
const AREA = Object.fromEntries(Object.keys(SHAPES).map(k => [k, makeGrid(SHAPES[k](20)).N / 400])); // cases pour n = 1
const OPEN = [.09, .09, .075, .062, .05]; // part de flèches libres pendant la partie ; l'original tourne autour de 12 %
// Comme measure() (gen.js), en ne relançant que les flèches dont l'obstacle vient de partir : bien plus rapide sur les gros cubes
function quick(L) {
  const s = new Sim(L), wait = Array.from({ length: s.n }, () => []), free = new Uint8Array(s.n), other = []; let nf = 0, sum = 0, bits = 0, k = 0;
  const look = i => { const r = s.test(i); if (r.kind === 'blocked') wait[r.by].push(i); else if (r.kind === 'ice' || r.kind === 'locked') other.push(i); else { free[i] = 1; nf++; } };
  for (let i = 0; i < s.n; i++) look(i);
  while (s.left) {
    if (!nf) return { ok: false, open: 1, bits: 0 };
    sum += nf / s.left; bits += Math.log2(s.left / nf); let t = (++k * 7) % nf, i = 0; while (!free[i] || t--) i++;
    free[i] = 0; nf--; s.remove(i, false); wait[i].splice(0).forEach(look); other.splice(0).forEach(look);
  }
  return { ok: true, open: sum / k, bits };
}
function expert(lv, recent) {
  const tier = tierOf(lv), want = count(lv), R = rng(hash('tresse', lv)), p = palier(lv), open = OPEN[tier] - p * .0015; let best = null;
  const known = m => ['ice', 'locks', 'bombs', 'chain'].includes(m) && lv >= UNLOCK[m], nk = Math.max(0, tier - 1); // les niveaux ordinaires restent purs, comme l'original
  const all = []; for (const shape of Object.keys(SHAPES)) for (const long of [9, 10, 11, 12]) { const n = Math.round(Math.sqrt(want * long * .74 / AREA[shape])); if (n <= 29 && (shape === 'cube' || !recent.slice(-3).includes(shape))) for (let k = 0; k < (shape === 'cube' ? 5 : 1); k++) all.push([shape, long, n]); }
  for (let k = 0; k < TRIES; k++) {
    const [shape, long, n0] = all[(R() * all.length) | 0], n = Math.min(29, n0 + ((R() * 3) | 0) - 1);
    const spec = fit({ tier, n, shape, maze: 1, long, straight: +(R() * .5 - .2).toFixed(2), free: +(R() * .1).toFixed(3), mix: 6, ease: +(R() * .5).toFixed(2), cross: +(.45 + R() * .25).toFixed(2) }); mechanics(rng(hash('t', lv, k % 5)), nk, n, known, spec);
    const sd = hash('nt', lv, k), L = make(spec, sd), m = quick(L), a = L.arrows.length; const below = L.arrows.filter(x => x.body.some(s => s.u !== undefined)).length / a; // part des flèches qui passent dessous
    if (!m.ok || L.fill < .95 || a < 365 || below < .18 || !sure(L)) continue;
    const err = Math.abs(a - want) / want * 1.5 + Math.abs(m.open - open) * 14 - below * 4; if (!best || err < best.err) best = { err, spec, sd, bits: m.bits, open: m.open, count: a, fill: L.fill, below };
  }
  return { best, want, tier };
}
if (only === undefined) {
  const file = fileURLToPath(import.meta.url), todo = Array.from({ length: 200 / STEP }, (_, i) => 200 / STEP - 1 - i); // les plus longs d'abord
  const next = async () => { while (todo.length) { const p = todo.shift(); await new Promise((r, ko) => spawn(process.execPath, [file, TRIES, EXPERT ? 'expert' : 'normal', p], { stdio: 'inherit' }).on('exit', c => c ? ko(new Error('palier ' + p)) : r())); } };
  await Promise.all(cpus().map(next)); const all = Array.from({ length: 200 / STEP }, (_, p) => JSON.parse(readFileSync(part(p)))).flat();
  writeFileSync(new URL(EXPERT ? '../js/niveaux-expert-3.js' : '../js/niveaux.js', import.meta.url), '// Généré par outils/cuire.mjs, ne pas modifier à la main\nexport default [\n' + all.join(',\n') + '\n];\n');
} else {
  const lines = [], recent = [];
  for (let lv = only * STEP + 1; lv <= (+only + 1) * STEP; lv++) {
    if (EXPERT) {
      const { best: b, want, tier } = expert(lv, recent); recent.push(b.spec.shape); lines.push(JSON.stringify({ ...b.spec, sd: b.sd }));
      console.log(String(lv).padStart(3), 'T' + tier, b.spec.shape.padEnd(8), 'n' + b.spec.n, b.count, '/', want | 0, 'fl  bits', b.bits | 0, 'libres', (b.open * 100).toFixed(1) + '%', 'plein', b.fill.toFixed(2), 'dessous', (b.below * 100 | 0) + '%'); continue;
    }
    const tier = tierOf(lv), want = target(lv), R = rng(hash('cuisson', lv)), intro = Object.keys(UNLOCK).find(k => UNLOCK[k] === lv && lv > 1);
    const shapes = lv < UNLOCK.shape ? ['cube'] : lv === UNLOCK.shape ? ['equerre'] : ['cube', 'cube', 'cube', ...OTHER].filter(s => s === 'cube' ? recent.at(-1) !== 'cube' || R() < .4 : !recent.slice(-3).includes(s));
    const known = m => lv > UNLOCK[m], kinds = Object.keys(UNLOCK).filter(k => !['wrap', 'shape'].includes(k) && known(k)).length;
    const p = palier(lv), count = intro ? 0 : Math.min(kinds, 1 + (p > 0) + (p > 2) + (p > 4) + (p > 6) + (tier >= 3));
    const ms = lv; let best = null;
    for (let k = 0; k < TRIES; k++) {
      const shape = shapes[(R() * shapes.length) | 0], st = lv === 1 ? 1 : (R() * STYLES.length) | 0;
      // Taille estimée d'après la cible, avec un peu de jeu
      const guess = Math.sqrt(want / (shape === 'cube' ? 2.9 : 2.3)) * [1, 1.12, 1.35, 1.2, 1.4, 1][st], n = Math.max(5, Math.min(16, Math.round(guess + (R() - .5) * 2.5)));
      const spec = fit({ tier, n, shape, cover: .97, ...STYLES[st], deep: .8, tangle: +(.45 + tier * .15 + (p * STEP + 12) / 300 + R() * .3).toFixed(2), wrap: true });
      if (intro && intro !== 'shape') mechanics(rng(ms), 1, n * 1.3, m => m === intro, spec); else mechanics(rng(hash(ms, k % 7)), count, n, known, spec);
      if (intro) spec.intro = intro;
      const sd = hash('n', lv, k), L = make(spec, sd), m = measure(L); if (!m.ok || L.fill < .9 || !sure(L)) continue;
      if (intro && !['shape', 'gold'].includes(intro) && !L.arrows.some(a => a.two || a.kind) && !L.gad.size) continue;
      // Une mécanique annoncée doit vraiment servir
      if (intro === 'turns' || intro === 'gates' || intro === 'pads') { const T = { turns: 'turn', gates: 'gate', pads: 'pad' }[intro]; if (L.arrows.filter(a => a.ray.some(s => L.gad.get(s.c)?.type === T)).length < 2) continue; }
      const err = Math.abs(m.bits - want) / want + (1 - L.fill) * .4; if (!best || err < best.err) best = { err, spec, sd, bits: m.bits, open: m.open, count: L.arrows.length, fill: L.fill, st };
    }
    recent.push(best.spec.shape);
    const { len, straight, cover, deep, wrap, ...keep } = best.spec; lines.push(JSON.stringify({ ...keep, st: best.st, sd: best.sd }));
    console.log(String(lv).padStart(3), 'T' + tier, best.spec.shape.padEnd(8), 'n' + best.spec.n, String(best.count).padStart(3), 'fl  bits', best.bits | 0, '/', want | 0, 'libres', (best.open * 100 | 0) + '%', Object.keys(keep).filter(k => !['tier', 'n', 'shape', 'tangle', 'intro'].includes(k)).map(k => k + keep[k]).join(' '), intro ? '<- ' + intro : '');
  }
  writeFileSync(part(only), JSON.stringify(lines));
}
