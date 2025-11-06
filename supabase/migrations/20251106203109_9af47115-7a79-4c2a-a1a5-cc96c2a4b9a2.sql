-- Fix search_path for the update function
CREATE OR REPLACE FUNCTION public.update_patients_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at_utc = now();
  RETURN NEW;
END;
$$;