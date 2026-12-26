// Prépare les niveaux en arrière-plan pour ne jamais saccader l'écran
import { build } from './levels.js';
onmessage = e => postMessage({ id: e.data.id, level: build(e.data.id) });
