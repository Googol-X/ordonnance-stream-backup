import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CheckCircle2, XCircle, Loader2, FileText, Eye, TestTube, Shield } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { PREANALYTIC_DICT_V1, DICT_VERSION, DICT_TEST_COUNT } from "@/data/preanalytic-dict-v1";
import { PREANALYTIC_DICT_V1_1, DICT_V1_1_VERSION, DICT_V1_1_TEST_COUNT } from "@/data/preanalytic-dict-v1-1";
import { normalizeTestKey, generateHash } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { ConformityReport } from "@/components/dictionary/ConformityReport";

interface NormalizationReport {
  original_count: number;
  clean_count: number;
  renamed: Array<{ from: string; to: string }>;
  collisions: Array<{ base: string; resolved_as: string }>;
  invalid_values: Array<{ key: string; reason: string }>;
}

const ImportDictionnaire = () => {
  const [dictionaryJson, setDictionaryJson] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string; imported?: number; tests?: string[] } | null>(null);
  const [previewData, setPreviewData] = useState<{ cleanDict: Record<string, string>; report: NormalizationReport } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [environment, setEnvironment] = useState<string>("PREPROD");

  // Charger l'environnement au montage
  useState(() => {
    const loadEnvironment = async () => {
      const { data } = await supabase
        .from("system_config")
        .select("config_value")
        .eq("config_key", "ENVIRONMENT")
        .maybeSingle();
      setEnvironment(data?.config_value || "PREPROD");
    };
    loadEnvironment();
  });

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
    // Vérifier pas de HTML ou URL
    if (/<[^>]+>/.test(value) || /https?:\/\//.test(value)) {
      return { valid: false, reason: "contains_html_or_url" };
    }
    return { valid: true };
  };

  const normalizeAndValidateDictionary = (rawDict: Record<string, unknown>): { cleanDict: Record<string, string>; report: NormalizationReport } => {
    const cleanDict: Record<string, string> = {};
    const report: NormalizationReport = {
      original_count: Object.keys(rawDict).length,
      clean_count: 0,
      renamed: [],
      collisions: [],
      invalid_values: []
    };

    const normalizedKeys = new Map<string, { originalKey: string; value: string }>();

    for (const [originalKey, value] of Object.entries(rawDict)) {
      // Valider la valeur
      const validation = validateValue(value);
      if (!validation.valid) {
        report.invalid_values.push({ key: originalKey, reason: validation.reason || "unknown" });
        continue;
      }

      const normalizedKey = normalizeTestKey(originalKey);
      
      // Vérifier si la clé a été renommée
      if (normalizedKey !== originalKey) {
        report.renamed.push({ from: originalKey, to: normalizedKey });
      }

      // Gérer les collisions
      if (normalizedKeys.has(normalizedKey)) {
        const existing = normalizedKeys.get(normalizedKey)!;
        // Si les valeurs sont identiques, ignorer le doublon
        if (existing.value === value) {
          continue;
        }
        // Sinon, créer une clé avec suffixe hash
        const hash = generateHash(originalKey + value);
        const resolvedKey = `${normalizedKey}_${hash}`;
        report.collisions.push({ base: normalizedKey, resolved_as: resolvedKey });
        cleanDict[resolvedKey] = value as string;
        report.clean_count++;
      } else {
        normalizedKeys.set(normalizedKey, { originalKey, value: value as string });
        cleanDict[normalizedKey] = value as string;
        report.clean_count++;
      }
    }

    return { cleanDict, report };
  };

  const handleCleanAndPreview = () => {
    try {
      const parsed = JSON.parse(dictionaryJson);
      const { cleanDict, report } = normalizeAndValidateDictionary(parsed);
      setPreviewData({ cleanDict, report });
      setShowPreview(true);
      toast.success("Nettoyage terminé", {
        description: `${report.clean_count} tests nettoyés, ${report.renamed.length} renommages, ${report.collisions.length} collisions`
      });
    } catch (error) {
      console.error("[CLEAN-ERROR]", error);
      toast.error("Erreur de parsing JSON");
    }
  };

  const handleImportV11 = async () => {
    if (!previewData) {
      toast.error("Veuillez d'abord nettoyer et prévisualiser");
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const { cleanDict, report } = previewData;

      // Appeler l'edge function avec le dictionnaire nettoyé
      const { data, error } = await supabase.functions.invoke("import-dictionnaire", {
        body: { dictionary: cleanDict }
      });

      if (error) throw error;

      // Sauvegarder le rapport dans dict_import_reports
      const { error: reportError } = await supabase.from("dict_import_reports").insert({
        version: "v1.1",
        report_json: {
          original_count: report.original_count,
          clean_count: report.clean_count,
          renamed_count: report.renamed.length,
          collisions_count: report.collisions.length,
          invalid_count: report.invalid_values.length,
          renamed: report.renamed,
          collisions: report.collisions,
          invalid_values: report.invalid_values,
          status: "IMPORTED",
          timestamp: new Date().toISOString()
        }
      });

      if (reportError) {
        console.warn("[REPORT-SAVE-ERROR]", reportError);
      }

      console.log("[IMPORT-V1.1-SUCCESS]", {
        version: "v1.1",
        tests_before: report.original_count,
        tests_after: report.clean_count,
        renamed_count: report.renamed.length,
        collisions_count: report.collisions.length,
        invalid_count: report.invalid_values.length,
        status: "IMPORTED"
      });

      toast.success("Import v1.1 réussi", { 
        description: `${data.imported} tests importés, ${report.renamed.length} renommages, ${report.collisions.length} collisions résolues` 
      });
      
      setResult({
        success: true,
        message: `✅ ${data.imported} tests importés avec succès\n• ${report.renamed.length} renommages\n• ${report.collisions.length} collisions résolues\n• ${report.invalid_values.length} valeurs invalides ignorées`,
        imported: data.imported,
        tests: data.tests
      });
      setShowPreview(false);
      setPreviewData(null);
    } catch (error: any) {
      console.error("[IMPORT-V1.1-ERROR]", error);
      toast.error("Erreur lors de l'import v1.1", { description: error.message });
      setResult({ success: false, message: `❌ ${error.message}` });
      
      // Log d'échec
      if (previewData) {
        await supabase.from("dict_import_reports").insert({
          version: "v1.1",
          report_json: {
            ...previewData.report,
            status: "FAILED",
            error: error.message,
            timestamp: new Date().toISOString()
          }
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAutoImportV11 = async () => {
    setLoading(true);
    setResult(null);

    try {
      // Normaliser et valider le dictionnaire v1.1 (460 tests)
      const { cleanDict, report } = normalizeAndValidateDictionary(PREANALYTIC_DICT_V1_1);

      console.log("[AUTO-IMPORT-V1.1] Normalisation effectuée:", {
        original: report.original_count,
        clean: report.clean_count,
        renamed: report.renamed.length,
        collisions: report.collisions.length,
        invalid: report.invalid_values.length
      });

      // Appeler l'edge function avec le dictionnaire nettoyé
      const { data, error } = await supabase.functions.invoke("import-dictionnaire", {
        body: { dictionary: cleanDict }
      });

      if (error) throw error;

      // Sauvegarder le rapport
      await supabase.from("dict_import_reports").insert({
        version: "v1.1-auto",
        report_json: {
          original_count: report.original_count,
          clean_count: report.clean_count,
          renamed_count: report.renamed.length,
          collisions_count: report.collisions.length,
          invalid_count: report.invalid_values.length,
          renamed: report.renamed,
          collisions: report.collisions,
          invalid_values: report.invalid_values,
          status: "IMPORTED",
          timestamp: new Date().toISOString()
        }
      });

      console.log("[AUTO-IMPORT-V1.1-SUCCESS]", {
        version: "v1.1-auto",
        tests_before: report.original_count,
        tests_after: report.clean_count,
        renamed_count: report.renamed.length,
        collisions_count: report.collisions.length,
        invalid_count: report.invalid_values.length,
        status: "IMPORTED"
      });

      toast.success("Import auto v1.1 réussi", { 
        description: `${data.imported} tests importés (${report.renamed.length} renommages, ${report.collisions.length} collisions)` 
      });
      
      setResult({
        success: true,
        message: `✅ ${data.imported} tests importés avec succès\n• ${report.renamed.length} clés renommées\n• ${report.collisions.length} collisions résolues\n• ${report.invalid_values.length} valeurs invalides ignorées`,
        imported: data.imported,
        tests: data.tests
      });
    } catch (error: any) {
      console.error("[AUTO-IMPORT-V1.1-ERROR]", error);
      toast.error("Erreur lors de l'import auto v1.1", { description: error.message });
      setResult({ success: false, message: `❌ ${error.message}` });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Import Dictionnaire Pré-Analytique v1.1</CardTitle>
              <CardDescription>
                Import avec auto-normalisation des clés (accents, espaces, caractères spéciaux → snake_case ASCII)
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Link to="/tests-dictionary">
                <Button variant="outline" size="sm">
                  <Eye className="mr-2 h-4 w-4" />
                  Voir les tests
                </Button>
              </Link>
              <Link to="/test-apply-rules">
                <Button variant="outline" size="sm">
                  <TestTube className="h-4 w-4 mr-2" />
                  Tester apply-rules
                </Button>
              </Link>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Alerte verrouillage PRODUCTION */}
          {environment === 'PRODUCTION' && (
            <Alert variant="destructive">
              <Shield className="h-4 w-4" />
              <AlertTitle>🔒 Production Lock</AlertTitle>
              <AlertDescription>
                Dictionary imports are disabled in PRODUCTION environment. Switch to PREPROD to update the dictionary.
              </AlertDescription>
            </Alert>
          )}

          {/* Section Import Auto */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Import automatique v1.1 (460 tests)</h3>
            <Button
              onClick={handleAutoImportV11}
              disabled={loading || environment === 'PRODUCTION'}
              className="w-full"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Import en cours...
                </>
              ) : (
                <>
                  <FileText className="mr-2 h-4 w-4" />
                  Import auto v1.1 ({DICT_V1_1_TEST_COUNT} tests avec normalisation)
                </>
              )}
            </Button>
            <p className="text-xs text-muted-foreground">
              ✨ v1.1 inclut: Génétique (15), Allergologie (20), Auto-immunité (15), Microbiologie (15), Métabolisme (10), Endocrinologie rare (10), Hématologie spécialisée (5)
            </p>
          </div>

          <Separator />

          {/* Section Tests de Conformité */}
          <ConformityReport />

          <Separator />

          {/* Section Import Manuel */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Import manuel avec normalisation</h3>
            <Textarea
              placeholder='{"natrémie": "consigne", "CRP ultrasensible": "consigne", "β-HCG": "consigne", ...}'
              value={dictionaryJson}
              onChange={(e) => setDictionaryJson(e.target.value)}
              rows={10}
              className="font-mono text-sm"
            />
            <div className="flex gap-2">
              <Button
                onClick={handleCleanAndPreview}
                disabled={loading || !dictionaryJson.trim()}
                variant="outline"
                className="flex-1"
              >
                Nettoyer & Prévisualiser
              </Button>
              <Button
                onClick={handleImportV11}
                disabled={loading || !previewData || environment === 'PRODUCTION'}
                className="flex-1"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Import...
                  </>
                ) : (
                  "Importer (v1.1)"
                )}
              </Button>
            </div>
          </div>

          {/* Prévisualisation */}
          {showPreview && previewData && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertDescription>
                <div className="space-y-2">
                  <p className="font-semibold">Rapport de normalisation:</p>
                  <ul className="text-sm space-y-1">
                    <li>• Tests avant: {previewData.report.original_count}</li>
                    <li>• Tests après: {previewData.report.clean_count}</li>
                    <li>• Renommages: {previewData.report.renamed.length}</li>
                    <li>• Collisions résolues: {previewData.report.collisions.length}</li>
                    <li>• Valeurs invalides: {previewData.report.invalid_values.length}</li>
                  </ul>
                  {previewData.report.renamed.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium hover:underline">Voir renommages ({previewData.report.renamed.length})</summary>
                      <ul className="mt-2 space-y-1 pl-4 max-h-40 overflow-y-auto">
                        {previewData.report.renamed.slice(0, 20).map((r, i) => (
                          <li key={i} className="font-mono text-xs">"{r.from}" → "{r.to}"</li>
                        ))}
                        {previewData.report.renamed.length > 20 && (
                          <li className="text-muted-foreground">... et {previewData.report.renamed.length - 20} autres</li>
                        )}
                      </ul>
                    </details>
                  )}
                  {previewData.report.collisions.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium hover:underline">Voir collisions ({previewData.report.collisions.length})</summary>
                      <ul className="mt-2 space-y-1 pl-4">
                        {previewData.report.collisions.map((c, i) => (
                          <li key={i} className="font-mono text-xs">"{c.base}" → "{c.resolved_as}"</li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {previewData.report.invalid_values.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium text-destructive hover:underline">Voir valeurs invalides ({previewData.report.invalid_values.length})</summary>
                      <ul className="mt-2 space-y-1 pl-4 max-h-40 overflow-y-auto">
                        {previewData.report.invalid_values.map((v, i) => (
                          <li key={i} className="font-mono text-xs">"{v.key}": {v.reason}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* Résultat */}
          {result && (
            <Alert variant={result.success ? "default" : "destructive"}>
              {result.success ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              <AlertDescription className="ml-2 whitespace-pre-line">
                {result.message}
                {result.tests && (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-medium hover:underline">
                      Voir les {result.imported} tests importés
                    </summary>
                    <ul className="mt-2 ml-4 text-xs space-y-1 max-h-60 overflow-y-auto">
                      {result.tests.map((test, idx) => (
                        <li key={idx} className="font-mono">• {test}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </AlertDescription>
            </Alert>
          )}

          <div className="text-sm text-muted-foreground space-y-2 pt-4 border-t">
            <p className="font-medium">ℹ️ Normalisation automatique v1.1 :</p>
            <ul className="ml-4 space-y-1">
              <li>• Accents → ASCII (é→e, ù→u, œ→oe, µ→u, β→beta)</li>
              <li>• Espaces/tirets → underscore</li>
              <li>• Majuscules → minuscules</li>
              <li>• Caractères spéciaux supprimés</li>
              <li>• Collisions détectées et résolues avec suffixe hash</li>
              <li>• Validation des valeurs (20-240 caractères, pas de HTML/URL)</li>
            </ul>
            <p className="font-medium mt-4">✅ Cas de test supportés :</p>
            <ul className="ml-4 space-y-1 font-mono text-xs">
              <li>• "natrémie" → "natremie"</li>
              <li>• "CRP ultrasensible" → "crp_ultrasensible"</li>
              <li>• "β-HCG" → "beta_hcg"</li>
              <li>• "Vitamine D (25-OH)" → "vitamine_d_25_oh"</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ImportDictionnaire;