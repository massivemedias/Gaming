// Règles de progression : cœurs, série, collection, pass, ligue. Aucune interface ici.
import { GEMS } from './render.js';
import { STEP } from './gen.js';

export const fresh = () => ({
  v: 3, t: 0, lv: 1, stars: {}, coins: 300, hint: 5, erase: 3, wand: 3, theme: 'retro', owned: ['retro', 'retronuit', 'brume', 'encre', 'contraste'], skin: 'classique', skins: ['classique', 'fine'], paid: [], pal: 1, runs: {}, seen: [],
  day: { last: '', streak: 0, best: 0 }, free: { tier: 1, mode: 'classique', seed: 1, wins: {} },
  h: { n: 5, t: 0, gift: '', left: 3 }, serie: { n: 0, best: 0, top: 0 }, orb: { lv: 1, best: 0 }, col: { set: 0, n: 0, got: [] }, pass: { m: '', p: 0, got: [] }, tro: 0,
  set: { sound: true, haptic: true, glass: 1, speed: 1, zen: false, expert: null, mono: null }, // null : pas encore choisi
});
export const today = (o = 0) => { const d = new Date(); d.setDate(d.getDate() + o); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };

/* ---------- Récompenses ---------- */
const NAMES = { coins: ['pièce', 'pièces'], hint: ['indice', 'indices'], erase: ['gomme', 'gommes'], wand: ['baguette', 'baguettes'], hearts: ['cœur', 'cœurs'] };
export const label = r => Object.entries(r).map(([k, n]) => k === 'theme' ? 'thème ' + n[0].toUpperCase() + n.slice(1) : `${n} ${NAMES[k][n > 1 ? 1 : 0]}`).join(', ');
export function give(S, r) {
  for (const [k, n] of Object.entries(r)) {
    if (k === 'theme') { if (S.owned.includes(n)) S.coins += 1000; else S.owned.push(n); }
    else if (k === 'hearts') S.h.n = Math.min(9, hearts(S).n + n);
    else S[k] += n;
  }
}

/* ---------- Cœurs : on en perd un quand on rate un niveau ---------- */
export const HMAX = 5, HEVERY = 15 * 60e3;
export function hearts(S, now = Date.now()) {
  const h = S.h; if (h.n >= HMAX) return { n: h.n, wait: 0 };
  if (h.t > now) h.t = now; // horloge reculée
  const k = Math.floor((now - h.t) / HEVERY); if (k > 0) { h.n = Math.min(HMAX, h.n + k); h.t += k * HEVERY; }
  return { n: h.n, wait: h.n >= HMAX ? 0 : HEVERY - (now - h.t) };
}
export function loseHeart(S) { if (S.set.zen) return; hearts(S); if (S.h.n >= HMAX) S.h.t = Date.now(); S.h.n = Math.max(0, S.h.n - 1); }
export function giftsLeft(S) { if (S.h.gift !== today()) { S.h.gift = today(); S.h.left = 3; } return S.h.left; }

/* ---------- Série de victoires, avec paliers ---------- */
export const SERIE = [[3, { hint: 1 }], [5, { coins: 150 }], [8, { erase: 1, coins: 100 }], [12, { wand: 1, coins: 150 }], [16, { hint: 2, coins: 200 }], [20, { hearts: 2, coins: 400 }], [25, { erase: 2, wand: 2 }], [30, { coins: 1500, hint: 3 }]];
export function serieWin(S) { // renvoie la récompense du palier atteint pour la première fois du tour
  const s = S.serie; s.n++; s.best = Math.max(s.best, s.n + (s.laps || 0) * 30); const p = SERIE.find(x => x[0] === s.n); let r = null;
  if (p && s.n > s.top) { r = p[1]; s.top = s.n; give(S, r); }
  if (s.n >= 30) { s.n = s.top = 0; s.laps = (s.laps || 0) + 1; }
  return r;
}
export const serieBase = n => SERIE.reduce((a, [k]) => k <= n ? k : a, 0);
export function serieLose(S) { const b = serieBase(S.serie.n); S.serie.laps = 0; S.serie.n = b; return b; }

/* ---------- Collection de cristaux ---------- */
export const COL = [[8, { coins: 120 }], [18, { hint: 2 }], [30, { erase: 1, coins: 150 }], [45, { wand: 1, coins: 200 }], [60, { coins: 600, hint: 2, erase: 1, wand: 1 }]];
export const setName = S => GEMS[S.col.set % GEMS.length][0];
export const colReady = S => COL.findIndex(([k], i) => S.col.n >= k && !S.col.got.includes(i));
export function colClaim(S, i) { give(S, COL[i][1]); S.col.got.push(i); if (S.col.got.length === COL.length) { S.col.set++; S.col.n = Math.max(0, S.col.n - 60); S.col.got = []; } }

