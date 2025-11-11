-- ============================================================
-- Phase 1: Création de la table profiles
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS pour profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Service can insert profiles" ON public.profiles;

-- Create policies
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "Service can insert profiles"
  ON public.profiles FOR INSERT
  WITH CHECK (true);

-- Trigger pour créer automatiquement un profil lors de l'inscription
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email)
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- Phase 2: Mise à jour de la table document_access
-- ============================================================

-- Ajouter des colonnes manquantes si nécessaire
ALTER TABLE public.document_access 
  ADD COLUMN IF NOT EXISTS granted_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.document_access 
  ADD COLUMN IF NOT EXISTS granted_by UUID REFERENCES auth.users(id);

-- Créer les index pour les performances
CREATE INDEX IF NOT EXISTS idx_document_access_doc_id ON public.document_access(doc_id);
CREATE INDEX IF NOT EXISTS idx_document_access_user_id ON public.document_access(user_id);

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view their own document access" ON public.document_access;
DROP POLICY IF EXISTS "Service can insert document access" ON public.document_access;

-- RLS policy pour permettre aux utilisateurs de voir leur propre accès
CREATE POLICY "Users can view their own document access"
  ON public.document_access FOR SELECT
  USING (auth.uid() = user_id OR has_role(auth.uid(), 'admin'));

CREATE POLICY "Service can insert document access"
  ON public.document_access FOR INSERT
  WITH CHECK (true);