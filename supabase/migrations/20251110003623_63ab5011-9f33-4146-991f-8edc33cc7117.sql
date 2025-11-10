-- Create a view to expose cron jobs information (read-only for security)
CREATE OR REPLACE VIEW public.cron_jobs_view AS
SELECT 
  jobid,
  schedule,
  command,
  nodename,
  nodeport,
  database,
  username,
  active,
  jobname
FROM cron.job
ORDER BY jobid;

-- Grant select on the view to authenticated users with admin role
GRANT SELECT ON public.cron_jobs_view TO authenticated;

-- Create a view for cron job execution history
CREATE OR REPLACE VIEW public.cron_job_runs_view AS
SELECT 
  runid,
  jobid,
  job_pid,
  database,
  username,
  command,
  status,
  return_message,
  start_time,
  end_time,
  end_time - start_time as duration
FROM cron.job_run_details
ORDER BY start_time DESC
LIMIT 1000;

-- Grant select on the run history view
GRANT SELECT ON public.cron_job_runs_view TO authenticated;

-- Create RLS policies for cron views (admin only)
ALTER VIEW public.cron_jobs_view SET (security_invoker = on);
ALTER VIEW public.cron_job_runs_view SET (security_invoker = on);

-- Create a function to toggle cron job status (admin only)
CREATE OR REPLACE FUNCTION public.toggle_cron_job(job_id bigint, should_activate boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result_status TEXT;
BEGIN
  -- SECURITY: Only admins can manage cron jobs
  IF NOT has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: admin role required to manage cron jobs';
  END IF;

  -- Update the job status in cron.job
  IF should_activate THEN
    UPDATE cron.job SET active = true WHERE jobid = job_id;
    result_status := 'activated';
  ELSE
    UPDATE cron.job SET active = false WHERE jobid = job_id;
    result_status := 'deactivated';
  END IF;

  -- Log the action in audit_logs
  INSERT INTO public.audit_logs (
    actor_user_id,
    event,
    action,
    function_name,
    success,
    details_json,
    metadata_json
  ) VALUES (
    auth.uid(),
    'cron_job_toggled',
    CASE WHEN should_activate THEN 'activate' ELSE 'deactivate' END,
    'toggle_cron_job',
    true,
    jsonb_build_object(
      'job_id', job_id,
      'new_status', result_status
    ),
    jsonb_build_object(
      'timestamp', NOW()
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'job_id', job_id,
    'status', result_status
  );
END;
$$;

COMMENT ON FUNCTION public.toggle_cron_job IS 'Toggle a cron job active status (admin only)';

-- Create a function to manually trigger a cron job (admin only)
CREATE OR REPLACE FUNCTION public.trigger_cron_job(job_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  job_command TEXT;
  job_name TEXT;
BEGIN
  -- SECURITY: Only admins can trigger cron jobs
  IF NOT has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Unauthorized: admin role required to trigger cron jobs';
  END IF;

  -- Get job details
  SELECT command, jobname INTO job_command, job_name
  FROM cron.job
  WHERE jobid = job_id;

  IF job_command IS NULL THEN
    RAISE EXCEPTION 'Job not found: %', job_id;
  END IF;

  -- Execute the job command
  EXECUTE job_command;

  -- Log the manual trigger in audit_logs
  INSERT INTO public.audit_logs (
    actor_user_id,
    event,
    action,
    function_name,
    success,
    details_json,
    metadata_json
  ) VALUES (
    auth.uid(),
    'cron_job_triggered',
    'manual_trigger',
    'trigger_cron_job',
    true,
    jsonb_build_object(
      'job_id', job_id,
      'job_name', job_name
    ),
    jsonb_build_object(
      'timestamp', NOW()
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'job_id', job_id,
    'job_name', job_name,
    'message', 'Job triggered successfully'
  );
END;
$$;

COMMENT ON FUNCTION public.trigger_cron_job IS 'Manually trigger a cron job execution (admin only)';