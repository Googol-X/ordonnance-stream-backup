/**
 * Centralized PII Sanitization Utility
 * Removes emails, phone numbers, patient names, addresses, and other sensitive data
 * 
 * Usage:
 * - sanitizePII(text, { hashPII: true }) - Hash emails/phones for correlation
 * - sanitizePII(text, { maxLen: 2000 }) - Limit output length
 */

// HMAC secret (from environment or dev default)
const PII_PEPPER = Deno.env.get('PII_PEPPER') || 'dev-pepper';

// Helper: Generate 6-char HMAC-SHA256 hash for correlation
async function sha6(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(PII_PEPPER);
  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
  const hashArray = Array.from(new Uint8Array(signature));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hashHex.substring(0, 6);
}

interface SanitizeOptions {
  hashPII?: boolean;
  maxLen?: number;
}

interface SanitizeResult {
  text: string;
  redactions: number;
}

/**
 * Main sanitization function with configurable options
 */
export async function sanitizePII(
  input: string,
  opts: SanitizeOptions = {}
): Promise<SanitizeResult> {
  if (!input || typeof input !== 'string') {
    return { text: input || '', redactions: 0 };
  }

  const { hashPII = false, maxLen = 2000 } = opts;
  let text = input.slice(0, maxLen);
  let redactions = 0;

  // Preserve test markers (case-insensitive)
  const testMarkers = text.match(/\b(DEMO|TEST|MOCK|PREPROD|E2E|ORD-)\b/gi) || [];

  // Apply regex rules in order (most dangerous/specific first)
  
  // 1. IBAN / RIB
  const ibanCount = (text.match(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/gi) || []).length;
  text = text.replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/gi, '[IBAN]');
  redactions += ibanCount;

  // 2. NIR (Numéro de sécurité sociale FR)
  const nirCount = (text.match(/\b[12]\s?\d{2}\s?(0[1-9]|1[0-2])\s?\d{2}\s?\d{3}\s?\d{3}\s?\d{2}\b/gi) || []).length;
  text = text.replace(/\b[12]\s?\d{2}\s?(0[1-9]|1[0-2])\s?\d{2}\s?\d{3}\s?\d{3}\s?\d{2}\b/gi, '[ID]');
  redactions += nirCount;

  // 3. Passeports / MRZ
  const docCount = (text.match(/\b[P|I|V]<[A-Z0-9<]{3,44}\b/gi) || []).length;
  text = text.replace(/\b[P|I|V]<[A-Z0-9<]{3,44}\b/gi, '[DOCID]');
  redactions += docCount;

  // 4. Emails
  if (hashPII) {
    const emailMatches = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    for (const email of emailMatches) {
      const hash = await sha6(email);
      text = text.replace(email, `[EMAIL:#${hash}]`);
      redactions++;
    }
  } else {
    const emailCount = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).length;
    text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]');
    redactions += emailCount;
  }

  // 5. Phones
  if (hashPII) {
    const phoneMatches = text.match(/\+?\d[\d\s().\-]{6,}\d/gi) || [];
    for (const phone of phoneMatches) {
      // Skip if it looks like a date
      if (/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(phone)) continue;
      const hash = await sha6(phone);
      text = text.replace(phone, `[PHONE:#${hash}]`);
      redactions++;
    }
  } else {
    const phoneMatches = text.match(/\+?\d[\d\s().\-]{6,}\d/gi) || [];
    for (const phone of phoneMatches) {
      // Skip if it looks like a date
      if (/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(phone)) continue;
      text = text.replace(phone, '[PHONE]');
      redactions++;
    }
  }

  // 6. Dates de naissance (DD/MM/YYYY or DD-MM-YYYY)
  const dateCount = (text.match(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](19|20)\d{2}\b/g) || []).length;
  text = text.replace(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](19|20)\d{2}\b/g, '[DATE]');
  redactions += dateCount;

  // 7. Adresses (rue + postal code)
  const addressCount = (text.match(/\b\d{1,4}\s+[^\n,]{3,40}\s+(rue|avenue|av\.?|bd|boulevard|route|all(ée|ee)|impasse)\b.*?\b\d{5}\b/gi) || []).length;
  text = text.replace(/\b\d{1,4}\s+[^\n,]{3,40}\s+(rue|avenue|av\.?|bd|boulevard|route|all(ée|ee)|impasse)\b.*?\b\d{5}\b/gi, '[ADDRESS]');
  redactions += addressCount;

  // 8. Noms/Prénoms hints
  const nameCount = (text.match(/\b(NOM|Prenom|Prénom|Patient|Name)\b[^.\n\r]{0,80}/gi) || []).length;
  text = text.replace(/\b(NOM|Prenom|Prénom|Patient|Name)\b[^.\n\r]{0,80}/gi, '[REDACTED]');
  redactions += nameCount;

  // Restore test markers
  testMarkers.forEach(marker => {
    text = text.replace('[REDACTED]', marker);
  });

  // Clean up OCR noise: compress multiple spaces, trim
  text = text.replace(/\s+/g, ' ').trim();

  // Apply max length
  if (text.length > maxLen) {
    text = text.substring(0, maxLen) + '... [TRUNCATED]';
  }

  return { text, redactions };
}

