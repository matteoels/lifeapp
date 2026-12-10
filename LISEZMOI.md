# Mon agenda et mes progrès

Un site perso, pour téléphone et ordi, avec trois onglets :

- **Agenda** : tes cours de l'unif (déjà filtrés) et tes calendriers iCloud au même endroit, en vue jour ou semaine.
- **Checklist** : tes habitudes du jour, un check-in rapide (humeur, énergie, stress, motivation), tes blocs d'étude, la puff, tes activités fun et une note.
- **Progrès** : tes séries, tes graphiques sur 28 jours et sur 8 semaines, tes tests physiques, et ce qui va avec tes bonnes journées.

Le site tourne gratuitement sur Cloudflare Workers. Tes données (checklist, humeur, tests) sont stockées dans ton propre compte Cloudflare, et seule ta clé d'accès permet de les lire.

## Filtre des cours de l'unif

| Le cours… | Dans ton agenda |
| --- | --- |
| est un hoorcollege | affiché |
| cite le groupe CW2 (même « CW1 + CW2 » ou « CW1+2 ») | affiché |
| ne cite que le groupe CW1 | caché |
| porte sur Wiskunde bouwstenen | caché |
| est un examen | affiché |
| ne cite aucun groupe (ex. Vragenuurtje) | affiché, marqué « optionnel » |

Pour changer ces règles, modifie la fonction `decide()` dans `src/calendar.js`.

## Mise en ligne (environ 15 minutes)

Il te faut [Node.js](https://nodejs.org) (version 20 ou plus) et un compte gratuit sur [cloudflare.com](https://dash.cloudflare.com/sign-up).

### 1. Récupérer les liens de tes calendriers iCloud

Sur l'iPhone : app **Calendrier** → **Calendriers** (en bas) → touche le **(i)** à côté d'un calendrier → active **Calendrier public** → **Partager le lien** → copie-le.

Refais-le pour chaque catégorie que tu veux voir (Sport, Education, Project, Activity…).

Copie ensuite `feeds.example.json` en `feeds.json` et colle chaque lien dans le `"url": ""` du calendrier correspondant. Un calendrier sans lien est simplement ignoré. Tu peux aussi changer les couleurs.

`feeds.json` est dans le `.gitignore` : il n'ira jamais sur GitHub. Tu l'enverras à Cloudflare comme secret à l'étape 4.

> ⚠️ Un lien public permet à n'importe qui qui l'a de lire ce calendrier. Ne le partage pas. Garde aussi ton dépôt GitHub en privé.

### 2. Installer et se connecter

```bash
cd mon-agenda
npm install
npx wrangler login
```

### 3. Créer le stockage de tes progrès

```bash
npx wrangler kv namespace create DATA
```

Copie l'`id` affiché dans `wrangler.toml`, à la place de `REMPLACE_PAR_TON_ID_KV`.

### 4. Choisir ta clé d'accès

```bash
npx wrangler secret put ACCESS_KEY
```

Tape une clé longue et difficile à deviner (au moins 20 caractères). C'est elle qui protège ton agenda et tes données.

Envoie ensuite le lien de ton horaire TimeEdit (colle le lien .ics quand on te le demande), puis tes liens iCloud :

```bash
npx wrangler secret put TIMEEDIT_URL
npx wrangler secret put ICLOUD_FEEDS < feeds.json
```

Si tu changes `feeds.json` plus tard, relance juste cette commande.

### 5. Mettre en ligne

```bash
npx wrangler deploy
```

Tu obtiens une adresse du genre `https://mon-agenda.<ton-nom>.workers.dev`.

### 6. Ouvrir le site sur tes appareils

Ouvre une fois `https://mon-agenda.<ton-nom>.workers.dev/?k=TA_CLE` sur ton téléphone et sur ton ordi. La clé est ensuite retenue et disparaît de l'adresse.

Sur iPhone : Safari → bouton **Partager** → **Sur l'écran d'accueil**. Le site s'ouvre alors comme une app.

### 7. (Conseillé) Les cours filtrés directement dans l'app Calendrier

Le site fournit aussi un flux de tes cours déjà filtrés, que tu peux suivre sur l'iPhone à la place du flux TimeEdit complet :

Réglages → **Calendrier** → **Comptes** → **Ajouter un compte** → **Autre** → **Ajouter un calendrier avec abonnement**, puis colle :

```
https://mon-agenda.<ton-nom>.workers.dev/uni.ics?k=TA_CLE
```

Ensuite, supprime l'ancien abonnement TimeEdit : ton app Calendrier n'affichera plus que les cours où tu dois aller.

## Mettre le projet sur GitHub

```bash
git init
git add .
git commit -m "Mon agenda"
git branch -M main
git remote add origin https://github.com/<ton-nom>/<ton-repo>.git
git push -u origin main
```

Crée le dépôt en **privé**. Ta clé d'accès, tes liens TimeEdit et iCloud et tes données ne sont jamais dans les fichiers du projet. Ils restent sur Cloudflare.

## Modifier le site plus tard

- Tester sur ton ordi : copie `.dev.vars.example` en `.dev.vars`, puis lance `npm run dev` et ouvre `http://localhost:8787/?k=` suivi de la clé que tu as mise dans `.dev.vars`.
- Remettre en ligne après un changement : `npx wrangler deploy`.
- Les habitudes, les questions du check-in et les activités fun proposées sont en haut de la partie CHECKLIST de `public/index.html` (`HABITS`, `MOOD`, `REFLECT`, `FUN`).

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `src/worker.js` | Le serveur : clé d'accès, calendriers, sauvegarde des progrès |
| `src/calendar.js` | Lecture des fichiers .ics, répétitions, filtre des cours |
| `public/index.html` | Le site (agenda, checklist, progrès) |
| `wrangler.toml` | Réglages : fuseau horaire, stockage |
| `feeds.example.json` | Modèle de la liste de tes calendriers iCloud (à copier en `feeds.json`) |
