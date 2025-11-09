-- ============================================
-- MIGRATION: Sécurisation RLS system_alerts
-- ============================================
-- OBJECTIF: Restreindre l'accès aux alertes de sécurité
-- AVANT: Tous les utilisateurs authentifiés pouvaient lire/modifier/supprimer
-- APRÈS: Seuls admin/operator peuvent lire, seuls admin peuvent modifier/supprimer

-- 1. Retirer la policy dangereuse existante
DROP POLICY IF EXISTS "Allow all operations for authenticated users on system_alerts" ON public.system_alerts;

-- 2. Policy: Admins peuvent tout faire
CREATE POLICY "Admins can manage system_alerts"
  ON public.system_alerts
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'))
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- 3. Policy: Operators et reviewers peuvent lire uniquement
CREATE POLICY "Operators and reviewers can read system_alerts"
  ON public.system_alerts
  FOR SELECT
  TO authenticated
  USING (
    has_role(auth.uid(), 'admin') OR 
    has_role(auth.uid(), 'operator') OR 
    has_role(auth.uid(), 'reviewer')
  );

-- 4. Policy: Service role peut insérer (pour security-alert-monitor function)
CREATE POLICY "Service can insert system_alerts"
  ON public.system_alerts
  FOR INSERT
  TO service_role
  WITH CHECK (true);

-- 5. Trigger pour audit trail sur modifications d'alertes
CREATE OR REPLACE FUNCTION public.audit_system_alerts_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Log dans audit_logs lors de modifications/suppressions d'alertes
  IF (TG_OP = 'UPDATE') THEN
    INSERT INTO public.audit_logs (
      user_id,
      action,
      resource_type,
      resource_id,
      metadata
    ) VALUES (
      auth.uid(),
      'system_alert.update',
      'system_alerts',
      NEW.id::text,
      jsonb_build_object(
        'old_resolved', OLD.resolved,
        'new_resolved', NEW.resolved,
        'alert_type', NEW.alert_type,
        'severity', NEW.severity
      )
    );
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    INSERT INTO public.audit_logs (
      user_id,
      action,
      resource_type,
      resource_id,
      metadata
    ) VALUES (
      auth.uid(),
      'system_alert.delete',
      'system_alerts',
      OLD.id::text,
      jsonb_build_object(
        'alert_type', OLD.alert_type,
        'severity', OLD.severity,
        'resolved', OLD.resolved
      )
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

-- 6. Attacher le trigger
DROP TRIGGER IF EXISTS audit_system_alerts_trigger ON public.system_alerts;
CREATE TRIGGER audit_system_alerts_trigger
  AFTER UPDATE OR DELETE ON public.system_alerts
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_system_alerts_changes();