// ============================================
// SECURE LOGGER - MODULE CENTRALISÉ DENO
// ============================================

import { sanitizeObject, SanitizeOptions } from "./sanitize.ts";

const ENV = Deno.env.get("ENVIRONMENT") || "PREPROD";
const MUST_SANITIZE = ENV === "PREPROD" || ENV === "PRODUCTION";

export interface LogOptions extends SanitizeOptions {
  pii?: boolean;
  table?: string;
  severity?: "INFO" | "WARN" | "ERROR";
}

/**
 * Log sécurisé dans pipeline_events avec sanitation PII automatique
 */
export async function logEvent(
  supabase: any,
  doc_id: string,
  step: string,
  status: string,
  payload: Record<string, any>,
  opts: LogOptions = { pii: true, hashPII: true }
): Promise<{ ok: boolean; redactions: number }> {
  let body = { ...payload };
  let redactions = 0;

  // Protection spéciale: jamais de texte OCR brut en clair hors DEV
  if ("raw_text" in body) {
    body.raw_text_len = typeof body.raw_text === "string" ? body.raw_text.length : 0;
    body.raw_text = undefined;
  }

  if ("message_patient" in body && typeof body.message_patient === "string") {
    body.message_patient_len = body.message_patient.length;
    body.message_patient = body.message_patient.substring(0, 100) + "...";
  }

  // Sanitize si nécessaire
  if (opts.pii && MUST_SANITIZE) {
    const { clean, redactions: r } = await sanitizeObject(body, { hashPII: !!opts.hashPII });
    body = clean;
    redactions = r;
  }

  // Ajouter métadonnées
  body._pii_redactions = redactions;
  body._env = ENV;
  body._ts = new Date().toISOString();

  try {
    const { error } = await supabase.from("pipeline_events").insert({
      doc_id,
      step,
      status,
      payload_json: body,
      _sanitized: MUST_SANITIZE,
      _redactions: redactions,
      _env: ENV,
      _ts: new Date().toISOString(),
      severity: opts.severity || "INFO",
    });

    if (error) {
      console.error(`[SECURE-LOGGER] Erreur insertion pipeline_events:`, error);
      return { ok: false, redactions };
    }

    console.debug(`[SECURE-LOGGER] ${step} (${status}) - ${redactions} redactions`);
    return { ok: true, redactions };
  } catch (err) {
    console.error(`[SECURE-LOGGER] Exception:`, err);
    return { ok: false, redactions };
  }
}

/**
 * Log simplifié console avec sanitation
 */
export async function secureConsoleLog(
  level: "info" | "warn" | "error",
  message: string,
  data?: any
): Promise<void> {
  if (data && MUST_SANITIZE) {
    const { clean } = await sanitizeObject(data, { hashPII: true });
    console[level](`[SECURE] ${message}`, clean);
  } else {
    console[level](`[SECURE] ${message}`, data);
  }
}
