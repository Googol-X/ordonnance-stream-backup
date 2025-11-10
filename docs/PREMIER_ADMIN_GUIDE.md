# Guide: Créer le premier utilisateur admin

Ce guide vous explique comment créer et configurer votre premier utilisateur administrateur pour accéder à la certification HDS et à la gestion des utilisateurs.

## 🎯 Objectif

Créer un compte utilisateur et lui attribuer le rôle `admin` pour accéder aux pages protégées :
- `/hds-certification` - Certification HDS
- `/admin/users` - Gestion des utilisateurs et rôles

## 📋 Prérequis

- Accès à l'interface backend Lovable Cloud
- Un email valide pour créer le compte

## 🚀 Méthode 1: Via l'interface (Recommandé)

### Étape 1: Créer l'utilisateur

1. Ouvrir l'interface backend :
   - Cliquer sur "View Backend" dans Lovable
   - Ou aller directement dans votre dashboard Lovable Cloud

2. Aller dans **Authentication** > **Users**

3. Cliquer sur **"Add User"**

4. Remplir les informations :
   ```
   Email: admin@votre-domaine.fr
   Password: [Choisir un mot de passe fort]
   ☑ Auto Confirm User (important!)
   ```

5. Cliquer sur **"Create User"**

6. **Copier l'UUID** de l'utilisateur qui apparaît (format: `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`)

### Étape 2: Attribuer le rôle admin

1. Dans l'interface backend, aller dans **SQL Editor**

2. Coller ce script (remplacer `VOTRE_USER_UUID_ICI` par l'UUID copié) :

```sql
INSERT INTO public.user_roles (user_id, role, metadata)
VALUES (
  'VOTRE_USER_UUID_ICI'::uuid,
  'admin'::app_role,
  jsonb_build_object(
    'created_by', 'system',
    'reason', 'Premier administrateur',
    'created_at', NOW()
  )
);
```

3. Cliquer sur **"Run"**

4. Vérifier que le rôle a été attribué :

```sql
SELECT 
  ur.user_id,
  ur.role,
  ur.created_at
FROM public.user_roles ur
WHERE ur.user_id = 'VOTRE_USER_UUID_ICI'::uuid;
```

### Étape 3: Se connecter

1. Aller sur la page `/login` de votre application

2. Se connecter avec les identifiants créés :
   ```
   Email: admin@votre-domaine.fr
   Password: [Votre mot de passe]
   ```

3. Vérifier l'accès :
   - Vous devriez voir un badge rouge "admin" dans le header
   - Vous pouvez accéder à `/hds-certification`
   - Vous pouvez accéder à `/admin/users`

## 🔧 Méthode 2: Via l'application

### Étape 1: S'inscrire

1. Aller sur `/signup`

2. Créer un compte :
   ```
   Email: admin@votre-domaine.fr
   Mot de passe: [Min 8 caractères, 1 majuscule, 1 chiffre]
   Confirmer le mot de passe: [Identique]
   ```

3. Cliquer sur **"S'inscrire"**

4. Attendre la confirmation (redirection automatique vers `/login`)

### Étape 2: Trouver votre UUID

Dans l'interface backend, aller dans **SQL Editor** et exécuter :

```sql
SELECT id, email, created_at 
FROM auth.users 
ORDER BY created_at DESC 
LIMIT 5;
```

Copier votre UUID (correspond à votre email).

### Étape 3: Attribuer le rôle admin

Suivre l'**Étape 2** de la Méthode 1 ci-dessus.

## 📝 Script SQL alternatif (par email)

Si vous préférez utiliser l'email plutôt que l'UUID :

```sql
DO $$
DECLARE
  target_user_id UUID;
  target_email TEXT := 'admin@votre-domaine.fr'; -- MODIFIER ICI
BEGIN
  SELECT id INTO target_user_id 
  FROM auth.users 
  WHERE email = target_email;

  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non trouvé: %', target_email;
  END IF;

  INSERT INTO public.user_roles (user_id, role, metadata)
  VALUES (
    target_user_id,
    'admin'::app_role,
    jsonb_build_object(
      'created_by', 'system',
      'reason', 'Premier administrateur',
      'created_at', NOW()
    )
  )
  ON CONFLICT (user_id, role) DO NOTHING;

  RAISE NOTICE 'Rôle admin attribué à % (UUID: %)', target_email, target_user_id;
END $$;
```

## ✅ Vérification finale

Après connexion, vérifier que vous avez bien les accès admin :

### 1. Badge admin visible
- Dans le header, vous devez voir un badge rouge "admin" à côté de votre email

### 2. Menu déroulant
- Cliquer sur votre email dans le header
- Vous devez voir :
  - ✅ Gestion des utilisateurs
  - ✅ Certification HDS
  - ✅ Déconnexion

### 3. Accès aux pages protégées
- `/hds-certification` → ✅ Page accessible
- `/admin/users` → ✅ Page accessible
- Pas de message "Accès refusé"

## 🔐 Sécurité

### Bonnes pratiques

✅ **Mot de passe fort** :
- Minimum 8 caractères
- Au moins 1 majuscule
- Au moins 1 minuscule
- Au moins 1 chiffre
- Recommandé : caractères spéciaux

✅ **Email professionnel** :
- Utiliser un email professionnel vérifié
- Éviter les emails personnels pour les comptes admin

✅ **Audit régulier** :
- Vérifier les logs d'accès dans `/audit-logs`
- Surveiller les connexions suspectes

### Rôles disponibles

| Rôle | Description | Accès |
|------|-------------|-------|
| `admin` | Administrateur complet | Tout |
| `reviewer` | Révision de documents | Limité |
| `operator` | Opérations quotidiennes | Limité |

## 🆘 Dépannage

### "Accès refusé" après connexion

**Cause** : Le rôle admin n'a pas été correctement attribué.

**Solution** :
```sql
-- Vérifier les rôles existants
SELECT * FROM public.user_roles WHERE user_id = (
  SELECT id FROM auth.users WHERE email = 'votre-email@domaine.fr'
);

-- Si aucun résultat, réexécuter l'attribution de rôle
```

### "Email ou mot de passe incorrect"

**Cause** : Identifiants erronés ou compte non créé.

**Solution** :
1. Vérifier que le compte existe :
```sql
SELECT email, created_at FROM auth.users WHERE email = 'votre-email@domaine.fr';
```

2. Si le compte n'existe pas, le créer via l'interface backend

### Badge "admin" non visible

**Cause** : Le rôle est bien attribué mais pas chargé par l'application.

**Solution** :
1. Se déconnecter complètement
2. Vider le cache du navigateur (Ctrl+Shift+R)
3. Se reconnecter

## 📞 Support

Si vous rencontrez des difficultés :

1. Vérifier les logs dans la console du navigateur (F12)
2. Consulter `/audit-logs` pour voir les tentatives de connexion
3. Vérifier que l'auto-confirmation des emails est activée dans les paramètres d'authentification

---

**Date de dernière mise à jour** : 2025-01-10
**Version** : 1.0
