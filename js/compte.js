// Connexion Google et sauvegarde en ligne, sans librairie. Le jeu reste entièrement jouable sans compte et sans réseau.
// La clé Firebase d'une app web est publique : ce sont les règles de la base (outils/regles.json) qui protègent les données.
const KEY = 'AIzaSyBvkqa1haRkA9gCqp-pzPmrmu8LSyzwddw', DB = 'https://decube-725ec-default-rtdb.firebaseio.com';
const CLIENT = '407166620290-evjtd0ome09a7gc17pjim2e79pbc6vd8.apps.googleusercontent.com', BACK = 'https://massivemedias.github.io/Gaming/';
const SLOT = 'decube-compte';
let A = null; try { A = JSON.parse(localStorage.getItem(SLOT)); } catch { /* pas de compte */ }
const keep = () => { try { A ? localStorage.setItem(SLOT, JSON.stringify(A)) : localStorage.removeItem(SLOT); } catch { /* stockage indisponible */ } };

export const account = () => A && { uid: A.uid, name: A.name };
export const rename = n => { if (A) { A.name = n.trim().slice(0, 20) || A.name; keep(); } };
export function logout() { A = null; keep(); }

export function login() { // redirection pleine page : fonctionne aussi dans l'app installée sur iPhone
  const r = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''), w = { state: r(), nonce: r(), t: Date.now() };
  localStorage.setItem(SLOT + '-attente', JSON.stringify(w));
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: CLIENT, redirect_uri: BACK, response_type: 'id_token', scope: 'openid email profile', prompt: 'select_account', ...{ state: w.state, nonce: w.nonce } }));
}
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error?.message || r.status), { code: r.status }); return j; };

// Retour de Google : 'ok', 'non' (refusé ou invalide) ou null si on ne revient pas de Google
export async function comeBack() {
  if (!/(id_token|error)=/.test(location.hash)) return null;
  const q = new URLSearchParams(location.hash.slice(1)); history.replaceState(null, '', location.pathname + location.search);
  let w = null; try { w = JSON.parse(localStorage.getItem(SLOT + '-attente')); localStorage.removeItem(SLOT + '-attente'); } catch { /* rien en attente */ }
  const id = q.get('id_token'); if (!id || !w || q.get('state') !== w.state || Date.now() - w.t > 15 * 60e3) return 'non';
  try {
    const p = JSON.parse(decodeURIComponent(escape(atob(id.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); if (p.nonce !== w.nonce) return 'non';
    const j = await post('https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=' + KEY, { postBody: new URLSearchParams({ id_token: id, providerId: 'google.com' }).toString(), requestUri: BACK, returnSecureToken: true });
    A = { uid: j.localId, name: (p.given_name || j.displayName || 'Joueur').slice(0, 20), refresh: j.refreshToken, token: j.idToken, exp: Date.now() + (j.expiresIn - 120) * 1000, sync: 0 }; keep(); return 'ok';
  } catch { return 'non'; }
}
async function token() {
  if (Date.now() < A.exp) return A.token;
  const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + KEY, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: A.refresh }) }), j = await r.json();
  if (!r.ok) { if (/TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN/.test(j.error?.message)) logout(); throw new Error('session'); }
  A.token = j.id_token; A.refresh = j.refresh_token; A.exp = Date.now() + (j.expires_in - 120) * 1000; keep(); return A.token;
}
const db = async (path, o = {}, q = '') => { const r = await fetch(`${DB}/${path}.json?auth=${await token()}${q}`, o); if (!r.ok) throw new Error('base ' + r.status); return r.json(); };

export async function pull() { const d = await db('saves/' + A.uid); return d ? JSON.parse(d.d) : null; }
export async function push(S, closing) {
  const d = JSON.stringify({ t: S.t, d: JSON.stringify(S) }); await db('saves/' + A.uid, { method: 'PUT', body: d, keepalive: !!closing && d.length < 60000 });
  A.sync = S.t; keep(); if (!closing) await db('ligue/' + A.uid, { method: 'PUT', body: JSON.stringify({ n: A.name, s: S.tro, lv: S.lv }) });
}
export const synced = () => A?.sync || 0;
export async function board() { const j = await db('ligue', {}, '&orderBy=%22s%22&limitToLast=20'); return Object.entries(j || {}).map(([uid, x]) => ({ ...x, me: uid === A.uid })).sort((a, b) => b.s - a.s); }
