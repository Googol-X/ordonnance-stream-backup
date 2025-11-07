-- Supprimer l'ancienne politique
DROP POLICY IF EXISTS "Allow operators to manage notification config" ON public.system_config;

-- Créer une nouvelle politique qui permet à tout le monde de gérer les configurations de notifications
CREATE POLICY "Allow notification config management" 
ON public.system_config 
FOR ALL
USING (
  config_key IN ('URGENCY_NOTIFICATION_EMAILS', 'URGENCY_NOTIFICATION_PHONES')
)
WITH CHECK (
  config_key IN ('URGENCY_NOTIFICATION_EMAILS', 'URGENCY_NOTIFICATION_PHONES')
);