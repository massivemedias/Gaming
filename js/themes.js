// ui : [encre, papier, accent, texte sur accent, encre douce] ; gl : couleurs du rendu
const base = { gloss: .5, blob: .2, good: '#1fa37a', bad: '#ff2038', gold: '#f6a400', ice: '#a9dcf5', lock: '#5d6470', turn: '#2f7de1', pad: '#d8344c', shadowA: .34, shade: '#8fa3b8' };
const T = (id, nom, prix, sombre, ui, gl) => ({ id, nom, prix, sombre, ui, gl: { ...base, ...gl } });
// Prix : pièces, -1 = pass du mois, -30 = gagné au niveau 30, et ainsi de suite
export const THEMES = [
  T('retro', 'Rétro', 0, false, ['#1f1711', '#f3faef', '#ee8231', '#1f1711', '#5f6a63'],
    { shade: '#8fa39a', bgA: '#f8dc93', bgB: '#f2a64f', glass: '#f3faef', edge: '#ffffff', dot: '#c3cdb4', shadow: '#1f1711', shadowA: .3, gold: '#f6ca6b', arrows: ['#2e4552', '#ee8231', '#4f9b8f', '#e9b02f', '#8d9c62'] }),
  T('retronuit', 'Rétro nuit', 0, true, ['#f3faef', '#3b5564', '#ee8231', '#1f1711', '#b9c7bd'],
    { shade: '#5f7480', bgA: '#3a5362', bgB: '#1f1711', glass: '#2e4552', edge: '#6d8b98', dot: '#4c6675', shadow: '#0d0906', shadowA: .5, blob: .4, arrows: ['#ee8231', '#f3faef', '#f6ca6b', '#6dbdb0', '#a8b582'] }),
  T('brume', 'Brume', 0, false, ['#1b2c3d', '#ffffff', '#1b2c3d', '#ffffff', '#5b6d7d'],
    { bgA: '#dde6ec', bgB: '#aebfcb', glass: '#f7fafb', edge: '#ffffff', dot: '#a9bac5', shadow: '#1b2c3d', arrows: ['#1f3550', '#ee6f4d', '#17858a', '#8a4a7d', '#4d7fc4'] }),
  T('encre', 'Encre', 0, false, ['#141414', '#ffffff', '#141414', '#ffffff', '#666666'],
    { shade: '#a2a2a2', bgA: '#e6e6e3', bgB: '#c4c4bf', glass: '#fbfbfa', edge: '#ffffff', dot: '#bdbdb8', shadow: '#000000', shadowA: .25, arrows: ['#161616', '#2a2a2b', '#1d1d1f', '#333335', '#101012'] }),
  T('lagon', 'Lagon', 800, true, ['#eafaf6', '#0f5a61', '#ffd25e', '#17343a', '#9fcfcb'],
    { shade: '#4a7c8c', bgA: '#1b7f83', bgB: '#07343b', glass: '#1d6d73', edge: '#6fc6c1', dot: '#4fa3a2', shadow: '#02181c', shadowA: .5, blob: .35, arrows: ['#ff8d6b', '#fff3dc', '#ffcf5a', '#7fe3cf', '#f7a8b8'] }),
  T('atelier', 'Atelier', 800, true, ['#fbeedd', '#5e3f2f', '#e9b872', '#2f1c12', '#cfae93'],
    { shade: '#7a6a66', bgA: '#7d5239', bgB: '#2c1a12', glass: '#8b5d40', edge: '#d9a679', dot: '#b98560', shadow: '#1a0c05', shadowA: .5, blob: .35, gloss: .5, arrows: ['#f6e3c5', '#e98b4e', '#a9c49a', '#f2c14e', '#dcb8a6'] }),
  T('minuit', 'Minuit', 1500, true, ['#eef0ff', '#30365f', '#7ff0c3', '#0f1c26', '#9ba1c9'],
    { shade: '#6a6a94', bgA: '#252a4b', bgB: '#0b0c18', glass: '#23274a', edge: '#5a62a8', dot: '#4b528c', shadow: '#000000', shadowA: .55, blob: .4, gloss: .55, arrows: ['#7ff0c3', '#ff7eb0', '#7fb8ff', '#ffe08a', '#c3a2ff'] }),
  T('verger', 'Verger', 1500, false, ['#24391f', '#fffef4', '#3f7a35', '#ffffff', '#66785c'],
    { shade: '#94ad86', bgA: '#dcebb8', bgB: '#a3c283', glass: '#fbfdf0', edge: '#ffffff', dot: '#b2c79c', shadow: '#22331a', arrows: ['#2f6b36', '#e2574c', '#7a4b9c', '#dd7f1d', '#3f8fa8'] }),
  T('sorbet', 'Sorbet', 2500, false, ['#5a1e46', '#fffafc', '#e0447c', '#ffffff', '#99678a'],
    { shade: '#d79bb0', bgA: '#ffdbe4', bgB: '#f1a3b6', glass: '#fffafb', edge: '#ffffff', dot: '#eab4c4', shadow: '#5a1e46', shadowA: .28, arrows: ['#e0447c', '#6c3fa3', '#f08a3c', '#2a9d9a', '#a82758'] }),
  T('terrazzo', 'Terrazzo', -30, false, ['#3a2a2c', '#fff8f1', '#b5523f', '#ffffff', '#84696a'],
    { shade: '#b39a96', bgA: '#f0cbb8', bgB: '#cf8f7c', glass: '#fff8f1', edge: '#ffffff', dot: '#e2c4b4', shadow: '#3a1f1c', arrows: ['#b5523f', '#2f5d50', '#d99a2b', '#31486b', '#8a5a7a'] }),
  T('jungle', 'Jungle', -60, true, ['#f1fbe4', '#1f5a3f', '#ffd23f', '#143222', '#a3cfae'],
    { shade: '#4f8a72', bgA: '#2e7d53', bgB: '#0a2a1e', glass: '#1d5a40', edge: '#86d69b', dot: '#3f8a61', shadow: '#03130c', shadowA: .5, blob: .35, arrows: ['#ffd23f', '#ff6f91', '#c6f26d', '#ff9a4d', '#f5f3dc'] }),
  T('desert', 'Désert', -90, false, ['#4a1f1a', '#fff6e6', '#c2452d', '#ffffff', '#8c6250'],
    { shade: '#c49a7a', bgA: '#ffd9a0', bgB: '#e2794a', glass: '#fff3df', edge: '#ffffff', dot: '#e8cda6', shadow: '#4a1f1a', arrows: ['#8e2436', '#2f7f79', '#e2672b', '#3c4f8f', '#6f8f3a'] }),
  T('arcade', 'Arcade', -120, true, ['#ffffff', '#23305c', '#ffe14a', '#141a33', '#a7b2dc'],
    { shade: '#5a67a0', bgA: '#1f2c5c', bgB: '#070a18', glass: '#151d40', edge: '#5b78e0', dot: '#33427d', shadow: '#000000', shadowA: .55, blob: .4, gloss: .6, arrows: ['#ff4d4d', '#ffe14a', '#3fd8ff', '#ffffff', '#5df08a'] }),
  T('glacier', 'Glacier', -150, false, ['#0f2f4f', '#ffffff', '#1463b8', '#ffffff', '#557796'],
    { shade: '#7fa6cf', bgA: '#d3ecfb', bgB: '#7fb4dc', glass: '#f4fbff', edge: '#ffffff', dot: '#a9cfe8', shadow: '#0f2f4f', gloss: .75, arrows: ['#0f3b6e', '#1f86d6', '#13a3a8', '#d8347a', '#5a6fd0'] }),
  T('braise', 'Braise', -180, true, ['#ffeeda', '#5a221a', '#ff9a3d', '#2a0d08', '#d3a18d'],
    { shade: '#8a4a3a', bgA: '#7a2618', bgB: '#160505', glass: '#4a1a13', edge: '#ff8a4d', dot: '#7a3324', shadow: '#0a0202', shadowA: .55, blob: .4, gloss: .6, arrows: ['#ffcf5a', '#ff7a3d', '#ffe9c9', '#ff4d5e', '#d9a3b8'] }),
  T('faience', 'Faïence', -210, false, ['#16305f', '#ffffff', '#1f4fa3', '#ffffff', '#5b7099'],
    { shade: '#8ea6cc', bgA: '#dbe8df', bgB: '#9dbdb0', glass: '#ffffff', edge: '#ffffff', dot: '#b9cbe6', shadow: '#16305f', gloss: .9, arrows: ['#1f4fa3', '#16305f', '#4f86d9', '#e0a21b', '#2f6bc4'] }),
  T('ornoir', 'Or noir', -240, true, ['#fbf1d9', '#2e2a24', '#e3b54f', '#1a1712', '#b3a68c'],
    { shade: '#6a5f4c', bgA: '#3a352d', bgB: '#0a0908', glass: '#1e1b17', edge: '#c79a45', dot: '#4a4236', shadow: '#000000', shadowA: .6, blob: .45, gloss: .9, arrows: ['#e3b54f', '#f6e3b0', '#b5793a', '#fff8e8', '#d98f5f'] }),
  T('aurore', 'Aurore', -1, true, ['#eafff8', '#1d4a63', '#8dffd0', '#0d2b3a', '#a5cddb'], // récompense du pass
    { shade: '#5d7fa6', bgA: '#2b6f8f', bgB: '#0a1f3a', glass: '#24597c', edge: '#8fe9e0', dot: '#4f93b0', shadow: '#02101f', shadowA: .5, blob: .35, gloss: .7, arrows: ['#8dffd0', '#ff9ad5', '#fff2b0', '#8ec5ff', '#ffb48a'] }),
  T('contraste', 'Contraste', 0, true, ['#ffffff', '#363636', '#ffd400', '#000000', '#c2c2c2'], // couleurs sûres pour le daltonisme
    { shade: '#777777', bgA: '#2b2b2b', bgB: '#000000', glass: '#2d2d2d', edge: '#8a8a8a', dot: '#6a6a6a', shadow: '#000000', blob: 0, gloss: .2, arrows: ['#ffffff', '#56b4e9', '#e69f00', '#f0e442', '#40c9a0'] }),
];
