-- Script pour créer le premier utilisateur admin
-- 
-- ÉTAPES À SUIVRE:
-- 
-- 1. Créer d'abord un utilisateur via une de ces méthodes:
--    a) Via la page /signup de l'application
--    b) Via l'interface Lovable Cloud > Authentication > Add User
--
-- 2. Récupérer l'UUID de l'utilisateur créé:
--    - Via Lovable Cloud > Authentication > Users
--    - Ou via cette requête SQL:
--
--    SELECT id, email FROM auth.users ORDER BY created_at DESC LIMIT 5;
--
-- 3. Remplacer 'VOTRE_USER_UUID_ICI' ci-dessous par l'UUID réel
-- 4. Exécuter ce script via Lovable Cloud > SQL Editor

-- ============================================================
-- ATTRIBUTION DU RÔLE ADMIN
-- ============================================================

-- Remplacer 'VOTRE_USER_UUID_ICI' par l'UUID de votre utilisateur
INSERT INTO public.user_roles (user_id, role, metadata)
VALUES (
  'VOTRE_USER_UUID_ICI'::uuid,
  'admin'::app_role,
  jsonb_build_object(
    'created_by', 'system',
    'reason', 'Premier administrateur - Configuration initiale',
    'created_at', NOW(),
    'environment', 'production'
  )
)
ON CONFLICT (user_id, role) 
DO UPDATE SET
  metadata = user_roles.metadata || EXCLUDED.metadata || jsonb_build_object(
    'updated_at', NOW(),
    'note', 'Rôle confirmé'
  );

-- ============================================================
-- VÉRIFICATION
-- ============================================================

-- Vérifier que le rôle a bien été attribué
SELECT 
  ur.user_id,
  ur.role,
  ur.created_at,
  ur.metadata
FROM public.user_roles ur
WHERE ur.user_id = 'VOTRE_USER_UUID_ICI'::uuid;

-- ============================================================
-- SCRIPT ALTERNATIF: Attribution par email
-- ============================================================
-- Si vous connaissez l'email mais pas l'UUID, utilisez cette version:
-- (Décommentez les lignes ci-dessous)

/*
DO $$
DECLARE
  target_user_id UUID;
  target_email TEXT := 'admin@votre-domaine.fr'; -- REMPLACER PAR VOTRE EMAIL
BEGIN
  -- Trouver l'UUID à partir de l'email
  SELECT id INTO target_user_id 
  FROM auth.users 
  WHERE email = target_email;

  IF target_user_id IS NULL THEN
    RAISE EXCEPTION 'Utilisateur non trouvé avec email: %', target_email;
  END IF;

  -- Attribuer le rôle admin
  INSERT INTO public.user_roles (user_id, role, metadata)
  VALUES (
    target_user_id,
    'admin'::app_role,
    jsonb_build_object(
      'created_by', 'system',
      'reason', 'Premier administrateur - Configuration initiale',
      'created_at', NOW(),
      'found_by_email', target_email
    )
  )
  ON CONFLICT (user_id, role) 
  DO UPDATE SET
    metadata = user_roles.metadata || EXCLUDED.metadata || jsonb_build_object(
      'updated_at', NOW()
    );

  RAISE NOTICE 'Rôle admin attribué à % (UUID: %)', target_email, target_user_id;
END $$;
*/

-- ============================================================
-- NOTES DE SÉCURITÉ
-- ============================================================
-- 
-- ⚠️  Le rôle admin donne accès complet à:
--     - Certification HDS (/hds-certification)
--     - Gestion des utilisateurs (/admin/users)
--     - Toutes les données sensibles
--
-- ✅  Bonnes pratiques:
--     - N'attribuez ce rôle qu'aux personnes de confiance
--     - Utilisez des mots de passe forts (min 8 caractères, majuscule, chiffre)
--     - Activez l'authentification 2FA si disponible
--     - Auditez régulièrement les logs d'accès
--
-- ============================================================
