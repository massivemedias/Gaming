import { Sim, TIERS, UNLOCK, DIRS, campaignSpec } from './gen.js';
import { load, dayTier } from './levels.js';
import { Renderer, qmul, qaxis, qnorm, qrot, qslerp } from './render.js';
import { play, buzz, wakeAudio, setSound, setHaptics, canVibrate } from './audio.js';
import { THEMES } from './themes.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const svg = (id, c = '') => `<svg class="${c}"><use href="#i-${id}"/></svg>`;
const ease = { out: t => 1 - (1 - t) ** 3, back: t => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2, io: t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2 };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Sauvegarde ---------- */
const KEY = 'decube', fresh = () => ({
  lv: 1, stars: {}, coins: 60, hint: 5, erase: 3, wand: 3, theme: 'brume', owned: ['brume', 'encre', 'contraste'], runs: {}, seen: [],
  day: { last: '', streak: 0, best: 0 }, free: { tier: 1, mode: 'classique', seed: 1, wins: {} },
  set: { sound: true, haptic: true, glass: 1, speed: 1, zen: false },
});
let S = fresh();
try { const d = JSON.parse(localStorage.getItem(KEY)); if (d) { const f = fresh(); S = { ...f, ...d, set: { ...f.set, ...d.set }, day: { ...f.day, ...d.day }, free: { ...f.free, ...d.free } }; } } catch { /* sauvegarde illisible : on repart à neuf */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* stockage indisponible */ } };
navigator.storage?.persist?.().catch(() => {});

/* ---------- Rendu à la demande ---------- */
let R;
try { R = new Renderer($('#gl')); } catch (e) {
  document.body.innerHTML = '<p style="padding:40px 24px;font-size:18px">Ce navigateur ne gère pas WebGL 2. Mets-le à jour, puis rouvre Décube.</p>'; throw e;
}
let raf = 0, prev = 0, slow = 0, frames = 0; const tweens = new Set(), spin = { x: 0, y: 0 }; let screen = 'home', touching = false;
function tween(ms, fn, done) { const t = { t: 0, ms, fn, done }; tweens.add(t); wake(); return t; }
const wake = () => { if (!raf && !document.hidden) { prev = 0; raf = requestAnimationFrame(frame); } };
function frame(now) {
  raf = 0; const real = prev ? now - prev : 16.7, dt = Math.min(.05, real / 1000); prev = now;
  if (real > 8 && real < 200) { frames++; slow += real; if (frames === 50) { if (slow / 50 > 21 && R.dprCap > 1.25) { R.dprCap = Math.max(1.25, Math.min(R.dprCap, devicePixelRatio) - .4); R.resize(); } frames = slow = 0; } }
  let busy = false;
  for (const t of [...tweens]) { t.t += dt * 1000; const k = Math.min(1, t.t / t.ms); t.fn(k, t.t / 1000); if (k >= 1) { tweens.delete(t); t.done?.(); } busy = true; }
  if (!touching && (Math.abs(spin.x) > .02 || Math.abs(spin.y) > .02)) { turn(spin.x * dt, spin.y * dt); const f = Math.exp(-dt * 4.2); spin.x *= f; spin.y *= f; busy = true; }
  if (screen === 'home' && !calm && !sheetOn) { turn(.32 * dt, 0); busy = true; }
  if (R.step(dt)) busy = true;
  if (R.dirty) { R.draw(); busy = true; }
  if (busy) raf = requestAnimationFrame(frame); else prev = 0;
}
const turn = (x, y) => { R.q = qnorm(qmul(qmul(qaxis(0, 1, 0, x), qaxis(1, 0, 0, y)), R.q)); R.dirty = true; };
addEventListener('resize', () => { R.resize(); wake(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; G && persist(); } else { R.dirty = true; lastTick = performance.now(); wake(); } });
R.onrestore = () => { R.tileKey = []; R.up = false; R.drawBadges(); wake(); };

