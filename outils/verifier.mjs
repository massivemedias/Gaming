// Vérifie que les niveaux se terminent, quel que soit l'ordre joué.
// Usage : node outils/verifier.mjs [dernier niveau]
import { Sim, measure, rng, hash, TIERS } from '../js/gen.js';
import { build } from '../js/levels.js';

const last = +process.argv[2] || 200;
let bad = 0, worst = 0;
const sigs = new Map();

function check(L, name) {
  for (let run = 0; run < 4; run++) {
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
const MECH = ['two', 'gold', 'ice', 'turns', 'pads', 'locks', 'bombs', 'chain', 'gates'];
const row = (n, L, ms) => console.log(String(n).padEnd(12), TIERS[L.spec.tier].padEnd(10), L.spec.shape.padEnd(8), 'n' + String(L.spec.n).padEnd(3), String(L.arrows.length).padStart(4) + ' flèches', 'effort ' + String(Math.round(measure(L).bits)).padStart(4), ms.toFixed(0).padStart(4) + 'ms', MECH.filter(m => L.spec[m]).join(' '));
for (let lv = 1; lv <= last; lv++) {
  const t = performance.now(), L = build('c:' + lv), ms = performance.now() - t; worst = Math.max(worst, ms); check(L, 'niveau ' + lv);
  // Le même identifiant doit toujours redonner le même cube (la partie est reprise sur un autre appareil)
  const sig = X => JSON.stringify(X.arrows.map(a => [a.body, a.ray, a.kind, a.need, a.fuse, a.opens, a.gem, a.color]));
  if (lv % 20 === 0 && sig(build('c:' + lv)) !== sig(L)) { console.log('INSTABLE', lv); bad++; }
  if (lv <= 5 || lv % 20 === 0 || lv % 20 === 1) row(lv, L, ms);
}
for (let t = 0; t < 5; t++) for (let k = 0; k < 5; k++) {
  const t0 = performance.now(), L = build(`f:${t}:${k}`), ms = performance.now() - t0; worst = Math.max(worst, ms); check(L, `libre ${t}-${k}`); if (!k) row(`libre ${t}-${k}`, L, ms);
}
for (let k = 1; k <= 7; k++) check(build('j:2027-01-0' + k), 'jour ' + k);
console.log(bad ? bad + ' problème(s)' : 'Tout est bon', '- génération la plus lente', worst.toFixed(0) + 'ms');
process.exit(bad ? 1 : 0);
