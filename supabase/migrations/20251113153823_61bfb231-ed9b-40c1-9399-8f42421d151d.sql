-- Fix Function Search Path Mutable security warning
-- Add SET search_path = public to update_dictionnaire_urgences_updated_at

CREATE OR REPLACE FUNCTION public.update_dictionnaire_urgences_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;