/* ---------- Partie en cours ---------- */
let G = null, lastTick = 0, combo = 0, comboT = 0;
const today = (o = 0) => { const d = new Date(); d.setDate(d.getDate() + o); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const slotOf = id => id[0];
const MODES = { classique: 'Classique', chrono: 'Chrono', parfait: 'Sans faute', zen: 'Zen' };

async function open(id, mode = 'classique', again = false) {
  const L = await load(id), old = !again && S.runs[slotOf(id)], keep = old && old.id === id && old.mode === mode ? old : null;
  const lv = id[0] === 'c' ? +id.slice(2) : 0;
  G = {
    id, mode, L, lv, sim: new Sim(L, keep?.sim), max: mode === 'parfait' ? 1 : mode === 'zen' || S.set.zen || (lv && lv < 5) ? Infinity : 5,
    miss: keep?.miss || 0, lost: keep?.lost || 0, helped: keep?.helped || false, over: false, armed: false,
    time: mode === 'chrono' ? keep?.time ?? Math.round(20 + L.arrows.length * [2.6, 2.4, 2.2, 2, 1.9][L.spec.tier]) : 0,
  };
  G.poses = G.sim.st.map(s => ({ off: s.off, slide: 0, rev: false, lift: 0, flash: 0, gone: s.gone, thin: 1 }));
  R.states = G.sim.st; R.setLevel(L, G.poses); badges(); R.zoom = 1; R.pan = [0, 0]; R.scale = 1; R.rise = 1;
  return keep;
}
const persist = () => { if (!G || G.over) return; S.runs[slotOf(G.id)] = { id: G.id, mode: G.mode, sim: G.sim.save(), miss: G.miss, lost: G.lost, helped: G.helped, time: G.time }; save(); };
const hearts = () => G.max === Infinity ? Infinity : G.max - G.lost;

function badges() {
  const g = G.L.g, out = [], at = c => { const q = g.cells[c]; return { p: [q.px, q.py, q.pz], n: DIRS[q.d] }; };
  for (const x of G.L.gad.values()) out.push({ ...at(x.c), t: DIRS[x.dir], kind: x.type, text: '', size: .44, flat: true });
  G.L.arrows.forEach((a, i) => {
    const s = G.sim.st[i]; if (s.gone) return; const cells = G.sim.cellsOf(i), c = at(cells[cells.length > 2 ? cells.length >> 1 : 0]), t = DIRS[(g.cells[cells[0]].d + 2) % 6];
    if (s.ice > 0) out.push({ ...c, t, kind: 'ice', text: String(s.ice), size: .42 });
    else if (s.locked) out.push({ ...c, t, kind: 'lock', text: '', size: .42 });
    else if (a.kind === 'bomb') out.push({ ...c, t, kind: 'bomb', text: String(Math.max(0, s.fuse)), size: .45 });
    else if (a.key) out.push({ ...c, t, kind: 'key', text: '', size: .42 });
  });
  R.setBadges(out);
}

function hud() {
  $('#gName').textContent = G.lv ? 'Niveau ' + G.lv : G.id[0] === 'j' ? 'Défi du jour' : MODES[G.mode];
  const t = $('#gTier'); t.textContent = TIERS[G.L.spec.tier]; t.className = G.L.spec.tier >= 2 ? 'hard' : '';
  const h = $('#hearts'), n = hearts();
  h.innerHTML = G.max === Infinity ? '' : Array.from({ length: Math.max(G.max, n) }, (_, i) => svg('heart', i < n ? '' : 'off')).join('');
  h.setAttribute('aria-label', G.max === Infinity ? 'Vies illimitées' : n + ' vies');
  $('#prog').style.transform = `scaleX(${G.sim.removed / G.sim.n})`;
  for (const [b, k] of [['#bHint', 'hint'], ['#bErase', 'erase'], ['#bWand', 'wand']]) { const e = $(b + ' em'); e.textContent = S[k] || '+'; e.className = S[k] ? '' : 'zero'; }
  $('#bErase').classList.toggle('armed', G.armed); $('#tools').hidden = G.lv > 0 && G.lv < 4; clock();
}
function clock() { const c = $('#clock'); if (G.mode !== 'chrono') return void (c.textContent = ''); const s = Math.max(0, Math.ceil(G.time)); c.textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; c.className = s <= 15 ? 'low' : ''; }
setInterval(() => {
  const n = performance.now(), d = (n - lastTick) / 1000; lastTick = n;
  if (!G || G.over || G.mode !== 'chrono' || screen !== 'game' || sheetOn || document.hidden) return;
  G.time -= Math.min(1, d); clock(); if (G.time <= 0) lose('time');
}, 200);
let tipT; function tip(t, ms = 0) { const e = $('#tip'); clearTimeout(tipT); if (t) e.textContent = t; e.classList.toggle('on', !!t); if (ms) tipT = setTimeout(() => e.classList.remove('on'), ms); }

/* ---------- Animations des flèches ---------- */
function run(i, ms, fn, done) {
  const p = G.poses[i]; if (p.tw) tweens.delete(p.tw);
  const g = G; p.tw = tween(ms, (k, t) => { if (g === G) { fn(p, k, t); R.pose(i); } }, () => { p.tw = null; if (g === G) done?.(p); });
}
function flash(i, col, ms = 520) { const g = G, p = G.poses[i]; p.flashCol = col; tween(ms, k => { if (g !== G || p.gone) return; p.flash = 1 - k * k; if (!p.tw) R.pose(i); }, () => { p.flash = 0; if (g === G && !p.gone && !p.tw) R.pose(i); }); }
const cellPos = c => { const q = G.L.g.cells[c]; return [q.px, q.py, q.pz]; };

function fly(i, r) {
  const p = G.poses[i], S1 = R.slots[i]; p.rev = !!r.rev; p.lift = 0;
  const T = r.rev ? S1.b : S1.f, from = p.slide, { s0 } = R.span(i), total = T.edge - s0 + 9.5 + from, v = 8, a = 46, dur = (-v + Math.sqrt(v * v + 2 * a * (total - from))) / a;
  const seq = G.sim.seq(i, r.rev), last = seq[seq.length - 1], col = R.T.arrows[G.L.arrows[i].color]; let popped = false; const head0 = R.span(i).s1;
  run(i, dur * 1000, (q, k, t) => {
    q.slide = from + v * t + a * t * t / 2;
    if (!popped && head0 + q.slide - from > T.edge) { popped = true; const D = DIRS[last.o], c = cellPos(last.c); R.spark([0, 1, 2].map(j => c[j] + D[j] * .5), D, col, 7, 5, 1.1, .15); }
  }, q => { q.gone = true; R.pose(i); });
}
function bump(i, r) {
  const d = r.steps ? R.dist(i, r.steps, r.rev) + .1 : .13, fwd = 55 + r.steps * 26, back = 260;
  run(i, fwd + back, (p, k, t) => { const ms = t * 1000; p.rev = !!r.rev; p.slide = ms < fwd ? d * (ms / fwd) ** 1.6 : d * (1 - ease.out(Math.min(1, (ms - fwd) / back))); }, p => { p.slide = 0; p.rev = false; R.pose(i); });
  flash(i); setTimeout(() => { if (G && !G.poses[r.by]?.gone) flash(r.by, R.T.gold, 420); }, fwd);
}
function wiggle(i) { run(i, 260, (p, k) => { p.slide = Math.sin(k * Math.PI * 4) * .07 * (1 - k); }, p => { p.slide = 0; R.pose(i); }); }

/* ---------- Coups ---------- */
function tap(i) {
  if (!G || G.over || G.sim.st[i].gone) return;
  if (G.armed) return erase(i);
  const r = G.sim.test(i); tutorial('tap', r.kind); R.preview(null);
  if (r.kind === 'ice') { wiggle(i); play('deny'); buzz(12); return tip(`Gelée : encore ${G.sim.st[i].ice} flèche${G.sim.st[i].ice > 1 ? 's' : ''} à sortir`, 1800); }
  if (r.kind === 'locked') { wiggle(i); play('deny'); buzz(12); return tip('Verrouillée : sors la flèche qui porte la clé', 1800); }
  if (r.kind === 'blocked') {
    bump(i, r); G.miss++; play('bump'); buzz(35); combo = 0;
    if (G.max !== Infinity) { G.lost++; hud(); const h = $('#hearts'); h.classList.remove('hit'); void h.offsetWidth; h.classList.add('hit'); if (hearts() <= 0) return lose('hearts'); }
    return persist();
  }
  const now = performance.now(); combo = now - comboT < 1500 ? combo + 1 : 0; comboT = now;
  if (r.kind === 'park') {
    const d = R.dist(i, r.steps), boom = G.sim.park(i, r.steps);
    run(i, 130 + r.steps * 38, (p, k) => { p.lift = 0; p.slide = d * ease.out(k); }, p => { p.slide = 0; p.off += r.steps; R.pose(i); });
    play('park'); buzz(8); badges(); if (boom >= 0) return explode(boom); return persist();
  }
  go(i, r, true);
}
function go(i, r, counts) {
  const ev = G.sim.remove(i, counts); fly(i, r); play('go', combo); buzz(8);
  for (const j of ev.thawed) freed(j, R.T.ice); if (ev.unlocked >= 0) freed(ev.unlocked, R.T.gold);
  badges(); hud();
  if (!G.sim.left) return win(); if (ev.boom >= 0) return explode(ev.boom); persist();
}
function freed(j, col) { const c = G.sim.cellsOf(j); for (const x of c) R.spark(cellPos(x), DIRS[G.L.g.cells[x].d], col, 4, 2.5, .8, .13); flash(j, col, 500); R.pose(j); play('free'); }
function erase(i) {
  G.armed = false; S.erase--; G.helped = true; const cells = G.sim.cellsOf(i), col = R.T.arrows[G.L.arrows[i].color], ev = G.sim.remove(i, false);
  run(i, 200, (p, k) => { p.thin = 1 - k; }, p => { p.gone = true; R.pose(i); }); for (const c of cells) R.spark(cellPos(c), DIRS[G.L.g.cells[c].d], col, 6, 3, 1, .17);
  play('free'); buzz(15); for (const j of ev.thawed) freed(j, R.T.ice); if (ev.unlocked >= 0) freed(ev.unlocked, R.T.gold);
  tip(''); badges(); hud(); if (!G.sim.left) win(); else persist();
}
function wand() {
  if (!S.wand) return shop('wand'); S.wand--; G.helped = true; hud(); const g = G; let n = 0;
  const one = () => { if (g !== G || G.over || !G.sim.left || n++ >= 5) return; const f = G.sim.free().filter(i => G.sim.test(i).kind === 'exit'); if (!f.length) return; combo++; const i = f[(Math.random() * f.length) | 0]; go(i, G.sim.test(i), false); setTimeout(one, 130); };
  one();
}
function hint() {
  if (!S.hint) return shop('hint'); let list = G.sim.free(); if (!list.length) return;
  // Une bombe pressée passe en premier
  let bomb = -1; G.L.arrows.forEach((a, j) => { const s = G.sim.st[j]; if (a.kind === 'bomb' && !s.gone && (bomb < 0 || s.fuse < G.sim.st[bomb].fuse)) bomb = j; });
  if (bomb >= 0) { const want = new Set([bomb]); for (const j of want) { if (G.sim.st[j].gone) continue; const r = G.sim.probe(j); if (r.kind === 'blocked') want.add(r.by); } const l = list.filter(j => want.has(j)); if (l.length) list = l; }
  let best = list[0], bs = -1e9; for (const i of list) { const c = G.sim.cellsOf(i), h = c[c.length - 1], f = R.facing(cellPos(h), DIRS[G.L.g.cells[h].d]); if (f > bs) { bs = f; best = i; } }
  S.hint--; hud(); save(); play('hint');
  const c = G.sim.cellsOf(best), r = G.sim.test(best), g = G, p = G.poses[best]; face(DIRS[G.L.g.cells[r.rev ? c[0] : c[c.length - 1]].d]);
  R.preview({ i: best, steps: r.steps, rev: r.rev, ok: true });
  tween(2200, k => { if (g !== G || p.gone || p.tw) return; p.lift = Math.abs(Math.sin(k * Math.PI * 4)); p.flashCol = R.T.good; p.flash = p.lift * .75; R.pose(best); }, () => { p.lift = p.flash = 0; if (g === G && !p.gone && !p.tw) { R.pose(best); R.preview(null); } });
}
function face(n) { // tourne le cube pour montrer cette face
  const m = qrot(R.q, n), to = [.28, .34, .9], l = Math.hypot(...to), T = to.map(v => v / l), d = m[0] * T[0] + m[1] * T[1] + m[2] * T[2]; if (d > .8) return;
  let ax = [m[1] * T[2] - m[2] * T[1], m[2] * T[0] - m[0] * T[2], m[0] * T[1] - m[1] * T[0]], s = Math.hypot(...ax); if (s < .01) { ax = [0, 1, 0]; s = 1; }
  const a = R.q, b = qnorm(qmul(qaxis(ax[0] / s, ax[1] / s, ax[2] / s, Math.acos(Math.max(-1, d))), a)); spin.x = spin.y = 0; tween(420, k => { R.q = qslerp(a, b, ease.io(k)); R.dirty = true; });
}

/* ---------- Fins de partie ---------- */
function explode(i) { const c = G.sim.cellsOf(i); for (const x of c) R.spark(cellPos(x), DIRS[G.L.g.cells[x].d], R.T.bad, 16, 7, 2.5, .24); play('boom'); buzz([60, 40, 120]); const g = G; tween(420, k => { if (g !== G) return; R.pan = [Math.sin(k * 40) * .25 * (1 - k), Math.cos(k * 34) * .2 * (1 - k)]; R.dirty = true; }, () => { R.pan = [0, 0]; }); lose('boom'); }
function lose(why) {
  G.over = true; R.preview(null); if (why !== 'boom') setTimeout(() => play('lose'), 250); const g = G;
  setTimeout(() => {
    if (g !== G) return;
    const t = { hearts: ['Plus de vies', 'Continue avec 3 vies, ou reprends le cube au début.'], boom: ['Boum', 'La mèche est arrivée au bout. Désamorce-la et continue, ou reprends au début.'], time: ['Temps écoulé', 'Continue avec 45 secondes de plus, ou reprends au début.'] }[why];
    if (G.mode === 'parfait') t[1] = 'En mode sans faute, la première erreur termine la partie.';
    sheet(`<div class="mid"><h2>${t[0]}</h2><p>${t[1]}</p>${G.mode === 'parfait' ? '' : '<button class="cta" id="cont">Continuer</button>'}<button class="${G.mode === 'parfait' ? 'cta' : 'sub'}" id="again">Recommencer</button><button class="sub" id="toHome">Accueil</button></div>`, { lock: true });
    on('#cont', () => { G.over = false; G.helped = true; G.miss += 3; if (G.max !== Infinity) G.lost = Math.min(G.lost, G.max - 3); if (why === 'time') G.time = 45; G.sim.st.forEach((s, j) => { if (G.L.arrows[j].kind === 'bomb' && s.fuse < 12) s.fuse = 12; }); badges(); closeSheet(); hud(); persist(); });
    on('#again', restart); on('#toHome', home);
  }, why === 'boom' ? 750 : 620);
}
async function restart() { const { id, mode } = G; delete S.runs[slotOf(id)]; save(); closeSheet(); await open(id, mode, true); enter(); }
function win() {
  const g = G, L = G.L; G.over = true; R.preview(null); tip(''); const stars = G.miss === 0 && !G.helped ? 3 : G.miss <= 2 ? 2 : 1, tier = L.spec.tier;
  delete S.runs[slotOf(G.id)]; let coins = [10, 15, 25, 40, 60][tier] + stars * 5, extra = '', next, label;
  if (G.lv) {
    if (G.lv >= S.lv) S.lv = G.lv + 1; else if (S.stars[G.lv]) coins = 5; S.stars[G.lv] = Math.max(S.stars[G.lv] || 0, stars); next = 'c:' + (G.lv + 1); label = 'Niveau ' + (G.lv + 1);
    if (coins > 5 && tier >= 2) { S.hint++; S.erase++; if (tier >= 3) S.wand++; extra = `<span>+1 indice, +1 gomme${tier >= 3 ? ', +1 baguette' : ''}</span>`; }
  } else if (G.id[0] === 'j') {
    const d = G.id.slice(2); if (S.day.last !== d) { S.day.streak = S.day.last === today(-1) ? S.day.streak + 1 : 1; S.day.best = Math.max(S.day.best, S.day.streak); S.day.last = d; coins += 40; S.hint++; S.wand++; extra = '<span>+1 indice, +1 baguette</span>'; } else coins = 5;
    label = 'Accueil';
  } else { const k = tier + G.mode; S.free.wins[k] = (S.free.wins[k] || 0) + 1; S.free.seed++; next = `f:${tier}:${S.free.seed}`; label = 'Nouveau cube'; if (G.mode === 'chrono' || G.mode === 'parfait') coins = Math.round(coins * 1.5); if (G.mode === 'zen') coins = Math.round(coins / 2); }
  S.coins += coins; save(); if (next) load(next);
  setTimeout(() => {
    if (g !== G) return; play('win'); buzz([20, 40, 20, 40, 60]); spin.x = 2.4;
    if (!calm) { const c = R.center, cs = R.T.arrows; for (let k = 0; k < 120; k++) { const u = [0, 1, 2].map(() => Math.random() * 2 - 1); R.spark(c.map((v, j) => v + u[j] * R.radius * .5), u, cs[k % cs.length], 1, R.radius * 2.6, 2, .3); } }
    tween(calm ? 200 : 900, k => { if (g === G) { R.burst = ease.out(k); R.dirty = true; } });
  }, 330);
  setTimeout(() => {
    if (g !== G) return;
    const say = G.id[0] === 'j' ? `Série : ${S.day.streak} jour${S.day.streak > 1 ? 's' : ''}` : stars === 3 ? 'Aucune erreur' : G.miss ? `${G.miss} erreur${G.miss > 1 ? 's' : ''}` : 'Avec un coup de main';
    sheet(`<div class="mid"><h2>Cube vidé</h2><p>${say}</p><div class="stars">${[1, 2, 3].map(k => svg('star', k <= stars ? 'on' : '')).join('')}</div><div class="gain">${svg('coin')}<b>+${coins}</b></div>${extra ? `<p>${extra}</p>` : ''}<button class="cta" id="nx">${label}</button>${label === 'Accueil' ? '' : '<button class="sub" id="toHome">Accueil</button>'}</div>`, { lock: true });
    play('coin'); on('#toHome', home); on('#nx', async () => { if (!next) return home(); closeSheet(); const m = G.mode; await open(next, G.lv ? 'classique' : m); enter(); });
  }, 1150);
}

/* ---------- Navigation ---------- */
function show(n) { screen = n; $$('.screen').forEach(e => e.classList.toggle('on', e.id === n)); }
function enter() {
  show('game'); hud(); combo = 0; lastTick = performance.now(); R.shift = -.02; spin.x = spin.y = 0; const g = G, L = G.L;
  R.q = qnorm(qmul(qaxis(1, 0, 0, .5), qaxis(0, 1, 0, -.65))); const q0 = R.q;
  tween(calm ? 1 : 720, k => { if (g !== G) return; R.scale = .55 + .45 * ease.back(k); R.rise = Math.max(0, Math.min(1, (k - .15) / .5)); if (!touching) R.q = qnorm(qmul(q0, qaxis(0, 1, 0, -1.5 * (1 - ease.out(k))))); R.dirty = true; }, () => { R.scale = R.rise = 1; });
  tip(''); if (G.lv) load('c:' + (G.lv + 1));
  if (L.spec.intro && !S.seen.includes(L.spec.intro)) setTimeout(() => g === G && screen === 'game' && intro(L.spec.intro), 650); else tutorial('start');
}
async function start(id, mode) { closeSheet(); await open(id, mode); enter(); }
async function home() {
  closeSheet(); persist(); show('home'); tip(''); spin.x = spin.y = 0; refresh(); await open('c:' + S.lv); if (screen !== 'home') return; R.shift = .1; R.zoom = .86; R.dirty = true; wake();
}
function refresh() {
  $$('[data-coins]').forEach(e => { e.textContent = S.coins; }); $('#playSub').textContent = `Niveau ${S.lv}, ${TIERS[campaignSpec(S.lv).tier].toLowerCase()}`; $('#play span').textContent = S.runs.c?.id === 'c:' + S.lv && S.runs.c.sim.removed ? 'Reprendre' : 'Jouer'; $('#dayDot').hidden = S.day.last === today();
}
$('#play').onclick = () => { play('tap'); if (G?.id === 'c:' + S.lv && !G.over) { R.zoom = 1; enter(); } else start('c:' + S.lv); };
$('#quit').onclick = () => { play('tap'); home(); };
$('#bHint').onclick = () => G && !G.over && hint();
$('#bErase').onclick = () => { if (!G || G.over) return; if (!S.erase) return shop('erase'); G.armed = !G.armed; hud(); tip(G.armed ? 'Touche la flèche à effacer' : ''); };
$('#bWand').onclick = () => G && !G.over && wand();

/* ---------- Panneaux ---------- */
let sheetOn = false, locked = false;
function sheet(html, o = {}) { locked = !!o.lock; sheetOn = true; const s = $('#sheet'); s.innerHTML = html; s.scrollTop = 0; s.classList.add('on'); $('#veil').classList.toggle('on', !o.clear); on('#x', () => { play('tap'); closeSheet(); }); wake(); }
function closeSheet() { sheetOn = locked = false; $('#sheet').classList.remove('on'); $('#veil').classList.remove('on'); lastTick = performance.now(); refresh(); wake(); }
$('#veil').onclick = () => { if (!locked) closeSheet(); };
const on = (s, f) => $$(s).forEach(e => e.addEventListener('click', ev => f(e, ev)));
const head = t => `<div class="head"><h2>${t}</h2><button class="round" id="x" aria-label="Fermer">${svg('close')}</button></div>`;
const seg = (id, list, v, wrap = '') => `<div class="seg ${wrap}" id="${id}">${list.map(([k, n]) => `<button data-v="${k}" class="${String(k) === String(v) ? 'on' : ''}" aria-pressed="${String(k) === String(v)}">${n}</button>`).join('')}</div>`;
const onSeg = (id, f) => on(`#${id} button`, e => { play('tap'); $$(`#${id} button`).forEach(b => { b.classList.toggle('on', b === e); b.setAttribute('aria-pressed', b === e); }); f(e.dataset.v); });

const PANELS = {
  settings() {
    const t = S.set, sw = (k, n, s = '') => `<button class="row" role="switch" data-k="${k}" aria-checked="${t[k]}"><span>${n}${s ? `<small>${s}</small>` : ''}</span><i class="sw"></i></button>`;
    const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent);
    sheet(`${head('Réglages')}${sw('sound', 'Sons')}${canVibrate ? sw('haptic', 'Vibrations') : ''}${sw('zen', 'Vies illimitées', 'Les erreurs ne coûtent plus rien, sauf en mode sans faute')}
      <h3>Transparence du cube</h3>${seg('sGlass', [[0, 'Opaque'], [1, 'Voilé'], [2, 'Clair']], t.glass)}<h3>Vitesse de rotation</h3>${seg('sSpeed', [[0, 'Lente'], [1, 'Normale'], [2, 'Rapide']], t.speed)}
      <h3>Gestes</h3><p style="margin:0">Glisse pour tourner, pince pour zoomer, glisse à deux doigts pour déplacer. Garde le doigt sur une flèche pour voir son trajet sans la lancer.</p>
      ${inApp ? '' : `<h3>Installer sur le téléphone</h3><p style="margin:0">${ios ? 'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ». Le jeu marche ensuite sans réseau.' : 'Menu du navigateur, puis « Installer l\'application ». Le jeu marche ensuite sans réseau.'}</p>${installEv ? '<button class="sub" id="inst">Installer Décube</button>' : ''}`}
      ${screen === 'game' ? '<button class="sub" id="again">Recommencer ce cube</button>' : ''}`);
    on('[role=switch]', e => { const k = e.dataset.k; t[k] = !t[k]; e.setAttribute('aria-checked', t[k]); applySet(); save(); play('tap'); if (k === 'zen' && G && !G.over && G.mode === 'classique') { G.max = t.zen || (G.lv && G.lv < 5) ? Infinity : 5; if (G.max !== Infinity) G.lost = Math.min(G.lost, 4); if (screen === 'game') hud(); } });
    onSeg('sGlass', v => { t.glass = +v; applySet(); save(); }); onSeg('sSpeed', v => { t.speed = +v; save(); }); on('#again', restart); on('#inst', () => installEv?.prompt());
  },
  daily() {
    const d = today(), done = S.day.last === d, alive = done || S.day.last === today(-1);
    sheet(`${head('Défi du jour')}<p class="cap">${new Date().toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })}, ${TIERS[dayTier(d)].toLowerCase()}. Un cube différent chaque jour, qui rapporte 40 pièces de plus.</p>
      <div class="row"><span>Série en cours</span><b>${alive ? S.day.streak : 0} jour${alive && S.day.streak > 1 ? 's' : ''}</b></div><div class="row"><span>Meilleure série</span><b>${S.day.best} jour${S.day.best > 1 ? 's' : ''}</b></div>
      <button class="cta" id="goDay">${done ? 'Rejouer' : 'Relever le défi'}</button>`);
    on('#goDay', () => start('j:' + d, 'classique'));
  },
  free() {
    const F = S.free, info = { classique: 'Cinq vies.', chrono: 'Un temps limité pour vider le cube.', parfait: 'La première erreur termine la partie.', zen: 'Ni vies ni chrono.' };
    const upd = () => { const n = F.wins[F.tier + F.mode] || 0; $('#fInfo').textContent = `${info[F.mode]} ${n ? n + (n > 1 ? ' cubes vidés' : ' cube vidé') + ' dans cette catégorie.' : 'Aucun cube vidé dans cette catégorie.'}`; load(`f:${F.tier}:${F.seed}`); };
    sheet(`${head('Défis')}<h3>Difficulté</h3>${seg('fT', TIERS.map((n, i) => [i, n]), F.tier, 'wrap')}<h3>Règle</h3>${seg('fM', Object.entries(MODES), F.mode)}<p id="fInfo"></p><button class="cta" id="goFree">Lancer un cube</button>`);
    onSeg('fT', v => { F.tier = +v; save(); upd(); }); onSeg('fM', v => { F.mode = v; save(); upd(); }); upd(); on('#goFree', () => start(`f:${F.tier}:${F.seed}`, F.mode));
  },
  levels(_, page = Math.floor((S.lv - 1) / 25)) {
    const a = page * 25 + 1; let h = '';
    for (let l = a; l < a + 25; l++) { const s = S.stars[l] || 0, ok = l <= S.lv || s || l === a || S.stars[l - 1]; h += `<button data-l="${l}" class="${l === S.lv ? 'cur' : ''} ${l % 10 === 0 ? 't3' : l % 5 === 0 ? 't2' : ''}" ${ok ? '' : 'disabled'} aria-label="Niveau ${l}">${l}${s ? `<i>${svg('star').repeat(s)}</i>` : ''}</button>`; }
    sheet(`${head('Niveaux')}<div class="head"><button class="round" id="pv" aria-label="Précédents" ${page ? '' : 'style="visibility:hidden"'}>${svg('back')}</button><b>${a} à ${a + 24}</b><button class="round" id="nx2" aria-label="Suivants">${svg('next')}</button></div><div class="lv">${h}</div>
      <div class="key"><span><i style="color:#f6a400"></i>Difficile</span><span><i style="color:var(--bad)"></i>Extrême</span></div><p class="mid">Le premier niveau de chaque page est toujours ouvert : saute où tu veux.</p>`);
    on('#pv', () => PANELS.levels(0, page - 1)); on('#nx2', () => PANELS.levels(0, page + 1)); on('.lv button', e => { play('tap'); const l = +e.dataset.l; if (l > S.lv) { S.lv = l; save(); } start('c:' + l, 'classique'); });
  },
  themes() {
    sheet(`<div class="head"><h2>Thèmes</h2><div class="head" style="margin:0"><span class="gain" style="margin:0">${svg('coin')}<b>${S.coins}</b></span><button class="round" id="x" aria-label="Fermer">${svg('close')}</button></div></div><div class="th">${THEMES.map(t => { const own = S.owned.includes(t.id); return `<button data-t="${t.id}" class="${t.id === S.theme ? 'on' : ''}" style="background:linear-gradient(${t.gl.bgA},${t.gl.bgB});color:${t.ui[0]}"><div class="dots">${t.gl.arrows.slice(0, 5).map(c => `<i style="background:${c}"></i>`).join('')}</div><span>${t.nom}<b>${t.id === S.theme ? svg('check') : own ? '' : svg('coin') + t.prix}</b></span></button>`; }).join('')}</div>`, { clear: true });
    on('.th button', e => { const t = THEMES.find(x => x.id === e.dataset.t); if (!S.owned.includes(t.id)) { if (S.coins < t.prix) { play('deny'); return void (e.querySelector('span b').textContent = `Il manque ${t.prix - S.coins}`); } S.coins -= t.prix; S.owned.push(t.id); play('coin'); } else play('tap'); S.theme = t.id; save(); applyTheme(); const y = $('#sheet').scrollTop; PANELS.themes(); $('#sheet').scrollTop = y; });
  },
};
on('[data-go]', e => { play('tap'); PANELS[e.dataset.go](); });
function shop(k) {
  const o = { hint: ['Indices', 'Montre une flèche qui peut sortir.', 30], erase: ['Gommes', 'Efface la flèche de ton choix.', 50], wand: ['Baguettes', 'Sort jusqu\'à cinq flèches libres.', 50] }[k];
  sheet(`${head(o[0])}<p>${o[1]}</p><button class="cta" id="buy" ${S.coins < o[2] ? 'disabled style="opacity:.4"' : ''}>3 pour ${o[2]} pièces</button><p class="mid">Tu as ${S.coins} pièces. Chaque cube vidé en rapporte.</p>`);
  on('#buy', () => { if (S.coins < o[2]) return; S.coins -= o[2]; S[k] += 3; save(); play('coin'); closeSheet(); hud(); });
}

