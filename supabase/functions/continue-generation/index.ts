import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { run_id, num_prescriptions = 10 } = await req.json();

    if (!run_id) {
      throw new Error('run_id is required');
    }

    console.log(`[continue-generation] run=${run_id}, continuing with ${num_prescriptions} more prescriptions`);

    // Appeler generate-fake-prescriptions en fire-and-forget
    supabase.functions.invoke('generate-fake-prescriptions', {
      body: { run_id, num_prescriptions }
    }).then((res: any) => {
      if (res.error) {
        console.error(`[continue-generation] run=${run_id}: generation failed:`, res.error);
      } else {
        console.log(`[continue-generation] run=${run_id}: generation completed`);
      }
    });

    return new Response(
      JSON.stringify({ success: true, run_id, message: 'Generation continued' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[continue-generation] ERROR:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
