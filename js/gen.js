// Génération des niveaux. Tout est déterministe : même graine, même niveau.
// Aucun accès au DOM ici, pour pouvoir vérifier les niveaux avec Node (outils/verifier.mjs).

export const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const opp = d => d ^ 1;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}

/* ---------- Formes : unions de boîtes [x0,y0,z0,x1,y1,z1] ---------- */
const t3 = n => Math.max(1, Math.round(n / 3));
export const SHAPES = {
  cube: n => [[0, 0, 0, n, n, n]],
  brique: n => [[0, 0, 0, n + 1, n, Math.max(2, n - 2)]],
  tour: n => [[0, 0, 0, n - 1, n + 2, n - 1]],
  dalle: n => [[0, 0, 0, n + 1, Math.max(2, t3(n)), n + 1]],
  equerre: n => { const k = Math.ceil(n / 2); return [[0, 0, 0, n, k, n], [0, k, 0, k, n, n]]; },
  marche: n => {
    const k = t3(n), m = n - 2 * k;
    return [[0, 0, 0, n, k, n], [0, k, 0, n - k, k + m, n], [0, k + m, 0, n - k - m, n, n]];
  },
  croix: n => { const k = t3(n); return [[k, 0, k, n - k, n, n - k], [0, k, k, n, n - k, n - k], [k, k, 0, n - k, n - k, n]]; },
  te: n => { const k = t3(n); return [[0, n - k, 0, n, n, n - k], [k, 0, 0, n - k, n - k, n - k]]; },
  socle: n => { const k = t3(n); return [[0, 0, 0, n, k + 1, n], [k, k + 1, k, n - k, n, n - k]]; },
  jumeaux: n => { const k = Math.ceil(n * 0.6); return [[0, 0, n - k, k, k, n], [n - k, n - k, 0, n, n, k]]; },
  arche: n => { const k = t3(n); return [[0, 0, 0, k, n, n - k], [n - k, 0, 0, n, n, n - k], [k, n - k, 0, n - k, n, n - k]]; },
};

export function makeGrid(boxes) {
  let X = 0, Y = 0, Z = 0;
  for (const b of boxes) { X = Math.max(X, b[3]); Y = Math.max(Y, b[4]); Z = Math.max(Z, b[5]); }
  const vox = new Uint8Array(X * Y * Z);
  const at = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < X && y < Y && z < Z && vox[x + X * (y + Y * z)] === 1;
  for (const [a, b, c, d, e, f] of boxes)
    for (let z = c; z < f; z++) for (let y = b; y < e; y++) for (let x = a; x < d; x++) vox[x + X * (y + Y * z)] = 1;
  const cells = [], id = new Map(), key = (x, y, z, d) => (x + X * (y + Y * z)) * 6 + d;
  for (let z = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
    if (!at(x, y, z)) continue;
    for (let d = 0; d < 6; d++) {
      const D = DIRS[d];
      if (at(x + D[0], y + D[1], z + D[2])) continue;
      id.set(key(x, y, z, d), cells.length);
      cells.push({ x, y, z, d, px: x + .5 + D[0] * .5, py: y + .5 + D[1] * .5, pz: z + .5 + D[2] * .5 });
    }
  }
  // Voisinage : type 0 à plat, 1 arête saillante, 2 arête rentrante
  const N = cells.length, nx = new Int32Array(N * 6).fill(-1), nd = new Int8Array(N * 6), nt = new Int8Array(N * 6);
  for (let i = 0; i < N; i++) {
    const c = cells[i], n = DIRS[c.d];
    for (let t = 0; t < 6; t++) {
      if (t >> 1 === c.d >> 1) continue;
      const T = DIRS[t], k = i * 6 + t;
      const ax = c.x + T[0], ay = c.y + T[1], az = c.z + T[2];
      if (at(ax + n[0], ay + n[1], az + n[2])) {
        nx[k] = id.get(key(ax + n[0], ay + n[1], az + n[2], opp(t))); nd[k] = c.d; nt[k] = 2;
      } else if (at(ax, ay, az)) { nx[k] = id.get(key(ax, ay, az, c.d)); nd[k] = t; nt[k] = 0; }
      else { nx[k] = id.get(key(c.x, c.y, c.z, t)); nd[k] = opp(c.d); nt[k] = 1; }
    }
  }
  return { X, Y, Z, cells, N, nx, nd, nt, gold: new Uint8Array(N * 6) };
}

