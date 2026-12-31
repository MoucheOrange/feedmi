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
