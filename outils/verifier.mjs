// Vérifie que les niveaux se terminent, quel que soit l'ordre joué.
// Usage : node outils/verifier.mjs [dernier niveau]
import { campaignLevel, generate, freeSpec, Sim, rng, hash, TIERS } from '../js/gen.js';

const last = +process.argv[2] || 300;
let bad = 0, worst = 0;
const sigs = new Map();

function check(L, name) {
  for (let run = 0; run < 6; run++) {
    const s = new Sim(L), R = rng(hash(name, run));
    while (s.left) {
      const f = s.free();
      if (!f.length) { console.log('BLOQUÉ', name, 'reste', s.left); bad++; return; }
      const i = f[(R() * f.length) | 0], r = s.test(i);
      if (r.kind === 'park') s.park(i, r.steps); else s.remove(i, false);
    }
  }
  // Chaque bombe doit pouvoir sortir à temps
  L.arrows.forEach((a, b) => {
    if (a.kind !== 'bomb') return;
    const s = new Sim(L), want = new Set([b]);
    for (let guard = 0; guard < 999 && !s.st[b].gone; guard++) {
      for (const j of [...want]) { const r = !s.st[j].gone && s.test(j); if (r && r.kind === 'blocked') { want.add(r.by); want.add(s.probe(j).by); } }
      const go = [...want].find(j => !s.st[j].gone && s.canGo(j));
      if (go === undefined) continue;
      const r = s.test(go);
      if (r.kind === 'park') s.park(go, r.steps); else s.remove(go);
      if (s.st[b].fuse <= 0 && !s.st[b].gone) { console.log('MÈCHE TROP COURTE', name); bad++; return; }
    }
    if (!s.st[b].gone) { console.log('BOMBE COINCÉE', name); bad++; }
  });
  const sig = hash(L.arrows.map(a => a.body.map(c => c.c).join()).join('/'));
  if (sigs.has(sig)) { console.log('DOUBLON', name, sigs.get(sig)); bad++; }
  sigs.set(sig, name);
}
const row = (n, L, ms) => console.log(String(n).padEnd(14), TIERS[L.spec.tier].padEnd(10), L.spec.shape.padEnd(8), 'n' + L.spec.n, String(L.arrows.length).padStart(4) + ' flèches', 'rempli ' + (L.fill * 100 | 0) + '%', 'libres ' + (L.open * 100 | 0) + '%', ms.toFixed(0) + 'ms');

for (let lv = 1; lv <= last; lv++) {
  const t = performance.now(), L = campaignLevel(lv), ms = performance.now() - t; worst = Math.max(worst, ms);
  check(L, 'niveau ' + lv);
  if (lv <= 12 || lv % 25 === 0 || lv % 50 === 1) row(lv, L, ms);
}
for (let t = 0; t < 5; t++) for (let k = 0; k < 12; k++) {
  const t0 = performance.now(), L = generate(freeSpec(t, k), hash('libre', t, k)), ms = performance.now() - t0; worst = Math.max(worst, ms);
  check(L, `libre ${t}-${k}`);
  if (k < 3) row(`libre ${t}-${k}`, L, ms);
}
console.log(bad ? bad + ' problème(s)' : 'Tout est bon', '- génération la plus lente', worst.toFixed(0) + 'ms');
process.exit(bad ? 1 : 0);
