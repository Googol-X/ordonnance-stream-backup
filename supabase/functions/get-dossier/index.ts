import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Extraire doc_id de l'URL
    const url = new URL(req.url);
    const pathParts = url.pathname.split("/");
    const doc_id = pathParts[pathParts.length - 1];

    if (!doc_id || doc_id === "get-dossier") {
      return new Response(
        JSON.stringify({
          error: "doc_id requis",
          usage: "GET /get-dossier/{doc_id}"
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400
        }
      );
    }

    console.log(`[get-dossier] Récupération du dossier: ${doc_id}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Récupérer le dossier
    const { data, error } = await supabase
      .from("dossiers_patient")
      .select("dossier_json")
      .eq("doc_id", doc_id)
      .single();

    if (error || !data) {
      console.error(`[get-dossier] Dossier introuvable: ${doc_id}`, error);
      return new Response(
        JSON.stringify({
          error: "Dossier introuvable",
          doc_id
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 404
        }
      );
    }

    console.log(`[get-dossier] Dossier ${doc_id} récupéré avec succès`);

    return new Response(JSON.stringify(data.dossier_json), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200
    });

  } catch (error) {
    console.error("[get-dossier] Erreur:", error);
    
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur interne du serveur"
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500
      }
    );
  }
});
