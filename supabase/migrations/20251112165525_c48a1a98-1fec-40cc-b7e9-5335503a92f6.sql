-- Ajouter colonnes d'audit pour dictionnaire_tests
ALTER TABLE dictionnaire_tests 
ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
ADD COLUMN IF NOT EXISTS updated_by uuid;

-- Ajouter colonnes d'audit pour dictionnaire_preanalytiques
ALTER TABLE dictionnaire_preanalytiques 
ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
ADD COLUMN IF NOT EXISTS updated_by uuid;

-- Trigger pour auto-update du timestamp sur dictionnaire_tests
CREATE OR REPLACE FUNCTION update_dictionnaire_tests_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_dictionnaire_tests_updated_at 
    BEFORE UPDATE ON dictionnaire_tests 
    FOR EACH ROW EXECUTE FUNCTION update_dictionnaire_tests_updated_at();

-- Trigger pour auto-update du timestamp sur dictionnaire_preanalytiques
CREATE OR REPLACE FUNCTION update_dictionnaire_preanalytiques_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_dictionnaire_preanalytiques_updated_at 
    BEFORE UPDATE ON dictionnaire_preanalytiques 
    FOR EACH ROW EXECUTE FUNCTION update_dictionnaire_preanalytiques_updated_at();

-- Supprimer les anciennes policies
DROP POLICY IF EXISTS "Allow public read on dictionnaire_tests" ON dictionnaire_tests;
DROP POLICY IF EXISTS "Allow public read on dictionnaire_preanalytiques" ON dictionnaire_preanalytiques;

-- Lecture publique pour dictionnaire_tests (pour le pipeline)
CREATE POLICY "Public can read tests"
ON dictionnaire_tests FOR SELECT
USING (true);

-- Lecture publique pour dictionnaire_preanalytiques (pour le pipeline)
CREATE POLICY "Public can read preanalytiques"
ON dictionnaire_preanalytiques FOR SELECT
USING (true);

-- Admins peuvent tout gérer sur dictionnaire_tests
CREATE POLICY "Admins can manage tests"
ON dictionnaire_tests FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Admins peuvent tout gérer sur dictionnaire_preanalytiques
CREATE POLICY "Admins can manage preanalytiques"
ON dictionnaire_preanalytiques FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));