# Dedalo

Casse-tête 3D : un cube couvert de flèches, à vider dans le bon ordre. Sans pub, sans achat, jouable hors ligne.

Jouer : https://massivemedias.github.io/Gaming/

## Contenu

- 10 paliers de 20 niveaux, de 80 à plus de 350 flèches, puis des niveaux neufs sans fin. Le niveau 1 est déjà moyen à difficile. À chaque palier la difficulté mesurée saute d'une marche, et le palier finit sur un niveau Cauchemar.
- Mode Expert, calé sur une capture de « Cube Away » au niveau 110 : plus de 360 flèches dès le premier cube, environ 500 au niveau 110, plus de 600 à la fin. Longues flèches tordues (7 à 8 cases, 3 coudes), sens mélangés, 95 % des flèches bloquées au départ, une seule couleur, pièces en double. Les flèches se tressent : environ une sur trois passe sous une autre et reste coincée tant que celle du dessus est là, il faut donc suivre chaque trait jusqu'au bout. Mis d'office à qui a déjà gagné un niveau, réglable à tout moment.
- Jamais d'impasse : chaque cube est prouvé vidable quel que soit l'ordre joué (`sure` dans `js/gen.js`).
- Presque à chaque palier, une nouvelle mécanique : 11 formes, double pointe, arêtes dorées, glace, aiguillages, cases d'arrêt, cadenas, bombes, flèches numérotées, portails.
- 3 étoiles par niveau, une de moins par erreur. À zéro : continuer (offert la première fois, puis en pièces) ou abandonner, ce qui coûte un cœur et fait reculer la série.
- Récompenses : pièces avec multiplicateur, série de victoires, collection de cristaux, pass du mois, ligue. Tout se gagne en jouant.
- Mode Orbite : chaque flèche sortie prend une des sept places de l'anneau, trois de la même couleur fusionnent. L'ordre compte enfin : au hasard on perd presque toujours, un bon joueur peut toujours gagner.
- Un thème et un style de flèches gagnés à la fin de chaque palier, plus des thèmes à acheter en pièces : 21 thèmes et 12 styles en tout.
- Défi du jour, et cubes à volonté en mode Classique, Chrono, Sans faute ou Zen. Mode tranquille dans les réglages.
- Compte Google facultatif : la partie suit d'un appareil à l'autre.

## Installation sur un téléphone

- iPhone : Safari, Partager, « Sur l'écran d'accueil »
- Android : Chrome, menu, « Installer l'application »

Après la première ouverture, le jeu fonctionne sans réseau.

## Développement

Aucune dépendance, aucune compilation. `js/niveaux-1.js` et `js/niveaux-2.js` sont les tables de niveaux précédentes : elles servent à finir les parties commencées avec elles (voir `VER` dans `js/levels.js`).

    npm start                     # http://localhost:8080 (ajouter ?dev pour couper le cache hors ligne)
    npm run verifier              # prouve que chaque niveau se termine, quel que soit l'ordre
    node outils/cuire.mjs                # recalcule la campagne normale (environ 25 minutes)
    node outils/cuire.mjs 70 expert      # recalcule le mode Expert (environ 25 minutes à 2 coeurs, 40 essais suffisent)
    node outils/logo.mjs                 # redessine le logo et les icônes SVG, met le titre à jour dans index.html

Le nom technique reste `decube` (clé de sauvegarde, cache, identifiant du manifeste, projet Firebase) : le changer effacerait les parties en cours.

À chaque mise à jour publiée, changer `VERSION` dans `sw.js`. La mise à jour attend que le jeu soit fermé ou revenu à l'accueil : elle n'interrompt jamais une partie. Ne pas toucher à `js/gen.js` ni `js/niveaux.js` sans raison : les parties en cours en dépendent.

Connexion et sauvegarde : projet Firebase `decube-725ec`, Realtime Database, règles dans `outils/regles.json`.
Police : Radio Canada Big, licence OFL (`polices/OFL.txt`).