const A = 'M20 76H56V34'; const INTRO = {
  wrap: ['Les flèches plient', 'Certaines flèches passent d\'une face à l\'autre. Seule la pointe décide de la sortie.', `<path d="M18 40H58L84 66V92"/><path d="M58 40V14M58 40L18 40" opacity=".2"/>`],
  shape: ['Nouvelles formes', 'Dans un angle rentrant, la flèche grimpe sur le mur au lieu de sortir.', `<path d="M16 84H60V24" /><path d="M46 38L60 22 74 38"/>`],
  two: ['Double pointe', 'Elle peut partir des deux côtés. Un seul doit être libre.', `<path d="M16 52H88M32 36L14 52 32 68M72 36L90 52 72 68"/>`],
  gold: ['Arête dorée', 'Une flèche qui atteint une arête dorée ne sort pas : elle continue sur la face voisine.', `<path d="M52 10V94" stroke="#f6a400" stroke-width="14"/><path d="M12 52H88M74 36L90 52 74 68"/>`],
  ice: ['Flèche gelée', 'Le chiffre indique combien de flèches sortir avant qu\'elle dégèle.', `<circle cx="52" cy="52" r="38" fill="#a9dcf5" stroke="none"/><text x="52" y="68" text-anchor="middle" font-size="46" font-weight="700" fill="#17324a" stroke="none">3</text>`],
  turns: ['Aiguillage', 'La case bleue dévie la flèche dans la direction qu\'elle indique.', `<rect x="12" y="12" width="80" height="80" rx="18" fill="#2f7de1" stroke="none"/><path stroke="#fff" d="M34 70L52 50 70 70M34 48L52 28 70 48"/>`],
  pads: ['Case d\'arrêt', 'La flèche s\'y arrête. Touche-la une deuxième fois pour la faire repartir.', `<rect x="12" y="12" width="80" height="80" rx="18" fill="#d8344c" stroke="none"/><path stroke="#fff" stroke-width="12" d="M40 36V68M64 36V68"/>`],
  locks: ['Clé et cadenas', 'La flèche au cadenas s\'ouvre quand celle qui porte la clé est sortie.', `<path d="M34 48V36a18 18 0 0 1 36 0V48"/><rect x="24" y="46" width="56" height="42" rx="9" fill="currentColor"/>`],
  bombs: ['Bombe', 'Chaque coup raccourcit la mèche. Sors-la avant zéro. Garde le doigt dessus pour voir ce qui la bloque.', `<circle cx="48" cy="58" r="32" fill="currentColor"/><path stroke="#f6a400" d="M70 34L84 20"/>`],
};
function intro(k) { S.seen.push(k); save(); const [t, p, d] = INTRO[k]; sheet(`<div class="mid"><svg class="pic" viewBox="0 0 104 104">${d}</svg><h2>${t}</h2><p>${p}</p><button class="cta" id="ok">Compris</button></div>`, { lock: true }); on('#ok', () => { play('tap'); closeSheet(); }); }
function tutorial(ev, kind) {
  if (!G.lv || G.lv > 4) return;
  if (G.lv === 1) { if (ev === 'start') tip('Touche une flèche pour la faire sortir'); else if (kind === 'blocked') tip('Quelque chose la bloque, essaie une autre'); else if (G.sim.removed === 1) tip('Glisse le doigt pour tourner le cube'); else if (G.sim.removed === 4) tip(''); }
  else if (G.lv === 2 && ev === 'start') tip('Une flèche bloquée doit attendre son tour', 4500);
  else if (G.lv === 3 && ev === 'start') tip('Garde le doigt sur une flèche pour voir son trajet', 5000);
  else if (G.lv === 4 && ev === 'start') tip('Pince pour zoomer. À partir du prochain niveau, tu as 5 vies', 5000);
}

