import { Sim, TIERS, UNLOCK, STEP, DIRS } from './gen.js';
import { load, dayTier, lvTier, VER, EXP } from './levels.js';
import { Renderer, GEMS, SKINS, qrot, qmul, qnorm, qaxis } from './render.js';
import { play, buzz, wakeAudio, setSound, setHaptics, canVibrate } from './audio.js';
import { THEMES } from './themes.js';
import * as E from './eco.js';
import { CAP, add, advise } from './orbite.js';
import * as C from './compte.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const svg = (id, c = '') => `<svg class="${c}"><use href="#i-${id}"/></svg>`;
const plur = (n, a, b = a + 's') => `${n} ${n > 1 ? b : a}`;
const ease = { out: t => 1 - (1 - t) ** 3, back: t => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2 };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, today = E.today;

/* ---------- Sauvegarde ---------- */
const KEY = 'decube'; /* ne jamais renommer : c'est la partie des joueurs */ let S;
try { S = E.upgrade(JSON.parse(localStorage.getItem(KEY))); } catch { S = E.fresh(); }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* stockage indisponible */ } };
let syncT; const save = () => { S.t = Date.now(); store(); if (C.account()) { clearTimeout(syncT); syncT = setTimeout(sync, 4000); } };
navigator.storage?.persist?.().catch(() => {});

/* ---------- Rendu à la demande ---------- */
let R;
try { R = new Renderer($('#gl')); } catch (e) {
  document.body.innerHTML = '<p style="padding:40px 24px;font-size:18px">Ce navigateur ne gère pas WebGL 2. Mets-le à jour, puis rouvre Dedalo.</p>'; throw e;
}
let raf = 0, prev = 0, slow = 0, frames = 0, screen = 'home', touching = false, lastInput = performance.now(); const tweens = new Set(), vel = { x: 0, y: 0 };
try { R.dprCap = +localStorage.getItem(KEY + '-dpr') || R.dprCap; R.resize(); } catch { /* valeur par défaut */ }
function tween(ms, fn, done) { const t = { t: 0, ms, fn, done }; tweens.add(t); wake(); return t; }
const wake = () => { if (!raf && !document.hidden) { prev = 0; raf = requestAnimationFrame(frame); } };
let near = false; // cube vu de près : un voile garde le haut de l'écran lisible
function frame(now) {
  raf = 0; const real = prev ? now - prev : 16.7, dt = Math.min(.05, real / 1000);
  // Si l'appareil peine, on baisse la finesse d'un cran et on s'en souvient pour la prochaine fois
  if (prev && real > 5 && real < 120) { frames++; slow += real; if (frames === 40) { if (slow / 40 > 20 && R.dprCap > 1 && !touching) { R.dprCap = Math.max(1, Math.min(R.dprCap, devicePixelRatio) * .75); R.resize(); try { localStorage.setItem(KEY + '-dpr', R.dprCap); } catch { /* tant pis */ } } frames = slow = 0; } }
  prev = now; let busy = false;
  for (const t of [...tweens]) { t.t += dt * 1000; const k = Math.min(1, t.t / t.ms); t.fn(k, t.t / 1000); if (k >= 1) { tweens.delete(t); t.done?.(); } busy = true; }
  if (!touching) {
    if (Math.abs(vel.x) > .03 || Math.abs(vel.y) > .03) { R.turn(vel.x * dt, vel.y * dt); const f = Math.exp(-dt * 2.7); vel.x *= f; vel.y *= f; busy = true; } else vel.x = vel.y = 0;
    if (R.upright(1 - Math.exp(-dt * 3.5))) busy = true;
    if (screen === 'home' && !calm && !sheetOn && Math.abs(vel.x) < .4 && now - lastInput < 30000) { R.turn(.3 * dt, 0); titleT += dt; placeTitle(); busy = true; }
  }
  if (zg) { if (screen !== 'game' || sheetOn) zg = null; else { const r = zg.z / R.zoom, end = Math.abs(Math.log(r)) < .004; zoomAt(end ? r : Math.pow(r, 1 - Math.exp(-dt * 13)), zg.x, zg.y); if (zg.home) R.pan = R.pan.map(v => end ? 0 : v * Math.exp(-dt * 13)); if (end) zg = null; busy = true; } }
  if (R.follow(dt)) busy = true;
  if (R.step(dt)) busy = true;
  if (R.dirty) { R.draw(); busy = true; const n = screen === 'game' && R.zoom > 1.12; if (n !== near) document.body.classList.toggle('near', near = n); }
  if (busy) raf = requestAnimationFrame(frame); else prev = 0;
}
addEventListener('resize', () => { R.resize(); if (G?.orb && screen === 'game') { ringSpots(); V.forEach((v, k) => { [v.x, v.y] = spot(k); }); orbTick(); } if (screen === 'home' && G) frameHome(); wake(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelAnimationFrame(raf); raf = 0; persist(); if (C.account() && S.t > C.synced()) C.push(S, true).catch(() => {}); }
  else { R.dirty = true; lastTick = performance.now(); lastInput = lastTick; if (screen === 'home') refresh(); wake(); }
});
R.onrestore = () => { R.up = false; R.drawBadges(); wake(); };

/* ---------- Partie en cours ---------- */
let G = null, lastTick = 0, combo = 0, comboT = 0;
const slotOf = id => id[0];
const MODES = { classique: 'Classique', chrono: 'Chrono', parfait: 'Sans faute', zen: 'Zen' };

const table = () => S.set.expert ? EXP : VER, full = (id, v = table()) => id[0] !== 'c' || v === VER ? id : `${id}:${v}`; // niveau de campagne dans la bonne table
const solo = () => R.setMono(S.set.mono ?? G?.v > VER);
async function open(id, mode = 'classique', again = false) {
  const run0 = S.runs[slotOf(id)], v = !again && id[0] === 'c' && run0?.id === id ? run0.v || 1 : table(); // une partie commencée garde son cube
  R.setOrbital(id[0] === 'o'); const L = await load(full(id, v)), old = !again && S.runs[slotOf(id)], keep = old && old.id === id && old.mode === mode ? old : null;
  const lv = id[0] === 'c' ? +id.slice(2) : 0;
  G = {
    id, mode, L, lv, v, sim: new Sim(L, keep?.sim), max: mode === 'parfait' ? 1 : id[0] === 'o' || mode === 'zen' || S.set.zen || lv === 1 ? Infinity : 3,
    miss: keep?.miss || 0, lost: keep?.lost || 0, conts: keep?.conts || 0, over: false, armed: false,
    time: mode === 'chrono' ? keep?.time ?? Math.round(20 + L.arrows.length * [2.6, 2.4, 2.2, 2, 1.9][L.spec.tier]) : 0,
  };
  if (id[0] === 'o') { // couleurs vues par l'anneau ; -1 = flèche libre
    const cut = new Set(keep?.orb?.cut || []); G.orb = { tray: [...(keep?.orb?.tray || [])], cut, col: L.arrows.map((a, i) => cut.has(i) ? -1 : a.oc), combo: 0, since: 9, best: keep?.orb?.best || 0, sum: keep?.orb?.sum || 0 };
    L.arrows.forEach((a, i) => { a.color = G.orb.col[i] < 0 ? 6 : a.oc; });
  }
  G.gems = L.arrows.filter(a => a.gem).length;
  G.poses = G.sim.st.map(s => ({ off: s.off, slide: 0, rev: false, lift: 0, flash: 0, gone: s.gone, thin: 1 }));
  if (!lv) G.v = VER; R.states = G.sim.st; solo(); R.setLevel(L, G.poses); badges(); R.zoom = 1; R.pan = [0, 0]; R.scale = 1; R.rise = 1;
  return keep;
}
const persist = () => { if (!G || G.over || !(G.sim.taps || G.sim.removed)) return; S.runs[slotOf(G.id)] = { id: G.id, mode: G.mode, sim: G.sim.save(), miss: G.miss, lost: G.lost, conts: G.conts, time: G.time, ...(G.lv && { v: G.v }), ...(G.orb && { orb: { tray: G.orb.tray, cut: [...G.orb.cut], best: G.orb.best, sum: G.orb.sum } }) }; S.t = Date.now(); store(); };
const starsLeft = () => G.max === Infinity ? Infinity : G.max - G.lost;
const gemsLeft = () => G.L.arrows.filter((a, i) => a.gem && !G.sim.st[i].gone).length;

function badges() {
  const g = G.L.g, out = [], at = c => { const q = g.cells[c]; return { p: [q.px, q.py, q.pz], n: DIRS[q.d] }; };
  for (const x of G.L.gad.values()) out.push({ ...at(x.c), t: DIRS[x.dir], kind: x.type, text: x.type === 'gate' ? String(x.pair) : '', size: .44, flat: true });
  G.L.arrows.forEach((a, i) => {
    const s = G.sim.st[i]; if (s.gone) return; const cells = G.sim.cellsOf(i), c = at(cells[cells.length > 2 ? cells.length >> 1 : 0]), t = DIRS[(g.cells[cells[0]].d + 2) % 6];
    if (s.ice > 0) out.push({ ...c, t, kind: 'ice', text: String(s.ice), size: .42 });
    else if (s.locked) out.push({ ...c, t, kind: 'lock', text: '', size: .42 });
    else if (a.kind === 'bomb') out.push({ ...c, t, kind: 'bomb', text: String(Math.max(0, s.fuse)), size: .45 });
    else if (a.kind === 'num') out.push({ ...c, t, kind: 'num', text: `${a.num}.${a.chain}.${s.locked ? 0 : 1}`, size: .42 });
    else if (G.orb?.cut.has(i)) out.push({ ...c, t, kind: 'free', text: '', size: .36 });
    else if (a.gem) out.push({ ...c, t, kind: 'gem', text: String(S.col.set), size: .36 });
    else if (a.key) out.push({ ...c, t, kind: 'key', text: '', size: .42 });
  });
  R.setBadges(out);
}

