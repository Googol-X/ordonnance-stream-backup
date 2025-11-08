// ============================================
// SECURE LOGGER - MODULE CENTRALISÉ DENO
// ============================================

/**
 * Sanitise les PII dans une chaîne ou objet
 */
export function sanitizePII(input: unknown, hash = false): { text: string; redactions: number } {
  const str = typeof input === "string" ? input : JSON.stringify(input ?? "");
  
  const rules: Array<[RegExp, string]> = [
    [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL]"],
    [/\+?\d[\d\s().\-]{6,}\d/gi, "[PHONE]"],
    [/\b(NIR|N°\s?Sécu|Numéro\s?Sécu|SSN)[:\s]*[0-9A-Za-z\- ]+/gi, "[ID]"],
    [/\b(NOM|Prenom|Patient|Name)\b[^.\n\r]{0,80}/gi, "[REDACTED]"],
    [/\b(19|20)\d{2}[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/g, "[DATE]"],
    [/\b(\d{1,4}\s+[^,\n]+(rue|av|avenue|bd|boulevard|route|allée|impasse)[^,\n]*)/gi, "[ADDRESS]"],
  ];
  
  let out = str.replace(/\s+/g, " ");
  let redactions = 0;
  
  for (const [re, token] of rules) {
    out = out.replace(re, () => {
      redactions++;
      return token;
    });
  }
  
  return { text: out.slice(0, 2000), redactions };
}

export interface LogOptions {
  pii?: boolean;
  hashPII?: boolean;
  severity?: "INFO" | "WARNING" | "ERROR";
}

/**
 * Log événement dans pipeline_events avec sanitation automatique
 */
export async function logEvent(
  supabase: any,
  doc_id: string,
  step: string,
  status: string,
  payload: Record<string, unknown>,
  opts?: LogOptions,
  runtime_ms?: number | null
): Promise<{ ok: boolean; redactions: number }> {
  const allowRaw = (Deno.env.get("ALLOW_RAW_LOGS") ?? "false").toLowerCase() === "true";
  const env = Deno.env.get("ENVIRONMENT") ?? "PREPROD";

  const scrub = (v: unknown): unknown => {
    if (v == null) return v;
    
    if (typeof v === "string") {
      // Seule exception: DEV avec ALLOW_RAW_LOGS=true
      if (allowRaw && env === "DEV") return v;
      return sanitizePII(v).text;
    }
    
    if (Array.isArray(v)) return v.map(scrub);
    
    if (typeof v === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        // Protection spéciale pour raw_text
        o[k] = (k === "raw_text" && env !== "DEV") 
          ? sanitizePII(String(val)).text 
          : scrub(val);
      }
      return o;
    }
    
    return v;
  };

  const sanitized = scrub(payload) as Record<string, unknown>;
  const { redactions } = sanitizePII(JSON.stringify(payload));
  
  // Ajouter métadonnées
  const body: Record<string, unknown> = {
    ...sanitized,
    _pii_redactions: redactions,
    _sanitized: env !== "DEV" || !allowRaw,
    _env: env,
    _ts: new Date().toISOString(),
  };

  try {
    const { error } = await supabase.from("pipeline_events").insert({
      doc_id,
      step,
      status,
      runtime_ms: runtime_ms ?? null,
      payload_json: body,
      _sanitized: env !== "DEV" || !allowRaw,
      _redactions: redactions,
      _env: env,
      severity: opts?.severity || "INFO",
    });

    if (error) {
      console.error(`[SECURE-LOGGER] Erreur insertion pipeline_events:`, error);
      return { ok: false, redactions: 0 };
    }

    console.log(`[SECURE-LOGGER] ${step} (${status}) - ${redactions} redactions`);
    return { ok: true, redactions };
  } catch (err) {
    console.error(`[SECURE-LOGGER] Exception:`, err);
    return { ok: false, redactions: 0 };
  }
}

/**
 * Log console sécurisé (pour debug)
 */
export function secureConsoleLog(
  level: "info" | "warn" | "error",
  message: string,
  data?: unknown
): void {
  const allowRaw = (Deno.env.get("ALLOW_RAW_LOGS") ?? "false").toLowerCase() === "true";
  const env = Deno.env.get("ENVIRONMENT") ?? "PREPROD";

  if (data && !(allowRaw && env === "DEV")) {
    const { text } = sanitizePII(data);
    console[level](`[SECURE] ${message}`, text);
  } else {
    console[level](`[SECURE] ${message}`, data);
  }
}