// Regroupe les arêtes saillantes par lignes complètes, pour les arêtes dorées
function edgeLines(g) {
  const seen = new Set(), lines = [];
  for (let i = 0; i < g.N; i++) for (let t = 0; t < 6; t++) {
    const k = i * 6 + t;
    if (g.nx[k] < 0 || g.nt[k] !== 1 || seen.has(k)) continue;
    const line = [], stack = [k];
    while (stack.length) {
      const q = stack.pop();
      if (seen.has(q)) continue;
      const c = (q / 6) | 0, d = q % 6;
      const mirror = g.nx[q] * 6 + opp(g.nd[q]);
      seen.add(q); seen.add(mirror); line.push(q, mirror);
      for (let s = 0; s < 6; s++) {
        if (s >> 1 === d >> 1 || s >> 1 === g.cells[c].d >> 1) continue;
        const w = c * 6 + s;
        if (g.nt[w] === 0 && g.nt[g.nx[w] * 6 + d] === 1) stack.push(g.nx[w] * 6 + d);
      }
    }
    lines.push(line);
  }
  return lines;
}

/* Trajectoire à partir de la case c dans la direction d, jusqu'à la sortie.
   Renvoie null si la trajectoire boucle. */
function castRay(g, gad, c, d) {
  const out = [], seen = new Set([c]);
  let pads = 0;
  for (let k = 0; k < 90; k++) {
    const q = c * 6 + d;
    if (g.nt[q] === 1 && !g.gold[q]) return { cells: out, exit: d, pads };
    const nc = g.nx[q], i = g.nd[q];
    if (seen.has(nc)) return null;
    seen.add(nc);
    let o = i; const G = gad.get(nc);
    if (G) { if (G.type === 'turn') { if (G.dir === opp(i)) return null; o = G.dir; } else pads++; }
    out.push({ c: nc, i, o });
    c = nc; d = o;
  }
  return null;
}

/* ---------- Construction à rebours ----------
   On pose d'abord les flèches qui sortiront en dernier. Chaque nouvelle flèche doit avoir une
   trajectoire libre de toutes les précédentes : l'ordre inverse de pose est donc une solution, et
   comme retirer une flèche ne bloque jamais les autres, on ne peut pas se retrouver coincé. */
