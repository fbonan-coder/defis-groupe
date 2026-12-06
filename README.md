# Les défis du groupe

App web pour un petit groupe d'amis qui se motivent à coups de défis : **pompes, gainage, squats**, validés par la caméra du téléphone.

- Chacun fait sa série. La caméra compte seulement les répétitions correctes (amplitude, gainage, buste) et explique les refus.
- On lance un défi au groupe avec son score, et les autres essaient de l'égaler ou de le battre.
- On invite et on partage ses résultats par WhatsApp. Le lien d'un défi l'ouvre directement.
- Le fil « Aujourd'hui dans le groupe » montre qui a fait sa séance.

## Stack

- Vite + JavaScript vanilla (`index.html`, `src/`)
- MediaPipe Pose, chargé depuis jsDelivr, analyse tout sur le téléphone : aucune vidéo n'est envoyée
- Supabase : 4 tables (`membres`, `defis`, `resultats`, `seances`) et le temps réel
- Pas de comptes : chacun choisit son prénom au premier lancement

| Fichier | Rôle |
|---|---|
| `src/main.js` | Interface : groupe, défis, fil du jour, résumé de séance, WhatsApp |
| `src/detect.js` | Détection, règles des 3 exercices, dessin du squelette, démos |
| `src/store.js` | Accès aux données (Supabase, ou mode local si Supabase n'est pas configuré) |
| `supabase/migrations/` | Schéma SQL, RLS et temps réel |
| `.bolt/prompt` | Consignes pour l'IA de Bolt |

## Mise en ligne avec Bolt

1. **Importer le dépôt** : ouvrez <https://bolt.new/github.com/fbonan-coder/defis-groupe>. Vous pouvez aussi utiliser *Import from URL* dans Bolt avec l'adresse du dépôt. L'app démarre tout de suite en **mode local**.
2. **Connecter Supabase** : dans Bolt, cliquez sur *Supabase* puis connectez ou créez un projet. Bolt renseigne `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`.
3. **Créer les tables** : demandez à Bolt « Applique la migration `supabase/migrations/20261206000000_defis_groupe.sql` ». Vous pouvez aussi coller ce fichier dans l'éditeur SQL de Supabase.
4. **Déployer** : cliquez sur *Deploy* dans Bolt, puis ouvrez l'URL publique sur votre téléphone.
5. **Inviter** : choisissez votre prénom, puis touchez « Inviter par WhatsApp ».

> La caméra en direct peut être bloquée dans l'aperçu de Bolt, qui tourne dans un cadre. Testez-la sur l'URL déployée. « Filmer ma série » et « Voir une démo » marchent partout.

## En local

```bash
npm install
cp .env.example .env   # facultatif : sans Supabase, mode local
npm run dev
```

## Bon à savoir

- **Sécurité** : la clé Supabase publique permet à quiconque a l'adresse de l'app de lire et d'écrire. C'est suffisant pour un groupe d'amis. Pour aller plus loin, il faudra un code de groupe ou une connexion par lien magique.
- **Cadrage** : posez le téléphone au sol, de profil, en paysage, avec le corps entier dans le cadre.
- **Seuils** : pompes et squats ont trois niveaux d'exigence. Le gainage exige un alignement épaule-hanche-cheville d'au moins 160°.