/* ---------- Pass du mois ---------- */
export const PASS = Array.from({ length: 20 }, (_, i) => [(i + 1) * 5, i === 19 ? { theme: 'aurore', coins: 1000 } : i % 5 === 4 ? { hint: 2, erase: 1, wand: 1 } : i % 5 === 2 ? { coins: 250 } : i % 5 === 0 ? { hint: 1 } : i % 5 === 1 ? { coins: 120 } : { erase: 1 }]);
export function passNow(S) { const m = today().slice(0, 7); if (S.pass.m !== m) S.pass = { m, p: 0, got: [] }; return S.pass; }
export const passReady = S => PASS.findIndex(([k], i) => passNow(S).p >= k && !S.pass.got.includes(i));
export function passClaim(S, i) { give(S, PASS[i][1]); S.pass.got.push(i); }

/* ---------- À la fin de chaque palier de 20 niveaux : un thème et un style de flèches ---------- */
export const GIFTS = [['terrazzo', 'ruban'], ['jungle', 'raye'], ['desert', 'bois'], ['arcade', 'perles'], ['glacier', 'neon'], ['braise', 'tricot'], ['faience', 'chrome'], ['glycine', 'ecailles'], ['ornoir', 'cristal'], ['cosmos', 'paillettes']];
// Un cadeau est reçu quand on possède le thème et les flèches ; après le dernier, ce sont des bonus notés dans S.paid
export const gotGift = (S, l) => { const g = GIFTS[l / STEP - 1]; return g ? S.owned.includes(g[0]) && S.skins.includes(g[1]) : S.paid.includes(l); };
export const nextGift = S => { for (let l = STEP; ; l += STEP) if (!gotGift(S, l)) return l; };
export function gift(S, l) { // renvoie ce qui vient d'être gagné, ou null
  if (l % STEP || gotGift(S, l)) return null; const g = GIFTS[l / STEP - 1];
  if (!g) { S.paid.push(l); const r = { coins: 1500, hint: 3, erase: 2, wand: 2 }; give(S, r); return { l, r }; }
  S.owned = [...new Set([...S.owned, g[0]])]; S.skins = [...new Set([...S.skins, g[1]])]; return { l, theme: g[0], skin: g[1] };
}

/* ---------- Ligue ---------- */
export const RANKS = [[0, 'Bronze', '#b0703c'], [80, 'Argent', '#8d9aa8'], [220, 'Or', '#e09a00'], [450, 'Platine', '#2fa6a0'], [800, 'Diamant', '#3f7de0'], [1300, 'Maître', '#8a45d6'], [2000, 'Légende', '#d8344c']];
export const rank = n => { let i = 0; RANKS.forEach((r, k) => { if (n >= r[0]) i = k; }); return { i, name: RANKS[i][1], col: RANKS[i][2], from: RANKS[i][0], next: RANKS[i + 1]?.[0] }; };

export const COINS = [80, 80, 120, 180, 260], PASSPT = [1, 1, 2, 3, 5], TROPH = [3, 4, 6, 9, 14];

/* ---------- Fusion de deux sauvegardes (téléphone et compte) ---------- */
export function upgrade(d) {
  const f = fresh(); if (!d) return f; const S = { ...f, ...d };
  for (const k of ['set', 'day', 'free', 'h', 'serie', 'col', 'pass', 'orb']) S[k] = { ...f[k], ...d[k] };
  // Palette rétro : offerte à tous, et mise d'office à qui n'avait jamais changé de couleurs
  if (!d.pal) { S.owned = [...new Set(['retro', 'retronuit', ...S.owned])]; if (S.theme === 'brume') S.theme = 'retro'; S.pal = 1; }
  // Qui a déjà gagné des niveaux passe en Expert ; un nouveau joueur choisit avant son premier cube
  if (S.set.expert == null && S.lv > 1) S.set.expert = true;
  if ((d.v || 0) < 3) { S.runs = {}; S.coins = (d.coins || 0) + 300; S.v = 3; } return S;
}
export function merge(a, b) { // garde le meilleur des deux, sans rien additionner
  const base = b.lv > a.lv || (b.lv === a.lv && b.t > a.t) ? b : a, o = base === a ? b : a, S = structuredClone(base);
  for (const [l, n] of Object.entries(o.stars)) S.stars[l] = Math.max(S.stars[l] || 0, n);
  for (const k of ['owned', 'skins', 'paid']) S[k] = [...new Set([...a[k], ...b[k]])]; S.seen = [...new Set([...a.seen, ...b.seen])];
  for (const k of ['coins', 'hint', 'erase', 'wand', 'tro']) S[k] = Math.max(a[k], b[k]);
  if (o.pass.m === S.pass.m) { S.pass.p = Math.max(a.pass.p, b.pass.p); S.pass.got = [...new Set([...a.pass.got, ...b.pass.got])]; }
  if (o.col.set > S.col.set || (o.col.set === S.col.set && o.col.n > S.col.n)) S.col = structuredClone(o.col);
  S.serie.best = Math.max(a.serie.best, b.serie.best); S.orb = { lv: Math.max(a.orb.lv, b.orb.lv), best: Math.max(a.orb.best, b.orb.best) }; S.day = structuredClone(a.day.last > b.day.last ? a.day : b.day); S.set = { ...structuredClone(a.set), expert: a.set.expert ?? b.set.expert, mono: a.set.mono ?? b.set.mono }; S.t = Date.now(); return S;
}