function build(spec, seed) {
  const R = rng(seed), g = makeGrid(SHAPES[spec.shape](spec.n)), gad = new Map();
  if (spec.gold) {
    const L = edgeLines(g);
    for (let k = 0; k < spec.gold && L.length; k++) for (const q of L.splice((R() * L.length) | 0, 1)[0]) g.gold[q] = 1;
  }
  const flat = c => { for (let t = 0; t < 6; t++) if (g.nx[c * 6 + t] >= 0 && g.nt[c * 6 + t] !== 0) return false; return true; };
  const putGad = (type, count) => {
    for (let tries = 0; count > 0 && tries < 300; tries++) {
      const c = (R() * g.N) | 0;
      if (gad.has(c) || !flat(c)) continue;
      let near = false;
      for (let t = 0; t < 6; t++) if (g.nx[c * 6 + t] >= 0 && gad.has(g.nx[c * 6 + t])) near = true;
      if (near) continue;
      let dir = (R() * 6) | 0; while (dir >> 1 === g.cells[c].d >> 1) dir = (R() * 6) | 0;
      gad.set(c, { type, dir, c }); count--;
    }
  };
  putGad('turn', spec.turns || 0); putGad('pad', spec.pads || 0);

  const occ = new Int32Array(g.N).fill(-1), park = new Uint8Array(g.N), arrows = [];
  const free = c => occ[c] < 0 && !gad.has(c);
  let empty = g.N - gad.size; const goal = empty * (1 - spec.cover);

  // Profondeur : distance à la sortie la plus proche. On remplit du centre vers les bords.
  const depth = new Float32Array(g.N);
  for (let c = 0; c < g.N; c++) {
    let m = 99;
    for (let t = 0; t < 6; t++) { if (g.nx[c * 6 + t] < 0) continue; const r = castRay(g, gad, c, t); if (r) m = Math.min(m, r.cells.length); }
    depth[c] = m;
  }
  const degree = c => { let k = 0; for (let t = 0; t < 6; t++) { const q = c * 6 + t; if (g.nx[q] >= 0 && free(g.nx[q])) k++; } return k; };

  const tryHead = (c, h) => {
    const q = c * 6 + opp(h);
    if (!free(c) || !free(g.nx[q])) return null;
    if (g.nt[q] !== 0 && !spec.wrap) return null;
    const ray = castRay(g, gad, c, h);
    if (!ray) return null;
    for (const s of ray.cells) if (occ[s.c] >= 0 || park[s.c] || s.c === g.nx[q]) return null;
    return ray;
  };
  const place = (c, h, ray) => {
    const len = Math.max(2, Math.round(spec.len[0] + Math.pow(R(), 1.3) * (spec.len[1] - spec.len[0])));
    const inRay = new Set(ray.cells.map(s => s.c)), used = new Set([c]);
    const back = [{ c, i: h, o: h }];
    let cur = c, d = opp(h);
    for (let L = 1; L < len; L++) {
      const q = cur * 6 + d, nc = g.nx[q], a = g.nd[q];
      back[back.length - 1].i = opp(d);
      back.push({ c: nc, i: opp(a), o: opp(a) }); used.add(nc);
      cur = nc; d = a;
      if (L === len - 1) break;
      let best = -1, bs = -1e9;
      for (let t = 0; t < 6; t++) {
        const w = cur * 6 + t;
        if (g.nx[w] < 0 || t === opp(a)) continue;
        const x = g.nx[w];
        if (!free(x) || used.has(x) || inRay.has(x) || (g.nt[w] !== 0 && !spec.wrap)) continue;
        const s = (t === a ? spec.straight : 0) - degree(x) * .55 + R() * 1.6 - (g.nt[w] ? .7 : 0);
        if (s > bs) { bs = s; best = t; }
      }
      if (best < 0) break;
      d = best;
    }
    const body = back.reverse(), i = arrows.length;
    for (const s of body) { occ[s.c] = i; empty--; }
    if (ray.pads) { // les cases traversées jusqu'au dernier arrêt restent réservées
      let last = -1; ray.cells.forEach((s, k) => { if (gad.get(s.c)?.type === 'pad') last = k; });
      for (let k = 0; k <= last; k++) park[ray.cells[k].c] = 1;
    }
    arrows.push({ body, ray: ray.cells, exit: ray.exit, pads: ray.pads });
  };

  const all = []; for (let c = 0; c < g.N; c++) all.push(c);
  while (empty > goal) {
    let best = null, bs = -1e9;
    for (let k = 0; k < 26; k++) {
      const c = (R() * g.N) | 0; if (!free(c)) continue;
      for (let h = 0; h < 6; h++) {
        if (g.nx[c * 6 + h] < 0) continue;
        const ray = tryHead(c, h); if (!ray) continue;
        const s = depth[c] * spec.deep + Math.min(ray.cells.length, spec.n * 1.5) * spec.tangle - degree(c) * .3 + R() * 1.5;
        if (s > bs) { bs = s; best = [c, h, ray]; }
      }
    }
    if (!best) { // balayage complet pour boucher les derniers trous
      const s0 = (R() * all.length) | 0;
      outer: for (let k = 0; k < all.length; k++) {
        const c = all[(k + s0) % all.length]; if (!free(c)) continue;
        for (let h = 0; h < 6; h++) if (g.nx[c * 6 + h] >= 0) { const ray = tryHead(c, h); if (ray) { best = [c, h, ray]; break outer; } }
      }
      if (!best) break;
    }
    place(...best);
  }

  // Allonge les queues dans les trous restants, sans gêner une flèche posée après
  if (spec.cover > .8) {
    const lastRay = new Int32Array(g.N).fill(-1);
    arrows.forEach((a, i) => { for (const s of a.ray) lastRay[s.c] = Math.max(lastRay[s.c], i); });
    for (let pass = 0; pass < 3; pass++) arrows.forEach((a, i) => {
      if (a.body.length > spec.len[1] + 2) return;
      const T = a.body[0];
      for (let t = 0; t < 6; t++) {
        const q = T.c * 6 + t; if (g.nx[q] < 0 || t === T.o) continue;
        const x = g.nx[q];
        if (!free(x) || lastRay[x] >= i || (g.nt[q] !== 0 && !spec.wrap)) continue;
        T.i = opp(t); const o = opp(g.nd[q]);
        a.body.unshift({ c: x, i: o, o }); occ[x] = i; empty--; break;
      }
    });
  }
  arrows.reverse(); // l'indice 0 est maintenant la première à sortir dans la solution connue
  return { g, gad, arrows, fill: 1 - empty / (g.N - gad.size) };
}

