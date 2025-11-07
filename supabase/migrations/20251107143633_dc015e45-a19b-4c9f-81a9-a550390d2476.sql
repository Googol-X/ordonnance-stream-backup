-- Sécurisation de la table dictionnaire_preanalytiques_versions

-- Activer RLS
ALTER TABLE dictionnaire_preanalytiques_versions ENABLE ROW LEVEL SECURITY;

-- Policy: Lecture publique (versions du dictionnaire)
CREATE POLICY "Public can read dictionary versions" 
ON dictionnaire_preanalytiques_versions 
FOR SELECT 
USING (true);

-- Policy: Admins peuvent tout gérer
CREATE POLICY "Admin can manage dictionary versions" 
ON dictionnaire_preanalytiques_versions 
FOR ALL 
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));