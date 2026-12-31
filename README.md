# FeedMi, l'app (version 1, solo)

Expo SDK 58, React Native, TypeScript. Tout est gardé sur le téléphone.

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

## Ce qui vient ensuite

- **Module natif de l'avertisseur** (Kotlin) : vraies alarmes plein écran qui sonnent en silencieux, setAlarmClock, reprogrammation au démarrage. Il demandera un « development build » (APK) au lieu d'Expo Go.
- **Version 2** : amis, invitations, séances partagées (onglet Invitations).

## Structure

```
App.tsx                 onglets, roue, feuilles, programmation des alertes
src/model/              types, dates, règles (rognage, collage, jauges), stockage, alertes
src/ui/week/            écran Semaine, blocs, jauges, roue, fiches et menus
src/ui/screens/         Routines, Avertisseur, Invitations
src/ui/common/kit.tsx   boutons, puces, compteurs, feuille du bas, bulle
```

Vérifier avant d'envoyer : `npx tsc --noEmit`.
