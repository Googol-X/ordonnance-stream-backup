import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Upload, CheckCircle2, XCircle, AlertCircle, FileJson } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

interface ImportResult {
  success: boolean;
  imported_count: number;
  errors: string[];
  warnings: string[];
}

export default function ImportDictionnaire340() {
  const [dictionaryJson, setDictionaryJson] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [environment, setEnvironment] = useState<string>('');
  const { toast } = useToast();

  // Charger l'environnement
  useState(() => {
    supabase
      .from('system_config')
      .select('config_value')
      .eq('config_key', 'ENVIRONMENT')
      .maybeSingle()
      .then(({ data }) => {
        setEnvironment(data?.config_value || 'UNKNOWN');
      });
  });

  const validateDictionary = (dict: Record<string, string>): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];
    const keys = Object.keys(dict);

    if (keys.length < 340) {
      errors.push(`Volume insuffisant: ${keys.length} tests (minimum 340 requis)`);
    }

    // Vérifier unicité test_key
    const uniqueKeys = new Set(keys);
    if (uniqueKeys.size !== keys.length) {
      errors.push('Clés dupliquées détectées');
    }

    // Vérifier consignes non vides
    for (const [key, consigne] of Object.entries(dict)) {
      if (!consigne || consigne.trim().length === 0) {
        errors.push(`Consigne vide pour test_key: ${key}`);
      }
    }

    return { valid: errors.length === 0, errors };
  };

  const handleImport = async () => {
    if (!dictionaryJson.trim()) {
      toast({
        title: 'Erreur',
        description: 'Veuillez coller un JSON valide',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      // Parser JSON
      const dict: Record<string, string> = JSON.parse(dictionaryJson);

      // Valider
      const validation = validateDictionary(dict);
      if (!validation.valid) {
        setResult({
          success: false,
          imported_count: 0,
          errors: validation.errors,
          warnings: [],
        });
        toast({
          title: 'Validation échouée',
          description: validation.errors[0],
          variant: 'destructive',
        });
        return;
      }

      // Appeler edge function pour import
      const { data, error } = await supabase.functions.invoke('import-dictionnaire', {
        body: { dictionary: dict },
      });

      if (error) throw error;

      setResult({
        success: true,
        imported_count: data.imported_count || 0,
        errors: [],
        warnings: data.warnings || [],
      });

      toast({
        title: 'Import réussi',
        description: `${data.imported_count} tests importés`,
      });
    } catch (err: any) {
      console.error('Import error:', err);
      setResult({
        success: false,
        imported_count: 0,
        errors: [err.message],
        warnings: [],
      });
      toast({
        title: 'Erreur',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Import Dictionnaire 340+ Tests</h1>
          <p className="text-muted-foreground mt-1">
            Importer un dictionnaire complet de tests avec consignes pré-analytiques
          </p>
        </div>
        <Badge variant={environment === 'PRODUCTION' ? 'destructive' : 'secondary'}>
          {environment}
        </Badge>
      </div>

      {environment === 'PRODUCTION' && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Import verrouillé en PRODUCTION. Basculer en PREPROD pour modifier le dictionnaire.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5" />
            Import JSON
          </CardTitle>
          <CardDescription>
            Format attendu: {"{ \"test_key\": \"consigne\", ... }"}. Minimum 340 entrées.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            placeholder='{\n  "glycemie_jeun": "A jeun 12h, pas de café",\n  "cholesterol_total": "A jeun 12h",\n  ...\n}'
            value={dictionaryJson}
            onChange={(e) => setDictionaryJson(e.target.value)}
            rows={12}
            className="font-mono text-sm"
            disabled={loading || environment === 'PRODUCTION'}
          />

          <Button
            onClick={handleImport}
            disabled={loading || environment === 'PRODUCTION'}
            className="w-full"
          >
            {loading ? (
              <>Importation en cours...</>
            ) : (
              <>
                <Upload className="mr-2 h-4 w-4" />
                Importer Dictionnaire
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {result.success ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                  Import Réussi
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-destructive" />
                  Import Échoué
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.success && (
              <div className="p-4 bg-green-50 dark:bg-green-950 rounded-lg">
                <p className="text-sm font-medium">
                  ✅ {result.imported_count} tests importés avec succès
                </p>
              </div>
            )}

            {result.errors.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-semibold text-destructive">Erreurs:</h3>
                <ul className="list-disc list-inside space-y-1">
                  {result.errors.map((err, i) => (
                    <li key={i} className="text-sm text-destructive">
                      {err}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.warnings.length > 0 && (
              <div className="space-y-2">
                <h3 className="font-semibold text-yellow-600">Avertissements:</h3>
                <ul className="list-disc list-inside space-y-1">
                  {result.warnings.map((warn, i) => (
                    <li key={i} className="text-sm text-yellow-600">
                      {warn}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