const TCLS = ['', '', 't2', 't3', 't4'];
function hud() {
  $('#gName').textContent = G.lv ? 'Niveau ' + G.lv : G.id[0] === 'j' ? 'Défi du jour' : G.orb ? 'Orbite ' + G.id.slice(2) : MODES[G.mode];
  $('#ring').hidden = !G.orb; const t = $('#gTier'); t.textContent = TIERS[G.L.spec.tier]; t.className = TCLS[G.L.spec.tier];
  const h = $('#lives'), n = starsLeft();
  h.innerHTML = G.max === Infinity ? '' : Array.from({ length: Math.max(G.max, n) }, (_, i) => svg('star', i < n ? '' : 'off')).join('');
  h.setAttribute('aria-label', G.max === Infinity ? 'Erreurs illimitées' : plur(n, 'étoile restante', 'étoiles restantes'));
  $('#left').textContent = G.sim.left; $('#gemN').textContent = `${G.gems - gemsLeft()}/${G.gems}`;
  $('#prog').style.transform = `scaleX(${G.sim.removed / G.sim.n})`;
  for (const [b, k] of [['#bHint', 'hint'], ['#bErase', 'erase'], ['#bWand', 'wand']]) { const e = $(b + ' em'); e.textContent = S[k] || '+'; e.className = S[k] ? '' : 'zero'; }
  $('#bErase').classList.toggle('armed', G.armed); $('#tools').hidden = G.lv === 1; clock();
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
  const T = r.rev ? S1.b : S1.f, from = p.slide, { s0 } = R.span(i), total = T.edge - s0 + 9.5 + from, v = 13, a = 95, dur = (-v + Math.sqrt(v * v + 2 * a * (total - from))) / a;
  const seq = G.sim.seq(i, r.rev), last = seq[seq.length - 1], col = R.tint(i); let popped = false; const head0 = R.span(i).s1;
  run(i, dur * 1000, (q, k, t) => {
    q.slide = from + v * t + a * t * t / 2;
    if (!popped && head0 + q.slide - from > T.edge) { popped = true; const D = DIRS[last.o], c = cellPos(last.c); R.spark([0, 1, 2].map(j => c[j] + D[j] * .5), D, col, 7, 5, 1.1, .15); }
  }, q => { q.gone = true; R.pose(i); });
}
function bump(i, r) {
  const d = r.steps ? R.dist(i, r.steps, r.rev) + .1 : .13, fwd = 45 + r.steps * 15, back = 190;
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
  if (r.kind === 'locked') { wiggle(i); play('deny'); buzz(12); const a = G.L.arrows[i]; return tip(a.kind === 'num' ? `Sors d'abord la flèche numéro ${a.num - 1}` : 'Verrouillée : sors la flèche qui porte la clé', 1800); }
  if (r.kind === 'blocked') {
    bump(i, r); G.miss++; play('bump'); buzz(35); combo = 0;
    if (G.max !== Infinity) { G.lost++; hud(); const h = $('#lives'); h.classList.remove('hit'); void h.offsetWidth; h.classList.add('hit'); if (starsLeft() <= 0) return lose('stars'); }
    return persist();
  }
  const now = performance.now(); combo = now - comboT < 1500 ? combo + 1 : 0; comboT = now;
  if (r.kind === 'park') {
    const d = R.dist(i, r.steps), boom = G.sim.park(i, r.steps);
    run(i, 90 + r.steps * 22, (p, k) => { p.lift = 0; p.slide = d * ease.out(k); }, p => { p.slide = 0; p.off += r.steps; R.pose(i); });
    play('park'); buzz(8); badges(); if (boom >= 0) return explode(boom); persist(); return unstick();
  }
  go(i, r, true);
}
function go(i, r, counts) {
  R.preview(null); gem(i); const ev = G.sim.remove(i, counts); fly(i, r); play('go', combo); buzz(8);
  for (const j of ev.thawed) freed(j, R.T.ice); if (ev.unlocked >= 0) freed(ev.unlocked, R.T.gold);
  badges(); hud();
  if (G.orb && collect(i)) { persist(); return lose('full'); }
  if (!G.sim.left) return win(); if (ev.boom >= 0) return explode(ev.boom); persist(); unstick();
}
// Les cubes sont prouvés sans impasse (outils/verifier.mjs). Si jamais plus rien ne pouvait bouger, le jeu dégage lui-même le passage.
function unstick() {
  if (!G || G.over || !G.sim.left || G.sim.free().length) return;
  while (G.sim.left && !G.sim.free().length) {
    const by = {}; let i = G.sim.st.findIndex(s => !s.gone); G.sim.st.forEach((s, j) => { if (s.gone) return; const r = G.sim.test(j); if (r.kind === 'blocked') by[r.by] = (by[r.by] || 0) + 1; });
    for (const j in by) if (by[j] > (by[i] || 0)) i = +j; G.sim.remove(i, false); run(i, 200, (p, k) => { p.thin = 1 - k; }, p => { p.gone = true; R.pose(i); });
  }
  play('free'); tip('Passage dégagé', 2500); badges(); hud(); if (!G.sim.left) win(); else persist();
}
function freed(j, col) { const c = G.sim.cellsOf(j); for (const x of c) R.spark(cellPos(x), DIRS[G.L.g.cells[x].d], col, 4, 2.5, .8, .13); flash(j, col, 500); R.pose(j); play('free'); }
function gem(i) { if (!G.L.arrows[i].gem) return; const c = G.sim.cellsOf(i), x = c[c.length >> 1], k = GEMS[S.col.set % GEMS.length][1].map(h => [1, 3, 5].map(j => parseInt(h.slice(j, j + 2), 16) / 255)); for (const q of k) R.spark(cellPos(x), DIRS[G.L.g.cells[x].d], q, 6, 5, 1.6, .2); setTimeout(() => play('coin'), 60); const e = $('#gemP'); e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); }
function erase(i) {
  R.preview(null); G.armed = false; S.erase--; gem(i); const cells = G.sim.cellsOf(i), col = R.tint(i), ev = G.sim.remove(i, false);
  run(i, 200, (p, k) => { p.thin = 1 - k; }, p => { p.gone = true; R.pose(i); }); for (const c of cells) R.spark(cellPos(c), DIRS[G.L.g.cells[c].d], col, 6, 3, 1, .17);
  play('free'); buzz(15); for (const j of ev.thawed) freed(j, R.T.ice); if (ev.unlocked >= 0) freed(ev.unlocked, R.T.gold);
  tip(''); badges(); hud(); if (!G.sim.left) return win(); persist(); unstick();
}
function wand() {
  if (S.wand) zoomHome();
  if (!S.wand) return shop('wand'); if (G.orb) { if (!G.orb.tray.length) return tip('L\'anneau est déjà vide', 1500); S.wand--; hud(); save(); return relieve(3); } S.wand--; hud(); const g = G; let n = 0;
  const one = () => { if (g !== G || G.over || !G.sim.left || n++ >= 5) return; const f = G.sim.free().filter(i => G.sim.test(i).kind === 'exit'); if (!f.length) return; combo++; const i = f[(Math.random() * f.length) | 0]; go(i, G.sim.test(i), false); setTimeout(one, 130); };
  one();
}
function hint() {
  if (!S.hint) return shop('hint'); let list = G.sim.free(); if (!list.length) return; zoomHome();
  // Une bombe pressée passe en premier
  let bomb = -1; G.L.arrows.forEach((a, j) => { const s = G.sim.st[j]; if (a.kind === 'bomb' && !s.gone && (bomb < 0 || s.fuse < G.sim.st[bomb].fuse)) bomb = j; });
  if (bomb >= 0) { const want = new Set([bomb]); for (const j of want) { if (G.sim.st[j].gone) continue; const r = G.sim.probe(j); if (r.kind === 'blocked') want.add(r.by); } const l = list.filter(j => want.has(j)); if (l.length) list = l; }
  let best = list[0], bs = -1e9; if (G.orb) best = advise(G.sim, G.orb.col, G.orb.tray); else for (const i of list) { const c = G.sim.cellsOf(i), h = c[c.length - 1], f = R.facing(cellPos(h), DIRS[G.L.g.cells[h].d]); if (f > bs) { bs = f; best = i; } }
  S.hint--; hud(); save(); play('hint');
  const c = G.sim.cellsOf(best), r = G.sim.test(best), g = G, p = G.poses[best]; face(DIRS[G.L.g.cells[r.rev ? c[0] : c[c.length - 1]].d]);
  R.preview({ i: best, steps: r.steps, rev: r.rev, ok: true });
  tween(2200, k => { if (g !== G || p.gone || p.tw) return; p.lift = Math.abs(Math.sin(k * Math.PI * 4)); p.flashCol = R.T.good; p.flash = p.lift * .75; R.pose(best); }, () => { p.lift = p.flash = 0; if (g !== G) return; if (!p.gone && !p.tw) R.pose(best); if (!hold?.long) R.preview(null); });
}
function face(n) { // tourne doucement le cube pour amener cette face devant
  const m = qrot(R.goal, n); if (m[2] > .75) return; const T = [.25, .33, .91], d = m[0] * T[0] + m[1] * T[1] + m[2] * T[2];
  let ax = [m[1] * T[2] - m[2] * T[1], m[2] * T[0] - m[0] * T[2], m[0] * T[1] - m[1] * T[0]], l = Math.hypot(...ax); if (l < .02) { ax = [0, 1, 0]; l = 1; }
  vel.x = vel.y = 0; R.goal = qnorm(qmul(qaxis(ax[0] / l, ax[1] / l, ax[2] / l, Math.acos(Math.max(-1, Math.min(1, d)))), R.goal)); R.rate = 8; wake();
}