/* ---------- Mécaniques spéciales ---------- */
function decorate(L, spec, R) {
  const { g, gad, arrows } = L, n = arrows.length;
  const plain = () => arrows.map((a, i) => i).filter(i => !arrows[i].kind && !arrows[i].two && !arrows[i].key);
  const pick = l => l[(R() * l.length) | 0];
  const bodySet = a => new Set(a.body.map(s => s.c));

  for (let k = 0; k < (spec.two || 0); k++) {
    const l = plain().filter(i => {
      const a = arrows[i], T = a.body[0], r = castRay(g, gad, T.c, opp(T.o));
      if (!r || r.pads || a.pads) return false;
      const B = bodySet(a); if (r.cells.some(s => B.has(s.c))) return false;
      a._r = r; return r.cells.length > 0;
    });
    if (!l.length) break;
    const a = arrows[pick(l)]; a.two = { ray: a._r.cells, exit: a._r.exit };
  }
  for (const a of arrows) delete a._r;

  // Bombes : la mèche laisse une marge par rapport au nombre minimal de coups requis
  const blockers = i => { const own = new Set(arrows[i].ray.map(s => s.c)), out = []; arrows.forEach((b, j) => { if (j !== i && b.body.some(s => own.has(s.c))) out.push(j); }); return out; };
  const special = new Set();
  for (let k = 0; k < (spec.bombs || 0); k++) {
    const opts = [];
    for (const i of plain()) {
      const need = new Set([i]), st = [i];
      while (st.length) for (const j of blockers(st.pop())) if (!need.has(j)) { need.add(j); st.push(j); }
      const taps = [...need].reduce((s, j) => s + 1 + arrows[j].pads, 0);
      if (taps >= 3 && taps < n * .45) opts.push([i, need, taps]);
    }
    if (!opts.length) break;
    opts.sort((a, b) => b[2] - a[2]);
    const [i, need, taps] = opts[(R() * Math.min(5, opts.length)) | 0];
    arrows[i].kind = 'bomb'; arrows[i].fuse = Math.ceil(taps * 1.35) + 3 + k * 6 + (special.size ? 4 : 0);
    need.forEach(j => special.add(j));
  }
  for (let k = 0; k < (spec.locks || 0); k++) {
    const l = plain().filter(i => i > n * .3 && !special.has(i)); if (!l.length) break;
    const i = pick(l), m = plain().filter(j => j < i * .8 && j !== i); if (!m.length) break;
    const j = pick(m); arrows[i].kind = 'lock'; arrows[i].pair = k; arrows[j].key = true; arrows[j].opens = i;
  }
  for (let k = 0; k < (spec.ice || 0); k++) {
    const l = plain().filter(i => i > n * .25 && !special.has(i)); if (!l.length) break;
    const i = pick(l); arrows[i].kind = 'ice'; arrows[i].need = Math.max(3, Math.round(i * (.35 + R() * .45)));
  }
}

function paint(L, k) { // couleurs différentes entre voisines
  const { g, arrows } = L, own = new Int32Array(g.N).fill(-1);
  arrows.forEach((a, i) => { a.color = -1; for (const s of a.body) own[s.c] = i; });
  const tot = new Array(k).fill(0);
  arrows.forEach((a, i) => {
    const sc = tot.map(t => t * .35);
    for (const s of a.body) for (let t = 0; t < 6; t++) { const x = g.nx[s.c * 6 + t]; if (x < 0) continue; const j = own[x]; if (j >= 0 && j !== i && arrows[j].color >= 0) sc[arrows[j].color] += 3; }
    let b = 0; for (let c = 1; c < k; c++) if (sc[c] < sc[b]) b = c;
    a.color = b; tot[b]++;
  });
}

