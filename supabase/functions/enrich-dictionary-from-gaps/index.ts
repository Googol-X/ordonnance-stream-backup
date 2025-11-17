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
    
    const lovableApiKey = Deno.env.get('LOVABLE_API_KEY');
    if (!lovableApiKey) {
      throw new Error('LOVABLE_API_KEY not configured');
    }

    const { run_id, test_key } = await req.json();

    if (!run_id || !test_key) {
      throw new Error('run_id and test_key required');
    }

    console.log(`[enrich-dictionary] Enrichissement pour ${test_key}`);

    // 1. Récupérer le test du dictionnaire
    const { data: test, error: testError } = await supabase
      .from('dictionnaire_tests')
      .select('*')
      .eq('test_key', test_key)
      .single();

    if (testError) throw testError;

    // 2. Récupérer les résultats manqués pour ce test
    const { data: missedResults, error: missedError } = await supabase
      .from('test_coverage_results')
      .select('doc_id')
      .eq('run_id', run_id)
      .contains('tests_missed', [test_key]);

    if (missedError) throw missedError;

    console.log(`[enrich-dictionary] ${missedResults.length} ordonnances avec test manqué`);

    // 3. Récupérer les textes OCR des ordonnances manquées
    const ocrTexts = [];
    for (const result of missedResults.slice(0, 10)) { // Max 10 exemples
      const { data: ocr } = await supabase
        .from('ocr_payloads')
        .select('payload_json')
        .eq('doc_id', result.doc_id)
        .single();

      if (ocr?.payload_json?.fullTextAnnotation?.text) {
        ocrTexts.push(ocr.payload_json.fullTextAnnotation.text);
      }
    }

    // 4. Utiliser Lovable AI pour suggérer des synonymes
    const prompt = `Analyse ces extraits d'ordonnances médicales où le test "${test.canonical_name}" (test_key: ${test_key}) n'a PAS été détecté.

Synonymes actuels: ${test.synonyms?.join(', ') || 'Aucun'}

Extraits d'ordonnances:
${ocrTexts.map((text, i) => `--- Extrait ${i + 1} ---\n${text.substring(0, 500)}`).join('\n\n')}

Mission:
1. Identifie toutes les variantes possibles du nom de ce test dans les extraits
2. Propose 5-10 nouveaux synonymes à ajouter au dictionnaire
3. Inclus les variantes avec/sans tirets, avec/sans accents, abréviations courantes

Format de réponse JSON:
{
  "suggested_synonyms": ["synonyme1", "synonyme2", ...],
  "reasoning": "Explication de pourquoi ces synonymes sont pertinents"
}`;

    const aiResponse = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${lovableApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: 'Tu es un expert en terminologie médicale et en normalisation de texte OCR.' },
          { role: 'user', content: prompt }
        ]
      })
    });

    if (!aiResponse.ok) {
      throw new Error(`Lovable AI error: ${aiResponse.status}`);
    }

    const aiData = await aiResponse.json();
    const aiContent = aiData.choices[0].message.content;
    
    // Parser la réponse JSON
    const jsonMatch = aiContent.match(/\{[\s\S]*\}/);
    const suggestions = jsonMatch ? JSON.parse(jsonMatch[0]) : { suggested_synonyms: [], reasoning: '' };

    console.log(`[enrich-dictionary] ${suggestions.suggested_synonyms.length} synonymes suggérés`);

    // 5. Préparer les mises à jour SQL
    const newSynonyms = [...(test.synonyms || []), ...suggestions.suggested_synonyms]
      .filter((s, i, arr) => arr.indexOf(s) === i) // Dédupliquer
      .filter(s => s && s.length > 0);

    const sqlUpdate = `UPDATE dictionnaire_tests
SET synonyms = ARRAY[${newSynonyms.map(s => `'${s.replace(/'/g, "''")}'`).join(', ')}]
WHERE test_key = '${test_key}';`;

    // 6. Préparer les ajouts pour parse-prescription
    const parsePrescriptionAdditions = suggestions.suggested_synonyms
      .map((syn: string) => `"${syn.toLowerCase().replace(/\s+/g, ' ').trim()}": "${test_key}"`)
      .join(',\n  ');

    const enrichmentResult = {
      test_key,
      canonical_name: test.canonical_name,
      current_synonyms: test.synonyms || [],
      suggested_synonyms: suggestions.suggested_synonyms,
      reasoning: suggestions.reasoning,
      new_synonyms_count: suggestions.suggested_synonyms.length,
      total_synonyms_after: newSynonyms.length,
      sql_update: sqlUpdate,
      parse_prescription_additions: parsePrescriptionAdditions,
      sample_ocr_texts_analyzed: ocrTexts.length
    };

    return new Response(
      JSON.stringify({
        success: true,
        enrichment: enrichmentResult
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error) {
    console.error('[enrich-dictionary] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ 
        error: errorMessage,
        details: String(error)
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    );
  }
});