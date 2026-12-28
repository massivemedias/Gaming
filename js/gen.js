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
    if (G?.type === 'gate') { // entre par une bouche, ressort par l'autre
      const H = gad.get(G.to); if (seen.has(H.c)) return null; seen.add(H.c);
      out.push({ c: nc, i, o: i, jump: 1 }, { c: H.c, i: H.dir, o: H.dir, land: 1 }); c = H.c; d = H.dir; continue;
    }
    if (G) { if (G.type === 'turn') { if (G.dir === opp(i)) return null; o = G.dir; } else pads++; }
    out.push({ c: nc, i, o });
    c = nc; d = o;
  }
  return null;
}

const skew = r => r * (.62 + .38 * r);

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
  for (let k = 0; k < (spec.gates || 0); k++) { // paires de portails
    const old = new Set(gad.keys()); putGad('gate', 2); const l = [...gad.values()].filter(x => !old.has(x.c));
    if (l.length < 2) { l.forEach(x => gad.delete(x.c)); break; }
    l[0].to = l[1].c; l[1].to = l[0].c; l[0].pair = l[1].pair = k;
  }

  // Nœuds (mode Expert) : chaque flèche posée cherche à barrer la route des flèches encore libres
  const knot = spec.knot || 0, over = knot ? Array.from({ length: g.N }, () => []) : null, shut = [];
  const bars = c => { let k = 0; for (const j of over[c]) if (!shut[j]) k++; return Math.min(k, 3); };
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
    const len = Math.max(2, Math.floor(spec.len[0] + .5 + skew(R()) * (spec.len[1] - spec.len[0])));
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
        const s = (t === a ? spec.straight : 0) - degree(x) * .55 + R() * 1.6 - (g.nt[w] ? .7 : 0) + (knot ? bars(x) * knot : 0);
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
    if (knot) { for (const s of body) { for (const j of over[s.c]) shut[j] = 1; over[s.c].length = 0; } for (const s of ray.cells) over[s.c].push(i); }
  };

  const all = []; for (let c = 0; c < g.N; c++) all.push(c);
  while (empty > goal) {
    let best = null, bs = -1e9;
    for (let k = 0; k < (knot ? 60 : 26); k++) {
      const c = (R() * g.N) | 0; if (!free(c)) continue; const b = knot && bars(c) * knot;
      for (let h = 0; h < 6; h++) {
        if (g.nx[c * 6 + h] < 0) continue;
        const ray = tryHead(c, h); if (!ray) continue;
        const s = depth[c] * spec.deep + Math.min(ray.cells.length, spec.n * 1.5) * spec.tangle - degree(c) * .3 + R() * 1.5 + (knot ? (b + bars(g.nx[c * 6 + opp(h)]) * knot) * 2 : 0);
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

/* ---------- Tressage (mode Expert) ----------
   On couvre d'abord tout le cube de longs traits tordus, sans penser aux sorties : les sens restent mélangés partout.
   Puis on démonte : à chaque tour part un trait dont un bout a la voie libre, et ce bout devient sa pointe. L'ordre
   de démontage est la solution. On garde pour la fin les bouts déjà libres au départ : il en reste peu
   (spec.ease en laisse passer, spec.free en fixe la part, spec.mix écarte les pointes voisines de même sens).
   Si plus rien ne peut partir, on coupe un trait en deux à l'endroit qui débloque.
   spec.cross : un trait peut en enjamber un autre (tout droit, en travers). Celui qui part le premier passe dessus ;
   celui du dessous reste coincé tant que l'autre est là. L'ordre de démontage reste donc une solution. */
function weave(spec, seed) {
  const R = rng(seed), g = makeGrid(SHAPES[spec.shape](spec.n)), gad = new Map(), N = g.N, own = new Int32Array(N).fill(-1), P = [];
  const own2 = new Int32Array(N).fill(-1), twice = new Uint8Array(N), X = spec.cross || 0; // second passage sur une case enjambée
  const move = (c, a, b) => { if (own[c] === a) own[c] = b; else if (own2[c] === a) own2[c] = b; };
  const drop = (c, a) => { if (own[c] === a) { own[c] = own2[c]; own2[c] = -1; } else if (own2[c] === a) own2[c] = -1; };
  const deg = c => { let k = 0; for (let t = 0; t < 6; t++) { const x = g.nx[c * 6 + t]; if (x >= 0 && own[x] < 0) k++; } return k; };
  // Avance d'une case depuis c ; d est le sens d'arrivée
  const step = (c, d) => {
    let b = -1, bs = -1e9; for (let t = 0; t < 6; t++) {
      const q = c * 6 + t, x = g.nx[q]; if (x < 0 || own[x] >= 0) continue;
      const v = R() * 2.2 - deg(x) * .75 + (d < 0 ? 0 : t === d ? spec.straight : 0) - (g.nt[q] ? .8 : 0); if (v > bs) { bs = v; b = t; }
    } return b;
  };
  // Tressage : par une case où un trait va tout droit, on en fait passer un autre en travers, en coupant ses deux voisins
  // au bon endroit puis en les raccordant par-dessus (ou par-dessous). spec.cross : croisements visés par trait.
  const braid = () => {
    let want = Math.round(X * P.filter(Boolean).length);
    const part = (p, i, j) => ({ c: p.c.slice(i, j + 1), t: p.t.slice(i, j), a: p.a.slice(i, j) });
    // Les façons de couper le trait de la case n pour qu'un morceau s'y termine
    const ends = n => {
      const id = own[n], p = P[id], j = p.c.indexOf(n), l = p.c.length, out = [];
      for (const [take, rest, tip] of [[() => part(p, 0, j), () => part(p, j + 1, l - 1), j + 1], [() => flip(part(p, j, l - 1)), () => part(p, 0, j - 1), j - 1]]) {
        const left = tip > j ? l - 1 - j : j; if (left === 1 || (left && twice[p.c[tip]])) continue; out.push({ id, p: take(), rest: left ? rest() : null, left });
      }
      return out;
    };
    for (let pass = 0; pass < 3 && want > 0; pass++) for (const x of order) {
      const o = own[x]; if (want <= 0) break; if (o < 0 || twice[x]) continue;
      const k = P[o].c.indexOf(x); if (k < 1 || k > P[o].c.length - 2 || P[o].a[k - 1] !== P[o].t[k]) continue;
      let close = false; for (let t = 0; t < 6; t++) { const z = g.nx[x * 6 + t]; if (z >= 0 && twice[z]) close = true; } if (close) continue;
      for (let d = 0; d < 6; d++) {
        const q = x * 6 + d, n = g.nx[q], e = opp(d), m = g.nx[x * 6 + e]; if (d >> 1 === P[o].t[k] >> 1 || n < 0 || m < 0 || g.nt[q] || g.nt[x * 6 + e]) continue;
        if (own[n] < 0 || own[m] < 0 || own[n] === o || own[m] === o || own[n] === own[m] || twice[n] || twice[m]) continue;
        let best = null, bs = 1e9; for (const A of ends(n)) for (const B of ends(m)) {
          const len = A.p.c.length + 1 + B.p.c.length, short = v => v && v < 4 ? 4 - v : 0;
          const v = Math.abs(len - spec.long * 1.2) + (short(A.left) + short(B.left)) * 3 + R() * 2; if (v < bs && len <= spec.long * 2.4 && !A.p.c.some(c => B.p.c.includes(c))) { bs = v; best = [A, B]; }
        }
        if (!best) continue;
        const [A, B] = best, C = flip(B.p), id = P.length;
        P.push({ c: [...A.p.c, x, ...C.c], t: [...A.p.t, e, e, ...C.t], a: [...A.p.a, g.nd[n * 6 + e], g.nd[x * 6 + e], ...C.a] });
        for (const c of A.p.c) move(c, A.id, id); for (const c of C.c) move(c, B.id, id);
        P[A.id] = A.rest; P[B.id] = B.rest; own2[x] = id; twice[x] = 1; want--; break;
      }
    }
  };
  const order = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  for (const s0 of order) {
    if (own[s0] >= 0) continue; const id = P.length, u = R(), long = Math.round(spec.long * (u < .14 ? .35 + R() * .25 : u < .74 ? .65 + R() * .6 : 1.3 + R() * .9));
    let p = { c: [s0], t: [], a: [] }; own[s0] = id; // cases, sens de départ, sens d'arrivée
    for (let side = 0; side < 2; side++) {
      while (p.c.length < Math.max(2, long)) { const c = p.c.at(-1), t = step(c, p.a.length ? p.a.at(-1) : -1); if (t < 0) break; const x = g.nx[c * 6 + t]; p.t.push(t); p.a.push(g.nd[c * 6 + t]); p.c.push(x); own[x] = id; }
      p = flip(p);
    }
    P.push(p);
  }
  // Cases isolées : on les accroche au bout d'un trait voisin
  for (let pass = 0; pass < 2; pass++) P.forEach((p, id) => {
    if (!p || p.c.length > 1) return; const c = p.c[0];
    for (let t = 0; t < 6; t++) { const q = c * 6 + t, x = g.nx[q], o = x < 0 ? null : P[own[x]]; if (!o || own[x] === id || (o.c[0] !== x && o.c.at(-1) !== x)) continue; const z = o.c.at(-1) === x ? o : flip(o); z.c.push(c); z.t.push(opp(g.nd[q])); z.a.push(opp(t)); P[own[x]] = z; own[c] = own[x]; P[id] = null; return; }
  });
  if (X) braid();
  P.forEach((p, i) => { if (p && p.c.length < 2) { own[p.c[0]] = -1; P[i] = null; } });
  // Les petits bouts se soudent au bout voisin : on veut de longs traits
  for (let pass = 0; pass < 3; pass++) P.forEach((p0, id) => {
    const p1 = P[id]; if (!p1 || p1.c.length > spec.long * .6) return; let best = null, bl = 1e9;
    for (const p of [p1, flip(p1)]) { const c = p.c.at(-1); for (let t = 0; t < 6; t++) { const q = c * 6 + t, x = g.nx[q], k = x < 0 ? -1 : own[x]; if (k < 0 || k === id || !P[k]) continue; const o = P[k], z = o.c[0] === x ? o : o.c.at(-1) === x ? flip(o) : null; if (!z || z.c.length + p.c.length > spec.long * 1.9 || (X && z.c.some(c => p.c.includes(c)))) continue; const l = z.c.length + R() * 3; if (l < bl) { bl = l; best = [p, z, t, q, k]; } } }
    if (best) { const [p, z, t, q, k] = best; P[k] = { c: [...p.c, ...z.c], t: [...p.t, t, ...z.t], a: [...p.a, g.nd[q], ...z.a] }; for (const c of p.c) move(c, id, k); P[id] = null; }
  });
  const own0 = own.slice(), own02 = own2.slice(), turn = new Int8Array(N).fill(-1), around = []; // sens des pointes déjà choisies
  const near = c => around[c] || (around[c] = (() => { const seen = new Set([c]); let f = [c]; for (let k = 0; k < 4; k++) { const n = []; for (const x of f) for (let t = 0; t < 6; t++) { const q = x * 6 + t; if (g.nx[q] >= 0 && !g.nt[q] && !seen.has(g.nx[q])) { seen.add(g.nx[q]); n.push(g.nx[q]); } } f = n; } seen.delete(c); return [...seen]; })());
  const alike = e => { const c = e.p.c.at(-1), d = e.p.a.at(-1); let k = 0; for (const x of near(c)) if (turn[x] === d) k++; return k; };
  let left = P.filter(Boolean).length; const over = Array.from({ length: N }, () => []), E = [], ready = [], arrows = [];
  const aim = (p, id) => { // un bout de trait : sa trajectoire, et combien de cases occupées il lui reste à franchir
    const r = castRay(g, gad, p.c.at(-1), p.a.at(-1)); if (!r) return null; const mine = new Set(p.c); let k = 0; const w = new Set();
    for (const s of r.cells) { if (mine.has(s.c)) return null; if (own[s.c] >= 0) { k++; w.add(own[s.c]); } if (own2[s.c] >= 0) { k++; w.add(own2[s.c]); } } return { p, id, r, k, deep: w.size };
  };
  const add = (p, id, late) => { for (const z of [p, flip(p)]) { const e = aim(z, id); if (!e) continue; if (late) e.deep = first(e.r, z.c); E.push(e); for (const s of e.r.cells) over[s.c].push(e); if (!e.k) ready.push(e); } };
  P.forEach((p, id) => { if (p) add(p, id); });
  const first = (r, mine) => { const w = new Set(); for (const s of r.cells) if (!mine.includes(s.c)) for (const o of [own0[s.c], own02[s.c]]) if (o >= 0) w.add(o); return w.size; }; // ce qui la bloquait au départ
  let open = Math.max(4, Math.round(left * spec.free)); // flèches libres au départ
  const go = e => {
    const p = e.p; turn[p.c.at(-1)] = p.a.at(-1); P[e.id] = null; left--; for (const c of p.c) { drop(c, e.id); for (const f of over[c]) if (P[f.id] && --f.k === 0) ready.push(f); }
    const n = p.c.length; arrows.push({ body: p.c.map((c, j) => ({ c, i: j ? p.a[j - 1] : p.t[0], o: j < n - 1 ? p.t[j] : p.a[n - 2] })), ray: e.r.cells, exit: e.r.exit, pads: 0 });
  };
  while (left) {
    let b = -1, bs = -1; const lax = R() < spec.ease; for (let i = ready.length - 1; i >= 0; i--) { const e = ready[i]; if (!P[e.id] || e.k) { ready[i] = ready[ready.length - 1]; ready.pop(); if (b === ready.length) b = i; continue; } const v = lax ? 300 + R() - alike(e) * .4 : e.deep ? 100 + Math.min(e.deep, 12) + R() * 3 - alike(e) * spec.mix : (open > 0 ? 200 : 20) + R() - alike(e) * spec.mix; if (v > bs) { bs = v; b = i; } }
    if (b >= 0 && (lax || ready[b].deep || open > 0)) { const e = ready[b]; if (!e.deep) open--; go(e); continue; }
    // Rien de bloqué au départ ne peut partir : on coupe un trait là où ça libère un bout qui, lui, était bloqué
    const alive = P.map((p, i) => i).filter(i => P[i]), s0 = (R() * alive.length) | 0; let cut = null, cs = 0;
    for (let k = 0, seen = 0; k < alive.length && seen < 14; k++) {
      const id = alive[(k + s0) % alive.length], l = P[id].c.length; if (l < 5) continue;
      for (const p of [P[id], flip(P[id])]) for (let j = l - 3; j >= 1; j--) {
        const c = p.c[j], d = p.a[j - 1], x = g.nx[c * 6 + d]; if ((x >= 0 && own[x] >= 0) || twice[c] || twice[p.c[j + 1]]) continue;
        const r = castRay(g, gad, c, d); if (!r || !r.cells.every(s => own[s.c] < 0)) continue; const deep = first(r, p.c.slice(0, j + 1)); if (!deep) continue;
        const v = Math.min(deep, 6) + Math.min(j, l - 2 - j) * .8 + R(); seen++; if (v > cs) { cs = v; cut = [id, { c: p.c.slice(0, j + 1), t: p.t.slice(0, j), a: p.a.slice(0, j) }, { c: p.c.slice(j + 1), t: p.t.slice(j + 1), a: p.a.slice(j + 1) }]; }
      }
    }
    if (!cut && b >= 0) { go(ready[b]); continue; }
    if (cut) { const [id, A, B] = cut, k = P.length; P[id] = null; P.push(A, B); left++; for (const c of A.c) move(c, id, k); for (const c of B.c) move(c, id, k + 1); add(A, k, true); add(B, k + 1, true); continue; }
    const id = alive[s0]; for (const c of P[id].c) { drop(c, id); for (const f of over[c]) if (P[f.id] && --f.k === 0) ready.push(f); } P[id] = null; left--; // dernier recours : un trou
  }
  // Sur chaque case enjambée, la flèche qui part en dernier passe dessous (s.u : celle qui est dessus)
  const first0 = new Int32Array(N).fill(-1); let covered = 0;
  arrows.forEach((a, i) => { for (const s of a.body) { const j = first0[s.c]; if (j < 0) { first0[s.c] = i; covered++; } else s.u = j; } });
  return { g, gad, arrows, fill: covered / N };
}
// Le même trait parcouru dans l'autre sens
const flip = p => ({ c: [...p.c].reverse(), t: p.a.map(opp).reverse(), a: p.t.map(opp).reverse() });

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
  const owner = new Int32Array(g.N).fill(-1), memo = []; if (spec.bombs) arrows.forEach((a, i) => { for (const s of a.body) owner[s.c] = i; });
  const blockers = i => memo[i] || (memo[i] = [...new Set([...arrows[i].ray.map(s => owner[s.c]), ...arrows[i].body.map(s => s.u ?? -1)])].filter(j => j >= 0 && j !== i).sort((a, b) => a - b));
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
  for (let k = 0; k < (spec.chain || 0); k++) {
    const l = plain().filter(i => !special.has(i)), c = []; if (l.length < 8) break;
    const m = 3 + ((R() * 3) | 0); for (let j = 0; j < m; j++) { const a = Math.floor(l.length * j / m), b = Math.floor(l.length * (j + 1) / m); c.push(l[a + ((R() * (b - a)) | 0)]); }
    c.forEach((i, j) => { arrows[i].kind = 'num'; arrows[i].num = j + 1; arrows[i].chain = k; if (j) arrows[c[j - 1]].opens = i; });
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
    this.occ = new Int32Array(level.g.N).fill(-1); this.low = this.occ.slice(); // flèche visible, et celle qui passe dessous
    this.below = level.arrows.map(() => []); level.arrows.forEach((a, i) => { for (const s of a.body) if (s.u !== undefined && !this.below[s.u].includes(i)) this.below[s.u].push(i); });
    this.pads = new Set([...level.gad.values()].filter(x => x.type === 'pad').map(x => x.c));
    this.removed = 0; this.taps = 0;
    this.st = this.init();
    if (saved?.st.length === this.n) { saved.st.forEach((x, i) => { const s = this.st[i]; if (x === 0) s.gone = true; else if (x !== 1) [s.off, s.locked, s.ice, s.fuse] = [x[0], !!x[1], x[2], x[3]]; }); this.removed = saved.removed; this.taps = saved.taps; }
    this.st.forEach((s, i) => { if (!s.gone) this.put(i); });
  }
  put(i) {
    const o = this.st[i].off;
    for (const s of this.seq(i).slice(o, o + this.L.arrows[i].body.length)) { const c = s.c; if (this.occ[c] < 0) this.occ[c] = i; else if (s.u !== undefined) this.low[c] = i; else { this.low[c] = this.occ[c]; this.occ[c] = i; } }
  }
  lift(i) { for (const c of this.cellsOf(i)) if (this.occ[c] === i) { this.occ[c] = this.low[c]; this.low[c] = -1; } else if (this.low[c] === i) this.low[c] = -1; }
  // La flèche encore en place qui passe par-dessus celle-ci, ou -1
  held(i) { for (const s of this.L.arrows[i].body) if (s.u !== undefined && !this.st[s.u].gone) return s.u; return -1; }
  // Sauvegarde compacte : 0 partie, 1 intacte, sinon [décalage, verrou, glace, mèche]
  save() { const z = this.init(); return { st: this.st.map((s, i) => s.gone ? 0 : s.off === 0 && s.locked === z[i].locked && s.ice === z[i].ice && s.fuse === z[i].fuse ? 1 : [s.off, +s.locked, s.ice, s.fuse]), removed: this.removed, taps: this.taps }; }
  init() { return this.L.arrows.map(a => ({ off: 0, gone: false, locked: a.kind === 'lock' || (a.kind === 'num' && a.num > 1), ice: a.kind === 'ice' ? a.need : 0, fuse: a.kind === 'bomb' ? a.fuse : 0 })); }
  seq(i, rev) {
    const a = this.L.arrows[i];
    if (!rev) return a._f || (a._f = [...a.body, ...a.ray]);
    return a._b || (a._b = [...a.body].reverse().map(s => ({ c: s.c, i: opp(s.o), o: opp(s.i) })).concat(a.two.ray));
  }
  cellsOf(i) { const o = this.st[i].off; return this.seq(i).slice(o, o + this.L.arrows[i].body.length).map(s => s.c); }
  // Que se passe-t-il si on lance la flèche ? `steps` est le nombre de cases parcourues.
  probe(i, rev = false) {
    const h = this.held(i); if (h >= 0) return { kind: 'blocked', steps: 0, by: h, rev, held: true };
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
    this.lift(i);
    this.st[i].off += steps;
    this.put(i);
    return this.tick();
  }
  remove(i, counts = true) {
    const ev = { thawed: [], unlocked: -1, boom: -1 };
    this.lift(i);
    this.st[i].gone = true; this.removed++;
    for (let j = 0; j < this.n; j++) { const s = this.st[j]; if (!s.gone && s.ice > 0 && --s.ice === 0) ev.thawed.push(j); }
    const a = this.L.arrows[i];
    if (a.opens !== undefined) { this.st[a.opens].locked = false; ev.unlocked = a.opens; }
    if (counts) ev.boom = this.tick();
    return ev;
  }
  tick() { // un coup joué : les mèches avancent
    this.taps++; let b = -1;
    for (let j = 0; j < this.n; j++) { const s = this.st[j]; if (!s.gone && this.L.arrows[j].kind === 'bomb' && --s.fuse <= 0) b = j; }
    return b;
  }
  get left() { return this.n - this.removed; }
  // Coups nécessaires pour sortir cette flèche, tout ce qui la gêne compris
  need(i) {
    const w = new Set([i]); let k = 0;
    for (const j of w) { const s = this.seq(j); k++; for (const x of this.L.arrows[j].body) if (x.u !== undefined && !this.st[x.u].gone) w.add(x.u); for (let c = this.st[j].off + this.L.arrows[j].body.length; c < s.length; c++) { const by = this.occ[s[c].c]; if (by >= 0 && by !== j) w.add(by); if (this.pads.has(s[c].c)) k++; } }
    return k;
  }
}

// Preuve qu'un niveau ne peut jamais se bloquer, quel que soit l'ordre joué. On prend le pire cas : une flèche ne part
// que si aucune autre ne peut plus se trouver sur son trajet, arrêts compris. Si tout sort ainsi, tout ordre aboutit.
export function sure(L) {
  const { arrows, gad, g } = L, n = arrows.length, pad = c => gad.get(c)?.type === 'pad', who = Array.from({ length: g.N }, () => []);
  arrows.forEach((a, i) => { let last = -1; a.ray.forEach((s, k) => { if (pad(s.c)) last = k; }); for (const s of a.body) who[s.c].push(i); for (let k = 0; k <= last; k++) who[a.ray[k].c].push(i); });
  const wait = arrows.map((a, i) => { const w = new Set(); for (const s of a.ray) for (const j of who[s.c]) if (j !== i) w.add(j); return w; });
  arrows.forEach((a, i) => { if (a.opens !== undefined) wait[a.opens].add(i); for (const s of a.body) if (s.u !== undefined) wait[i].add(s.u); });
  const gone = new Uint8Array(n); let k = 0, go = true;
  while (go) { go = false; for (let i = 0; i < n; i++) if (!gone[i] && !(arrows[i].kind === 'ice' && k < arrows[i].need) && [...wait[i]].every(j => gone[j])) { gone[i] = 1; k++; go = true; } }
  return k === n;
}

// Effort : à chaque coup, combien il est difficile de repérer une flèche libre parmi celles qui restent
export function measure(level) {
  const s = new Sim(level); let sum = 0, bits = 0, k = 0;
  while (s.left) {
    const f = s.free(); if (!f.length) return { ok: false, open: 1, bits: 0 };
    sum += f.length / s.left; bits += Math.log2(s.left / f.length); k++;
    const i = f[(k * 7) % f.length], r = s.test(i);
    if (r.kind === 'park') s.park(i, r.steps); else s.remove(i, false);
  }
  return { ok: true, open: sum / k, bits };
}

// Construit un niveau à partir d'une graine déjà choisie : aucun essai, donc rapide sur téléphone
export function make(spec, sd) {
  const L = (spec.maze ? weave : build)(spec, sd); decorate(L, spec, rng(hash(sd, 'd'))); paint(L, 5); gems(L, spec, rng(hash(sd, 'g')));
  L.spec = spec; L.sd = sd; return L;
}
function gems(L, spec, R) { // cristaux à ramasser
  const l = L.arrows.map((a, i) => i).filter(i => !L.arrows[i].kind && !L.arrows[i].key); let k = Math.min(l.length, 2 + (spec.tier || 0));
  while (k-- > 0) L.arrows[l.splice((R() * l.length) | 0, 1)[0]].gem = true;
}
export function generate(spec, seed) {
  let best = null, bs = 1e9;
  for (let k = 0; k < (spec.picks || 3); k++) {
    const sd = hash(seed, k), L = (spec.maze ? weave : build)(spec, sd), o = measure(L);
    if (!o.ok || L.arrows.length < 3) continue;
    const score = o.open + (1 - L.fill) * .8; if (score < bs) { bs = score; best = sd; }
  }
  return best === null ? generate(spec, hash(seed, 'x')) : make(spec, best);
}

/* ---------- Progression ---------- */
export const TIERS = ['Facile', 'Moyen', 'Difficile', 'Extrême', 'Cauchemar'];
// Niveau où chaque mécanique apparaît
// Un palier = 20 niveaux : un cadeau à la fin, puis une marche de difficulté et souvent une nouveauté
export const STEP = 20, palier = lv => Math.floor((lv - 1) / STEP);
export const UNLOCK = { wrap: 1, shape: 2, two: 4, gold: 7, ice: 11, turns: 16, pads: 21, locks: 41, bombs: 61, chain: 81, gates: 101 };

export const STYLES = [
  { len: [2, 5], straight: 1.6 }, { len: [3, 7], straight: .9 }, { len: [4, 11], straight: .5 },
  { len: [2, 9], straight: 2.4 }, { len: [5, 14], straight: 1.2 }, { len: [2, 6], straight: .4 },
];
export const OTHER = Object.keys(SHAPES).filter(s => s !== 'cube');
const POOL = ['two', 'gold', 'ice', 'turns', 'pads', 'locks', 'bombs', 'chain', 'gates'];

export function mechanics(R, count, size, has, spec) {
  const pool = POOL.filter(has), z = size / 7; // les quantités suivent la taille du cube
  const amount = { two: 4 * z, gold: 2 + z, ice: 2 * z + 1, turns: 3 * z, pads: 3 * z, locks: 1 + z * .6, bombs: z > 1.4 ? 2 : 1, chain: z > 1.5 ? 2 : 1, gates: z > 1.3 ? 2 : 1 };
  for (let k = 0; k < count && pool.length; k++) { const m = pool.splice((R() * pool.length) | 0, 1)[0]; spec[m] = Math.max(1, Math.round(amount[m])); }
}
export const tierOf = lv => { const i = (lv - 1) % STEP + 1, p = palier(lv); return i === 20 ? 4 : i === 10 || (i === 15 && p > 3) ? 3 : i % 5 === 0 || (p > 1 && i === 13) || (p > 4 && i === 8) || (p > 6 && i === 18) ? 2 : 1; };

export function freeSpec(tier, seed) {
  const R = rng(hash('libre', tier, seed)), n = [5, 7, 9, 11, 14][tier];
  const spec = { tier, n, shape: R() < .45 ? 'cube' : OTHER[(R() * OTHER.length) | 0], cover: .97, ...STYLES[(R() * STYLES.length) | 0], deep: .8, tangle: [.4, .6, .8, 1, 1.2][tier], picks: [4, 6, 6, 5, 3][tier], wrap: true };
  mechanics(R, [0, 1, 2, 3, 4][tier], n, () => true, spec);
  return fit(spec);
}
export function fit(s) { // les formes composées ont besoin d'au moins 6 cases pour rester lisibles
  if (['croix', 'te', 'marche', 'socle', 'arche', 'jumeaux'].includes(s.shape)) s.n = Math.max(6, s.n);
  return s;
}
