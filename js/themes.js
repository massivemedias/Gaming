// ui : [encre, papier, accent, texte sur accent, encre douce] ; gl : couleurs du rendu
const base = { gloss: .5, blob: .2, good: '#1fa37a', bad: '#ff2038', gold: '#f6a400', ice: '#a9dcf5', lock: '#5d6470', turn: '#2f7de1', pad: '#d8344c', shadowA: .34, shade: '#8fa3b8' };
const T = (id, nom, prix, sombre, ui, gl) => ({ id, nom, prix, sombre, ui, gl: { ...base, ...gl } });
export const THEMES = [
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
  T('aurore', 'Aurore', -1, true, ['#eafff8', '#1d4a63', '#8dffd0', '#0d2b3a', '#a5cddb'], // récompense du pass
    { shade: '#5d7fa6', bgA: '#2b6f8f', bgB: '#0a1f3a', glass: '#24597c', edge: '#8fe9e0', dot: '#4f93b0', shadow: '#02101f', shadowA: .5, blob: .35, gloss: .7, arrows: ['#8dffd0', '#ff9ad5', '#fff2b0', '#8ec5ff', '#ffb48a'] }),
  T('contraste', 'Contraste', 0, true, ['#ffffff', '#363636', '#ffd400', '#000000', '#c2c2c2'], // couleurs sûres pour le daltonisme
    { shade: '#777777', bgA: '#2b2b2b', bgB: '#000000', glass: '#2d2d2d', edge: '#8a8a8a', dot: '#6a6a6a', shadow: '#000000', blob: 0, gloss: .2, arrows: ['#ffffff', '#56b4e9', '#e69f00', '#f0e442', '#40c9a0'] }),
];