/**
 * Synchronous version for simple cases (without hashing)
 */
export function sanitizePIISync(input: any): any {
  if (input === null || input === undefined) {
    return input;
  }

  // Handle strings
  if (typeof input === 'string') {
    return input
      // Preserve test markers
      .replace(/\b(DEMO|TEST|MOCK|PREPROD|E2E|ORD-)\b/gi, '___PRESERVE___$1___')
      // IBAN / RIB
      .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/gi, '[IBAN]')
      // NIR (Sécu FR)
      .replace(/\b[12]\s?\d{2}\s?(0[1-9]|1[0-2])\s?\d{2}\s?\d{3}\s?\d{3}\s?\d{2}\b/gi, '[ID]')
      // Passeports / MRZ
      .replace(/\b[P|I|V]<[A-Z0-9<]{3,44}\b/gi, '[DOCID]')
      // Emails
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
      // Phones (excluding timestamps and dates)
      .replace(/\+?\d[\d\s().\-]{6,}\d(?!\d{6})/gi, (match) => {
        if (/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(match)) return match;
        if (/^\d{13,}$/.test(match.replace(/\D/g, ''))) return match; // timestamp
        return '[PHONE]';
      })
      // Dates de naissance
      .replace(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](19|20)\d{2}\b/g, '[DATE]')
      // Adresses
      .replace(/\b\d{1,4}\s+[^\n,]{3,40}\s+(rue|avenue|av\.?|bd|boulevard|route|all(ée|ee)|impasse)\b.*?\b\d{5}\b/gi, '[ADDRESS]')
      // Names
      .replace(/\b(NOM|Prenom|Prénom|Patient|Name)\b[^.\n\r]{0,80}/gi, '[REDACTED]')
      // Restore test markers
      .replace(/___PRESERVE___(DEMO|TEST|MOCK|PREPROD|E2E|ORD-)___/gi, '$1');
  }

  // Handle arrays
  if (Array.isArray(input)) {
    return input.map(item => sanitizePIISync(item));
  }

  // Handle objects (recursively sanitize all values)
  if (typeof input === 'object') {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(input)) {
      // Special handling for certain keys
      if (['email', 'telephone', 'phone', 'patient_name', 'nom', 'prenom', 'iban', 'nir'].includes(key.toLowerCase())) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = sanitizePIISync(value);
      }
    }
    return sanitized;
  }

  return input;
}

/**
 * Sanitize payload_json before inserting into pipeline_events (synchronous)
 */
export function sanitizePipelinePayload(payload: any): any {
  return sanitizePIISync(payload);
}

/**
 * Check if a string contains potential PII (for validation)
 * Returns true if PII patterns detected (excludes test/demo data)
 */