/* ---------- Orbite : l'anneau ---------- */
let V = [], slots = [], trayT = 0; // V : jetons à l'écran, dans l'ordre de l'anneau
const Q0 = qaxis(1, 0, 0, -.42);
function ringSpots() { slots = $$('#ring i').map(e => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width]; }); }
function ringReset() { V = G?.orb ? G.orb.tray.map(c => ({ c, t: 1, x: 0, y: 0, in: 1 })) : []; R.toks = []; if (!G?.orb) return; ringSpots(); V.forEach((v, k) => { [v.x, v.y] = spot(k); }); ringMood(); orbTick(); }
const spot = k => { const n = Math.max(CAP, V.length), a = slots[0], b = slots[CAP - 1]; if (n === CAP) return slots[k]; const u = k / (n - 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (slots[3][1] - a[1]) * Math.sin(u * Math.PI), a[2]]; };
function ringMood() { const n = G.orb.tray.length; $('#ring').className = n >= CAP - 1 ? 'hot' : n >= CAP - 2 ? 'warm' : ''; }
function orbTick() { // avance tous les jetons ; tourne tant que quelque chose bouge
  if (trayT) return; const g = G; trayT = 1;
  const go = () => tween(1e6, (k, t) => {
    const dt = Math.min(.05, t - (go.t || 0)); go.t = t; if (g !== G || !G.orb) { go.t = 0; trayT = 0; R.toks = []; tweens.forEach(x => x.orb && tweens.delete(x)); return; }
    let move = false; V.forEach((v, k) => {
      const p = spot(k); if (v.in < 1) { v.in = Math.min(1, v.in + dt / .42); const e = ease.out(v.in), u = 1 - e; v.x = u * u * v.from[0] + 2 * u * e * v.via[0] + e * e * p[0]; v.y = u * u * v.from[1] + 2 * u * e * v.via[1] + e * e * p[1]; move = true; if (v.in === 1) { v.pop = 1; if (!v.boom) play('slot', k); if (v.boom) fuse(v.boom); } }
      else if (v.die) { v.die.t = Math.min(1, v.die.t + dt / .2); const e = v.die.t * v.die.t; v.x += (v.die.x - v.x) * Math.min(1, dt * 22); v.y += (v.die.y - 14 * e - v.y) * Math.min(1, dt * 22); move = true; }
      else { const f = 1 - Math.exp(-dt * 16), dx = p[0] - v.x, dy = p[1] - v.y; v.x += dx * f; v.y += dy * f; if (Math.abs(dx) + Math.abs(dy) > .2) move = true; }
      if (v.pop > 0) { v.pop = Math.max(0, v.pop - dt * 4.5); move = true; }
    });
    const w = slots[0][2]; R.toks = V.map(v => ({ c: v.c, x: v.x, y: v.y, s: w * .88 * (v.in < 1 ? .55 + .45 * v.in : 1) * (1 + .25 * Math.sin((v.pop || 0) * Math.PI)) * (v.die ? 1 - .5 * v.die.t : 1), q: v.in < 1 ? qmul(qaxis(0, 1, 0, (1 - v.in) * 7), Q0) : Q0 })); R.dirty = true;
    if (V.some(v => v.die?.t === 1)) V = V.filter(v => !(v.die?.t === 1));
    if (!move) { go.t = 0; trayT = 0; tweens.forEach(x => { if (x.orb) tweens.delete(x); }); }
  }); go().orb = true;
}
function fuse(set) { // trois jetons se rejoignent et éclatent
  const l = V.filter(v => set.ids.includes(v)); if (l.length < 3) return; const x = l.reduce((a, v) => a + v.x, 0) / 3, y = l[1].y; l.forEach(v => { v.die = { t: 0, x, y }; v.boom = null; });
  play('fuse', set.combo); buzz(set.combo > 1 ? [15, 30, 25] : 18); const p = R.unproject(x, y - 10, .9), up = qrot([-R.q[0], -R.q[1], -R.q[2], R.q[3]], [0, 1, .2]); setTimeout(() => { R.spark(p, up, R.T.arrows[l[0].c], 26, R.radius * .9, R.radius * .32, R.radius * .035); R.spark(p, up, [1, 1, 1], 8, R.radius, R.radius * .3, R.radius * .025); wake(); }, 130);
  if (set.combo > 1) { const e = document.createElement('b'); e.className = 'combo'; e.textContent = 'x' + set.combo; e.style.left = x + 'px'; e.style.top = y - 34 + 'px'; $('#ui').append(e); setTimeout(() => e.remove(), 900); }
}
function collect(i) { // une flèche vient de sortir ; renvoie vrai si l'anneau déborde
  const O = G.orb, c = O.col[i]; O.since++; if (c < 0) return false;
  const cells = G.L.arrows[i].body, s = R.project(cellPos(cells[cells.length - 1].c)), a = [Math.max(30, Math.min(R.w - 30, s[0])), s[1]], same = V.filter(v => v.c === c && !v.die && !v.boomed), at = same.length ? V.indexOf(same[same.length - 1]) + 1 : V.length;
  const v = { c, in: 0, from: a, via: [a[0] + (a[0] < R.w / 2 ? -90 : 90), a[1] - 60], x: a[0], y: a[1] }; V.splice(at, 0, v);
  if (add(O.tray, c)) { O.combo = O.since <= 3 ? O.combo + 1 : 1; O.since = 0; O.best = Math.max(O.best, O.combo); O.sum += O.combo; const ids = [...same.slice(-2), v]; ids.forEach(x => { x.boomed = true; }); v.boom = { ids, combo: O.combo }; }
  ringMood(); orbTick(); return O.tray.length >= CAP && G.sim.left > 0;
}
function relieve(n) { // libère des places ; autant de flèches deviennent libres pour que chaque couleur tombe juste
  const O = G.orb, cnt = {}; for (const c of O.tray) cnt[c] = (cnt[c] || 0) + 1; const out = [];
  while (n-- > 0 && O.tray.length) { const c = O.tray.reduce((a, b) => cnt[b] < cnt[a] ? b : a); O.tray.splice(O.tray.indexOf(c), 1); out.push(c); if (!--cnt[c]) delete cnt[c]; }
  for (const c of out) { const v = V.find(x => x.c === c && !x.die && !x.boomed); if (v) { v.in = 1; v.die = { t: 0, x: v.x, y: v.y - 60 }; } }
  for (const c of new Set(out)) { const rest = G.sim.st.map((s, i) => i).filter(i => !G.sim.st[i].gone && O.col[i] === c); let k = (rest.length + (O.tray.filter(x => x === c).length)) % 3; while (k-- > 0 && rest.length) { const i = rest.pop(); O.col[i] = -1; O.cut.add(i); G.L.arrows[i].color = 6; R.key[i] = ''; R.pose(i); } }
  play('free'); badges(); ringMood(); orbTick(); persist();
}

/* ---------- Fins de partie ---------- */
function explode(i) { const c = G.sim.cellsOf(i); for (const x of c) R.spark(cellPos(x), DIRS[G.L.g.cells[x].d], R.T.bad, 16, 7, 2.5, .24); play('boom'); buzz([60, 40, 120]); const g = G; tween(420, k => { if (g !== G) return; R.pan = [Math.sin(k * 40) * .25 * (1 - k), Math.cos(k * 34) * .2 * (1 - k)]; R.dirty = true; }, () => { R.pan = [0, 0]; }); lose('boom'); }
const PRICE = [0, 150, 300, 500];
function lose(why) {
  G.over = true; R.preview(null); if (why !== 'boom') setTimeout(() => play('lose'), 250); const g = G;
  setTimeout(() => {
    if (g !== G) return;
    const strict = G.mode === 'parfait', price = PRICE[Math.min(G.conts, 3)], stake = G.lv > 0 && !S.set.zen, drop = S.serie.n - E.serieBase(S.serie.n);
    const t = { stars: ["Tu n'as plus d'étoiles", `Il reste ${plur(G.sim.left, 'flèche')}.`], boom: ['Boum', 'La mèche est arrivée au bout.'], time: ['Temps écoulé', `Il reste ${plur(G.sim.left, 'flèche')}.`], full: ['L\'anneau est plein', `Il reste ${plur(G.sim.left, 'flèche')}.`] }[why], plus = { stars: '+2 étoiles', boom: 'Rallonger la mèche', time: '+45 secondes', full: 'Libérer 3 places' }[why];
    const risk = stake ? `<div class="risk"><span>${svg('heart')}-1 cœur</span>${drop ? `<span>${svg('flame')}Série : ${S.serie.n} à ${S.serie.n - drop}</span>` : ''}</div>` : '';
    sheet(`<div class="mid"><h2>${t[0]}</h2><p>${strict ? 'En mode sans faute, la première erreur termine la partie.' : t[1]}</p>
      ${strict ? '' : `<button class="cta" id="cont"><span>Continuer</span><small>${plus}, ${price ? price + ' pièces' : 'offert'}</small></button>${price ? `<p>Tu as ${S.coins} pièces.</p>` : ''}`}
      ${risk ? `<p class="or">Si tu abandonnes</p>${risk}` : ''}<div class="two"><button class="sub" id="again">Recommencer</button><button class="sub" id="toHome">Accueil</button></div></div>`, { lock: true });
    on('#cont', e => {
      if (S.coins < price) { play('deny'); return void (e.querySelector('small').textContent = `Il manque ${price - S.coins} pièces`); }
      S.coins -= price; G.conts++; G.over = false; if (G.max !== Infinity) G.lost = Math.max(0, G.max - 2); if (why === 'time') G.time = 45; if (why === 'full') relieve(3);
      const bombs = G.L.arrows.map((a, j) => j).filter(j => G.L.arrows[j].kind === 'bomb' && !G.sim.st[j].gone), need = bombs.reduce((n, j) => n + G.sim.need(j), 0); // toujours assez de mèche pour s'en sortir
      for (const j of bombs) G.sim.st[j].fuse = Math.max(G.sim.st[j].fuse, 12, Math.ceil(need * 1.3) + 5); badges(); closeSheet(); hud(); save(); persist(); play('free');
    });
    const quit = () => { delete S.runs[slotOf(G.id)]; if (stake) { E.loseHeart(S); E.serieLose(S); } save(); };
    on('#again', async () => { const { id, mode } = G; quit(); if (stake && !E.hearts(S).n) return noHearts(() => start(id, mode)); closeSheet(); await open(id, mode, true); enter(); });
    on('#toHome', () => { quit(); home(); });
  }, why === 'boom' ? 750 : 620);
}
let hbT; function noHearts(then) { // plus de cœurs : attendre, en recevoir un, ou faire le plein
  const draw = () => {
    const h = E.hearts(S), g = E.giftsLeft(S), s = Math.ceil(h.wait / 1000);
    if (h.n > 0) { clearInterval(hbT); return then ? then() : closeSheet(); }
    $('#hbW').textContent = `Prochain cœur dans ${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; $('#hbG').hidden = !g; $('#hbG small').textContent = `${plur(g, 'restant')} aujourd'hui`;
  };
  sheet(`${head('Tu n\'as plus de cœurs')}<div class="big">${svg('heart')}</div><p class="mid" id="hbW"></p><button class="cta" id="hbG"><span>Recevoir un cœur</span><small></small></button><button class="sub" id="hbB">Faire le plein, 250 pièces</button><p class="mid">Tu as ${S.coins} pièces. Les défis se jouent sans cœur.</p>`);
  on('#hbG', () => { S.h.left--; E.give(S, { hearts: 1 }); save(); play('free'); draw(); });
  on('#hbB', e => { if (S.coins < 250) { play('deny'); return void (e.textContent = `Il manque ${250 - S.coins} pièces`); } S.coins -= 250; S.h.n = E.HMAX; save(); play('coin'); draw(); });
  clearInterval(hbT); hbT = setInterval(() => $('#hbW') && sheetOn ? draw() : clearInterval(hbT), 1000); draw();
}
async function restart() { const { id, mode } = G; delete S.runs[slotOf(id)]; store(); closeSheet(); await open(id, mode, true); enter(); }

