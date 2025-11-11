import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { corsHeaders } from "../_shared/cors.ts";

const INTERNAL_API_KEY = Deno.env.get("INTERNAL_API_KEY") || "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { doc_ids } = await req.json();

    if (!Array.isArray(doc_ids) || doc_ids.length === 0) {
      return new Response(
        JSON.stringify({ error: "doc_ids array required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[reprocess] Retraitement de ${doc_ids.length} documents`);

    const results = [];

    for (const doc_id of doc_ids) {
      console.log(`[reprocess] Traitement de ${doc_id}`);
      
      try {
        // 1. Récupérer les tests extraits
        const { data: parsedData, error: parsedError } = await supabase
          .from("parsed_tests")
          .select("tests_json")
          .eq("doc_id", doc_id)
          .single();

        if (parsedError || !parsedData) {
          results.push({
            doc_id,
            status: "error",
            message: "parsed_tests introuvable",
            error: parsedError
          });
          continue;
        }

        // 2. Créer un payload OCR mock basé sur les tests extraits
        const tests = parsedData.tests_json || [];
        const mockText = tests
          .map((t: any) => t.raw_label || t.canonical_name)
          .join("\n");

        const ocrPayload = {
          textAnnotations: [{
            description: mockText,
            locale: "fr"
          }],
          fullTextAnnotation: {
            text: mockText,
            pages: [{ confidence: 0.98 }]
          },
          pages: 1,
          tokens: []
        };

        // 3. Sauvegarder dans ocr_payloads
        const { error: ocrError } = await supabase
          .from("ocr_payloads")
          .upsert({
            doc_id,
            payload_json: ocrPayload,
            confidence_ocr: 0.98,
            lang_detected: "fr"
          }, {
            onConflict: 'doc_id'
          });

        if (ocrError) {
          results.push({
            doc_id,
            status: "error",
            message: "Erreur sauvegarde ocr_payloads",
            error: ocrError
          });
          continue;
        }

        console.log(`[reprocess] ✅ ocr_payloads créé pour ${doc_id}`);

        // 4. Appeler apply-rules
        const applyRulesRes = await fetch(
          `${Deno.env.get("SUPABASE_URL")}/functions/v1/apply-rules`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${Deno.env.get("SUPABASE_ANON_KEY")}`,
              "x-internal-api-key": INTERNAL_API_KEY
            },
            body: JSON.stringify({ doc_id })
          }
        );

        if (!applyRulesRes.ok) {
          const errorText = await applyRulesRes.text();
          results.push({
            doc_id,
            status: "error",
            message: "Erreur apply-rules",
            error: errorText
          });
          continue;
        }

        const rulesData = await applyRulesRes.json();
        console.log(`[reprocess] ✅ apply-rules réussi pour ${doc_id}`);

        // 5. Appeler generate-patient-message
        const generateMsgRes = await fetch(
          `${Deno.env.get("SUPABASE_URL")}/functions/v1/generate-patient-message`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${Deno.env.get("SUPABASE_ANON_KEY")}`,
              "x-internal-api-key": INTERNAL_API_KEY
            },
            body: JSON.stringify({ doc_id })
          }
        );

        if (!generateMsgRes.ok) {
          const errorText = await generateMsgRes.text();
          results.push({
            doc_id,
            status: "partial",
            message: "apply-rules OK mais generate-patient-message échoué",
            rules_output: rulesData,
            error: errorText
          });
          continue;
        }

        const messageData = await generateMsgRes.json();
        console.log(`[reprocess] ✅ generate-patient-message réussi pour ${doc_id}`);

        results.push({
          doc_id,
          status: "success",
          message: "Retraitement complet réussi",
          rules_output: rulesData,
          patient_message: messageData
        });

      } catch (err: any) {
        console.error(`[reprocess] Erreur pour ${doc_id}:`, err);
        results.push({
          doc_id,
          status: "error",
          message: err.message,
          error: err
        });
      }
    }

    console.log(`[reprocess] Terminé: ${results.filter(r => r.status === 'success').length}/${doc_ids.length} réussis`);

    return new Response(
      JSON.stringify({
        success: true,
        results,
        summary: {
          total: doc_ids.length,
          success: results.filter(r => r.status === 'success').length,
          partial: results.filter(r => r.status === 'partial').length,
          error: results.filter(r => r.status === 'error').length
        }
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );

  } catch (error: any) {
    console.error("[reprocess] Erreur globale:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
