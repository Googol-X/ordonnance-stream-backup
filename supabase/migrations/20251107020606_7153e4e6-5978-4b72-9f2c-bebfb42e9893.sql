-- Créer le bucket de storage pour les ordonnances
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ordonnances',
  'ordonnances',
  false,
  15728640, -- 15 MB max
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']
);

-- RLS pour le bucket ordonnances
-- Permettre l'upload pour tous (sera contrôlé par l'edge function)
CREATE POLICY "Allow authenticated uploads"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'ordonnances');

-- Permettre la lecture pour les utilisateurs authentifiés
CREATE POLICY "Allow authenticated reads"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'ordonnances');

-- Permettre les uploads publics via service role (edge function)
CREATE POLICY "Allow service role all operations"
ON storage.objects FOR ALL
TO service_role
USING (bucket_id = 'ordonnances');