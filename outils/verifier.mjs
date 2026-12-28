// Vérifie qu'aucun niveau ne peut se bloquer, quel que soit l'ordre joué : une preuve (sure), puis des parties
// jouées au hasard, en s'arrêtant exprès sur les cases d'arrêt, avec des coups de gomme.
// Usage : node outils/verifier.mjs [dernier niveau] [parties par niveau]
import { Sim, measure, sure, rng, hash, TIERS } from '../js/gen.js';
import { build } from '../js/levels.js';
import { solution, add, CAP } from '../js/orbite.js';

const last = +process.argv[2] || 200, runs = +process.argv[3] || 4;
let bad = 0, worst = 0, played = 0;
const sigs = new Map();

function check(L, name) {
  if (!sure(L)) { console.log('PREUVE EN ÉCHEC', name); bad++; }
  for (let run = 0; run < runs; run++) {
    const s = new Sim(L), R = rng(hash(name, run)), style = run % 4; // 0 hasard, 1 arrêts d'abord, 2 dernières flèches d'abord, 3 hasard et gomme
    while (s.left) {
      let f = s.free(); played++;
      if (!f.length) { console.log('BLOQUÉ', name, 'reste', s.left); bad++; return; }
      if (style === 3 && R() < .05) { const l = s.st.map((x, i) => i).filter(i => !s.st[i].gone); s.remove(l[(R() * l.length) | 0], false); continue; }
      if (style === 1) { const p = f.filter(i => s.test(i).kind === 'park'); if (p.length) f = p; }
      const i = style === 2 ? f[f.length - 1] : f[(R() * f.length) | 0], r = s.test(i);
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
  if (sigs.has(sig) && !name.startsWith('ancien')) { console.log('DOUBLON', name, sigs.get(sig)); bad++; }
  sigs.set(sig, name);
}
const MECH = ['two', 'gold', 'ice', 'turns', 'pads', 'locks', 'bombs', 'chain', 'gates', 'cross'];
const row = (n, L, ms) => console.log(String(n).padEnd(12), TIERS[L.spec.tier].padEnd(10), L.spec.shape.padEnd(8), 'n' + String(L.spec.n).padEnd(3), String(L.arrows.length).padStart(4) + ' flèches', 'effort ' + String(Math.round(measure(L).bits)).padStart(4), ms.toFixed(0).padStart(4) + 'ms', MECH.filter(m => L.spec[m]).join(' '));
for (let lv = 1; lv <= last; lv++) {
  const t = performance.now(), L = build('c:' + lv), ms = performance.now() - t; worst = Math.max(worst, ms); check(L, 'niveau ' + lv);
  // Le même identifiant doit toujours redonner le même cube (la partie est reprise sur un autre appareil)
  const sig = X => JSON.stringify(X.arrows.map(a => [a.body, a.ray, a.kind, a.need, a.fuse, a.opens, a.gem, a.color]));
  if (lv % 20 === 0 && sig(build('c:' + lv)) !== sig(L)) { console.log('INSTABLE', lv); bad++; }
  if (lv <= 5 || lv % 20 === 0 || lv % 20 === 1) row(lv, L, ms);
}
for (let lv = 1; lv <= 200; lv++) for (const v of [1, 2]) check(build(`c:${lv}:${v}`), `ancien ${v} ${lv}`); // tables précédentes
let few = 1e9, fin = 0; for (let lv = 1; lv <= 200; lv++) { const L = build('c:' + lv + ':6'); check(L, 'expert ' + lv); if (lv % 7 === 0) { check(build('c:' + lv + ':5'), 'ancien expert ' + lv); check(build('c:' + lv + ':4'), 'premier expert ' + lv); } few = Math.min(few, L.arrows.length); if (lv % 20 === 0) fin = L.arrows.length; }
console.log('expert : au moins', few, 'flèches, niveau 200 :', fin); if (few <= 360) bad++;
for (let lv = 201; lv <= 212; lv++) { check(build('c:' + lv + ':6'), 'suite expert ' + lv); check(build('c:' + lv + ':5'), 'ancienne suite ' + lv); }
for (let lv = 201; lv <= 230; lv++) check(build('c:' + lv), 'suite ' + lv);
for (let lv = 1; lv <= 120; lv++) { // Orbite : rejoue la solution qui a servi à colorier, l'anneau ne doit jamais déborder
  const L = build('o:' + lv), tray = []; check(L, 'orbite ' + lv); let max = 0;
  for (const i of solution(L, L.way)) if (L.arrows[i].oc >= 0) { add(tray, L.arrows[i].oc); max = Math.max(max, tray.length); }
  if (max >= CAP || tray.length) { console.log('ORBITE SANS SOLUTION', lv, max, tray.length); bad++; }
}
for (let t = 0; t < 5; t++) for (let k = 0; k < 12; k++) {
  const t0 = performance.now(), L = build(`f:${t}:${k}`), ms = performance.now() - t0; worst = Math.max(worst, ms); check(L, `libre ${t}-${k}`); if (!k) row(`libre ${t}-${k}`, L, ms);
}
for (let k = 0; k < 120; k++) { const d = new Date(Date.UTC(2026, 11, 26 + k)).toISOString().slice(0, 10); check(build('j:' + d), 'jour ' + d); }
console.log(bad ? bad + ' problème(s)' : 'Tout est bon', played, 'coups joués', '- génération la plus lente', worst.toFixed(0) + 'ms');
process.exit(bad ? 1 : 0);