export function containsPII(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  
  // Exclude test patterns and doc_ids
  if (/\b(DEMO|TEST|MOCK|PREPROD|E2E|ORD-)\b/i.test(text)) {
    return false;
  }

  // Exclude numeric timestamps (13+ digits)
  const cleanText = text.replace(/\b\d{13,}\b/g, '');

  // Check for IBAN pattern
  if (/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/i.test(cleanText)) {
    return true;
  }

  // Check for NIR pattern
  if (/\b[12]\s?\d{2}\s?(0[1-9]|1[0-2])\s?\d{2}\s?\d{3}\s?\d{3}\s?\d{2}\b/i.test(cleanText)) {
    return true;
  }

  // Check for passport/MRZ pattern
  if (/\b[P|I|V]<[A-Z0-9<]{3,44}\b/i.test(cleanText)) {
    return true;
  }

  // Check for email pattern
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(cleanText)) {
    return true;
  }

  // Check for phone pattern (excluding dates and timestamps)
  const phoneMatches = cleanText.match(/\+?\d[\d\s\-\.()]{6,}\d/gi) || [];
  for (const match of phoneMatches) {
    // Skip dates
    if (/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}$/.test(match)) continue;
    // Skip pure numbers that might be IDs
    if (/^\d+$/.test(match.replace(/\D/g, '')) && match.replace(/\D/g, '').length < 8) continue;
    return true;
  }

  // Check for name patterns
  if (/\b(NOM|Prenom|Prénom|Patient|Name)\b[:\s]+[A-Za-z]{2,}/i.test(cleanText)) {
    return true;
  }

  // Check for address patterns
  if (/\b\d{1,4}\s+[^\n,]{3,40}\s+(rue|avenue|av\.?|bd|boulevard|route|all(ée|ee)|impasse)\b.*?\b\d{5}\b/i.test(cleanText)) {
    return true;
  }

  return false;
}

/**
 * Environment-aware logger helper
 * Forces sanitization in PREPROD/PROD, allows raw in DEV with sampling
 */
export interface LogOptions {
  sanitize?: boolean;
  hashPII?: boolean;
  maxLen?: number;
}

export async function sanitizeForLog(
  data: any,
  env: string = 'PREPROD',
  opts: LogOptions = {}
): Promise<{ sanitized: any; redactions: number }> {
  const { sanitize = true, hashPII = false, maxLen = 2000 } = opts;
  
  // In PREPROD/PROD, always sanitize
  const shouldSanitize = (env === 'PREPROD' || env === 'PRODUCTION') || sanitize;
  
  if (!shouldSanitize) {
    return { sanitized: data, redactions: 0 };
  }

  let totalRedactions = 0;
  
  // Handle strings
  if (typeof data === 'string') {
    const result = await sanitizePII(data, { hashPII, maxLen });
    return { sanitized: result.text, redactions: result.redactions };
  }

  // Handle objects recursively
  if (typeof data === 'object' && data !== null) {
    const sanitized: any = Array.isArray(data) ? [] : {};
    
    for (const [key, value] of Object.entries(data)) {
      // Skip raw_text in PREPROD/PROD
      if (key === 'raw_text' && (env === 'PREPROD' || env === 'PRODUCTION')) {
        const textHash = await sha6(String(value || ''));
        sanitized[key] = `[TRUNCATED:${String(value || '').length}chars:#${textHash}]`;
        totalRedactions++;
        continue;
      }
      
      if (typeof value === 'string') {
        const result = await sanitizePII(value, { hashPII, maxLen });
        sanitized[key] = result.text;
        totalRedactions += result.redactions;
      } else if (typeof value === 'object' && value !== null) {
        const result = await sanitizeForLog(value, env, opts);
        sanitized[key] = result.sanitized;
        totalRedactions += result.redactions;
      } else {
        sanitized[key] = value;
      }
    }
    
    return { sanitized, redactions: totalRedactions };
  }

  return { sanitized: data, redactions: 0 };
}
