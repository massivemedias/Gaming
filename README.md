# Décube

Casse-tête 3D : un cube couvert de flèches, à vider dans le bon ordre. Sans pub, sans compte, sans achat, jouable hors ligne.

## Contenu

- Campagne sans fin : chaque niveau est unique et toujours faisable. Difficile aux multiples de 5, Extrême aux multiples de 10, Cauchemar aux multiples de 25.
- Défi du jour avec série, et cubes à volonté de Facile à Cauchemar en mode Classique, Chrono, Sans faute ou Zen.
- Mécaniques : flèches pliées, 11 formes, double pointe, arêtes dorées, flèches gelées, aiguillages, cases d'arrêt, clés et cadenas, bombes.
- Indices, gommes et baguettes gagnés en jouant. 8 thèmes, dont un à couleurs sûres pour le daltonisme.
- La partie en cours est sauvegardée à chaque coup.

## Gestes

Toucher : lancer une flèche. Glisser : tourner. Pincer : zoomer. Deux doigts : déplacer. Doigt maintenu : voir le trajet sans lancer.

## Installation sur un téléphone

Le jeu doit être servi en HTTPS (GitHub Pages convient : Settings, Pages, branche `main`, dossier racine).
Ouvrir l'adresse une fois, puis :

- iPhone : Safari, Partager, « Sur l'écran d'accueil »
- Android : Chrome, menu, « Installer l'application »

Après cette première ouverture, il fonctionne sans réseau.

## Développement

Aucune dépendance, aucune compilation.

    npm start                 # http://localhost:8080 (ajouter ?dev pour couper le cache hors ligne)
    npm run verifier -- 1000  # joue les 1000 premiers niveaux dans des ordres aléatoires

À chaque mise à jour publiée, changer `VERSION` dans `sw.js`.

Police : Radio Canada Big, licence OFL (`polices/OFL.txt`).
