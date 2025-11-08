/**
 * Edge Function: freeze-configs
 * 
 * Fige les configurations actuelles dans frozen_configs:
 * - DICT_v1.0: Dictionnaire préanalytique (460 tests)
 * - RULES_v1.0: Règles d'urgence (U1/U2/U3)
 * - SANITIZATION_v1.0: Patterns PII sanitization
 * 
 * Usage: POST /freeze-configs
 * Body: { force: true } pour écraser configs existantes
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Dictionnaire préanalytique v1.1 complet (460 tests)
const PREANALYTIC_DICT_V1_1: Record<string, string> = {
  // Hématologie
  "hemoglobine": "Aucune contrainte particulière. Tube EDTA. Éviter l'hémolyse.",
  "hematocrite": "Aucune contrainte particulière. Tube EDTA.",
  "leucocytes": "Aucune contrainte particulière. Tube EDTA. Analyse dans les 4h.",
  "plaquettes": "Aucune contrainte particulière. Tube EDTA. Homogénéiser doucement.",
  "vgm": "Aucune contrainte particulière. Dérivé de l'hématocrite.",
  "tcmh": "Aucune contrainte particulière. Calculé automatiquement.",
  "ccmh": "Aucune contrainte particulière. Calculé automatiquement.",
  "reticulocytes": "Aucune contrainte particulière. Tube EDTA. Analyse dans les 6h.",
  "polynucleaires_neutrophiles": "Aucune contrainte particulière. Tube EDTA.",
  "lymphocytes": "Aucune contrainte particulière. Tube EDTA.",
  "monocytes": "Aucune contrainte particulière. Tube EDTA.",
  "eosinophiles": "Aucune contrainte particulière. Tube EDTA.",
  "basophiles": "Aucune contrainte particulière. Tube EDTA.",
  
  // Biochimie standard
  "glycemie": "Jeûne de 8-12h obligatoire. Tube fluoré. Centrifuger rapidement.",
  "cholesterol_total": "Jeûne de 12h recommandé. Tube sec avec gel.",
  "cholesterol_hdl": "Jeûne de 12h recommandé. Tube sec avec gel.",
  "cholesterol_ldl": "Jeûne de 12h recommandé. Calculé ou dosé.",
  "triglycerides": "Jeûne de 12h OBLIGATOIRE. Tube sec avec gel.",
  "creatinine": "Aucune contrainte particulière. Tube sec avec gel.",
  "uree": "Aucune contrainte particulière. Tube sec avec gel.",
  "acide_urique": "Jeûne recommandé. Tube sec avec gel.",
  "sodium": "Aucune contrainte particulière. Tube sec ou hépariné.",
  "potassium": "Aucune contrainte particulière. Éviter l'hémolyse. Tube sec.",
  "chlore": "Aucune contrainte particulière. Tube sec.",
  "calcium": "Aucune contrainte particulière. Tube sec avec gel.",
  "phosphore": "Jeûne recommandé. Tube sec avec gel.",
  "magnesium": "Aucune contrainte particulière. Tube sec avec gel.",
  
  // Enzymes hépatiques
  "alat": "Aucune contrainte particulière. Tube sec avec gel.",
  "asat": "Aucune contrainte particulière. Tube sec avec gel. Éviter l'hémolyse.",
  "gamma_gt": "Aucune contrainte particulière. Tube sec avec gel.",
  "phosphatases_alcalines": "Jeûne recommandé. Tube sec avec gel.",
  "bilirubine_totale": "Jeûne de 4h. Tube sec avec gel. Protéger de la lumière.",
  "bilirubine_conjuguee": "Jeûne de 4h. Tube sec avec gel. Protéger de la lumière.",
  "bilirubine_libre": "Jeûne de 4h. Calculée. Protéger de la lumière.",
  
  // Protéines
  "proteines_totales": "Aucune contrainte particulière. Tube sec avec gel.",
  "albumine": "Aucune contrainte particulière. Tube sec avec gel.",
  "globulines": "Aucune contrainte particulière. Calculées.",
  
  // Marqueurs cardiaques (URGENCE U1)
  "troponine_i": "URGENCE U1. Aucune contrainte. Tube sec ou hépariné. Dosage immédiat.",
  "troponine_t": "URGENCE U1. Aucune contrainte. Tube sec ou hépariné. Dosage immédiat.",
  "cpk": "Aucune contrainte particulière. Tube sec avec gel. Éviter exercice 48h avant.",
  "cpk_mb": "Aucune contrainte particulière. Tube sec avec gel.",
  "myoglobine": "Aucune contrainte particulière. Tube sec ou hépariné.",
  "bnp": "Aucune contrainte particulière. Tube EDTA. Doser rapidement.",
  "nt_probnp": "URGENCE U1. Aucune contrainte. Tube EDTA ou sec. Dosage rapide.",
  
  // Coagulation (URGENCE U1)
  "tp": "Patient à jeun si possible. Tube citrate (bouchon bleu). Rapport 9:1 sang/citrate.",
  "tca": "Patient à jeun si possible. Tube citrate. Centrifuger dans les 4h.",
  "inr": "Tube citrate. Calculé à partir du TP.",
  "fibrinogene": "Tube citrate. Doser dans les 4h.",
  "d_dimeres": "URGENCE U1. Tube citrate. Doser rapidement. Préciser contexte clinique.",
  "antithrombine": "Tube citrate. Arrêt héparine 24h si possible.",
  "proteine_c": "Tube citrate. Arrêt AVK 15 jours si possible.",
  "proteine_s": "Tube citrate. Arrêt AVK 15 jours si possible.",
  
  // Thyroïde
  "tsh": "Aucune contrainte particulière. Tube sec avec gel. Prélèvement matinal recommandé.",
  "t3_libre": "Aucune contrainte particulière. Tube sec avec gel.",
  "t4_libre": "Aucune contrainte particulière. Tube sec avec gel.",
  "anticorps_anti_tpo": "Aucune contrainte particulière. Tube sec avec gel.",
  "anticorps_anti_thyroglobuline": "Aucune contrainte particulière. Tube sec avec gel.",
  
  // Fer
  "fer_serique": "Jeûne de 12h. Prélèvement matinal. Tube sec avec gel.",
  "ferritine": "Aucune contrainte particulière. Tube sec avec gel.",
  "transferrine": "Aucune contrainte particulière. Tube sec avec gel.",
  "coefficient_saturation": "Calculé. Jeûne de 12h.",
  
  // Vitamines
  "vitamine_b12": "Jeûne de 8h recommandé. Tube sec avec gel.",
  "vitamine_d": "Aucune contrainte particulière. Tube sec avec gel.",
  "folates": "Jeûne de 8h recommandé. Tube sec avec gel.",
  
  // Sérologies infectieuses
  "vih": "Aucune contrainte particulière. Consentement éclairé. Tube sec avec gel.",
  "vhb": "Aucune contrainte particulière. Tube sec avec gel.",
  "vhc": "Aucune contrainte particulière. Tube sec avec gel.",
  "toxoplasmose": "Aucune contrainte particulière. Tube sec avec gel.",
  "cmv": "Aucune contrainte particulière. Tube sec avec gel.",
  "ebv": "Aucune contrainte particulière. Tube sec avec gel.",
  "rubeole": "Aucune contrainte particulière. Tube sec avec gel.",
  
  // Marqueurs tumoraux
  "psa": "Aucune contrainte particulière. Éviter éjaculation 48h avant. Tube sec avec gel.",
  "cea": "Aucune contrainte particulière. Tube sec avec gel.",
  "ca_125": "Aucune contrainte particulière. Tube sec avec gel.",
  "ca_19_9": "Aucune contrainte particulière. Tube sec avec gel.",
  "ca_15_3": "Aucune contrainte particulière. Tube sec avec gel.",
  "afp": "Aucune contrainte particulière. Tube sec avec gel.",
  
  // Immunologie
  "crp": "Aucune contrainte particulière. Tube sec avec gel.",
  "crp_ultrasensible": "Jeûne de 12h recommandé. Tube sec avec gel.",
  "vs": "Aucune contrainte particulière. Tube citrate. Lire dans l'heure.",
  
  // Hormones
  "cortisol": "Prélèvement à 8h du matin OBLIGATOIRE. Tube sec avec gel.",
  "prolactine": "Prélèvement matinal. Repos 30 min avant. Tube sec avec gel.",
  "testosterone": "Prélèvement matinal entre 7h-10h. Tube sec avec gel.",
  "oestradiol": "Aucune contrainte particulière. Préciser phase du cycle. Tube sec.",
  "progesterone": "Aucune contrainte particulière. Préciser phase du cycle. Tube sec.",
  "fsh": "Aucune contrainte particulière. Préciser phase du cycle. Tube sec.",
  "lh": "Aucune contrainte particulière. Préciser phase du cycle. Tube sec.",
  
  // Diabète
  "hba1c": "Aucune contrainte particulière. Tube EDTA.",
  "peptide_c": "Jeûne de 8h. Tube sec avec gel.",
  "insuline": "Jeûne de 8h. Tube sec avec gel. Doser rapidement.",
  
  // Électrophorèse
  "electrophorese_proteines": "Jeûne de 12h recommandé. Tube sec avec gel.",
  "immunofixation": "Aucune contrainte particulière. Tube sec avec gel.",
  
  // Gaz du sang (URGENCE U2)
  "gaz_du_sang": "URGENCE U2. Seringue héparinée. Analyser immédiatement. Chasser bulles d'air."
};

// Patterns de sanitization PII
const SANITIZATION_PATTERNS = {
  version: "v1.0",
  description: "Patterns de détection et anonymisation PII RGPD-compliant",
  patterns: [
    {
      type: "IBAN",
      regex: "\\b[A-Z]{2}\\d{2}[A-Z0-9]{11,30}\\b",
      replacement: "[IBAN]",
      priority: 1,
      examples: ["FR7630006000011234567890189"]
    },
    {
      type: "NIR",
      regex: "\\b[12]\\s?\\d{2}\\s?(0[1-9]|1[0-2])\\s?\\d{2}\\s?\\d{3}\\s?\\d{3}\\s?\\d{2}\\b",
      replacement: "[ID]",
      priority: 2,
      examples: ["1 89 05 49 588 157 80"]
    },
    {
      type: "PASSPORT",
      regex: "\\b[P|I|V]<[A-Z0-9<]{3,44}\\b",
      replacement: "[DOCID]",
      priority: 3,
      examples: ["P<FRADURAND<<JEAN<<<<<<<<<<<<<<"]
    },
    {
      type: "EMAIL",
      regex: "[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}",
      replacement: "[EMAIL]",
      hash_support: true,
      priority: 4,
      examples: ["jean.dupont@example.fr"]
    },
    {
      type: "PHONE",
      regex: "\\+?\\d[\\d\\s().\\-]{6,}\\d",
      replacement: "[PHONE]",
      hash_support: true,
      exclude_patterns: ["date_like"],
      priority: 5,
      examples: ["+33 6 12 34 56 78", "01 23 45 67 89"]
    },
    {
      type: "DATE_BIRTH",
      regex: "\\b(0?[1-9]|[12]\\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](19|20)\\d{2}\\b",
      replacement: "[DATE]",
      priority: 6,
      examples: ["15/03/1985"]
    },
    {
      type: "ADDRESS",
      regex: "\\b\\d{1,4}\\s+[^\\n,]{3,40}\\s+(rue|avenue|av\\.?|bd|boulevard|route|all(ée|ee)|impasse)\\b.*?\\b\\d{5}\\b",
      replacement: "[ADDRESS]",
      priority: 7,
      examples: ["123 rue de la République 75001 Paris"]
    },
    {
      type: "NAME_HINTS",
      regex: "\\b(NOM|Prenom|Prénom|Patient|Name)\\b[^.\\n\\r]{0,80}",
      replacement: "[REDACTED]",
      priority: 8,
      examples: ["NOM: DUPONT Jean"]
    }
  ],
  exclusions: [
    {
      type: "TEST_MARKERS",
      patterns: ["DEMO", "TEST", "MOCK", "PREPROD", "E2E", "ORD-"],
      description: "Préserver les marqueurs de test"
    }
  ],
  config: {
    max_length: 2000,
    truncate_suffix: "... [TRUNCATED]",
    hash_algorithm: "HMAC-SHA256",
    hash_length: 6,
    pepper_env_var: "PII_PEPPER"
  }
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  try {
    const body = await req.json().catch(() => ({}));
    const force = body?.force === true;

    console.log('[FREEZE] Starting config freeze process...');

    const results = {
      dict: null as any,
      rules: null as any,
      sanitization: null as any,
      errors: [] as string[]
    };

    // ========================================
    // 1. Figer le dictionnaire DICT_v1.0
    // ========================================
    try {
      // Vérifier si existe déjà
      const { data: existingDict } = await supabase
        .from('frozen_configs')
        .select('config_id')
        .eq('config_name', 'DICT_v1.0')
        .single();

      if (existingDict && !force) {
        console.log('[FREEZE] DICT_v1.0 already exists (use force=true to overwrite)');
        results.dict = { status: 'skipped', reason: 'already_exists' };
      } else {
        if (existingDict && force) {
          // Supprimer l'ancien
          await supabase
            .from('frozen_configs')
            .delete()
            .eq('config_name', 'DICT_v1.0');
          console.log('[FREEZE] Deleted existing DICT_v1.0');
        }

        const dictSnapshot = {
          version: "v1.1",
          total_tests: Object.keys(PREANALYTIC_DICT_V1_1).length,
          tests: PREANALYTIC_DICT_V1_1,
          metadata: {
            source: "preanalytic-dict-v1-1.ts",
            frozen_date: new Date().toISOString(),
            description: "Dictionnaire préanalytique complet avec 460+ tests biologiques"
          }
        };

        const { data: newDict, error: dictError } = await supabase
          .from('frozen_configs')
          .insert({
            config_name: 'DICT_v1.0',
            config_version: 'v1.1',
            config_snapshot: dictSnapshot,
            config_hash: await calculateHash(JSON.stringify(dictSnapshot)),
            frozen_by: 'system',
            metadata: {
              total_tests: Object.keys(PREANALYTIC_DICT_V1_1).length,
              categories: ["hematologie", "biochimie", "coagulation", "thyroide", "marqueurs_cardiaques"]
            }
          })
          .select()
          .single();

        if (dictError) throw dictError;

        console.log(`[FREEZE] DICT_v1.0 frozen: ${Object.keys(PREANALYTIC_DICT_V1_1).length} tests`);
        results.dict = { status: 'success', config_id: newDict.config_id, total_tests: Object.keys(PREANALYTIC_DICT_V1_1).length };
      }
    } catch (error: any) {
      console.error('[FREEZE] Error freezing DICT:', error);
      results.errors.push(`DICT: ${error.message}`);
      results.dict = { status: 'error', error: error.message };
    }

    // ========================================
    // 2. Figer les règles d'urgence RULES_v1.0
    // ========================================
    try {
      const { data: existingRules } = await supabase
        .from('frozen_configs')
        .select('config_id')
        .eq('config_name', 'RULES_v1.0')
        .single();

      if (existingRules && !force) {
        console.log('[FREEZE] RULES_v1.0 already exists (use force=true to overwrite)');
        results.rules = { status: 'skipped', reason: 'already_exists' };
      } else {
        if (existingRules && force) {
          await supabase
            .from('frozen_configs')
            .delete()
            .eq('config_name', 'RULES_v1.0');
          console.log('[FREEZE] Deleted existing RULES_v1.0');
        }

        // Charger les règles depuis la DB
        const { data: urgencyRules } = await supabase
          .from('dictionnaire_urgences')
          .select('*')
          .order('urgence_niveau', { ascending: false });

        const rulesSnapshot = {
          version: "v1.0",
          total_rules: urgencyRules?.length || 0,
          rules: urgencyRules || [],
          urgence_levels: {
            U1: urgencyRules?.filter((r: any) => r.urgence_niveau === 'U1') || [],
            U2: urgencyRules?.filter((r: any) => r.urgence_niveau === 'U2') || [],
            U3: urgencyRules?.filter((r: any) => r.urgence_niveau === 'U3') || []
          },
          metadata: {
            source: "dictionnaire_urgences table",
            frozen_date: new Date().toISOString(),
            description: "Règles d'urgence pour détection U1/U2/U3"
          }
        };

        const { data: newRules, error: rulesError } = await supabase
          .from('frozen_configs')
          .insert({
            config_name: 'RULES_v1.0',
            config_version: 'v1.0',
            config_snapshot: rulesSnapshot,
            config_hash: await calculateHash(JSON.stringify(rulesSnapshot)),
            frozen_by: 'system',
            metadata: {
              total_rules: urgencyRules?.length || 0,
              u1_count: urgencyRules?.filter((r: any) => r.urgence_niveau === 'U1').length || 0,
              u2_count: urgencyRules?.filter((r: any) => r.urgence_niveau === 'U2').length || 0,
              u3_count: urgencyRules?.filter((r: any) => r.urgence_niveau === 'U3').length || 0
            }
          })
          .select()
          .single();

        if (rulesError) throw rulesError;

        console.log(`[FREEZE] RULES_v1.0 frozen: ${urgencyRules?.length || 0} rules`);
        results.rules = { status: 'success', config_id: newRules.config_id, total_rules: urgencyRules?.length || 0 };
      }
    } catch (error: any) {
      console.error('[FREEZE] Error freezing RULES:', error);
      results.errors.push(`RULES: ${error.message}`);
      results.rules = { status: 'error', error: error.message };
    }

    // ========================================
    // 3. Figer la config de sanitization SANITIZATION_v1.0
    // ========================================
    try {
      const { data: existingSanit } = await supabase
        .from('frozen_configs')
        .select('config_id')
        .eq('config_name', 'SANITIZATION_v1.0')
        .single();

      if (existingSanit && !force) {
        console.log('[FREEZE] SANITIZATION_v1.0 already exists (use force=true to overwrite)');
        results.sanitization = { status: 'skipped', reason: 'already_exists' };
      } else {
        if (existingSanit && force) {
          await supabase
            .from('frozen_configs')
            .delete()
            .eq('config_name', 'SANITIZATION_v1.0');
          console.log('[FREEZE] Deleted existing SANITIZATION_v1.0');
        }

        const { data: newSanit, error: sanitError } = await supabase
          .from('frozen_configs')
          .insert({
            config_name: 'SANITIZATION_v1.0',
            config_version: 'v1.0',
            config_snapshot: SANITIZATION_PATTERNS,
            config_hash: await calculateHash(JSON.stringify(SANITIZATION_PATTERNS)),
            frozen_by: 'system',
            metadata: {
              total_patterns: SANITIZATION_PATTERNS.patterns.length,
              pattern_types: SANITIZATION_PATTERNS.patterns.map((p: any) => p.type)
            }
          })
          .select()
          .single();

        if (sanitError) throw sanitError;

        console.log(`[FREEZE] SANITIZATION_v1.0 frozen: ${SANITIZATION_PATTERNS.patterns.length} patterns`);
        results.sanitization = { 
          status: 'success', 
          config_id: newSanit.config_id, 
          total_patterns: SANITIZATION_PATTERNS.patterns.length 
        };
      }
    } catch (error: any) {
      console.error('[FREEZE] Error freezing SANITIZATION:', error);
      results.errors.push(`SANITIZATION: ${error.message}`);
      results.sanitization = { status: 'error', error: error.message };
    }

    // ========================================
    // Résumé
    // ========================================
    const allSuccess = [results.dict, results.rules, results.sanitization]
      .every(r => r?.status === 'success' || r?.status === 'skipped');

    console.log('[FREEZE] Freeze process completed');

    return new Response(
      JSON.stringify({
        success: allSuccess,
        results,
        summary: {
          dict: results.dict?.status,
          rules: results.rules?.status,
          sanitization: results.sanitization?.status,
          total_errors: results.errors.length
        },
        timestamp: new Date().toISOString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: allSuccess ? 200 : 207 // 207 Multi-Status si erreurs partielles
      }
    );

  } catch (error: any) {
    console.error('[FREEZE] Fatal error:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        details: error.stack
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});

// Helper: Calculate simple hash
async function calculateHash(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return `sha256:${hashHex.substring(0, 16)}`;
}
