import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

// Public CORS headers for public endpoint
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Public endpoint - uses SERVICE_ROLE_KEY to bypass RLS
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Support both POST with body and GET with URL param
    let doc_id: string | null = null;

    if (req.method === "POST") {
      const body = await req.json();
      doc_id = body.doc_id;
    } else {
      const url = new URL(req.url);
      const pathParts = url.pathname.split("/");
      doc_id = pathParts[pathParts.length - 1];
      if (doc_id === "get-dossier") doc_id = null;
    }

    if (!doc_id) {
      return new Response(
        JSON.stringify({
          error: "doc_id requis",
          usage: "POST /get-dossier avec {doc_id} dans le body ou GET /get-dossier/{doc_id}"
        }),
        {
          headers: { "Content-Type": "application/json", ...corsHeaders },
          status: 400
        }
      );
    }

    console.log(`[get-dossier] Fetching dossier for doc_id: ${doc_id}`);
    console.log(`[get-dossier] Using SERVICE_ROLE_KEY: ${supabaseKey.substring(0, 20)}...`);

    // Fetch ingestion data
    const { data: ingestion, error: ingestionError } = await supabase
      .from("ingestions")
      .select("*")
      .eq("doc_id", doc_id)
      .single();

    console.log(`[get-dossier] Ingestion query result:`, { data: ingestion, error: ingestionError });

    if (ingestionError) {
      console.error("[get-dossier] Ingestion error:", ingestionError);
      return new Response(
        JSON.stringify({ error: "Dossier introuvable", doc_id }),
        {
          status: 404,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        }
      );
    }

    // Fetch parsed tests
    const { data: parsedTests } = await supabase
      .from("parsed_tests")
      .select("*")
      .eq("doc_id", doc_id)
      .maybeSingle();

    // Fetch rules output
    const { data: rulesOutput } = await supabase
      .from("rules_outputs")
      .select("*")
      .eq("doc_id", doc_id)
      .maybeSingle();

    // Fetch dossier patient (if generated)
    const { data: dossierPatient } = await supabase
      .from("dossiers_patient")
      .select("*")
      .eq("doc_id", doc_id)
      .maybeSingle();

    // Build response
    const response = {
      doc_id,
      generated_at: ingestion.created_at_utc,
      confidence_global: ingestion.confidence_global || 0,
      review_status: ingestion.review_status || "PENDING",
      urgence: rulesOutput?.urgence_json || {
        niveau: "U0",
        reason: "Non défini",
      },
      consignes: rulesOutput?.consignes_json || [],
      message_text:
        rulesOutput?.message_patient ||
        dossierPatient?.dossier_json?.message_text ||
        "Votre dossier est en cours de traitement.",
      tests_extraits: parsedTests?.tests_json || [],
      flags: rulesOutput?.flags_json || [],
    };

    console.log("[get-dossier] Dossier successfully retrieved");

    return new Response(JSON.stringify(response), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
      status: 200
    });

  } catch (error) {
    console.error("[get-dossier] Error:", error);
    
    if (error instanceof Response) {
      return new Response(error.body, { 
        status: error.status, 
        headers: { "Content-Type": "application/json", ...corsHeaders }
      });
    }
    
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur interne du serveur"
      }),
      {
        headers: { "Content-Type": "application/json", ...corsHeaders },
        status: 500
      }
    );
  }
});
