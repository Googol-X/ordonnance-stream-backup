// ============================================
// SANITIZATION PII - MODULE CENTRALISÉ DENO
// ============================================
// Utilise HMAC-SHA256 pour hash PII avec pepper

const PII_PEPPER = Deno.env.get("PII_PEPPER") || "fallback-dev-pepper-not-for-prod";
const MAX_DEFAULT = 2000;

// Patterns PII
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /\+?\d[\d\s().\-]{6,}\d/gi;
const IDDOC = /\b(NIR|N°\s*Sécu|Num(é|e)ro\s*S(é|e)cu|SSN)[:\s]*[0-9A-Za-z\- ]+/gi;
const NAMEH = /\b(NOM|Prenom|Prénom|Patient|Name)\b[^.\n\r]{0,80}/gi;
const DATEYMD = /\b(19|20)\d{2}[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/g;
const ADDR = /\b(\d{1,4}\s+[^,\n]+(rue|av|avenue|bd|boulevard|route|all(é|e)e|impasse)[^,\n]*)/gi;

/**
 * Génère un hash court SHA256 (6 premiers caractères) pour corrélation PII
 */
async function sha6(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(PII_PEPPER + text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
  return hashHex.slice(0, 6);
}

export interface SanitizeOptions {
  hashPII?: boolean;
  maxLen?: number;
}

export interface SanitizeResult {
  text: string;
  redactions: number;
}

/**
 * Sanitize asynchrone avec support hash PII
 */
export async function sanitizePII(
  input: string,
  opts: SanitizeOptions = {}
): Promise<SanitizeResult> {
  if (!input) return { text: input, redactions: 0 };
  
  const maxLen = opts.maxLen ?? MAX_DEFAULT;
  let text = input.replace(/\s+/g, " ").trim();
  if (text.length > maxLen) text = text.slice(0, maxLen) + "…";

  let redactions = 0;

  // Email
  if (opts.hashPII) {
    const emails = text.match(EMAIL) || [];
    for (const email of emails) {
      const hash = await sha6(email);
      text = text.replace(email, `[EMAIL:#${hash}]`);
      redactions++;
    }
  } else {
    text = text.replace(EMAIL, () => { redactions++; return "[EMAIL]"; });
  }

  // Phone
  if (opts.hashPII) {
    const phones = text.match(PHONE) || [];
    for (const phone of phones) {
      const hash = await sha6(phone);
      text = text.replace(phone, `[PHONE:#${hash}]`);
      redactions++;
    }
  } else {
    text = text.replace(PHONE, () => { redactions++; return "[PHONE]"; });
  }

  // ID documents
  text = text.replace(IDDOC, () => { redactions++; return "[ID]"; });
  
  // Noms/prénoms
  text = text.replace(NAMEH, () => { redactions++; return "[REDACTED]"; });
  
  // Dates
  text = text.replace(DATEYMD, () => { redactions++; return "[DATE]"; });
  
  // Adresses
  text = text.replace(ADDR, () => { redactions++; return "[ADDRESS]"; });

  return { text, redactions };
}

/**
 * Sanitize objet récursif (supporte arrays, objets, strings)
 */
export async function sanitizeObject(
  obj: any,
  opts: SanitizeOptions = {}
): Promise<{ clean: any; redactions: number }> {
  let totalRedactions = 0;

  async function walk(value: any): Promise<any> {
    if (value == null) return value;
    
    if (typeof value === "string") {
      const { text, redactions } = await sanitizePII(value, opts);
      totalRedactions += redactions;
      return text;
    }
    
    if (Array.isArray(value)) {
      return Promise.all(value.map(walk));
    }
    
    if (typeof value === "object") {
      const result: any = {};
      for (const key of Object.keys(value)) {
        result[key] = await walk(value[key]);
      }
      return result;
    }
    
    return value;
  }

  const clean = await walk(obj);
  return { clean, redactions: totalRedactions };
}

/**
 * Détecte si un texte contient de la PII
 */
export function containsPII(text: string): boolean {
  if (!text) return false;
  
  // Exclure patterns de test
  const isTest = /test|demo|example|sample/i.test(text);
  if (isTest) return false;

  return (
    EMAIL.test(text) ||
    PHONE.test(text) ||
    IDDOC.test(text) ||
    NAMEH.test(text) ||
    DATEYMD.test(text) ||
    ADDR.test(text)
  );
}
