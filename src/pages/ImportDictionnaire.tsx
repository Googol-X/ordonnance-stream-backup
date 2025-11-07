import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";

const ImportDictionnaire = () => {
  const [dictionaryJson, setDictionaryJson] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string; imported?: number; tests?: string[] } | null>(null);

  const handleImport = async () => {
    setResult(null);
    setLoading(true);

    try {
      // Parse the JSON
      const dictionary = JSON.parse(dictionaryJson);

      // Validate format
      if (typeof dictionary !== "object" || Array.isArray(dictionary)) {
        throw new Error("Le dictionnaire doit être un objet JSON avec des paires test_key: consignes");
      }

      // Call the edge function
      const { data, error } = await supabase.functions.invoke("import-dictionnaire", {
        body: { dictionary }
      });

      if (error) throw error;

      setResult({
        success: true,
        message: `✅ ${data.imported} tests importés avec succès`,
        imported: data.imported,
        tests: data.tests
      });

      toast.success(`${data.imported} tests importés avec succès`);
    } catch (error: any) {
      const errorMessage = error.message || "Erreur lors de l'importation";
      setResult({
        success: false,
        message: `❌ ${errorMessage}`
      });
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <Card>
        <CardHeader>
          <CardTitle>Importation du Dictionnaire des Tests</CardTitle>
          <CardDescription>
            Importez le dictionnaire des tests biologiques au format JSON
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">
              Dictionnaire JSON (format: {`{ "test_key": "consignes", ... }`})
            </label>
            <Textarea
              placeholder={`{\n  "glycemie": "Jeûne de 10-12 heures. Eau uniquement autorisée.",\n  "cholesterol_total": "Jeûne de 10-12 heures. Pas d'alcool 48 heures avant.",\n  ...\n}`}
              value={dictionaryJson}
              onChange={(e) => setDictionaryJson(e.target.value)}
              rows={15}
              className="font-mono text-sm"
            />
          </div>

          <Button
            onClick={handleImport}
            disabled={!dictionaryJson.trim() || loading}
            className="w-full"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Importation en cours...
              </>
            ) : (
              "Importer le dictionnaire"
            )}
          </Button>

          {result && (
            <Alert variant={result.success ? "default" : "destructive"}>
              {result.success ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              <AlertDescription className="ml-2">
                {result.message}
                {result.tests && (
                  <details className="mt-2">
                    <summary className="cursor-pointer font-medium">
                      Voir les {result.imported} tests importés
                    </summary>
                    <ul className="mt-2 ml-4 text-xs space-y-1">
                      {result.tests.map((test, idx) => (
                        <li key={idx}>• {test}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </AlertDescription>
            </Alert>
          )}

          <div className="text-sm text-muted-foreground space-y-2 pt-4 border-t">
            <p className="font-medium">ℹ️ Format attendu :</p>
            <ul className="ml-4 space-y-1">
              <li>• <strong>Clé</strong> : test_key (snake_case, ex: "glycemie", "cholesterol_total")</li>
              <li>• <strong>Valeur</strong> : consignes pré-analytiques (texte libre)</li>
              <li>• L'edge function génère automatiquement : nom canonique, synonymes, panel_id, flags</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default ImportDictionnaire;
