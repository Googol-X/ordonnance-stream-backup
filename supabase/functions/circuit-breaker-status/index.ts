import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { getAllCircuitStatus, resetCircuit } from "../_shared/circuit-breaker.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const url = new URL(req.url);
    const action = url.searchParams.get("action");
    const component = url.searchParams.get("component");

    // Action: reset un circuit
    if (action === "reset" && component) {
      await resetCircuit(supabase, component);
      
      return new Response(
        JSON.stringify({
          success: true,
          message: `Circuit ${component} réinitialisé`,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    // Action: récupérer tous les status
    if (action === "status" || !action) {
      const circuits = await getAllCircuitStatus(supabase);
      
      // Calculer des métriques globales
      const metrics = {
        total: circuits.length,
        closed: circuits.filter(c => c.status === "CLOSED").length,
        open: circuits.filter(c => c.status === "OPEN").length,
        half_open: circuits.filter(c => c.status === "HALF_OPEN").length,
      };

      return new Response(
        JSON.stringify({
          metrics,
          circuits,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    return new Response(
      JSON.stringify({ error: "Invalid action" }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      }
    );

  } catch (error) {
    console.error("[circuit-breaker-status] Error:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