/* ---------- Simulation ---------- */
export class Sim {
  constructor(level, saved) {
    this.L = level; this.n = level.arrows.length;
    this.occ = new Int32Array(level.g.N).fill(-1);
    this.pads = new Set([...level.gad.values()].filter(x => x.type === 'pad').map(x => x.c));
    this.removed = 0; this.taps = 0;
    this.st = level.arrows.map(a => ({ off: 0, gone: false, locked: a.kind === 'lock', ice: a.kind === 'ice' ? a.need : 0, fuse: a.kind === 'bomb' ? a.fuse : 0 }));
    if (saved) { this.st = saved.st.map(s => ({ ...s })); this.removed = saved.removed; this.taps = saved.taps; }
    this.st.forEach((s, i) => { if (!s.gone) for (const c of this.cellsOf(i)) this.occ[c] = i; });
  }
  save() { return { st: this.st, removed: this.removed, taps: this.taps }; }
  seq(i, rev) {
    const a = this.L.arrows[i];
    if (!rev) return a._f || (a._f = [...a.body, ...a.ray]);
    return a._b || (a._b = [...a.body].reverse().map(s => ({ c: s.c, i: opp(s.o), o: opp(s.i) })).concat(a.two.ray));
  }
  cellsOf(i) { const o = this.st[i].off; return this.seq(i).slice(o, o + this.L.arrows[i].body.length).map(s => s.c); }
  // Que se passe-t-il si on lance la flèche ? `steps` est le nombre de cases parcourues.
  probe(i, rev = false) {
    const s = this.seq(i, rev), len = this.L.arrows[i].body.length, from = (rev ? 0 : this.st[i].off) + len;
    for (let k = from; k < s.length; k++) {
      const by = this.occ[s[k].c];
      if (by >= 0 && by !== i) return { kind: 'blocked', steps: k - from, by, rev };
      if (this.pads.has(s[k].c)) return { kind: 'park', steps: k - from + 1, rev };
    }
    return { kind: 'exit', steps: s.length - from, rev };
  }
  test(i) {
    const s = this.st[i];
    if (s.locked) return { kind: 'locked' };
    if (s.ice > 0) return { kind: 'ice' };
    const a = this.probe(i);
    if (a.kind !== 'blocked' || !this.L.arrows[i].two) return a;
    const b = this.probe(i, true);
    return b.kind !== 'blocked' || b.steps > a.steps ? b : a;
  }
  canGo(i) { const k = this.test(i).kind; return k === 'exit' || k === 'park'; }
  free() { const o = []; for (let i = 0; i < this.n; i++) if (!this.st[i].gone && this.canGo(i)) o.push(i); return o; }
  park(i, steps) {
    for (const c of this.cellsOf(i)) this.occ[c] = -1;
    this.st[i].off += steps;
    for (const c of this.cellsOf(i)) this.occ[c] = i;
    return this.tick();
  }
  remove(i, counts = true) {
    const ev = { thawed: [], unlocked: -1, boom: -1 };
    for (const c of this.cellsOf(i)) this.occ[c] = -1;
    this.st[i].gone = true; this.removed++;
    for (let j = 0; j < this.n; j++) { const s = this.st[j]; if (!s.gone && s.ice > 0 && --s.ice === 0) ev.thawed.push(j); }
    const a = this.L.arrows[i];
    if (a.key) { this.st[a.opens].locked = false; ev.unlocked = a.opens; }
    if (counts) ev.boom = this.tick();
    return ev;
  }
  tick() { // un coup joué : les mèches avancent
    this.taps++; let b = -1;
    for (let j = 0; j < this.n; j++) { const s = this.st[j]; if (!s.gone && this.L.arrows[j].kind === 'bomb' && --s.fuse <= 0) b = j; }
    return b;
  }
  get left() { return this.n - this.removed; }
}

// Taux moyen de flèches libres pendant une partie : plus il est bas, plus c'est dur
export function openness(level) {
  const s = new Sim(level); let sum = 0, k = 0;
  while (s.left) {
    const f = s.free(); if (!f.length) return { ok: false, open: 1 };
    sum += f.length / s.left; k++;
    const i = f[(k * 7) % f.length], r = s.test(i);
    if (r.kind === 'park') s.park(i, r.steps); else s.remove(i, false);
  }
  return { ok: true, open: sum / k };
}

export function generate(spec, seed) {
  let best = null;
  for (let k = 0; k < spec.picks; k++) {
    const sd = hash(seed, k), L = build(spec, sd);
    const o = openness(L);
    if (!o.ok || L.arrows.length < 3) continue;
    const score = o.open + (1 - L.fill) * (spec.cover > .8 ? .8 : 0);
    if (!best || score < best.score) best = { ...L, score, open: o.open, sd };
  }
  if (!best) return generate({ ...spec, picks: spec.picks + 2 }, hash(seed, 'x'));
  decorate(best, spec, rng(hash(best.sd, 'd')));
  paint(best, 5);
  best.spec = spec; best.seed = seed;
  return best;
}

