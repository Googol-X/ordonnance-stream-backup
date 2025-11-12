
-- Add active field to dictionnaire_urgences for enable/disable functionality
ALTER TABLE public.dictionnaire_urgences 
ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true;

-- Add index for better performance on active rules queries
CREATE INDEX IF NOT EXISTS idx_dictionnaire_urgences_active 
ON public.dictionnaire_urgences(active);

-- Add audit fields for tracking changes
ALTER TABLE public.dictionnaire_urgences 
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);

-- Create trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_dictionnaire_urgences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_dictionnaire_urgences_updated_at
BEFORE UPDATE ON public.dictionnaire_urgences
FOR EACH ROW
EXECUTE FUNCTION update_dictionnaire_urgences_updated_at();

-- Update RLS policies to allow admin management
CREATE POLICY "Admins can manage dictionnaire_urgences"
ON public.dictionnaire_urgences
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'))
WITH CHECK (has_role(auth.uid(), 'admin'));
