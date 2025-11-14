/**
 * OCR Configuration
 * Defines available OCR providers and their settings
 */

export type OCRProvider = 'MOCK' | 'GCVISION';

export interface OCRConfig {
  provider: OCRProvider;
  timeout_ms: number;
  max_pages?: number;
}

export interface MockOCRResponse {
  text: string;
  confidence: number;
  page_count: number;
  language: string;
}

/**
 * Mock OCR response for testing
 */
export const MOCK_OCR_RESPONSE: MockOCRResponse = {
  text: `LABORATOIRE BIOMEDICAL
  
PRESCRIPTION MEDICALE

Patient: Dupont Jean
Date: 14/01/2025

Analyses prescrites:
- Hémogramme complet (NFS)
- Glycémie à jeun
- Cholestérol total
- Créatinine
- TSH

À JEUN: Oui, 12 heures minimum

Signature: Dr. Martin`,
  confidence: 0.95,
  page_count: 1,
  language: 'fr',
};

/**
 * Get OCR configuration from environment
 */
export function getOCRConfig(): OCRConfig {
  const provider = (Deno.env.get('OCR_PROVIDER') || 'MOCK').toUpperCase() as OCRProvider;
  
  return {
    provider,
    timeout_ms: 30000, // 30 seconds
    max_pages: 10,
  };
}

/**
 * Validate OCR provider
 */
export function isValidProvider(provider: string): provider is OCRProvider {
  return provider === 'MOCK' || provider === 'GCVISION';
}
