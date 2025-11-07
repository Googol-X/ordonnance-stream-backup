import { normalizeTestKey, generateHash } from "./utils";

export interface TestCase {
  id: string;
  category: string;
  input: string;
  expectedOutput: string;
  description: string;
}

export interface ValidationTestCase {
  id: string;
  category: string;
  key: string;
  value: unknown;
  expectedReason: string | null;
  description: string;
}

export interface TestResult {
  testId: string;
  category: string;
  description: string;
  passed: boolean;
  input: string | unknown;
  expected: string | null;
  actual: string | null;
  error?: string;
}

// Tests de normalisation de clés
export const NORMALIZATION_TEST_CASES: TestCase[] = [
  // Accents
  {
    id: "N001",
    category: "Accents",
    input: "natrémie",
    expectedOutput: "natremie",
    description: "é → e",
  },
  {
    id: "N002",
    category: "Accents",
    input: "bicarbonatémie",
    expectedOutput: "bicarbonatemie",
    description: "é → e (multiple)",
  },
  {
    id: "N003",
    category: "Accents",
    input: "œdème",
    expectedOutput: "oedeme",
    description: "œ → oe",
  },
  {
    id: "N004",
    category: "Accents",
    input: "µ-globuline",
    expectedOutput: "u_globuline",
    description: "µ → u",
  },
  {
    id: "N005",
    category: "Accents",
    input: "β-HCG",
    expectedOutput: "beta_hcg",
    description: "β → beta",
  },
  {
    id: "N006",
    category: "Accents",
    input: "γ-GT",
    expectedOutput: "gamma_gt",
    description: "γ → gamma (via normalizeTestKey)",
  },
  // Espaces et séparateurs
  {
    id: "S001",
    category: "Séparateurs",
    input: "CRP ultrasensible",
    expectedOutput: "crp_ultrasensible",
    description: "espace → underscore",
  },
  {
    id: "S002",
    category: "Séparateurs",
    input: "Temps-saignement",
    expectedOutput: "temps_saignement",
    description: "tiret → underscore",
  },
  {
    id: "S003",
    category: "Séparateurs",
    input: "Protéines/totales",
    expectedOutput: "proteines_totales",
    description: "slash → underscore",
  },
  {
    id: "S004",
    category: "Séparateurs",
    input: "Vitamine D (25-OH)",
    expectedOutput: "vitamine_d_25_oh",
    description: "parenthèses + tiret → underscore",
  },
  // Majuscules
  {
    id: "M001",
    category: "Majuscules",
    input: "TSH",
    expectedOutput: "tsh",
    description: "tout majuscule → minuscule",
  },
  {
    id: "M002",
    category: "Majuscules",
    input: "HbA1c",
    expectedOutput: "hba1c",
    description: "mixte → minuscule",
  },
  {
    id: "M003",
    category: "Majuscules",
    input: "BICARBONATEMIE",
    expectedOutput: "bicarbonatemie",
    description: "tout majuscule → minuscule (long)",
  },
  // Caractères spéciaux
  {
    id: "C001",
    category: "Caractères spéciaux",
    input: "Na⁺",
    expectedOutput: "na",
    description: "⁺ supprimé",
  },
  {
    id: "C002",
    category: "Caractères spéciaux",
    input: "HCO₃⁻",
    expectedOutput: "hco3",
    description: "₃⁻ transformés",
  },
  {
    id: "C003",
    category: "Caractères spéciaux",
    input: "Ca²⁺",
    expectedOutput: "ca2",
    description: "²⁺ transformés",
  },
  // Compactage
  {
    id: "K001",
    category: "Compactage",
    input: "test__double__underscore",
    expectedOutput: "test_double_underscore",
    description: "double underscore → simple",
  },
  {
    id: "K002",
    category: "Compactage",
    input: "_leading_trailing_",
    expectedOutput: "leading_trailing",
    description: "underscores début/fin supprimés",
  },
  // Cas complexes
  {
    id: "X001",
    category: "Complexe",
    input: "Anticorps Anti-ADN (double-brin)",
    expectedOutput: "anticorps_anti_adn_double_brin",
    description: "accents + majuscules + parenthèses + tirets",
  },
  {
    id: "X002",
    category: "Complexe",
    input: "Facteur Willebrand (vWF)",
    expectedOutput: "facteur_willebrand_vwf",
    description: "majuscules + parenthèses",
  },
];

