# Connecter Supabase à Can I Eat It

Les profils, l’OCR et les sauvegardes chiffrées par fichier fonctionnent sans compte. Supabase ajoute la connexion par e-mail, une copie chiffrée des profils et une base communautaire modérée. Les projets SQLite existants restent indépendants.

## Préparer le projet

Utiliser la CLI Supabase 3.8 depuis la racine du dépôt. La machine doit pouvoir joindre l’API de gestion et, selon la commande, le service de base de données du projet. Pour une session automatisée, fournir le jeton personnel `SUPABASE_ACCESS_TOKEN` via un gestionnaire de secrets. En terminal interactif, utiliser `supabase login`.

```sh
supabase projects list
REF='remplacer-par-la-reference-du-projet'
supabase migration list --remote="$REF"
supabase db push --remote="$REF" --skip-vault --dry-run
```

Vérifier la référence du projet et le plan de migration. La seule migration attendue est [20261230000000_can_i_eat_it.sql](../supabase/migrations/20261230000000_can_i_eat_it.sql). Elle réserve les noms `public.ciei_vaults` et `public.ciei_dishes`. S’ils sont déjà employés par un autre service ou si des migrations distantes sont absentes du dépôt, intégrer ce fichier dans l’historique de migrations du projet concerné avant tout déploiement.

```sh
supabase db push --remote="$REF" --skip-vault
supabase migration list --remote="$REF"
```

Le drapeau `--skip-vault` préserve les secrets du service Supabase Vault. Le coffre de profils de l’application est une table PostgreSQL distincte.

## Configurer la connexion

1. Dans **Authentication**, activer le fournisseur **Email**. Dans **URL Configuration**, renseigner l’origine HTTPS de production dans **Site URL**. Autoriser les URL de retour exactes, par exemple `https://can-i-eat-it-five.vercel.app/` et, pour le développement local, `http://localhost:5173/`. Ouvrir les liens reçus dans le navigateur qui a initié la demande, car PKCE y conserve le code de vérification.
2. Dans **Connect**, copier l’URL du projet et la clé publique **Publishable key**. Dans les variables d’environnement de Vercel, renseigner `VITE_SUPABASE_URL` avec `https://<référence>.supabase.co` et `VITE_SUPABASE_PUBLISHABLE_KEY` avec la clé commençant par `sb_publishable_`. Redéployer pour intégrer ces valeurs au client. Pour le développement, utiliser les mêmes noms dans `.env.local` et redémarrer Vite.
3. En l’absence de configuration à la compilation, **Mon compte** permet de choisir le projet sur cet appareil. Vérifier le domaine avant de saisir les identifiants. Chaque appareil doit utiliser le même projet pour retrouver le même compte.

Pour permettre la connexion mobile sans dépendre de l’ouverture du lien dans une vue web intégrée, inclure le code à usage unique `{{ .Token }}` dans les modèles de courriel de confirmation et de connexion Supabase. L’application permet de le saisir sur l’appareil qui a demandé la connexion.

Tout ce qui commence par `VITE_` est lisible dans le navigateur. Garder hors du client et du dépôt le jeton de gestion, le mot de passe PostgreSQL, les clés `sb_secret_` et `service_role`.

## Confidentialité et modération

- **Coffre.** Chaque compte a une ligne privée, supprimée avec le compte. Le navigateur chiffre les profils avec AES-GCM avant l’envoi. Conserver la clé de récupération séparément. La réinitialisation du mot de passe ne récupère pas cette clé. Les données de travail sur l’appareil restent en clair. Les lectures et écritures sont manuelles. En cas de conflit, relire la version distante avant de choisir la copie à conserver.
- **Communauté.** Seul un utilisateur connecté peut proposer un plat. La soumission comprend son nom, les identifiants d’ingrédients et éventuellement le restaurant et la ville. Les champs libres peuvent contenir des informations personnelles, à retirer avant l’envoi. Le statut initial est `pending_review`. Seuls les plats `community_verified` sont visibles du public. Une modération ne garantit ni la composition du plat ni l’absence de traces.
- **Modérateurs.** Un administrateur Supabase peut attribuer `ciei_moderator: true` dans les `app_metadata` du compte via l’API Auth Admin en préservant les champs existants. Renouveler la session pour actualiser le jeton. Les règles ignorent les `user_metadata` modifiables par le client. Les modérateurs voient toutes les propositions et peuvent uniquement en changer le statut. Ils ne peuvent pas lire les coffres des autres utilisateurs.

## Vérifier les accès

Sur une base Supabase locale **vide et migrée**, exécuter [les tests SQL](../supabase/tests/access.sql) comme `postgres`. La transaction crée deux comptes fictifs, vérifie les rôles et annule les écritures. Utiliser une base de test dédiée, car les déclencheurs personnalisés sur les utilisateurs pourraient avoir des effets externes.

```sh
psql "$LOCAL_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/tests/access.sql
```

Vérifier ensuite le service avec deux navigateurs. Transférer un profil de test, lire la même copie sur les deux appareils puis modifier la copie distante depuis le premier. Une écriture depuis le second doit signaler un conflit. Soumettre un plat et vérifier depuis un navigateur déconnecté que seule la validation par un modérateur le rend public.
