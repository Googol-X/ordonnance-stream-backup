/**
 * Parser configuration and regex patterns
 */

export interface ParserConfig {
  min_confidence_threshold: number;
  max_tests_per_document: number;
  enable_fuzzy_matching: boolean;
}

/**
 * Regex patterns for test extraction
 */
export const REGEX_PATTERNS = {
  // Common test patterns
  test_line: /^[\s-]*([A-ZÀ-Ÿa-zà-ÿ0-9\s\-\(\)\/\.]+?)[\s:]*$/gm,
  
  // Specific medical test patterns
  blood_test: /\b(hémogramme|nfs|formule sanguine|numération|globules)/i,
  glucose: /\b(glycémie|glucose|sucre)/i,
  cholesterol: /\b(cholestérol|lipides|bilan lipidique)/i,
  liver: /\b(transaminases|alat|asat|got|gpt|bilan hépatique)/i,
  kidney: /\b(créatinine|urée|clearance|fonction rénale)/i,
  thyroid: /\b(tsh|t3|t4|thyroïde)/i,
  vitamin: /\b(vitamine|vit\.?\s*[a-z]|25-oh)/i,
  marker: /\b(psa|cea|ca\s*\d+|marqueur)/i,
  
  // Test with value patterns
  test_with_value: /^[\s-]*([A-ZÀ-Ÿa-zà-ÿ0-9\s\-\(\)\/\.]+?)[\s:]+(\d+[.,]?\d*)\s*([a-zA-Z\/]+)?/,
  
  // Special instructions
  fasting: /\b(à jeun|jeûne|fasting)/i,
  urgent: /\b(urgent|urgence|stat|immédiat)/i,
};

/**
 * Get parser configuration
 */
export function getParserConfig(): ParserConfig {
  return {
    min_confidence_threshold: 0.6,
    max_tests_per_document: 50,
    enable_fuzzy_matching: true,
  };
}

/**
 * Normalize text for matching
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .replace(/[éèêë]/g, 'e')
    .replace(/[àâä]/g, 'a')
    .replace(/[ùûü]/g, 'u')
    .replace(/[ôö]/g, 'o')
    .replace(/[îï]/g, 'i')
    .replace(/[ç]/g, 'c')
    .trim();
}

/**
 * Calculate Levenshtein distance for fuzzy matching
 */
export function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }

  return matrix[len1][len2];
}

/**
 * Calculate similarity score (0-1)
 */
export function calculateSimilarity(str1: string, str2: string): number {
  const maxLen = Math.max(str1.length, str2.length);
  if (maxLen === 0) return 1.0;
  
  const distance = levenshteinDistance(str1, str2);
  return 1 - distance / maxLen;
}
