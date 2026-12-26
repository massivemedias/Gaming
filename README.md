# Dedalo

Casse-tête 3D : un cube couvert de flèches, à vider dans le bon ordre. Sans pub, sans achat, jouable hors ligne.

Jouer : https://massivemedias.github.io/Gaming/

## Contenu

- 200 niveaux dont la difficulté mesurée monte sans arrêt, de 35 à plus de 350 flèches, puis des niveaux neufs sans fin.
- Difficile, Extrême et Cauchemar reviennent à intervalles réguliers.
- Une nouvelle mécanique tous les 6 à 20 niveaux : 11 formes, double pointe, arêtes dorées, glace, aiguillages, cases d'arrêt, cadenas, bombes, flèches numérotées, portails.
- 3 étoiles par niveau, une de moins par erreur. À zéro : continuer (offert la première fois, puis en pièces) ou abandonner, ce qui coûte un cœur et fait reculer la série.
- Récompenses : pièces avec multiplicateur, série de victoires, collection de cristaux, pass du mois, ligue. Tout se gagne en jouant.
- Mode Orbite : chaque flèche sortie prend une des sept places de l'anneau, trois de la même couleur fusionnent. L'ordre compte enfin : au hasard on perd presque toujours, un bon joueur peut toujours gagner.
- Un thème et un style de flèches gagnés tous les 30 niveaux, plus des thèmes à acheter en pièces : 19 thèmes et 10 styles en tout.
- Défi du jour, et cubes à volonté en mode Classique, Chrono, Sans faute ou Zen. Mode tranquille dans les réglages.
- Compte Google facultatif : la partie suit d'un appareil à l'autre.

## Installation sur un téléphone

- iPhone : Safari, Partager, « Sur l'écran d'accueil »
- Android : Chrome, menu, « Installer l'application »

Après la première ouverture, le jeu fonctionne sans réseau.

## Développement

Aucune dépendance, aucune compilation.

    npm start                     # http://localhost:8080 (ajouter ?dev pour couper le cache hors ligne)
    npm run verifier              # joue les 200 niveaux dans des ordres aléatoires
    node outils/cuire.mjs         # recalcule la campagne (environ 25 minutes)

Le nom technique reste `decube` (clé de sauvegarde, cache, identifiant du manifeste, projet Firebase) : le changer effacerait les parties en cours.

À chaque mise à jour publiée, changer `VERSION` dans `sw.js`. La mise à jour attend que le jeu soit fermé ou revenu à l'accueil : elle n'interrompt jamais une partie. Ne pas toucher à `js/gen.js` ni `js/niveaux.js` sans raison : les parties en cours en dépendent.

Connexion et sauvegarde : projet Firebase `decube-725ec`, Realtime Database, règles dans `outils/regles.json`.
Police : Radio Canada Big, licence OFL (`polices/OFL.txt`).
