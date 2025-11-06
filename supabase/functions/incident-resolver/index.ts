import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { incident_id, action, resolution_notes, resolved_by } = await req.json();

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    console.log(`Resolving incident ${incident_id} with action: ${action}`);

    // Get incident details
    const { data: incident, error: fetchError } = await supabase
      .from('incidents')
      .select('*')
      .eq('incident_id', incident_id)
      .single();

    if (fetchError || !incident) throw new Error('Incident not found');

    const actions = [...(incident.actions_taken || [])];
    const timestamp = new Date().toISOString();

    // Apply resolution protocol based on incident type
    switch (incident.incident_type) {
      case 'OCR':
        if (action === 'freeze_pipeline') {
          actions.push({ action: 'freeze_pipeline', timestamp, notes: 'OCR pipeline frozen' });
          // Update circuit breaker
          await supabase
            .from('circuit_breaker_state')
            .update({ status: 'OPEN' })
            .eq('breaker_name', 'ocr_provider');
        } else if (action === 'reset_provider') {
          actions.push({ action: 'reset_provider', timestamp, notes: 'Provider check reset' });
          // Reset circuit breaker
          await supabase
            .from('circuit_breaker_state')
            .update({ status: 'CLOSED', failure_count: 0 })
            .eq('breaker_name', 'ocr_provider');
        }
        break;

      case 'PARSING':
        if (action === 'force_review') {
          actions.push({ action: 'force_review', timestamp, notes: 'Forced human review' });
          // Update system config to require review
          await supabase
            .from('system_config')
            .update({ config_value: 'true' })
            .eq('config_key', 'FORCE_REVIEW');
        } else if (action === 'check_dictionary') {
          actions.push({ action: 'check_dictionary', timestamp, notes: 'Dictionary verification started' });
        }
        break;

      case 'NOTIFICATIONS':
        if (action === 'enable_dry_run') {
          actions.push({ action: 'enable_dry_run', timestamp, notes: 'Notifications set to DRY_RUN' });
          await supabase
            .from('system_config')
            .update({ config_value: 'true' })
            .eq('config_key', 'NOTIF_DRY_RUN');
        } else if (action === 'test_resend') {
          actions.push({ action: 'test_resend', timestamp, notes: 'Resend API test initiated' });
        }
        break;

      case 'RGPD':
        if (action === 'force_purge') {
          actions.push({ action: 'force_purge', timestamp, notes: 'Immediate purge triggered' });
          // Invoke purge function
          await supabase.functions.invoke('purge-sensitive-data');
        } else if (action === 'interrupt_pipeline') {
          actions.push({ action: 'interrupt_pipeline', timestamp, notes: 'Pipeline interrupted' });
        }
        break;
    }

    // Update incident
    const updates: any = {
      actions_taken: actions,
      updated_at_utc: timestamp
    };

    if (action === 'resolve') {
      updates.status = 'RESOLVED';
      updates.resolved_at_utc = timestamp;
      updates.resolved_by = resolved_by;
      updates.resolution_notes = resolution_notes;
    } else if (action === 'investigate') {
      updates.status = 'INVESTIGATING';
    }

    const { data: updatedIncident, error: updateError } = await supabase
      .from('incidents')
      .update(updates)
      .eq('incident_id', incident_id)
      .select()
      .single();

    if (updateError) throw updateError;

    console.log('Incident resolution completed');

    return new Response(
      JSON.stringify({
        success: true,
        incident: updatedIncident,
        timestamp
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error in incident resolution:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