/* ---------- Gestes ---------- */
const cv = $('#gl'), P = new Map(); let hold = null, holdT, moved = false, last = null, vt = 0;
const speed = () => [2.6, 4, 5.8][S.set.speed] / Math.min(R.w, R.h);
function grab(i) { drop(); if (i < 0) return; hold = { i, g: G }; const p = G.poses[i]; if (!p.tw) { p.lift = 1; R.pose(i); wake(); } holdT = setTimeout(() => { if (!hold || moved) return; hold.long = true; const r = G.sim.probe(i), s = G.sim.st[i]; const q = r.kind === 'blocked' && G.L.arrows[i].two ? G.sim.test(i) : r; const good = q.kind !== 'blocked' && !s.locked && !(s.ice > 0); R.preview({ i, steps: q.steps, rev: q.rev, ok: q.kind === 'exit' && good }); if (q.kind === 'blocked') flash(q.by, R.T.gold, 900); buzz(6); wake(); }, 330); }
function drop() { clearTimeout(holdT); if (!hold) return; const { i, g, long } = hold; hold = null; if (g !== G) return; const p = G.poses[i]; p.lift = 0; if (!p.gone && !p.tw) R.pose(i); if (long) R.preview(null); wake(); }
cv.addEventListener('pointerdown', e => {
  wakeAudio(); if (sheetOn || screen !== 'game' || !G) return; try { cv.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  P.set(e.pointerId, [e.clientX, e.clientY]); touching = true; spin.x = spin.y = 0;
  if (P.size === 1) { moved = false; last = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; vt = performance.now(); if (!G.over) grab(R.pick(e.clientX, e.clientY, G.sim.occ)); } else { moved = true; drop(); }
});
cv.addEventListener('pointermove', e => {
  const o = P.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY];
  if (P.size === 1) {
    if (!moved && Math.hypot(n[0] - last.x0, n[1] - last.y0) > 10) { moved = true; drop(); last.x = n[0]; last.y = n[1]; }
    if (moved) {
      const k = speed(), dx = (n[0] - last.x) * k, dy = (n[1] - last.y) * k, t = performance.now(), dt = Math.max(4, t - vt) / 1000; vt = t; turn(dx, dy);
      spin.x = spin.x * .6 + dx / dt * .4; spin.y = spin.y * .6 + dy / dt * .4; last.x = n[0]; last.y = n[1]; wake();
      if (G.lv === 1 && G.sim.removed) tip('');
    }
  } else if (P.size === 2) {
    const other = [...P.entries()].find(([id]) => id !== e.pointerId)[1], d0 = Math.hypot(o[0] - other[0], o[1] - other[1]), d1 = Math.hypot(n[0] - other[0], n[1] - other[1]);
    zoom(d1 / Math.max(20, d0)); const u = R.camZ / R.f * 2 / R.h; R.pan[0] += (n[0] - o[0]) / 2 * u; R.pan[1] -= (n[1] - o[1]) / 2 * u; const m = R.radius; R.pan = R.pan.map(v => Math.max(-m, Math.min(m, v))); R.dirty = true; wake();
  }
  P.set(e.pointerId, n);
});
const zoom = k => { R.zoom = Math.max(.7, Math.min(3.2, R.zoom * k)); if (R.zoom <= 1.02) R.pan = R.pan.map(v => v * .85); R.dirty = true; wake(); };
function up(e) {
  if (!P.delete(e.pointerId)) return; if (P.size) { const [a] = P.values(); last = { x: a[0], y: a[1], x0: a[0], y0: a[1] }; return; }
  touching = false; if (performance.now() - vt > 90) spin.x = spin.y = 0; const m = Math.hypot(spin.x, spin.y); if (m > 9) { spin.x *= 9 / m; spin.y *= 9 / m; }
  const h = hold; drop(); if (h && !moved && !h.long && e.type === 'pointerup' && h.g === G) tap(h.i); wake();
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); if (screen === 'game') zoom(Math.exp(-e.deltaY * .0016)); }, { passive: false });
for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) document.addEventListener(n, e => e.preventDefault());
document.addEventListener('pointerdown', wakeAudio, { capture: true });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (sheetOn && !locked) closeSheet(); else if (screen === 'game' && !sheetOn) home(); } if (screen === 'game' && !sheetOn && e.key.startsWith('Arrow')) { spin.x = { ArrowLeft: -3, ArrowRight: 3 }[e.key] || 0; spin.y = { ArrowUp: -3, ArrowDown: 3 }[e.key] || 0; wake(); } });

/* ---------- Démarrage ---------- */
function applySet() { setSound(S.set.sound); setHaptics(S.set.haptic); R.glassAlpha = [.985, .84, .6][S.set.glass]; R.dirty = true; wake(); }
function applyTheme() {
  const t = THEMES.find(x => x.id === S.theme) || THEMES[0], r = document.documentElement.style;['--ink', '--paper', '--acc', '--on', '--soft'].forEach((k, i) => r.setProperty(k, t.ui[i])); r.setProperty('--bg', t.gl.bgB);
  document.querySelector('meta[name=theme-color]').content = t.gl.bgB; R.setTheme(t); wake();
}
let installEv = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; });
if ('serviceWorker' in navigator && !/[?&]dev/.test(location.search)) navigator.serviceWorker.register('sw.js').catch(() => {});
applyTheme(); applySet();
document.fonts?.load('700 20px "Radio Canada Big"').then(() => { R.tileKey = []; R.drawBadges(); wake(); });
if (/[?&]dev/.test(location.search)) window.__d = { R, S, get G() { return G; }, start, tap, home, PANELS, wake };
home();
