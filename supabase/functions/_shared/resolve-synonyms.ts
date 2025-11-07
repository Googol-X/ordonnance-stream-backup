export interface SynonymResolution {
  test_key: string;
  canonical_name: string;
  confidence: 'exact' | 'synonym' | 'fuzzy' | 'unknown';
  similarity: number;
}

function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

function normalizeText(text: string): string {
  return text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function resolveSynonym(
  rawLabel: string,
  supabase: any
): Promise<SynonymResolution> {
  const normalized = normalizeText(rawLabel);

  // Charger tous les tests
  const { data: tests } = await supabase
    .from("dictionnaire_tests")
    .select("test_key, canonical_name, synonyms");

  if (!tests || tests.length === 0) {
    return {
      test_key: rawLabel.toLowerCase().replace(/[^a-z0-9]/g, "_"),
      canonical_name: rawLabel,
      confidence: 'unknown',
      similarity: 0.0
    };
  }

  // 1. Match exact sur canonical_name
  for (const test of tests) {
    if (normalizeText(test.canonical_name) === normalized) {
      return {
        test_key: test.test_key,
        canonical_name: test.canonical_name,
        confidence: 'exact',
        similarity: 1.0
      };
    }
  }

  // 2. Match sur synonymes (array containment)
  for (const test of tests) {
    const synonymsNormalized = (test.synonyms || []).map((s: string) => 
      normalizeText(s)
    );
    
    if (synonymsNormalized.includes(normalized)) {
      return {
        test_key: test.test_key,
        canonical_name: test.canonical_name,
        confidence: 'synonym',
        similarity: 0.95
      };
    }
  }

  // 3. Fuzzy match (Levenshtein distance <= 2)
  for (const test of tests) {
    const testNormalized = normalizeText(test.canonical_name);
    const distance = levenshteinDistance(testNormalized, normalized);
    
    if (distance <= 2 && distance > 0) {
      return {
        test_key: test.test_key,
        canonical_name: test.canonical_name,
        confidence: 'fuzzy',
        similarity: 0.85
      };
    }

    // Check synonyms for fuzzy match
    for (const synonym of test.synonyms || []) {
      const synNormalized = normalizeText(synonym);
      const synDistance = levenshteinDistance(synNormalized, normalized);
      
      if (synDistance <= 2 && synDistance > 0) {
        return {
          test_key: test.test_key,
          canonical_name: test.canonical_name,
          confidence: 'fuzzy',
          similarity: 0.80
        };
      }
    }
  }

  // 4. Unknown - return normalized key
  return {
    test_key: rawLabel.toLowerCase().replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, ""),
    canonical_name: rawLabel,
    confidence: 'unknown',
    similarity: 0.50
  };
}
