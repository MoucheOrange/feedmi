# FeedMi, l'app (version 2, avec les amis)

Expo SDK 58, React Native, TypeScript. Ta semaine reste sur le téléphone ; les amis, invitations et séances partagées passent par Supabase. Sans serveur configuré, l'app tourne en **démonstration**, avec trois amis fictifs (Ludivine, Karim, Inès) qui répondent tout seuls.

## Lancer l'app sur ton téléphone

1. Installe **Expo Go** depuis le Play Store.
2. Dans un terminal, dans ce dossier :

   ```
   npm install
   npx expo start --tunnel
   ```

   La première fois, accepte l'installation du module de tunnel.
3. Scanne le QR code avec Expo Go. L'app se recharge toute seule à chaque modification.

Sur le même Wi-Fi, `npx expo start` suffit (plus rapide). Avec un câble USB : `adb reverse tcp:8081 tcp:8081` puis `npx expo start --localhost`.

## Ce qui est fait

- **Semaine** : grille de minuit à minuit, couches Routines et Indisponibilités, jauges (toucher une jauge choisit la routine à dessiner), zoom semaine / 3 jours / jour (pincer ou boutons 7 · 3 · 1), annuler / rétablir, bulles de retour.
- **Gestes** : toucher une case = poser un bloc ; appuyer puis glisser = dessiner ; glisser un bloc = le déplacer (rognage provisoire) ; tirer un bord = étirer ; garder le doigt immobile = roue.
- **Roue au pouce** : glisser sur l'action et lâcher, ou lever le doigt et toucher l'action. − 15 / + 15, Modifier, Dupliquer (puis toucher les jours), Projet, Verrou et Suppr. avec maintien d'une seconde. Actions selon le bloc (séance passée : Fait / Pas fait).
- **Fiche du bloc** : type, routine, jour, début et fin, alerte, tâches de la routine, note, verrou.
- **Menus** du jour et de la semaine : copier, coller, journées et semaines types (collage avec validation), faire le point, vider.
- **Semaine suivante** pré-remplie depuis la semaine type, en pointillés, à valider.
- **Routines** : objectif en heures (min–max) ou en séances, couleur, alerte, tâches.
- **Avertisseur** : état de santé, prochaines 24 h, essai d'alarme, réveil du matin semaine / week-end.
- **Accessibilité** : actions TalkBack sur chaque bloc, bouton + pour ajouter sans geste, roue utilisable sans glisser, zones tactiles de 48 dp, contrastes AA, animations réduites respectées.

## Version 2 : les amis

- **Compte** : prénom et e-mail, puis un code à 6 chiffres reçu par e-mail. Pas de mot de passe.
- **Amis** : code d'ami permanent (ex. MOU-4821) ou lien d'invitation valable 7 jours. Pour chaque ami, tu choisis ce que tu montres : **simple** (libre / occupé) ou **proche** (le détail). C'est à sens unique.
- **Invitations** : garde le doigt sur un bloc, puis « Inviter ». La séance a lieu dès que deux personnes ont accepté. Chacun choisit en privé la jauge où elle compte.
- **Changer l'horaire** : la fiche de la séance propose un autre horaire. Tant que tout le monde n'a pas répondu, l'ancien et le nouvel horaire s'affichent tous les deux, côte à côte, reliés par un « ? ». Le tien compte dans tes jauges et tes alertes ; l'autre est estompé.
- **Propositions d'un ami proche** : dans « Sa semaine », un ami qui te voit en proche peut te proposer un créneau, ou un autre horaire pour un de tes blocs. Tu vois un « ? » dans ta semaine et dans l'onglet Invitations ; rien ne change tant que tu n'as pas accepté.
- **Hors ligne** : chaque action s'affiche tout de suite et attend le réseau dans une file d'envoi.

## Brancher le vrai serveur (Supabase)

1. Copie `.env.example` en `.env` et mets l'URL du projet et la clé « publishable » (Supabase → Project Settings → API). Ce fichier n'est jamais envoyé sur GitHub. Sans `.env`, l'app reste en démonstration.
2. Installe la base : les fichiers de `supabase/migrations/` dans l'ordre (0001, 0002, 0003), avec l'éditeur SQL de Supabase ou `supabase db push`. Toutes les tables ont des règles d'accès : chacun ne lit que ce que ses amis lui montrent.
3. **Code à 6 chiffres par e-mail** : sur l'offre gratuite, Supabase n'autorise pas à modifier les e-mails sans un serveur d'envoi à soi.
   - Crée un compte **Brevo** ou **Resend** (gratuits pour de petits volumes) et récupère ses réglages SMTP.
   - Supabase → Authentication → Emails → SMTP Settings : active « Custom SMTP » et colle-les.
   - Dans les modèles **Magic Link** et **Confirm signup**, ajoute `Ton code FeedMi : {{ .Token }}`.
4. Relance `npx expo start` : l'onglet Invitations se connecte au vrai serveur.

## Vérifier

```
npx tsc --noEmit                 # types
npx expo lint                    # style (aucune erreur ; les avertissements restants viennent des règles du React Compiler, pas activé ici)
node supabase/test-rls.mjs       # règles d'accès de la base, sur un Postgres local (demande @electric-sql/pglite)
npx tsx --require ./tests/register.js tests/multi.test.ts   # amis, invitations, propositions, hors ligne (serveur simulé)
```

## Ce qui vient ensuite

- **Module natif de l'avertisseur** (Kotlin) : vraies alarmes plein écran qui sonnent en silencieux, setAlarmClock, reprogrammation au démarrage. Il demandera un « development build » (APK) au lieu d'Expo Go.
- Essai à deux vrais téléphones, une fois le code par e-mail branché.

## Structure

```
App.tsx                 onglets, roue, feuilles, programmation des alertes
src/model/              types, dates, règles (rognage, collage, jauges), stockage, alertes
src/ui/week/            écran Semaine, blocs, jauges, roue, fiches et menus
src/ui/screens/         Routines, Avertisseur, Invitations
src/multi/              version 2 : types, file d'envoi, serveur simulé, client Supabase
src/ui/multi/           compte, amis, invitations, séances partagées, propositions
supabase/migrations/    la base (tables, règles d'accès, fonctions)
src/ui/common/kit.tsx   boutons, puces, compteurs, feuille du bas, bulle
```

Vérifier avant d'envoyer : `npx tsc --noEmit`.
