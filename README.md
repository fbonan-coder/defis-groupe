# Les défis du groupe

App web pour un petit groupe d'amis qui se motivent à coups de défis : **pompes, gainage, squats**, validés par la caméra du téléphone.

- Chacun fait sa série. La caméra compte seulement les répétitions correctes (amplitude, gainage, buste) et explique les refus.
- On lance un défi au groupe avec son score, et les autres essaient de l'égaler ou de le battre.
- On invite et on partage ses résultats par WhatsApp. Le lien d'un défi l'ouvre directement.
- Le fil « Aujourd'hui dans le groupe » montre qui a fait sa séance.
- Un **coach vocal** (Inworld TTS) annonce les répétitions ou la durée du gainage, la distance au record du jour et au défi, et pousse à faire une de plus.

## Stack

- Vite + JavaScript vanilla (`index.html`, `src/`)
- MediaPipe Pose, chargé depuis jsDelivr, analyse tout sur le téléphone : aucune vidéo n'est envoyée
- Supabase : 4 tables (`membres`, `defis`, `resultats`, `seances`) et le temps réel
- Pas de comptes : chacun choisit son prénom au premier lancement

| Fichier | Rôle |
|---|---|
| `src/main.js` | Interface : groupe, défis, fil du jour, résumé de séance, WhatsApp |
| `src/detect.js` | Détection, règles des 3 exercices, dessin du squelette, démos |
| `src/coach.js` | Coach vocal : phrases, records du jour, lecture audio Inworld avec cache et repli sur la voix du navigateur |
| `supabase/functions/tts` | Fonction Supabase qui relaie Inworld TTS : la clé reste côté serveur |
| `src/store.js` | Accès aux données (Supabase, ou mode local si Supabase n'est pas configuré) |
| `supabase/migrations/` | Schéma SQL, RLS et temps réel |
| `.bolt/prompt` | Consignes pour l'IA de Bolt |

## Mise en ligne avec Bolt

1. **Importer le dépôt** : ouvrez <https://bolt.new/github.com/fbonan-coder/defis-groupe>. Vous pouvez aussi utiliser *Import from URL* dans Bolt avec l'adresse du dépôt. L'app démarre tout de suite en **mode local**.
2. **Connecter Supabase** : dans Bolt, cliquez sur *Supabase* puis connectez ou créez un projet. Bolt renseigne `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.
3. **Créer les tables** : demandez à Bolt « Applique la migration `supabase/migrations/20261206000000_defis_groupe.sql` ». Vous pouvez aussi coller ce fichier dans l'éditeur SQL de Supabase.
4. **Déployer** : cliquez sur *Deploy* dans Bolt, puis ouvrez l'URL publique sur votre téléphone.
5. **Inviter** : choisissez votre prénom, puis touchez « Inviter par WhatsApp ».

> La caméra en direct peut être bloquée dans l'aperçu de Bolt, qui tourne dans un cadre. Testez-la sur l'URL déployée. « Compter ma série » et « Voir une démo » marchent partout.

## Coach vocal (Inworld TTS)

L'app n'appelle jamais Inworld directement. Elle passe par la fonction Supabase `tts`, qui garde la clé.

1. **Ajouter la clé** : dans Supabase, ouvrez *Edge Functions*, puis *Secrets*. Créez `INWORLD_API_KEY` avec la clé Inworld en base64 (celle de l'en-tête `Authorization: Basic`).
   Facultatif : `INWORLD_VOICE` (par défaut `Hélène`) et `INWORLD_MODEL` (par défaut `inworld-tts-1.5-max`).
2. **Déployer la fonction** : demandez à Bolt « Déploie la fonction Supabase `supabase/functions/tts` », ou lancez `supabase functions deploy tts`.
3. Si la fonction répond 401, désactivez « Enforce JWT verification » pour `tts` dans Supabase.

Ce que dit le coach :

- Au départ : le record du jour du groupe pour cet exercice, avec son auteur, et l'objectif du défi en cours.
- Pompes et squats : le nombre de répétitions validées, et une consigne quand une répétition est refusée (« Plus bas ! », « Redressez le buste ! »).
- Gainage : la durée toutes les 10 secondes, le temps exact qui reste avant le record de temps en temps (« Plus que 27 secondes avant le record du jour ! »), et une alerte quand la posture casse.
- À 10, 5, 3, 2 et 1 répétitions du record ou du défi, puis « Record du jour égalé », « Nouveau record du jour ! » et des relances pour aller plus loin.

Les phrases sont mises en cache sur le téléphone, et les prochaines sont préchargées pendant la série. Si la fonction ne répond pas, la voix du navigateur prend le relais. Un bouton coupe la voix.

## En local

```bash
npm install
cp .env.example .env   # facultatif : sans Supabase, mode local
npm run dev
```

## Bon à savoir

- **Sécurité** : la clé Supabase publique permet à quiconque a l'adresse de l'app de lire et d'écrire. C'est suffisant pour un groupe d'amis. Pour aller plus loin, il faudra un code de groupe ou une connexion par lien magique.
- **Écran allumé** : pendant une série, l'app empêche le téléphone de se mettre en veille (Wake Lock : Chrome Android, Safari iOS 16.4 et plus récents).
- **Cadrage** : posez le téléphone au sol, de profil, en paysage, avec le corps entier dans le cadre.
- **Seuils** : pompes et squats ont trois niveaux d'exigence. Le gainage exige un alignement épaule-hanche-cheville d'au moins 160°.