function win() {
  zoomHome(); const g = G, L = G.L, tier = L.spec.tier; G.over = true; R.preview(null); tip(''); delete S.runs[slotOf(G.id)];
  const orbLv = G.orb ? +G.id.slice(2) : 0, stars = Math.max(1, G.conts ? 1 : 3 - G.miss), old = G.lv && S.stars[G.lv]; let coins = E.COINS[tier] * (G.v > VER ? 2 : 1), next, name, chips = [], bonus = null, present = null;
  const loot = () => { // cristaux, pass et trophées
    S.col.n += G.gems; E.passNow(S).p += E.PASSPT[tier]; S.tro += E.TROPH[tier];
    chips.push(['gem', '+' + G.gems, 'cristaux'], ['ticket', '+' + E.PASSPT[tier], 'pass'], ['cup', '+' + E.TROPH[tier], 'trophées']);
  };
  if (G.lv) {
    if (old) coins = 20; else { loot(); bonus = E.serieWin(S); chips.push(['flame', S.serie.n || 30, 'série']); }
    if (G.lv >= S.lv) S.lv = G.lv + 1; S.stars[G.lv] = Math.max(old || 0, stars); next = 'c:' + (G.lv + 1); name = 'Niveau ' + (G.lv + 1); present = E.gift(S, G.lv);
  } else if (G.id[0] === 'j') {
    const d = G.id.slice(2); name = 'Accueil';
    if (S.day.last !== d) { S.day.streak = S.day.last === today(-1) ? S.day.streak + 1 : 1; S.day.best = Math.max(S.day.best, S.day.streak); S.day.last = d; coins += 150; bonus = { hint: 1, wand: 1 }; E.give(S, bonus); loot(); chips.push(['flame', S.day.streak, S.day.streak > 1 ? 'jours' : 'jour']); } else coins = 20;
  } else if (orbLv) {
    next = 'o:' + (orbLv + 1); name = 'Orbite ' + (orbLv + 1); S.orb.best = Math.max(S.orb.best, G.orb.best);
    if (orbLv >= S.orb.lv) { S.orb.lv = orbLv + 1; coins += Math.min(200, G.orb.sum * 4); loot(); chips.push(['flame', 'x' + G.orb.best, 'enchaînés']); } else coins = 20;
  } else {
    const k = tier + G.mode; S.free.wins[k] = (S.free.wins[k] || 0) + 1; S.free.seed++; next = `f:${tier}:${S.free.seed}`; name = 'Nouveau cube';
    coins = Math.round(coins * (G.mode === 'chrono' || G.mode === 'parfait' ? .9 : G.mode === 'zen' ? .3 : .6)); if (G.mode !== 'zen') loot();
  }
  S.coins += coins; save(); if (next) load(full(next));
  setTimeout(() => {
    if (g !== G) return; play('win'); buzz([20, 40, 20, 40, 60]); vel.x = 2.4;
    if (!calm) { const c = R.center, cs = R.T.arrows; for (let k = 0; k < 120; k++) { const u = [0, 1, 2].map(() => Math.random() * 2 - 1); R.spark(c.map((v, j) => v + u[j] * R.radius * .5), u, cs[k % cs.length], 1, R.radius * 2.6, 2, .3 * R.radius / 4.5); } }
    tween(calm ? 200 : 650, k => { if (g === G) { R.burst = ease.out(k); R.dirty = true; } });
  }, 170);
  setTimeout(() => {
    if (g !== G) return; const mult = coins >= 40;
    sheet(`<div class="mid"><h2>${stars === 3 ? 'Parfait' : 'Cube vidé'}</h2><div class="stars">${[1, 2, 3].map(k => svg('star', k <= stars ? 'on' : '')).join('')}</div>
      <div class="gain">${svg('coin')}<b id="cn">${coins}</b></div>${mult ? `<div class="gauge" id="gauge">${[2, 3, 5, 3, 2].map(v => `<i>x${v}</i>`).join('')}<u></u></div>` : ''}
      ${chips.length ? `<div class="chips">${chips.map(([i, n, t]) => `<div>${i === 'gem' ? gemSvg(S.col.set) : svg(i)}<b>${n}</b>${t}</div>`).join('')}</div>` : ''}${bonus ? `<p class="bonus">Bonus : ${E.label(bonus)}</p>` : ''}
      <button class="cta" id="nx">${mult ? 'Multiplier' : name}</button><button class="sub" id="toHome">${mult ? 'Passer' : 'Accueil'}</button></div>`, { lock: true });
    play('coin'); let done = !mult, pos = 0; const go = async () => { if (present) { const x = present; present = null; return unwrap(x, go); } if (!next) return home(); const m = G.mode; if (G.lv && !S.set.zen && !E.hearts(S).n) return noHearts(() => start(next)); closeSheet(); await open(next, G.lv ? 'classique' : m); enter(); };
    if (mult) { const u = $('#gauge u'), t0 = performance.now(), mv = n => { if (done || !u.isConnected) return; pos = (1 - Math.cos((n - t0) / 620 * Math.PI)) / 2; u.style.left = pos * 100 + '%'; requestAnimationFrame(mv); }; requestAnimationFrame(mv); }
    if (name === 'Accueil' && !mult) $('#toHome').hidden = true;
    const settle = x => { done = true; $('#nx').textContent = name; $('#toHome').textContent = 'Accueil'; if (name === 'Accueil') $('#toHome').hidden = true; if (x > 1) { S.coins += coins * (x - 1); save(); play('free'); buzz(20); const z = [...$('#gauge').children][[2, 3, 5, 3, 2].indexOf(x) + (pos > .5 && x < 5 ? (x === 2 ? 4 : 2) : 0)]; z.classList.add('on'); const a = coins, b = coins * x; tween(500, k => { const e = $('#cn'); if (e) e.textContent = Math.round(a + (b - a) * ease.out(k)); }); } };
    on('#nx', () => { if (done) return go(); settle(pos < .27 ? 2 : pos < .44 ? 3 : pos <= .56 ? 5 : pos <= .73 ? 3 : 2); });
    on('#toHome', () => { if (!done) return settle(1); if (present) { const x = present; present = null; return unwrap(x, home); } home(); });
  }, 760);
}

/* ---------- Cadeaux tous les 20 niveaux ---------- */
function unwrap(x, then) {
  play('win'); buzz([20, 40, 60]); const neuf = Object.keys(UNLOCK).find(k => UNLOCK[k] === x.l + 1 && !S.seen.includes(k)), up = S.lv === x.l + 1 ? `<p class="up"><b>Palier ${x.l / STEP + 1}</b> Les cubes deviennent plus durs.${neuf ? ` Nouveau : ${INTRO[neuf][0].toLowerCase()}.` : ''}</p>` : '';
  if (x.r) { sheet(`<div class="mid"><h2>Cadeau</h2><div class="big">${svg('gift')}</div><p class="bonus">${E.label(x.r)}</p>${up}<button class="cta" id="ok">Continuer</button></div>`, { lock: true }); return on('#ok', then); }
  const t = THEMES.find(q => q.id === x.theme);
  sheet(`<div class="mid"><h2>Tu as gagné</h2><div class="won" style="background:linear-gradient(${t.gl.bgA},${t.gl.bgB});color:${t.ui[0]}">${skinSvg(x.skin, t.gl.arrows)}<b>Thème ${t.nom}</b><b>Flèches ${SKINS[x.skin].nom}</b></div>${up}<button class="cta" id="use">Utiliser</button><button class="sub" id="ok">Plus tard</button></div>`, { lock: true });
  on('#use', () => { S.theme = x.theme; S.skin = x.skin; save(); applyTheme(); then(); }); on('#ok', then);
}
// Petit dessin d'un style de flèche, dans les couleurs données
function skinSvg(id, c) {
  const K = SKINS[id], w = K.w * 50, one = (y, col) => {
    const d = `M8 ${y}H78`, line = (sw, st, x = '') => `<path d="${d}" stroke="${st}" stroke-width="${sw}" ${x}/>`, hd = `<path d="M76 ${y - K.hw * 32}L${76 + K.hl * 44} ${y}L76 ${y + K.hw * 32}z" fill="${col}" stroke="${col}" stroke-width="3"/>`;
    const over = { ruban: line(w * .62, '#fff', 'opacity=".55"') + line(w * .4, col), raye: line(w, '#fff', 'opacity=".72" stroke-dasharray="7 7" stroke-linecap="butt"'), neon: line(w * .42, '#fff', 'opacity=".9"'), bois: line(w * .16, '#3a1c08', 'opacity=".45" stroke-dasharray="22 5 9 4"') + `<g transform="translate(6 ${w * .27})">${line(w * .1, '#3a1c08', 'opacity=".4" stroke-dasharray="12 6 20 5"')}</g>`, tricot: Array.from({ length: 9 }, (_, i) => `<path d="M${10 + i * 7.5} ${y - w * .4}l5 ${w * .4}l-5 ${w * .4}" stroke="#000" stroke-width="1.6" opacity=".32"/>`).join(''), chrome: `<g transform="translate(0 ${-w * .2})">${line(w * .2, '#fff', 'opacity=".85"')}</g>`, cristal: line(w * .3, '#fff', 'opacity=".5" stroke-dasharray="10 4" stroke-linecap="butt"'), ecailles: Array.from({ length: 10 }, (_, i) => `<path d="M${9 + i * 7} ${y - w * .42}q6 ${w * .42} 0 ${w * .84}" stroke="#000" stroke-width="1.5" opacity=".3"/>`).join(''), paillettes: Array.from({ length: 16 }, (_, i) => `<circle cx="${9 + i * 4.4}" cy="${y + ((i * 37) % 9 - 4) / 9 * w * .8}" r="${i % 3 ? .9 : 1.5}" fill="#fff" stroke="none" opacity=".85"/>`).join('') }[id] || '';
    return (id === 'perles' ? line(w * 1.05, col, 'stroke-dasharray="0 9.500"') : line(w, col)) + hd + over;
  };
  return `<svg class="sk" viewBox="0 0 104 64" style="stroke-width:0">${one(18, c[0])}${one(46, c[1])}</svg>`;
}