/* ---------- Progression ---------- */
export const TIERS = ['Facile', 'Moyen', 'Difficile', 'Extrême', 'Cauchemar'];
export const UNLOCK = { wrap: 6, shape: 9, two: 12, gold: 18, ice: 26, turns: 34, pads: 44, locks: 54, bombs: 66 };

const STYLES = [
  { len: [2, 5], straight: 1.6 }, { len: [3, 7], straight: .9 }, { len: [4, 11], straight: .5 },
  { len: [2, 9], straight: 2.4 }, { len: [5, 14], straight: 1.2 }, { len: [2, 4], straight: .4 },
];
const OTHER = Object.keys(SHAPES).filter(s => s !== 'cube');

function mechanics(R, tier, has, spec) {
  // Deux ou trois mécaniques à la fois, jamais toutes
  const pool = ['two', 'gold', 'ice', 'turns', 'pads', 'locks', 'bombs'].filter(has);
  const count = Math.min(pool.length, tier === 0 ? (R() < .6 ? 1 : 0) : 1 + ((R() * (tier >= 3 ? 3 : 2)) | 0) + (tier >= 4 ? 1 : 0));
  const amount = { two: 3 + tier * 2, gold: 2 + tier, ice: 2 + tier, turns: 3 + tier, pads: 2 + tier, locks: 1 + (tier >> 1), bombs: 1 + (tier >= 3 ? 1 : 0) };
  for (let k = 0; k < count; k++) { const m = pool.splice((R() * pool.length) | 0, 1)[0]; spec[m] = amount[m]; }
}

export function campaignSpec(lv) {
  const R = rng(hash('campagne', lv));
  const tier = lv <= 4 ? 0 : lv % 10 === 0 ? 3 : lv % 5 === 0 ? 2 : lv < 25 ? (lv % 3 ? 0 : 1) : 1;
  if (lv <= 3) return { tier: 0, shape: 'cube', n: [0, 3, 3, 4][lv], cover: [0, .34, .6, .75][lv], len: [2, 4], straight: 2, deep: .3, tangle: lv * .15, picks: 2 };
  let n = 4 + Math.min(4, Math.log2(1 + lv / 9)) + (tier === 3 ? 1.2 : tier === 2 ? .6 : 0) + (R() - .5) * 1.2;
  n = Math.max(4, Math.min(10, Math.round(n)));
  const spec = {
    tier, n, shape: 'cube', cover: tier ? .97 : .9, ...STYLES[(R() * STYLES.length) | 0],
    deep: .8, tangle: .25 + tier * .22 + Math.min(.4, lv / 400), picks: [3, 6, 12, 14][tier], wrap: lv >= UNLOCK.wrap,
  };
  if (lv >= UNLOCK.shape && R() < .55) spec.shape = OTHER[(R() * OTHER.length) | 0];
  const intro = Object.keys(UNLOCK).find(k => UNLOCK[k] === lv);
  if (intro && intro !== 'wrap') { // niveau de découverte
    if (intro === 'shape') spec.shape = 'equerre';
    else { spec.shape = 'cube'; spec.n = Math.min(spec.n, 6); spec[intro] = { two: 5, gold: 4, ice: 3, turns: 5, pads: 4, locks: 2, bombs: 1 }[intro]; }
    spec.intro = intro;
  } else mechanics(R, tier, m => lv > UNLOCK[m], spec);
  if (lv === UNLOCK.wrap) spec.intro = 'wrap';
  return fit(spec);
}
export function freeSpec(tier, seed) {
  const R = rng(hash('libre', tier, seed));
  const spec = {
    tier, n: [4, 6, 7, 8, 10][tier], shape: R() < .45 ? 'cube' : OTHER[(R() * OTHER.length) | 0], cover: tier ? .97 : .85,
    ...STYLES[(R() * STYLES.length) | 0], deep: .8, tangle: [.2, .5, .75, 1, 1.2][tier], picks: [2, 6, 12, 14, 14][tier], wrap: tier > 0,
  };
  mechanics(R, tier, m => tier > 0 || m === 'two', spec);
  return fit(spec);
}
function fit(s) { // les formes composées ont besoin d'au moins 6 cases pour rester lisibles
  if (['croix', 'te', 'marche', 'socle', 'arche', 'jumeaux'].includes(s.shape)) s.n = Math.max(6, s.n);
  if (s.shape === 'dalle' || s.shape === 'tour') s.n = Math.max(4, s.n);
  return s;
}
export const campaignLevel = lv => generate(campaignSpec(lv), hash('niveau', lv));
