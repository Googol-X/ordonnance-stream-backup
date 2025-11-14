/**
 * Test matching logic using dictionnaire_tests
 */

import { normalizeText, calculateSimilarity } from './parser-config.ts';

export interface TestDictionary {
  test_key: string;
  canonical_name: string;
  synonyms: string[];
  panel_id: string | null;
}

export interface MatchResult {
  test_key: string;
  canonical_name: string;
  raw_label: string;
  confidence: number;
  match_type: 'exact' | 'synonym' | 'fuzzy';
  panel_id: string | null;
}

/**
 * Load test dictionary from database
 */
export async function loadTestDictionary(supabase: any): Promise<TestDictionary[]> {
  const { data, error } = await supabase
    .from('dictionnaire_tests')
    .select('test_key, canonical_name, synonyms, panel_id');

  if (error) {
    console.error('[test-matcher] Failed to load dictionary:', error);
    throw new Error(`Failed to load test dictionary: ${error.message}`);
  }

  return data || [];
}

/**
 * Find exact match in dictionary
 */
function findExactMatch(
  rawLabel: string,
  dictionary: TestDictionary[]
): MatchResult | null {
  const normalized = normalizeText(rawLabel);

  for (const entry of dictionary) {
    // Check canonical name
    if (normalizeText(entry.canonical_name) === normalized) {
      return {
        test_key: entry.test_key,
        canonical_name: entry.canonical_name,
        raw_label: rawLabel,
        confidence: 1.0,
        match_type: 'exact',
        panel_id: entry.panel_id,
      };
    }

    // Check test_key
    if (normalizeText(entry.test_key) === normalized) {
      return {
        test_key: entry.test_key,
        canonical_name: entry.canonical_name,
        raw_label: rawLabel,
        confidence: 1.0,
        match_type: 'exact',
        panel_id: entry.panel_id,
      };
    }
  }

  return null;
}

/**
 * Find synonym match in dictionary
 */
function findSynonymMatch(
  rawLabel: string,
  dictionary: TestDictionary[]
): MatchResult | null {
  const normalized = normalizeText(rawLabel);

  for (const entry of dictionary) {
    for (const synonym of entry.synonyms) {
      if (normalizeText(synonym) === normalized) {
        return {
          test_key: entry.test_key,
          canonical_name: entry.canonical_name,
          raw_label: rawLabel,
          confidence: 0.95,
          match_type: 'synonym',
          panel_id: entry.panel_id,
        };
      }
    }
  }

  return null;
}

/**
 * Find fuzzy match in dictionary
 */
function findFuzzyMatch(
  rawLabel: string,
  dictionary: TestDictionary[],
  minSimilarity: number = 0.8
): MatchResult | null {
  const normalized = normalizeText(rawLabel);
  let bestMatch: MatchResult | null = null;
  let bestSimilarity = minSimilarity;

  for (const entry of dictionary) {
    // Check canonical name
    const canonicalSimilarity = calculateSimilarity(
      normalized,
      normalizeText(entry.canonical_name)
    );

    if (canonicalSimilarity > bestSimilarity) {
      bestSimilarity = canonicalSimilarity;
      bestMatch = {
        test_key: entry.test_key,
        canonical_name: entry.canonical_name,
        raw_label: rawLabel,
        confidence: canonicalSimilarity,
        match_type: 'fuzzy',
        panel_id: entry.panel_id,
      };
    }

    // Check synonyms
    for (const synonym of entry.synonyms) {
      const synonymSimilarity = calculateSimilarity(
        normalized,
        normalizeText(synonym)
      );

      if (synonymSimilarity > bestSimilarity) {
        bestSimilarity = synonymSimilarity;
        bestMatch = {
          test_key: entry.test_key,
          canonical_name: entry.canonical_name,
          raw_label: rawLabel,
          confidence: synonymSimilarity * 0.9, // Slight penalty for fuzzy synonym
          match_type: 'fuzzy',
          panel_id: entry.panel_id,
        };
      }
    }
  }

  return bestMatch;
}

/**
 * Match a test label against dictionary
 */
export function matchTest(
  rawLabel: string,
  dictionary: TestDictionary[],
  enableFuzzy: boolean = true
): MatchResult | null {
  // Try exact match first
  let match = findExactMatch(rawLabel, dictionary);
  if (match) return match;

  // Try synonym match
  match = findSynonymMatch(rawLabel, dictionary);
  if (match) return match;

  // Try fuzzy match if enabled
  if (enableFuzzy) {
    match = findFuzzyMatch(rawLabel, dictionary);
    if (match) return match;
  }

  return null;
}

/**
 * Match multiple tests in batch
 */
export function matchTests(
  rawLabels: string[],
  dictionary: TestDictionary[],
  enableFuzzy: boolean = true
): {
  matched: MatchResult[];
  unmatched: string[];
} {
  const matched: MatchResult[] = [];
  const unmatched: string[] = [];

  for (const label of rawLabels) {
    const match = matchTest(label, dictionary, enableFuzzy);
    
    if (match) {
      matched.push(match);
    } else {
      unmatched.push(label);
    }
  }

  return { matched, unmatched };
}