/* ---------- Navigation ---------- */
function show(n) { screen = n; if (n !== 'home') R.title = null; $$('.screen').forEach(e => e.classList.toggle('on', e.id === n)); }
function enter() {
  show('game'); hud(); combo = 0; lastTick = performance.now(); R.shift = G.orb ? .1 : -.02; vel.x = vel.y = 0; const g = G, L = G.L;
  R.aim(-1.7, .3); if (calm) R.aim(-.65, .5); else { R.aim(-.65, .5, false); R.rate = 7; }
  tween(calm ? 1 : 460, k => { if (g !== G) return; R.scale = .55 + .45 * ease.back(k); R.rise = Math.max(0, Math.min(1, (k - .15) / .5)); R.dirty = true; }, () => { R.scale = R.rise = 1; });
  tip(''); ringReset();
  if (G.orb && !S.seen.includes('orbite')) setTimeout(() => g === G && screen === 'game' && intro('orbite'), 650);
  else if (news(L).length || (G.v > VER && !S.seen.includes('expert'))) setTimeout(() => g === G && screen === 'game' && explain(L), 650); else tutorial('start');
}
// Tout ce que ce cube contient et qui n'a jamais été expliqué, une fiche à la fois
const news = L => ['shape', 'two', 'gold', 'ice', 'turns', 'pads', 'locks', 'bombs', 'chain', 'gates'].filter(k => (k === 'shape' ? L.spec.intro === k : L.spec[k]) && !S.seen.includes(k));
const explain = L => { const k = G.v > VER && !S.seen.includes('expert') ? 'expert' : news(L)[0]; if (k) intro(k, () => explain(L)); };
async function start(id, mode) {
  if (id[0] === 'c' && !S.set.zen && !E.hearts(S).n && S.runs.c?.id !== id) return noHearts(() => start(id, mode));
  closeSheet(); await open(id, mode); enter();
}
// Titre en relief : suit la place du h1, se balance doucement, et sa flèche part quand on touche Jouer
let titleT = 0, titleFly = 0;
function placeTitle() {
  if (screen !== 'home' || document.body.classList.contains('peek')) { R.title = null; return; }
  const b = $('h1').getBoundingClientRect(), t = titleT; R.title = { x: b.left + b.width / 2, y: b.top + b.height * .54, w: Math.min(b.width * .8, 330, b.height * 3), q: qmul(qaxis(0, 1, 0, calm ? 0 : Math.sin(t * .9) * .16), qaxis(1, 0, 0, -.3 + (calm ? 0 : Math.sin(t * .7) * .05))), fly: titleFly }; R.dirty = true;
}
function frameHome() { // centre le cube dans l'espace libre entre le titre et les boutons
  const b = $('#hole').getBoundingClientRect(); R.pan = [0, 0]; R.shift = 0; R.zoom = 1; R.cam(); const px = R.radius * R.f * R.h / 2;
  R.zoom = Math.max(.3, Math.min(1.2, Math.min(b.height * 1.12, R.w * .98) / 2 * R.camZ / px)); R.cam(); R.shift = (R.h / 2 - (b.top + b.height / 2)) * R.camZ / px; R.dirty = true; placeTitle();
}
async function home() {
  closeSheet(); persist(); V = []; R.toks = []; show('home'); tip(''); vel.x = vel.y = 0; lastInput = performance.now(); refresh(); await open('c:' + S.lv); if (screen !== 'home') return;
  frameHome(); wake(); if (ready) { arrears(); setTimeout(update, 400); }
}
const gemSvg = k => { const c = GEMS[k % GEMS.length][1]; return `<svg viewBox="0 0 24 24" style="stroke:none"><path d="M4 8.500l4-4.500h8l4 4.500L12 21z" fill="${c[1]}"/><path d="M4 8.500l4-4.500 1 4.500zM9 8.500h6L12 21z" fill="${c[0]}"/><path d="M8 4h8l-1 4.500H9z" fill="${c[2]}"/></svg>`; };
function refresh() {
  const h = E.hearts(S), a = C.account(), serieNext = E.SERIE.find(x => x[0] > S.serie.n)[0], col = E.COL.find((x, i) => S.col.n < x[0]) || E.COL.at(-1), pn = E.passNow(S), pz = E.PASS.find(x => pn.p < x[0]) || E.PASS.at(-1), rk = E.rank(S.tro);
  $$('[data-coins]').forEach(e => { e.textContent = S.coins; }); $('#hN').textContent = S.set.zen ? 'Libre' : h.n;
  $('#hT').textContent = S.set.zen || !h.wait ? '' : `${Math.ceil(h.wait / 60000)} min`;
  const lt = lvTier(S.lv, S.runs.c?.id === 'c:' + S.lv ? S.runs.c.v || 1 : table()); $('#playSub').textContent = `Niveau ${S.lv}, ${TIERS[lt].toLowerCase()}${S.set.expert ? ', Expert' : ''}`; $('#play').className = 'cta ' + TCLS[lt]; $('#play span').textContent = S.runs.c?.id === 'c:' + S.lv ? 'Reprendre' : 'Jouer'; $('#dayDot').hidden = S.day.last === today(); $('#orbDot').hidden = S.seen.includes('orbite');
  const tile = (id, txt, k, dot) => { const e = $(id); e.querySelector('b').textContent = txt; e.querySelector('u').style.transform = `scaleX(${Math.min(1, k)})`; e.classList.toggle('dot', dot); };
  tile('#tSerie', S.serie.n, S.serie.n / serieNext, false); tile('#tCol', S.col.n, S.col.n / col[0], E.colReady(S) >= 0); tile('#tPass', pn.p, pn.p / pz[0], E.passReady(S) >= 0); tile('#tLigue', S.tro, rk.next ? (S.tro - rk.from) / (rk.next - rk.from) : 1, false);
  $('#gemI').innerHTML = $('#gemH').innerHTML = gemSvg(S.col.set); $('#tLigue svg').style.color = rk.col; $('#acc').hidden = !!a;
}
setInterval(() => { if (screen === 'home' && !sheetOn && !document.hidden) refresh(); }, 20000);

/* ---------- Compte ---------- */
let syncing = false;
async function sync() {
  if (!C.account() || syncing || !navigator.onLine) return; syncing = true;
  try {
    const d = await C.pull(), cloud = d && E.upgrade(d);
    if (cloud && cloud.t > C.synced() && cloud.t !== S.t) adopt(E.merge(S, cloud));
    if (!cloud || S.t !== cloud.t) { store(); await C.push(S); }
  } catch { /* hors ligne ou session expirée : on réessaiera */ } syncing = false;
}
function adopt(N) { const lv = S.lv, th = S.theme; Object.keys(S).forEach(k => delete S[k]); Object.assign(S, N); S.theme = S.owned.includes(th) ? th : S.theme; store(); applyTheme(); refresh(); if (screen === 'home' && !sheetOn && lv !== S.lv) home(); else if (screen === 'home') refresh(); }
function signIn() { if (!navigator.onLine) return tip('Il faut du réseau pour se connecter', 2500); persist(); store(); C.login(); }
function welcome() {
  S.seen.push('compte'); store();
  sheet(`<div class="mid"><h2>Bienvenue</h2><p>Avec ton compte Google, ta partie te suit d'un appareil à l'autre. Ton prénom apparaît dans la ligue.</p><button class="cta" id="g1">Continuer avec Google</button><button class="sub" id="g2">Jouer sans compte</button></div>`, { lock: true });
  on('#g1', signIn); on('#g2', () => { play('tap'); closeSheet(); });
}

// Avant le tout premier cube
function choose() {
  sheet(`<div class="mid"><h2>Choisis ta difficulté</h2><button class="sub pick" id="dN"><b>Normal</b><small>84 flèches pour commencer, en couleurs</small></button><button class="cta pick" id="dX"><b>Expert</b><small>Plus de 360 flèches, toutes de la même couleur</small></button><p>Tu peux changer dans les réglages.</p></div>`);
  const go = x => { S.set.expert = x; if (x) S.seen.push('expert', 'tresse'); save(); play('tap'); start('c:' + S.lv); }; on('#dN', () => go(false)); on('#dX', () => go(true));
}
// Un ancien cube est en cours alors que de nouveaux cubes Expert viennent d'arriver : on propose, on n'efface rien d'office
const late = () => S.set.expert && !S.seen.includes('tresse') && S.runs.c?.id === 'c:' + S.lv && S.runs.c.v !== EXP;
function finish() {
  sheet(`<div class="mid"><h2>Nouveaux cubes Expert</h2><p>Les flèches sont tordues, mélangées dans tous les sens, et presque toutes bloquées. Beaucoup plus dur.</p><button class="cta" id="dX">Nouveau cube maintenant</button><button class="sub" id="dN">Finir mon cube d'abord</button></div>`);
  const id = 'c:' + S.lv, ok = () => { play('tap'); S.seen.push('expert', 'tresse'); save(); };
  on('#dX', async () => { ok(); if (!S.set.zen && !E.hearts(S).n) return noHearts(() => start(id)); closeSheet(); await open(id, 'classique', true); enter(); }); on('#dN', () => { ok(); start(id); });
}
// Niveaux déjà réussis avant l'arrivée des cadeaux : on les remet au retour à l'accueil
function arrears() { if (sheetOn || screen !== 'home') return; for (let l = STEP; l <= 400; l += STEP) if (S.stars[l]) { const x = E.gift(S, l); if (x) { save(); return unwrap(x, () => { closeSheet(); arrears(); }); } } }
$('#play').onclick = () => { play('tap'); if (S.set.expert == null || late()) return launch(); if (!calm) { play('go', 4); tween(260, k => { titleFly = 9 * k * k; placeTitle(); }, () => { titleFly = 0; }); setTimeout(launch, 170); } else launch(); };
const launch = () => { if (S.set.expert == null) return choose(); if (late()) return finish(); if (G?.id === 'c:' + S.lv && !G.over) { R.zoom = 1; enter(); } else start('c:' + S.lv); };
$('#quit').onclick = () => { play('tap'); home(); };
$('#bHint').onclick = () => G && !G.over && hint();
$('#bErase').onclick = () => { if (!G || G.over) return; if (!S.erase) return shop('erase'); G.armed = !G.armed; hud(); tip(G.armed ? 'Touche la flèche à effacer' : ''); };
$('#bWand').onclick = () => G && !G.over && wand();

/* ---------- Panneaux ---------- */
let sheetOn = false, locked = false;
function sheet(html, o = {}) { if (!o.low && $('#sheet').classList.contains('low')) unframe(); $('#sheet').classList.toggle('low', !!o.low); document.body.classList.toggle('peek', !!o.low); placeTitle(); locked = !!o.lock; sheetOn = true; const s = $('#sheet'); s.innerHTML = html; s.scrollTop = 0; s.classList.add('on'); $('#veil').classList.toggle('on', !o.clear); on('#x', () => { play('tap'); closeSheet(); }); wake(); }
// Pendant le choix d'un thème, le cube se place dans la partie visible de l'écran
function frameTop() { const top = 80, h = R.h - $('#sheet').offsetHeight - top; if (h < 90) return; R.pan = [0, 0]; R.shift = 0; R.zoom = 1; R.cam(); const px = R.radius * R.f * R.h / 2; R.zoom = Math.max(.25, Math.min(h * 1.08, R.w * .98) / 2 * R.camZ / px); R.cam(); R.shift = (R.h / 2 - (top + h / 2)) * R.camZ / px; R.dirty = true; wake(); }
function unframe() { document.body.classList.remove('peek'); placeTitle(); if (screen === 'home') frameHome(); else { R.shift = G?.orb ? .1 : -.02; R.zoom = 1; R.pan = [0, 0]; } R.dirty = true; }
function closeSheet() { if ($('#sheet').classList.contains('low')) unframe(); sheetOn = locked = false; $('#sheet').classList.remove('on'); $('#veil').classList.remove('on'); lastTick = performance.now(); refresh(); wake(); }
$('#veil').onclick = () => { if (!locked) closeSheet(); };
const on = (s, f) => $$(s).forEach(e => e.addEventListener('click', ev => f(e, ev)));
const head = t => `<div class="head"><h2>${t}</h2><button class="round" id="x" aria-label="Fermer">${svg('close')}</button></div>`;
const seg = (id, list, v, wrap = '') => `<div class="seg ${wrap}" id="${id}">${list.map(([k, n]) => `<button data-v="${k}" class="${String(k) === String(v) ? 'on' : ''}" aria-pressed="${String(k) === String(v)}">${n}</button>`).join('')}</div>`;
const onSeg = (id, f) => on(`#${id} button`, e => { play('tap'); $$(`#${id} button`).forEach(b => { b.classList.toggle('on', b === e); b.setAttribute('aria-pressed', b === e); }); f(e.dataset.v); });

