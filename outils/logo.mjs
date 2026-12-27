// Le logo Dedalo : chaque lettre est un petit labyrinthe de trois lignes, le A est une pointe de flèche.
// Usage : node outils/logo.mjs   écrit icones/logo.svg, icones/icone.svg et icones/icone-masque.svg, et met le titre à jour dans index.html
import { readFileSync, writeFileSync } from 'fs';
const T = 8.2, G = 14.4, H = T / 2, n = v => String(+v.toFixed(2)); // épaisseur, pas entre deux lignes
const line = (d, c = 'currentColor') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${T}" stroke-miterlimit="10"/>`, three = f => [0, 1, 2].map(k => f(H + G * k, k)).join('');
const D = cols => three((a, k) => line(`M${n(a)} ${n(a)}H45A${n(50 - a)} ${n(50 - a)} 0 0 1 45 ${n(100 - a)}H${n(a)}Z`, cols?.[k]));
const SL = 2, M = Math.hypot(1, SL); // pente des côtés du A
const LET = {
  D: [95, D()], O: [100, three(a => line(`M50 ${n(a)}A${n(50 - a)} ${n(50 - a)} 0 1 1 49.99 ${n(a)}Z`))],
  L: [63, three(a => line(`M${n(a)} 0V${n(100 - a)}H63`))], E: [70, three(a => line(`M70 ${n(a)}H${n(a)}V${n(100 - a)}H70`)) + line(`M${n(G * 3 - 1)} 50H70`)],
  A: [104, [0, 1, 2].map(k => { const o = -1.5 + G * M * k, i = o + T * M, x = (100 - o) / SL, y = (100 - i) / SL; return `<path class="v" d="M${n(52 - x)} 100L52 ${n(o)}L${n(52 + x)} 100H${n(52 + y)}L52 ${n(i)}L${n(52 - y)} 100Z" fill="currentColor"/>`; }).join('')],
};
let x = 0, word = ''; [...'DEDALO'].forEach((c, i) => { x += [0, 0, -1, -7, -7, -4][i]; word += `<g transform="translate(${n(x)})">${LET[c][1]}</g>`; x += LET[c][0] + 15; });
const box = `viewBox="0 -2 ${n(x - 15)} 104"`, put = (f, s) => writeFileSync(new URL('../' + f, import.meta.url), s);
put('icones/logo.svg', `<svg xmlns="http://www.w3.org/2000/svg" ${box} color="#1f1711">${word}</svg>\n`);
const icon = z => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><path d="M0 0H180V180H0Z" fill="#2e4552"/><g transform="translate(${n(91 - 47.5 * z)} ${n(90 - 50 * z)}) scale(${z})">${D(['#ee8231', '#f6ca6b', '#f3faef'])}</g></svg>\n`;
put('icones/icone.svg', icon(1.18)); put('icones/icone-masque.svg', icon(1));
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
put('index.html', html.replace(/<h1>.*?<\/h1>/s, `<h1><span>Dedalo</span><svg ${box} aria-hidden="true">${word}</svg></h1>`));
