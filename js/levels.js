// Identifiants de niveau : "c:12" campagne, "f:3:81273" partie libre, "j:2026-12-25" défi du jour
import { campaignLevel, freeSpec, generate, hash } from './gen.js';

export const dayTier = d => [4, 1, 2, 2, 3, 2, 3][new Date(d + 'T12:00').getDay()];
export function build(id) {
  const [k, a, b] = id.split(':');
  if (k === 'c') return campaignLevel(+a);
  if (k === 'f') return generate(freeSpec(+a, b), hash('libre', a, b));
  const t = dayTier(a); return generate(freeSpec(t, 'jour' + a), hash('jour', a));
}

let w, waiting = new Map(), cache = new Map();
try {
  w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.onmessage = e => { cache.set(e.data.id, e.data.level); waiting.get(e.data.id)?.(e.data.level); waiting.delete(e.data.id); };
  w.onerror = () => { w = null; for (const [id, f] of waiting) f(build(id)); waiting.clear(); };
} catch { w = null; }

const jobs = new Map();
export function load(id) {
  if (cache.has(id)) return Promise.resolve(cache.get(id));
  if (jobs.has(id)) return jobs.get(id);
  const p = w ? new Promise(r => { waiting.set(id, r); w.postMessage({ id }); }) : Promise.resolve().then(() => build(id));
  jobs.set(id, p); p.then(L => { cache.set(id, L); jobs.delete(id); if (cache.size > 4) cache.delete(cache.keys().next().value); });
  return p;
}
