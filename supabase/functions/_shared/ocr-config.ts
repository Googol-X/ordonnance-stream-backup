/**
 * OCR Configuration Helper
 * Lit les secrets FREE_MODE, MOCK_OCR, OCR_PROVIDER, OCR_LANG_HINT
 * et expose une configuration unifiée pour éviter les appels payants.
 */

interface OCRConfig {
  provider: "google" | "mock";
  langHint: string;
  mockEnabled: boolean;
  mockPayload: {
    text: string;
    confidence: number;
    lang: string;
  } | null;
}

export function getOCRConfig(): OCRConfig {
  const freeMode = Deno.env.get("FREE_MODE") === "true";
  const mockOcrRaw = Deno.env.get("MOCK_OCR");
  const ocrProvider = Deno.env.get("OCR_PROVIDER") || "google";
  const langHint = Deno.env.get("OCR_LANG_HINT") || "fr";

  let mockPayload = null;
  let mockEnabled = freeMode; // FREE_MODE force le mock

  // Parser MOCK_OCR si présent
  if (mockOcrRaw) {
    try {
      const parsed = JSON.parse(mockOcrRaw);
      if (parsed.enabled === true && parsed.payload) {
        mockEnabled = true;
        mockPayload = parsed.payload;
      }
    } catch (e) {
      console.warn("[ocr-config] Impossible de parser MOCK_OCR:", e);
    }
  }

  return {
    provider: ocrProvider as "google" | "mock",
    langHint,
    mockEnabled,
    mockPayload,
  };
}
