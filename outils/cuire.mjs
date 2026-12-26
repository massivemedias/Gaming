// Choisit les 200 niveaux de la campagne : pour chacun, essaie des centaines de cubes et garde
// celui dont la difficulté mesurée colle à la courbe. Écrit js/niveaux.js.
import { writeFileSync } from 'fs';
import { make, measure, mechanics, fit, tierOf, STYLES, OTHER, UNLOCK, rng, hash } from '../js/gen.js';

const MULT = [1, 1, 1.35, 1.7, 2.05], TRIES = +process.argv[2] || 260;
export const target = lv => (42 + 380 * Math.pow(lv / 200, 1.05)) * MULT[tierOf(lv)];
const lines = [], recent = [];
for (let lv = 1; lv <= 200; lv++) {
  const tier = tierOf(lv), want = target(lv), R = rng(hash('cuisson', lv)), intro = Object.keys(UNLOCK).find(k => UNLOCK[k] === lv && lv > 1);
  const shapes = lv < UNLOCK.shape ? ['cube'] : lv === UNLOCK.shape ? ['equerre'] : ['cube', 'cube', 'cube', ...OTHER].filter(s => s === 'cube' ? recent.at(-1) !== 'cube' || R() < .4 : !recent.slice(-3).includes(s));
  const known = m => lv > UNLOCK[m], kinds = Object.keys(UNLOCK).filter(k => !['wrap', 'shape'].includes(k) && known(k)).length;
  const count = intro ? 0 : Math.min(kinds, tier === 0 ? 0 : 1 + (lv > 40) + (lv > 90) + (lv > 150) + (tier >= 3));
  const ms = lv; let best = null;
  for (let k = 0; k < TRIES; k++) {
    const shape = shapes[(R() * shapes.length) | 0], st = lv === 1 ? 1 : (R() * STYLES.length) | 0;
    // Taille estimée d'après la cible, avec un peu de jeu
    const guess = Math.sqrt(want / (shape === 'cube' ? 2.9 : 2.3)) * [1, 1.12, 1.35, 1.2, 1.4, 1][st], n = Math.max(5, Math.min(16, Math.round(guess + (R() - .5) * 2.5)));
    const spec = fit({ tier, n, shape, cover: .97, ...STYLES[st], deep: .8, tangle: +(.45 + tier * .15 + lv / 300 + R() * .3).toFixed(2), wrap: true });
    if (intro && intro !== 'shape') mechanics(rng(ms), 1, n * 1.3, m => m === intro, spec); else mechanics(rng(hash(ms, k % 7)), count, n, known, spec);
    if (intro) spec.intro = intro;
    const sd = hash('n', lv, k), L = make(spec, sd), m = measure(L); if (!m.ok || L.fill < .9) continue;
    if (intro && !['shape', 'gold'].includes(intro) && !L.arrows.some(a => a.two || a.kind) && !L.gad.size) continue;
    // Une mécanique annoncée doit vraiment servir
    if (intro === 'turns' || intro === 'gates' || intro === 'pads') { const T = { turns: 'turn', gates: 'gate', pads: 'pad' }[intro]; if (L.arrows.filter(a => a.ray.some(s => L.gad.get(s.c)?.type === T)).length < 2) continue; }
    const err = Math.abs(m.bits - want) / want + (1 - L.fill) * .4; if (!best || err < best.err) best = { err, spec, sd, bits: m.bits, open: m.open, count: L.arrows.length, fill: L.fill, st };
  }
  recent.push(best.spec.shape);
  const { len, straight, cover, deep, wrap, ...keep } = best.spec; lines.push(JSON.stringify({ ...keep, st: best.st, sd: best.sd }));
  if (lv <= 10 || lv % 10 === 0 || intro) console.log(String(lv).padStart(3), 'T' + tier, best.spec.shape.padEnd(8), 'n' + best.spec.n, String(best.count).padStart(3), 'fl  bits', best.bits | 0, '/', want | 0, 'libres', (best.open * 100 | 0) + '%', Object.keys(keep).filter(k => !['tier', 'n', 'shape', 'tangle', 'intro'].includes(k)).map(k => k + keep[k]).join(' '), intro ? '<- ' + intro : '');
}
writeFileSync(new URL('../js/niveaux.js', import.meta.url), '// Généré par outils/cuire.mjs, ne pas modifier à la main\nexport default [\n' + lines.join(',\n') + '\n];\n');