// Tests de validation de valeurs
export const VALIDATION_TEST_CASES: ValidationTestCase[] = [
  {
    id: "V001",
    category: "Type",
    key: "test_number",
    value: 123,
    expectedReason: "not_string",
    description: "Nombre rejeté",
  },
  {
    id: "V002",
    category: "Type",
    key: "test_null",
    value: null,
    expectedReason: "not_string",
    description: "Null rejeté",
  },
  {
    id: "V003",
    category: "Longueur",
    key: "test_empty",
    value: "",
    expectedReason: "empty",
    description: "String vide rejeté",
  },
  {
    id: "V004",
    category: "Longueur",
    key: "test_whitespace",
    value: "   ",
    expectedReason: "empty",
    description: "Espaces seuls rejeté",
  },
  {
    id: "V005",
    category: "Longueur",
    key: "test_too_short",
    value: "Court",
    expectedReason: "too_short",
    description: "Moins de 20 caractères rejeté",
  },
  {
    id: "V006",
    category: "Longueur",
    key: "test_too_long",
    value: "A".repeat(250),
    expectedReason: "too_long",
    description: "Plus de 240 caractères rejeté",
  },
  {
    id: "V007",
    category: "Contenu",
    key: "test_html",
    value: "<script>alert('xss')</script> Consigne valide",
    expectedReason: "contains_html_or_url",
    description: "HTML rejeté",
  },
  {
    id: "V008",
    category: "Contenu",
    key: "test_url",
    value: "Voir https://example.com pour plus d'infos",
    expectedReason: "contains_html_or_url",
    description: "URL rejeté",
  },
  {
    id: "V009",
    category: "Valide",
    key: "test_valid",
    value: "Jeûne de 12 heures recommandé. Prélèvement le matin.",
    expectedReason: null,
    description: "Consigne valide acceptée",
  },
];

// Fonction de validation (copie de ImportDictionnaire)
const validateValue = (value: unknown): { valid: boolean; reason?: string } => {
  if (typeof value !== "string") {
    return { valid: false, reason: "not_string" };
  }
  if (value.trim().length === 0) {
    return { valid: false, reason: "empty" };
  }
  if (value.length < 20) {
    return { valid: false, reason: "too_short" };
  }
  if (value.length > 240) {
    return { valid: false, reason: "too_long" };
  }
  if (/<[^>]+>/.test(value) || /https?:\/\//.test(value)) {
    return { valid: false, reason: "contains_html_or_url" };
  }
  return { valid: true };
};

// Exécution des tests de normalisation
export const runNormalizationTests = (): TestResult[] => {
  return NORMALIZATION_TEST_CASES.map((testCase) => {
    try {
      const actual = normalizeTestKey(testCase.input);
      const passed = actual === testCase.expectedOutput;
      return {
        testId: testCase.id,
        category: testCase.category,
        description: testCase.description,
        passed,
        input: testCase.input,
        expected: testCase.expectedOutput,
        actual,
        error: passed ? undefined : `Got "${actual}", expected "${testCase.expectedOutput}"`,
      };
    } catch (error: any) {
      return {
        testId: testCase.id,
        category: testCase.category,
        description: testCase.description,
        passed: false,
        input: testCase.input,
        expected: testCase.expectedOutput,
        actual: null,
        error: error.message,
      };
    }
  });
};

// Exécution des tests de validation
export const runValidationTests = (): TestResult[] => {
  return VALIDATION_TEST_CASES.map((testCase) => {
    try {
      const validation = validateValue(testCase.value);
      const actualReason = validation.valid ? null : validation.reason || "unknown";
      const passed = actualReason === testCase.expectedReason;
      return {
        testId: testCase.id,
        category: testCase.category,
        description: testCase.description,
        passed,
        input: typeof testCase.value === "string" ? testCase.value.substring(0, 50) : String(testCase.value),
        expected: testCase.expectedReason,
        actual: actualReason,
        error: passed ? undefined : `Got "${actualReason}", expected "${testCase.expectedReason}"`,
      };
    } catch (error: any) {
      return {
        testId: testCase.id,
        category: testCase.category,
        description: testCase.description,
        passed: false,
        input: String(testCase.value),
        expected: testCase.expectedReason,
        actual: null,
        error: error.message,
      };
    }
  });
};

// Test de collision
export const runCollisionTest = (): TestResult => {
  const input1 = "bicarbonatémie";
  const input2 = "BICARBONATEMIE";
  const normalized1 = normalizeTestKey(input1);
  const normalized2 = normalizeTestKey(input2);
  const collision = normalized1 === normalized2;
  
  return {
    testId: "COL001",
    category: "Collision",
    description: "Détection de collision entre clés différentes",
    passed: collision,
    input: `"${input1}" vs "${input2}"`,
    expected: normalized1,
    actual: normalized2,
    error: collision ? undefined : `Pas de collision détectée: "${normalized1}" ≠ "${normalized2}"`,
  };
};

// Exécution complète
export const runAllTests = () => {
  const normalizationResults = runNormalizationTests();
  const validationResults = runValidationTests();
  const collisionResult = runCollisionTest();

  const allResults = [...normalizationResults, ...validationResults, collisionResult];
  const passedCount = allResults.filter((r) => r.passed).length;
  const totalCount = allResults.length;
  const passRate = (passedCount / totalCount) * 100;

  return {
    results: allResults,
    summary: {
      total: totalCount,
      passed: passedCount,
      failed: totalCount - passedCount,
      passRate: Math.round(passRate * 100) / 100,
    },
  };
};
