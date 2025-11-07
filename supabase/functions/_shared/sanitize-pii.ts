/**
 * Sanitize PII (Personally Identifiable Information) from logs and data
 * Removes emails, phone numbers, patient names, and other sensitive data
 */

export function sanitizePII(input: any): any {
  if (input === null || input === undefined) {
    return input;
  }

  // Handle strings
  if (typeof input === 'string') {
    return input
      // Remove email addresses
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL_REDACTED]')
      // Remove phone numbers (international format, with spaces, dashes, dots)
      .replace(/\+?\d[\d\s\-\.()]{8,}/g, '[PHONE_REDACTED]')
      // Remove common PII keywords followed by any text (case insensitive)
      .replace(/\b(nom|name|prenom|firstname|lastname|patient|telephone|tel|mobile|address|adresse)\s*[:=]\s*[^\n,;]+/gi, '[PATIENT_INFO_REDACTED]')
      // Preserve test data markers
      .replace(/DEMO|TEST|MOCK|PREPROD/g, (match) => match);
  }

  // Handle arrays
  if (Array.isArray(input)) {
    return input.map(item => sanitizePII(item));
  }

  // Handle objects (recursively sanitize all values)
  if (typeof input === 'object') {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(input)) {
      // Special handling for certain keys that should always be sanitized
      if (['email', 'telephone', 'phone', 'patient_name', 'nom', 'prenom'].includes(key.toLowerCase())) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = sanitizePII(value);
      }
    }
    return sanitized;
  }

  return input;
}

/**
 * Sanitize payload_json before inserting into pipeline_events
 */
export function sanitizePipelinePayload(payload: any): any {
  return sanitizePII(payload);
}

/**
 * Check if a string contains potential PII (for validation)
 */
export function containsPII(text: string): boolean {
  if (!text) return false;
  
  // Exclude test patterns
  if (text.includes('DEMO') || text.includes('TEST') || text.includes('MOCK')) {
    return false;
  }

  // Check for email pattern
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) {
    return true;
  }

  // Check for phone pattern (excluding dates like 07/11/2025)
  if (/\+?\d[\d\s\-\.()]{8,}/.test(text) && !/\d{1,2}\/\d{1,2}\/\d{4}/.test(text)) {
    return true;
  }

  return false;
}
