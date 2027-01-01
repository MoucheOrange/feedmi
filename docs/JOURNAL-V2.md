# Journal de la nuit — FeedMi V2 (multi)

## 31 décembre, soir
- Projet Supabase « FeedMi » créé (offre gratuite, région Paris, id czomxrogruvborostnor).
- Base écrite : profils, amis (accès simple ou proche, à sens unique), demandes par code, liens 7 jours,
  semaine visible par les amis, séances partagées, propositions « ? », messages. Règles d'accès côté serveur.
- 31 tests de la base passent sur un vrai Postgres local (PGlite) : supabase/test-rls.mjs.
- Couche multi de l'app : file d'envoi hors ligne, serveur simulé (Ludivine, Karim, Inès), client Supabase.
  20 tests passent.
- En attente : installation de la base sur Supabase (le connecteur demande ta validation),
  droit d'écriture GitHub sur routine-is-cool.
- Nouveau dépôt GitHub : MoucheOrange/feedmi. `main` = version 1, `v2` = travail de la nuit.
- Base installée sur Supabase (migrations 0001 et 0002), règles d'accès actives sur les 10 tables,
  avis de sécurité traité ; création du profil vérifiée sur le vrai serveur. 34 tests locaux passent.
- À faire par Mouche dans Supabase : modèle d'e-mail « Magic Link » → ajouter {{ .Token }} pour recevoir un code à 6 chiffres.

## 31 décembre, 18 h (relance 1)
- Écrans faits : connexion (prénom, e-mail, code), Amis (mon code, lien 7 jours, ajout par code,
  simple/proche, semaine d'un ami, retirer, compte), onglet Invitations (nouvelles, en attente,
  à venir, refusées, pastille sur l'onglet), fiche d'invitation (jauge proposée d'après l'étiquette),
  fiche de séance partagée (participants, jauge, proposer un horaire, « ? » avec Ancien/Proposé,
  contre-proposition, me retirer, dernier participant), « Inviter » dans la roue.
- Les séances partagées apparaissent dans la grille, la vue liste, les jauges et les alertes.
- Testé dans le navigateur avec les amis simulés : tout le parcours passe, sans erreur.
- Supabase : les modèles d'e-mail demandent un SMTP à soi (offre gratuite). À brancher demain (Brevo ou Resend).

## 31 décembre, phase suivante
- Lint propre : 0 erreur (`npx expo lint`). Les 34 avertissements restants viennent des règles du React Compiler,
  qui n'est pas activé dans FeedMi (les gestes lisent l'état par une référence, c'est voulu).
- **Propositions d'un ami proche** : depuis « Sa semaine », proposer un créneau ou « Déplacer ? » un de ses blocs.
  Chez l'autre : bloc « ? » en pointillés dans la grille et la liste, section « Propositions dans ta semaine »,
  fiche Accepter / Refuser (choix de la jauge, ou Ponctuel ; ancien et nouvel horaire pour un déplacement).
  Rien ne change tant qu'on n'a pas accepté ; l'autre est prévenu. Mes propositions en attente se retirent.
  Migration **0003_propositions_amis.sql**, testée en local (42 tests de la base passent),
  installée sur Supabase avec ton accord (règles d'accès actives, fermée aux visiteurs non connectés, temps réel branché).
- **Changement d'horaire en cours** : l'ancien et le nouvel horaire s'affichent tous les deux, côte à côte
  dans la colonne, avec un « ? » et le lecteur d'écran dit lequel est l'actuel et lequel est proposé.
  Seul le mien compte dans les jauges et les alertes.
- README réécrit pour la V2 : `.env`, migrations, SMTP Brevo/Resend pour le code à 6 chiffres, tests.
- Vérifié : types, lint, 31 tests multi, 42 tests de la base, 11 tests ponctuels, parcours navigateur sans erreur,
  paquet Android (1263 modules).

## 31 décembre, 19 h 30 (relance 3, lancée par Mouche)
- Migration 0003 installée sur Supabase (avec ton accord).
- Relecture des écrans V2 en démonstration : espaces insécables dans les guillemets et devant « : ; ! ? »
  (plus de « » » seul en début de ligne dans les nouvelles et les bulles), bouton « Tout effacer » pour les nouvelles.
- Vérifié : types, lint sans erreur, tests multi et base, paquet Android. Poussé sur v2, aperçu à jour.

## 31 décembre, 20 h (relance 3 programmée)
- Migration 0003 déjà installée (voir plus haut), rien de plus sur Supabase.
- Quand tu réponds à une proposition d'ami, son message « X te propose… » s'efface avec, au lieu de rester dans les nouvelles.
- Vérifié : types, lint sans erreur, tests multi, parcours navigateur, paquet Android. Poussé sur v2, aperçu à jour.
- 22 h (relance 5) : texte de la semaine d’un ami simple reformulé (« te montre seulement ses moments occupés, sans le détail »). Connexion relue, rien à changer.

## 1er janvier
- Sur le web, la confirmation (ex. « Supprimer ce bloc ? ») s'affiche dans l'app au lieu d'une fenêtre du navigateur, bloquée dans l'aperçu.
- Sur un grand écran, l'app garde la largeur d'un téléphone (430 px), centrée, au lieu d'étirer chaque bouton sur toute la fenêtre.