const PANELS = {
  settings() {
    const acc = C.account(), t = S.set, sw = (k, n, s = '') => `<button class="row" role="switch" data-k="${k}" aria-checked="${t[k]}"><span>${n}${s ? `<small>${s}</small>` : ''}</span><i class="sw"></i></button>`;
    const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone, ios = /iPhone|iPad/.test(navigator.userAgent);
    sheet(`${head('Réglages')}${acc ? `<label class="row"><span>Compte Google<small>Partie sauvegardée en ligne</small></span><input id="pseudo" maxlength="20" value="${acc.name.replace(/[&"<>]/g, '')}" aria-label="Prénom affiché dans la ligue"></label>` : '<button class="sub" id="g1" style="margin:0 0 8px">Continuer avec Google</button>'}${sw('sound', 'Sons')}${canVibrate ? sw('haptic', 'Vibrations') : ''}${sw('zen', 'Mode tranquille', 'Erreurs et cœurs illimités, sauf en mode sans faute')}
      <h3>Difficulté</h3>${seg('sDur', [[0, 'Normal'], [1, 'Expert']], +!!t.expert)}<p style="margin:8px 0 0">Expert : plus de 360 flèches tordues et emmêlées par cube, et des pièces en double. Le changement compte à partir du prochain cube.</p>
      <button class="row" role="switch" id="mono" aria-checked="${!!(t.mono ?? t.expert)}"><span>Une seule couleur de flèches</span><i class="sw"></i></button>
      <button class="sub" id="thm">Thèmes et flèches</button><h3>Transparence du cube</h3>${seg('sGlass', [[0, 'Opaque'], [1, 'Voilé'], [2, 'Clair']], t.glass)}<h3>Vitesse de rotation</h3>${seg('sSpeed', [[0, 'Lente'], [1, 'Normale'], [2, 'Rapide']], t.speed)}
      <h3>Gestes</h3><p style="margin:0">Glisse pour tourner, pince pour zoomer, glisse à deux doigts pour déplacer. Garde le doigt sur une flèche pour voir son trajet sans la lancer.</p>
      ${inApp ? '' : `<h3>Installer sur le téléphone</h3><p style="margin:0">${ios ? 'Dans Safari : bouton Partager, puis « Sur l\'écran d\'accueil ». Le jeu marche ensuite sans réseau.' : 'Menu du navigateur, puis « Installer l\'application ». Le jeu marche ensuite sans réseau.'}</p>${installEv ? '<button class="sub" id="inst">Installer Dedalo</button>' : ''}`}
      ${screen === 'game' ? '<button class="sub" id="again">Recommencer ce cube</button>' : ''}${acc ? '<button class="sub" id="gout">Se déconnecter</button>' : ''}`);
    on('#thm', () => { play('tap'); PANELS.themes(); }); on('#g1', signIn); on('#gout', () => { C.logout(); refresh(); PANELS.settings(); }); $('#pseudo')?.addEventListener('change', e => { C.rename(e.target.value); save(); });
    onSeg('sDur', v => { t.expert = !!+v; if (t.expert) S.seen.push('expert', 'tresse'); $('#mono').setAttribute('aria-checked', !!(t.mono ?? t.expert)); save(); if (screen === 'home' && S.runs.c?.id !== 'c:' + S.lv) open('c:' + S.lv).then(() => { if (screen === 'home') frameHome(); }); });
    on('#mono', e => { t.mono = !(t.mono ?? t.expert); e.setAttribute('aria-checked', t.mono); solo(); save(); play('tap'); wake(); });
    on('[data-k]', e => { const k = e.dataset.k; t[k] = !t[k]; e.setAttribute('aria-checked', t[k]); applySet(); save(); play('tap'); if (k === 'zen' && G && !G.over && G.mode === 'classique') { G.max = t.zen || G.lv === 1 ? Infinity : 3; if (G.max !== Infinity) G.lost = Math.min(G.lost, 2); if (screen === 'game') hud(); } });
    onSeg('sGlass', v => { t.glass = +v; applySet(); save(); }); onSeg('sSpeed', v => { t.speed = +v; save(); }); on('#again', restart); on('#inst', () => installEv?.prompt());
  },
  daily() {
    const d = today(), done = S.day.last === d, alive = done || S.day.last === today(-1);
    sheet(`${head('Défi du jour')}<p class="cap">${new Date().toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' })}, ${TIERS[dayTier(d)].toLowerCase()}. Un cube différent chaque jour, avec 150 pièces, un indice et une baguette en plus.</p>
      <div class="row"><span>Série en cours</span><b>${alive ? S.day.streak : 0} jour${alive && S.day.streak > 1 ? 's' : ''}</b></div><div class="row"><span>Meilleure série</span><b>${S.day.best} jour${S.day.best > 1 ? 's' : ''}</b></div>
      <button class="cta" id="goDay">${done ? 'Rejouer' : 'Relever le défi'}</button>`);
    on('#goDay', () => start('j:' + d, 'classique'));
  },
  free() {
    const F = S.free, info = { classique: 'Trois erreurs permises.', chrono: 'Un temps limité pour vider le cube.', parfait: 'La première erreur termine la partie.', zen: 'Ni erreurs ni chrono.' };
    const upd = () => { const n = F.wins[F.tier + F.mode] || 0; $('#fInfo').textContent = `${info[F.mode]} ${n ? n + (n > 1 ? ' cubes vidés' : ' cube vidé') + ' dans cette catégorie.' : 'Aucun cube vidé dans cette catégorie.'}`; load(`f:${F.tier}:${F.seed}`); };
    sheet(`${head('Défis')}<button class="orbc" id="goOrb"><span><b>Orbite</b><small>Assemble les couleurs par trois, sept places</small></span><em>${S.runs.o ? 'Reprendre' : 'Niveau ' + S.orb.lv}</em></button><h3>Difficulté</h3>${seg('fT', TIERS.map((n, i) => [i, n]), F.tier, 'wrap')}<h3>Règle</h3>${seg('fM', Object.entries(MODES), F.mode)}<p id="fInfo"></p><button class="cta" id="goFree">Lancer un cube</button>`);
    onSeg('fT', v => { F.tier = +v; save(); upd(); }); onSeg('fM', v => { F.mode = v; save(); upd(); }); upd(); on('#goOrb', () => { play('tap'); start(S.runs.o?.id || 'o:' + S.orb.lv); }); on('#goFree', () => start(`f:${F.tier}:${F.seed}`, F.mode));
  },
  levels(_, page = Math.floor((S.lv - 1) / STEP)) {
    const a = page * STEP + 1; let h = '';
    for (let l = a; l < a + STEP; l++) { const s = S.stars[l] || 0, ok = l <= S.lv || s || l === a || S.stars[l - 1]; h += `<button data-l="${l}" class="${l === S.lv ? 'cur' : ''} ${TCLS[lvTier(l, table())]}" ${ok ? '' : 'disabled'} aria-label="Niveau ${l}">${l}${s ? `<i>${svg('star').repeat(s)}</i>` : l % STEP === 0 && !E.gotGift(S, l) ? `<i>${svg('gift')}</i>` : ''}</button>`; }
    sheet(`${head('Niveaux')}<div class="head"><button class="round" id="pv" aria-label="Précédents" ${page ? '' : 'style="visibility:hidden"'}>${svg('back')}</button><b>Palier ${page + 1}<small>${a} à ${a + STEP - 1}</small></b><button class="round" id="nx2" aria-label="Suivants">${svg('next')}</button></div><div class="lv">${h}</div>
      <div class="key"><span><i style="color:#f6a400"></i>Difficile</span><span><i style="color:#e2263f"></i>Extrême</span><span><i style="color:#8a45d6"></i>Cauchemar</span></div><p class="mid">Un thème et des flèches à gagner tous les 20 niveaux. À chaque palier, les cubes deviennent plus durs. Le premier niveau d'un palier est toujours ouvert.</p>`);
    on('#pv', () => PANELS.levels(0, page - 1)); on('#nx2', () => PANELS.levels(0, page + 1)); on('.lv button', e => { play('tap'); const l = +e.dataset.l; if (l > S.lv) { S.lv = l; save(); } start('c:' + l, 'classique'); });
  },
  themes(_, tab = 'c') {
    const cur = THEMES.find(t => t.id === S.theme) || THEMES[0], nx = E.nextGift(S), price = t => t.prix === -1 ? 'Pass du mois' : t.prix < 0 ? 'Niveau ' + -t.prix : svg('coin') + t.prix, lvOf = k => (E.GIFTS.findIndex(g => g[1] === k) + 1) * STEP;
    const list = tab === 'c' ? THEMES.map(t => { const own = S.owned.includes(t.id); return `<button data-t="${t.id}" class="${t.id === S.theme ? 'on' : ''} ${own ? '' : 'off'}" style="background:linear-gradient(${t.gl.bgA},${t.gl.bgB});color:${t.ui[0]}"><div class="dots">${t.gl.arrows.map(c => `<i style="background:${c}"></i>`).join('')}</div><span>${t.nom}</span><em>${t.id === S.theme ? svg('check') : own ? '' : price(t)}</em></button>`; }).join('')
      : Object.keys(SKINS).map(k => { const own = S.skins.includes(k); return `<button data-k="${k}" class="${k === S.skin ? 'on' : ''} ${own ? '' : 'off'}" style="background:linear-gradient(${cur.gl.bgA},${cur.gl.bgB});color:${cur.ui[0]}">${skinSvg(k, cur.gl.arrows)}<span>${SKINS[k].nom}</span><em>${k === S.skin ? svg('check') : own ? '' : 'Niveau ' + lvOf(k)}</em></button>`; }).join('');
    const re = sheetOn && $('#sheet').classList.contains('low'), y = re ? $('.th')?.scrollTop || 0 : 0;
    sheet(`<div class="head">${seg('tab', [['c', 'Couleurs'], ['f', 'Flèches']], tab)}<span class="gain" style="margin:0">${svg('coin')}<b>${S.coins}</b></span><button class="round" id="x" aria-label="Fermer">${svg('close')}</button></div><p class="next">${svg('gift')}Prochain cadeau au niveau ${nx}</p><div class="th">${list}</div>`, { clear: true, low: true });
    $('.th').scrollTop = y; frameTop(); onSeg('tab', v => PANELS.themes(0, v));
    const no = (e, m) => { play('deny'); buzz(12); e.querySelector('em').textContent = m; e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); };
    on('.th [data-t]', e => {
      const t = THEMES.find(x => x.id === e.dataset.t);
      if (!S.owned.includes(t.id)) { if (t.prix === -1) return no(e, 'À gagner : pass'); if (t.prix < 0) return no(e, `Niveau ${-t.prix}`); if (S.coins < t.prix) return no(e, `Il manque ${t.prix - S.coins}`); S.coins -= t.prix; S.owned.push(t.id); play('coin'); } else play('tap');
      S.theme = t.id; save(); applyTheme(); PANELS.themes(0, 'c');
    });
    on('.th [data-k]', e => { const k = e.dataset.k; if (!S.skins.includes(k)) return no(e, `Niveau ${lvOf(k)}`); play('tap'); S.skin = k; save(); applyTheme(); PANELS.themes(0, 'f'); });
  },
};
const ladder = (list, val, got, ready, unit) => `<div class="ladder">${list.map(([k, r], i) => { const g = got(i, k), r2 = ready(i, k); return `<div class="${g ? 'got' : r2 ? 'rdy' : ''}"><b>${unit ? unit + k : k}</b><span>${E.label(r)}</span>${g ? svg('check') : r2 ? `<button data-i="${i}">Prendre</button>` : `<small>${Math.min(val, k)}/${k}</small>`}</div>`; }).join('')}</div>`;
const claim = (fn, panel) => on('.ladder button', e => { fn(S, +e.dataset.i); save(); play('free'); buzz(15); const y = $('#sheet').scrollTop; PANELS[panel](); $('#sheet').scrollTop = y; });
Object.assign(PANELS, {
  serie() {
    sheet(`${head('Série')}<p>Gagne des niveaux d'affilée. Si tu abandonnes un niveau, tu reviens au dernier palier.</p><div class="big num">${svg('flame')}${S.serie.n}</div>${ladder(E.SERIE, S.serie.n, (i, k) => S.serie.top >= k, () => false)}<p class="mid">Meilleure série : ${S.serie.best}</p>`);
  },
  collection() {
    sheet(`${head(E.setName(S))}<p>Des cristaux sont accrochés à certaines flèches. Vide le cube pour les garder.</p><div class="big num">${gemSvg(S.col.set)}${S.col.n}</div>${ladder(E.COL, S.col.n, i => S.col.got.includes(i), (i, k) => S.col.n >= k)}<p class="mid">Collection ${S.col.set + 1}. La suivante : ${GEMS[(S.col.set + 1) % GEMS.length][0]}.</p>`); claim(E.colClaim, 'collection');
  },
  pass() {
    const p = E.passNow(S), d = new Date(), left = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1;
    sheet(`${head('Pass du mois')}<p>Chaque niveau rapporte 1 point, jusqu'à 5 en Cauchemar. Il reste ${plur(left, 'jour')}.</p><div class="big num">${svg('ticket')}${p.p}</div>${ladder(E.PASS, p.p, i => p.got.includes(i), (i, k) => p.p >= k)}`); claim(E.passClaim, 'pass');
  },
  ligue() {
    const r = E.rank(S.tro), a = C.account();
    sheet(`${head('Ligue')}<div class="big num" style="color:${r.col}">${svg('cup')}${r.name}</div><p class="mid">${plur(S.tro, 'trophée')}${r.next ? `, encore ${r.next - S.tro} pour ${E.RANKS[r.i + 1][1]}` : ''}</p><div class="track wide"><i style="transform:scaleX(${r.next ? (S.tro - r.from) / (r.next - r.from) : 1});background:${r.col}"></i></div><h3>Classement</h3><div id="bd">${a ? '<p>Chargement</p>' : '<p>Connecte-toi pour te mesurer aux autres joueurs. Ton prénom y apparaîtra.</p><button class="cta" id="g1">Continuer avec Google</button>'}</div>`);
    on('#g1', signIn); if (a) C.push(S).then(C.board).then(l => { const b = $('#bd'); if (!b) return; b.innerHTML = '<ol class="board"></ol>'; l.forEach((x, i) => { const e = document.createElement('li'); if (x.me) e.className = 'me'; const n = document.createElement('span'); n.textContent = x.n; e.append(String(i + 1), n, `Niveau ${x.lv}`); const t = document.createElement('b'); t.textContent = x.s; e.append(t); b.firstChild.append(e); }); }).catch(() => { const b = $('#bd'); if (b) b.innerHTML = '<p>Classement indisponible sans réseau.</p>'; });
  },
  hearts() {
    const h = E.hearts(S); if (!h.n && !S.set.zen) return noHearts();
    sheet(`${head('Cœurs')}<div class="big num">${svg('heart')}${S.set.zen ? 'Libre' : h.n}</div><p>Tu en perds un quand tu abandonnes un niveau raté. Un cœur revient toutes les 15 minutes, jusqu'à ${E.HMAX}.</p>`);
  },
});
on('[data-go]', e => { play('tap'); PANELS[e.dataset.go](); });
function shop(k) {
  const o = { hint: ['Indices', 'Montre une flèche qui peut sortir.', 200], erase: ['Gommes', 'Efface la flèche de ton choix.', 350], wand: ['Baguettes', 'Sort jusqu\'à cinq flèches libres.', 350] }[k];
  sheet(`${head(o[0])}<p>${o[1]}</p><button class="cta" id="buy" ${S.coins < o[2] ? 'disabled style="opacity:.4"' : ''}>3 pour ${o[2]} pièces</button><p class="mid">Tu as ${S.coins} pièces. Chaque cube vidé en rapporte.</p>`);
  on('#buy', () => { if (S.coins < o[2]) return; S.coins -= o[2]; S[k] += 3; save(); play('coin'); closeSheet(); hud(); });
}

