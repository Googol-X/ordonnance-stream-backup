-- Permettre aux opérateurs et admins de gérer les configurations de notifications
CREATE POLICY "Allow operators to manage notification config" 
ON public.system_config 
FOR ALL
USING (
  config_key IN ('URGENCY_NOTIFICATION_EMAILS', 'URGENCY_NOTIFICATION_PHONES')
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role))
)
WITH CHECK (
  config_key IN ('URGENCY_NOTIFICATION_EMAILS', 'URGENCY_NOTIFICATION_PHONES')
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'operator'::app_role))
);