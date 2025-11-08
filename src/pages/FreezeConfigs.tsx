import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Lock, CheckCircle2, AlertCircle, Database, Shield } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface FreezeResult {
  dict: { status: string; config_id?: string; total_tests?: number; error?: string };
  rules: { status: string; config_id?: string; total_rules?: number; error?: string };
  sanitization: { status: string; config_id?: string; total_patterns?: number; error?: string };
  errors: string[];
}

export default function FreezeConfigs() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<FreezeResult | null>(null);
  const [frozenConfigs, setFrozenConfigs] = useState<any[]>([]);
  const { toast } = useToast();

  const loadFrozenConfigs = async () => {
    const { data, error } = await supabase
      .from('frozen_configs')
      .select('*')
      .order('frozen_at', { ascending: false });

    if (!error && data) {
      setFrozenConfigs(data);
    }
  };

  const handleFreeze = async (force: boolean = false) => {
    setLoading(true);
    setResult(null);

    try {
      const { data, error } = await supabase.functions.invoke('freeze-configs', {
        body: { force }
      });

      if (error) throw error;

      setResult(data.results);
      
      if (data.success) {
        toast({
          title: "✅ Configurations figées",
          description: `DICT: ${data.results.dict.status}, RULES: ${data.results.rules.status}, SANITIZATION: ${data.results.sanitization.status}`,
        });
      } else {
        toast({
          title: "⚠️ Freeze partiel",
          description: `${data.results.errors.length} erreur(s) détectée(s)`,
          variant: "destructive"
        });
      }

      // Recharger la liste
      await loadFrozenConfigs();

    } catch (err: any) {
      console.error('Freeze error:', err);
      toast({
        title: "❌ Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  useState(() => {
    loadFrozenConfigs();
  });

  const getStatusBadge = (status: string) => {
    if (status === 'success') {
      return <Badge className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" /> Success</Badge>;
    }
    if (status === 'skipped') {
      return <Badge variant="secondary">Skipped (already exists)</Badge>;
    }
    if (status === 'error') {
      return <Badge variant="destructive"><AlertCircle className="h-3 w-3 mr-1" /> Error</Badge>;
    }
    return <Badge variant="outline">{status}</Badge>;
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center gap-4">
          <Lock className="h-10 w-10 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">Freeze Configurations</h1>
            <p className="text-muted-foreground">
              Verrouiller les versions actuelles pour le pilote shadow mode
            </p>
          </div>
        </div>

        {/* Action Card */}
        <Card>
          <CardHeader>
            <CardTitle>Figer les configurations actuelles</CardTitle>
            <CardDescription>
              Crée des snapshots immuables du dictionnaire, règles d'urgence et patterns de sanitization
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 border rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <Database className="h-5 w-5 text-blue-500" />
                  <h3 className="font-semibold">DICT_v1.0</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  460+ tests biologiques avec consignes préanalytiques
                </p>
              </div>

              <div className="p-4 border rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <AlertCircle className="h-5 w-5 text-red-500" />
                  <h3 className="font-semibold">RULES_v1.0</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  Règles d'urgence U1/U2/U3 depuis dictionnaire_urgences
                </p>
              </div>

              <div className="p-4 border rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <Shield className="h-5 w-5 text-green-500" />
                  <h3 className="font-semibold">SANITIZATION_v1.0</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  8 patterns PII (IBAN, NIR, Email, Phone, etc.)
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <Button
                onClick={() => handleFreeze(false)}
                disabled={loading}
                className="flex-1"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Freezing...
                  </>
                ) : (
                  <>
                    <Lock className="mr-2 h-4 w-4" />
                    Freeze Configs (skip si existe)
                  </>
                )}
              </Button>

              <Button
                onClick={() => handleFreeze(true)}
                disabled={loading}
                variant="destructive"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Forcing...
                  </>
                ) : (
                  <>
                    <Lock className="mr-2 h-4 w-4" />
                    Force Overwrite
                  </>
                )}
              </Button>
            </div>

            {result && (
              <Alert>
                <AlertTitle>Résultat du freeze</AlertTitle>
                <AlertDescription>
                  <div className="space-y-2 mt-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Dictionnaire (DICT_v1.0):</span>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(result.dict.status)}
                        {result.dict.total_tests && (
                          <span className="text-sm text-muted-foreground">
                            {result.dict.total_tests} tests
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="font-medium">Règles urgence (RULES_v1.0):</span>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(result.rules.status)}
                        {result.rules.total_rules && (
                          <span className="text-sm text-muted-foreground">
                            {result.rules.total_rules} rules
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="font-medium">Sanitization (SANITIZATION_v1.0):</span>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(result.sanitization.status)}
                        {result.sanitization.total_patterns && (
                          <span className="text-sm text-muted-foreground">
                            {result.sanitization.total_patterns} patterns
                          </span>
                        )}
                      </div>
                    </div>

                    {result.errors.length > 0 && (
                      <div className="mt-2 p-2 bg-destructive/10 rounded">
                        <p className="text-sm font-medium text-destructive">Erreurs:</p>
                        <ul className="text-sm text-destructive list-disc list-inside">
                          {result.errors.map((err, idx) => (
                            <li key={idx}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* Frozen Configs History */}
        <Card>
          <CardHeader>
            <CardTitle>Configurations figées (Historique)</CardTitle>
            <CardDescription>
              Versions actuellement stockées dans frozen_configs
            </CardDescription>
          </CardHeader>
          <CardContent>
            {frozenConfigs.length === 0 ? (
              <Alert>
                <AlertDescription>
                  Aucune configuration figée. Cliquez sur "Freeze Configs" pour créer les snapshots.
                </AlertDescription>
              </Alert>
            ) : (
              <div className="space-y-3">
                {frozenConfigs.map((config) => (
                  <div 
                    key={config.config_id} 
                    className="p-4 border rounded-lg flex items-center justify-between hover:bg-accent/50 transition-colors"
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-semibold">{config.config_name}</h3>
                        <Badge variant="outline">{config.config_version}</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        Figé le {new Date(config.frozen_at).toLocaleString('fr-FR')}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Hash: {config.config_hash}
                      </p>
                    </div>
                    <div className="text-right">
                      {config.metadata?.total_tests && (
                        <p className="text-sm font-medium">{config.metadata.total_tests} tests</p>
                      )}
                      {config.metadata?.total_rules && (
                        <p className="text-sm font-medium">{config.metadata.total_rules} rules</p>
                      )}
                      {config.metadata?.total_patterns && (
                        <p className="text-sm font-medium">{config.metadata.total_patterns} patterns</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Info */}
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>ℹ️ À propos du freeze</AlertTitle>
          <AlertDescription>
            <ul className="list-disc list-inside space-y-1 text-sm mt-2">
              <li>Les configs figées sont immuables et utilisées pour le pilote shadow mode</li>
              <li>Un hash SHA256 valide l'intégrité de chaque snapshot</li>
              <li>Le mode "Force Overwrite" supprime et recrée les configs existantes</li>
              <li>Les configs figées garantissent la reproductibilité des tests pilotes</li>
            </ul>
          </AlertDescription>
        </Alert>
      </div>
    </div>
  );
}
