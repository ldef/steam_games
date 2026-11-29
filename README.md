# Bibliothèque Steam

Petit site statique qui publie votre bibliothèque et vos succès sur GitHub Pages. La clé Steam reste côté script/Actions et n'est jamais envoyée au navigateur.

## Configuration locale

1. Installez Node.js 20 ou plus récent.
2. Copiez `.env.example` vers `.env`, puis renseignez `STEAM_API_KEY` et votre SteamID 64 (`STEAM_ID`). Le profil et les détails de jeux doivent être visibles par l'API Steam.
3. Lancez `npm run fetch` pour générer `data/games.json`.
4. Servez le dépôt avec `python -m http.server 8000`, puis ouvrez `http://localhost:8000`.

Le collecteur utilise uniquement les modules intégrés à Node.js. Les erreurs de statistiques individuelles sont signalées et produisent des valeurs `null` plutôt que d'arrêter la collecte. Le fichier `.env` est ignoré par Git.

## Déploiement GitHub Pages

1. Ajoutez les secrets du dépôt `STEAM_API_KEY` et `STEAM_ID` dans **Settings → Secrets and variables → Actions**.
2. Dans **Settings → Pages**, choisissez **GitHub Actions** comme source de déploiement.
3. Lancez le workflow **Update Steam library and deploy** depuis l'onglet **Actions**, ou laissez la mise à jour quotidienne planifiée s'exécuter. Chaque push sur `main` déclenche également une mise à jour et un déploiement.

Chaque exécution récupère les jeux et succès, puis déploie la page et `data/games.json` sur Pages. Le workflow peut aussi être lancé manuellement à tout moment.

Le workflow conserve également le dernier `games.json` dans le cache GitHub Actions. À chaque collecte, il vérifie les schémas de succès pour détecter les changements de total, mais ne recharge les succès joueur que si le temps de jeu, la date de lancement ou le total de succès a changé. Les nouveaux jeux et les statistiques indisponibles sont retentés. Le premier lancement avec un cache vide récupère les statistiques accessibles de tous les jeux ; les suivants ne rafraîchissent que les jeux concernés.