const A = 'M20 76H56V34'; const INTRO = {
  expert: ['Mode Expert', 'Plus de 360 flèches par cube, tordues, emmêlées et toutes de la même couleur. Les pièces comptent double. Tu peux revenir au mode Normal dans les réglages.', `<path d="M22 84V24M10 38L22 22l12 16M52 84V24M40 38l12-16 12 16M82 84V24M70 38l12-16 12 16" stroke="currentColor" stroke-width="9"/>`],
  wrap: ['Les flèches plient', 'Certaines flèches passent d\'une face à l\'autre. Seule la pointe décide de la sortie.', `<path d="M18 40H58L84 66V92"/><path d="M58 40V14M58 40L18 40" opacity=".2"/>`],
  shape: ['Nouvelles formes', 'Dans un angle rentrant, la flèche grimpe sur le mur au lieu de sortir.', `<path d="M16 84H60V24" /><path d="M46 38L60 22 74 38"/>`],
  two: ['Double pointe', 'Elle peut partir des deux côtés. Un seul doit être libre.', `<path d="M16 52H88M32 36L14 52 32 68M72 36L90 52 72 68"/>`],
  gold: ['Arête dorée', 'Une flèche qui atteint une arête dorée ne sort pas : elle continue sur la face voisine.', `<path d="M52 10V94" stroke="#f6a400" stroke-width="14"/><path d="M12 52H88M74 36L90 52 74 68"/>`],
  ice: ['Flèche gelée', 'Le chiffre indique combien de flèches sortir avant qu\'elle dégèle.', `<circle cx="52" cy="52" r="38" fill="#a9dcf5" stroke="none"/><text x="52" y="68" text-anchor="middle" font-size="46" font-weight="700" fill="#17324a" stroke="none">3</text>`],
  turns: ['Aiguillage', 'La case bleue dévie la flèche dans la direction qu\'elle indique.', `<rect x="12" y="12" width="80" height="80" rx="18" fill="#2f7de1" stroke="none"/><path stroke="#fff" d="M34 70L52 50 70 70M34 48L52 28 70 48"/>`],
  pads: ['Case d\'arrêt', 'La flèche s\'y arrête. Touche-la une deuxième fois pour la faire repartir.', `<rect x="12" y="12" width="80" height="80" rx="18" fill="#d8344c" stroke="none"/><path stroke="#fff" stroke-width="12" d="M40 36V68M64 36V68"/>`],
  locks: ['Clé et cadenas', 'La flèche au cadenas s\'ouvre quand celle qui porte la clé est sortie.', `<path d="M34 48V36a18 18 0 0 1 36 0V48"/><rect x="24" y="46" width="56" height="42" rx="9" fill="currentColor"/>`],
  bombs: ['Bombe', 'Chaque coup raccourcit la mèche. Sors-la avant zéro. Garde le doigt dessus pour voir ce qui la bloque.', `<circle cx="48" cy="58" r="32" fill="currentColor"/><path stroke="#f6a400" d="M70 34L84 20"/>`],
  chain: ['Flèches numérotées', 'Sors-les dans l\'ordre : 1, puis 2, puis 3. Le numéro vert est le prochain.', `<circle cx="30" cy="52" r="24" fill="#1fa37a" stroke="none"/><circle cx="76" cy="52" r="24" fill="#5c6373" stroke="none"/><g fill="#fff" stroke="none" font-size="30" font-weight="700" text-anchor="middle"><text x="30" y="63">1</text><text x="76" y="63">2</text></g>`],
  orbite: ['Orbite', 'Chaque flèche sortie prend une place en bas. Trois de la même couleur fusionnent. Si les sept places sont prises, c\'est perdu.', `<g stroke="none"><rect x="4" y="40" width="28" height="34" rx="9" fill="currentColor" opacity=".14"/><rect x="38" y="46" width="28" height="34" rx="9" fill="currentColor" opacity=".14"/><rect x="72" y="40" width="28" height="34" rx="9" fill="currentColor" opacity=".14"/></g><g stroke="#ee8231" stroke-width="7"><path d="M18 66V50M11 55l7-7 7 7M52 72V56M45 61l7-7 7 7M86 66V50M79 55l7-7 7 7"/></g><path d="M30 26Q52 6 74 26" stroke-width="5" stroke-dasharray="1 9"/>`],
  gates: ['Portails', 'Une flèche qui entre dans un portail ressort par l\'autre de la même couleur, dans le sens indiqué.', `<circle cx="28" cy="52" r="20" stroke="#8c4de6"/><circle cx="76" cy="52" r="20" stroke="#8c4de6"/><path d="M4 52H26M78 52H100M90 42L100 52 90 62"/>`],
};
function intro(k, then) { S.seen.push(k); save(); const [t, p, d] = INTRO[k]; sheet(`<div class="mid"><svg class="pic" viewBox="0 0 104 104">${d}</svg><h2>${t}</h2><p>${p}</p><button class="cta" id="ok">Compris</button></div>`, { lock: true }); on('#ok', () => { play('tap'); closeSheet(); then?.(); }); }
function tutorial(ev, kind) {
  if (!G.lv || G.lv > 4) return;
  if (G.lv === 1) { if (ev === 'start') tip('Touche une flèche pour la faire sortir'); else if (kind === 'blocked') tip('Quelque chose la bloque, essaie une autre'); else if (G.sim.removed === 1) tip('Glisse le doigt pour tourner le cube'); else if (G.sim.removed === 4) tip('Pince pour zoomer'); else if (G.sim.removed === 8) tip(''); }
  else if (G.lv === 3 && ev === 'start') tip('Garde le doigt sur une flèche pour voir son trajet', 5000);
}

