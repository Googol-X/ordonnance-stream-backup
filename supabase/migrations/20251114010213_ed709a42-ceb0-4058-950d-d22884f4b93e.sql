-- Fix search_path security warning for audit_system_alerts_changes function
CREATE OR REPLACE FUNCTION audit_system_alerts_changes()
RETURNS TRIGGER 
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (
      actor_user_id,
      action,
      metadata_json
    ) VALUES (
      auth.uid(),
      'system_alert.delete',
      jsonb_build_object(
        'alert_id', OLD.alert_id,
        'alert_type', OLD.alert_type,
        'severity', OLD.severity,
        'resolved', OLD.resolved
      )
    );
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_logs (
      actor_user_id,
      action,
      metadata_json
    ) VALUES (
      auth.uid(),
      'system_alert.update',
      jsonb_build_object(
        'alert_id', NEW.alert_id,
        'alert_type', NEW.alert_type,
        'severity', NEW.severity,
        'resolved', NEW.resolved,
        'old_resolved', OLD.resolved
      )
    );
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;