/* ---------- Gestes ---------- */
const cv = $('#gl'), P = new Map(); let hold = null, holdT, moved = false, last = null, slide = false;
// De près, le cube tourne plus doucement : la surface reste sous le doigt
const speed = () => { const { fit } = R.cam(), r = R.radius; return [.0058, .0085, .0125][S.set.speed] * Math.min(1, Math.pow((R.camZ - r) / (fit - r), .8)); }; let trail = [];
/* Zoom : le point visé reste sous le doigt ou le curseur */
const ZMIN = .6, zmax = () => Math.max(2.5, Math.min(4.6, R.cam().fit / (R.radius * 1.85)));
let zg = null; // zoom en cours : { z: but, x, y: point visé, home: revient au centre }
function zoomAt(k, x = R.w / 2, y = R.h / 2) {
  R.cam(); const d = R.camZ; R.zoom = Math.max(ZMIN, Math.min(zmax(), R.zoom * k)); R.cam(); const e = (R.camZ - d) / R.f * 2 / R.h;
  R.pan = [R.pan[0] + (x - R.w / 2) * e, R.pan[1] - (y - R.h / 2) * e]; fence(); R.dirty = true;
}
const fence = () => { const m = R.radius * Math.min(1, .2 + Math.max(0, R.zoom - 1) * .8); R.pan = R.pan.map(v => Math.max(-m, Math.min(m, v))); };
function panBy(dx, dy) { R.cam(); const u = (R.camZ - R.radius * .55) / R.f * 2 / R.h; R.pan = [R.pan[0] + dx * u, R.pan[1] - dy * u]; fence(); R.dirty = true; }
function zoomTo(k, x, y) { // zoom animé, qui marque l'arrêt à la taille normale
  const a = zg ? zg.z : R.zoom; let z = Math.max(ZMIN, Math.min(zmax(), a * k)); if (Math.abs(a - 1) > .02 && (a - 1) * (z - 1) < 0) z = 1; zg = z === 1 ? { z, home: true } : { z, x, y }; wake();
}
function zoomHome() { if (R.zoom > 1.05 || Math.hypot(...R.pan) > R.radius * .1) { zg = { z: 1, home: true }; wake(); } }
function grab(i) { drop(); if (i < 0) return; hold = { i, g: G }; const p = G.poses[i]; if (!p.tw) { p.lift = 1; R.pose(i); wake(); } holdT = setTimeout(() => { if (!hold || moved) return; hold.long = true; const r = G.sim.probe(i), s = G.sim.st[i]; const q = r.kind === 'blocked' && G.L.arrows[i].two ? G.sim.test(i) : r; const good = q.kind !== 'blocked' && !s.locked && !(s.ice > 0); R.preview({ i, steps: q.steps, rev: q.rev, ok: q.kind === 'exit' && good }); if (q.kind === 'blocked') flash(q.by, R.T.gold, 900); buzz(6); wake(); }, 330); }
function drop() { clearTimeout(holdT); if (!hold) return; const { i, g, long } = hold; hold = null; if (g !== G) return; const p = G.poses[i]; p.lift = 0; if (!p.gone && !p.tw) R.pose(i); if (long) R.preview(null); wake(); }
cv.addEventListener('pointerdown', e => {
  wakeAudio(); lastInput = performance.now(); if (sheetOn || !G) return; try { cv.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  P.set(e.pointerId, [e.clientX, e.clientY]); touching = true; vel.x = vel.y = 0; R.goal = R.q; R.rate = 30;
  if (P.size === 1) { slide = e.button === 2 || e.shiftKey; moved = false; last = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; trail = []; if (!G.over && screen === 'game' && !slide) grab(R.pick(e.clientX, e.clientY, G.sim.occ)); } else { moved = true; zg = null; trail = []; drop(); }
});
cv.addEventListener('pointermove', e => {
  const o = P.get(e.pointerId); if (!o) return; const n = [e.clientX, e.clientY];
  if (slide && P.size === 1) { if (screen === 'game') { zg = null; panBy(n[0] - o[0], n[1] - o[1]); wake(); } moved = true; }
  else if (P.size === 1) {
    if (!moved && Math.hypot(n[0] - last.x0, n[1] - last.y0) > 6) { moved = true; drop(); last.x = n[0]; last.y = n[1]; if (G.lv === 1 && G.sim.removed) tip(''); }
    if (moved) {
      const k = speed(), dx = (n[0] - last.x) * k, dy = (n[1] - last.y) * k; R.turn(dx, dy); R.upright(Math.min(.2, (Math.abs(dx) + Math.abs(dy)) * .3));
      trail.push([performance.now(), n[0], n[1]]); if (trail.length > 12) trail.shift(); last.x = n[0]; last.y = n[1]; wake();
    }
  } else if (P.size === 2 && screen === 'game') {
    const other = [...P.entries()].find(([id]) => id !== e.pointerId)[1], d0 = Math.hypot(o[0] - other[0], o[1] - other[1]), d1 = Math.hypot(n[0] - other[0], n[1] - other[1]);
    zoomAt(Math.max(20, d1) / Math.max(20, d0), (o[0] + other[0]) / 2, (o[1] + other[1]) / 2); panBy((n[0] - o[0]) / 2, (n[1] - o[1]) / 2); wake();
  }
  P.set(e.pointerId, n);
});
function up(e) {
  if (!P.delete(e.pointerId)) return; if (P.size) { const [a] = P.values(); last = { x: a[0], y: a[1], x0: a[0], y0: a[1] }; return; }
  touching = false; lastInput = performance.now();
  // Élan : vitesse moyenne du doigt sur les 90 dernières millisecondes
  const t = lastInput, r = trail.filter(q => t - q[0] < 90); if (moved && r.length > 1) { const a = r[0], b = r[r.length - 1], d = Math.max(16, b[0] - a[0]) / 1000, k = speed(); vel.x = (b[1] - a[1]) / d * k; vel.y = (b[2] - a[2]) / d * k; const m = Math.hypot(vel.x, vel.y); if (m > 11) { vel.x *= 11 / m; vel.y *= 11 / m; } }
  const h = hold; drop(); if (h && !moved && !h.long && e.type === 'pointerup' && h.g === G) tap(h.i); wake();
}
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); if (sheetOn || screen !== 'game') return; const v = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1); lastInput = performance.now(); zoomTo(Math.exp(-Math.max(-160, Math.min(160, v)) * (e.ctrlKey ? .01 : .0022)), e.clientX, e.clientY); }, { passive: false });
for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) document.addEventListener(n, e => e.preventDefault());
document.addEventListener('pointerdown', wakeAudio, { capture: true });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (sheetOn && !locked) closeSheet(); else if (screen === 'game' && !sheetOn) home(); } if (screen === 'game' && !sheetOn && e.key.startsWith('Arrow')) { vel.x = { ArrowLeft: -3, ArrowRight: 3 }[e.key] || 0; vel.y = { ArrowUp: -3, ArrowDown: 3 }[e.key] || 0; wake(); } });

/* ---------- Démarrage ---------- */
function applySet() { setSound(S.set.sound); setHaptics(S.set.haptic); R.glassAlpha = [1, .93, .7][S.set.glass]; R.dirty = true; wake(); }
function applyTheme() {
  R.setSkin(S.skin);
  const t = THEMES.find(x => x.id === S.theme) || THEMES[0], r = document.documentElement.style;['--ink', '--paper', '--acc', '--on', '--soft'].forEach((k, i) => r.setProperty(k, t.ui[i])); r.setProperty('--bg', t.gl.bgB);
  document.querySelector('meta[name=theme-color]').content = t.gl.bgB; R.setTheme(t); wake();
}
let installEv = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; });
// Une mise à jour attend toujours : elle s'applique quand le jeu est fermé, ou au retour à l'accueil, jamais en pleine partie
let reg = null, fresh = false;
if ('serviceWorker' in navigator && !/[?&]dev/.test(location.search)) {
  navigator.serviceWorker.register('sw.js').then(r => { reg = r; }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (fresh && screen === 'home' && !sheetOn) location.reload(); fresh = false; });
}
const update = () => { if (reg?.waiting && screen === 'home' && !sheetOn && !fresh) { fresh = true; persist(); store(); reg.waiting.postMessage('go'); } };
applyTheme(); applySet();
document.fonts?.load('700 20px "Radio Canada Big"').then(() => { R.tiles.clear(); R.drawBadges(); wake(); });
if (/[?&]dev/.test(location.search)) window.__d = { R, S, E, C, vel, get G() { return G; }, start, tap, home, PANELS, wake };
let ready = false; const back = await C.comeBack(); if (back) { S.seen.push('compte'); if (back === 'ok') await sync(); }
await home(); ready = true; setTimeout(update, 900); // une version prête s'installe aussi à l'ouverture, avant de jouer
if (back === 'ok') tip('Connecté, ta partie est sauvegardée en ligne', 3000); else if (back === 'non') sheet(`${head('Connexion annulée')}<p>Ta partie reste sur cet appareil. Tu peux réessayer dans les réglages.</p>`);
else if (C.account()) sync().then(arrears); else if (!S.seen.includes('compte') && navigator.onLine) welcome();
addEventListener('online', sync);
if (!sheetOn) arrears();
