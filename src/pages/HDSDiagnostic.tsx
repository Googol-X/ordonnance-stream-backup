import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from 'react-router-dom';
import { 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  RefreshCw, 
  Server, 
  Key, 
  Shield,
  Settings,
  ArrowLeft
} from 'lucide-react';

interface ConfigCheck {
  key: string;
  exists: boolean;
  length: number;
  critical: boolean;
  description: string;
  status: 'ok' | 'error' | 'warning';
}

interface DiagnosticResult {
  summary: {
    total: number;
    configured: number;
    missing: number;
    critical_issues: number;
    warnings: number;
    status: 'ok' | 'warning' | 'critical';
  };
  checks: ConfigCheck[];
  system_config: Record<string, string | undefined>;
}

export default function HDSDiagnostic() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DiagnosticResult | null>(null);
  const [frontendChecks, setFrontendChecks] = useState<any[]>([]);

  const checkFrontendConfig = () => {
    const checks = [
      {
        key: 'VITE_INTERNAL_API_KEY',
        value: import.meta.env.VITE_INTERNAL_API_KEY,
        critical: true,
        description: 'API key pour appeler les edge functions sécurisées',
      },
      {
        key: 'VITE_SUPABASE_URL',
        value: import.meta.env.VITE_SUPABASE_URL,
        critical: true,
        description: 'URL du projet Supabase',
      },
      {
        key: 'VITE_SUPABASE_PUBLISHABLE_KEY',
        value: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        critical: true,
        description: 'Clé publique Supabase (anon key)',
      },
    ];

    return checks.map(check => ({
      ...check,
      exists: !!check.value,
      length: check.value ? check.value.length : 0,
      status: check.value ? 'ok' : (check.critical ? 'error' : 'warning'),
    }));
  };

  const runDiagnostic = async () => {
    setLoading(true);
    try {
      // Vérifier config frontend
      const frontendResults = checkFrontendConfig();
      setFrontendChecks(frontendResults);

      // Vérifier config backend
      const { data, error } = await supabase.functions.invoke('check-hds-config');

      if (error) throw error;

      setResult(data);
    } catch (error: any) {
      console.error('Erreur diagnostic:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runDiagnostic();
  }, []);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'ok':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'error':
        return <XCircle className="h-5 w-5 text-destructive" />;
      case 'warning':
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ok':
        return <Badge className="bg-green-500">✓ Configuré</Badge>;
      case 'error':
        return <Badge variant="destructive">✗ Manquant (critique)</Badge>;
      case 'warning':
        return <Badge variant="outline" className="border-yellow-500 text-yellow-600">⚠ Manquant</Badge>;
      default:
        return null;
    }
  };

  const frontendCriticalIssues = frontendChecks.filter(c => c.status === 'error').length;
  const backendCriticalIssues = result?.summary.critical_issues || 0;
  const totalCriticalIssues = frontendCriticalIssues + backendCriticalIssues;

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate('/hds-certification')}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-3xl font-bold flex items-center gap-2">
                <Shield className="h-8 w-8 text-primary" />
                Diagnostic HDS
              </h1>
              <p className="text-muted-foreground">
                Vérification automatique de la configuration requise
              </p>
            </div>
          </div>
          <Button onClick={runDiagnostic} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Rafraîchir
          </Button>
        </div>

        {/* Summary Alert */}
        {result && (
          <Alert className={
            totalCriticalIssues > 0 
              ? 'border-destructive bg-destructive/10' 
              : result.summary.warnings > 0
              ? 'border-yellow-500 bg-yellow-50'
              : 'border-green-500 bg-green-50'
          }>
            <AlertDescription className="flex items-center gap-2">
              {totalCriticalIssues > 0 ? (
                <>
                  <XCircle className="h-5 w-5 text-destructive" />
                  <span className="font-semibold">
                    {totalCriticalIssues} problème(s) critique(s) détecté(s)
                  </span>
                </>
              ) : result.summary.warnings > 0 ? (
                <>
                  <AlertTriangle className="h-5 w-5 text-yellow-600" />
                  <span className="font-semibold">
                    Configuration partielle - {result.summary.warnings} avertissement(s)
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                  <span className="font-semibold">
                    ✓ Toutes les variables critiques sont configurées
                  </span>
                </>
              )}
            </AlertDescription>
          </Alert>
        )}

        {/* Frontend Configuration */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Key className="h-5 w-5" />
              Variables d'environnement Frontend
            </CardTitle>
            <CardDescription>
              Variables accessibles dans l'application React (VITE_*)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {frontendChecks.map((check) => (
                <div
                  key={check.key}
                  className="flex items-center justify-between p-4 border rounded-lg"
                >
                  <div className="flex items-center gap-3 flex-1">
                    {getStatusIcon(check.status)}
                    <div className="flex-1">
                      <div className="font-mono text-sm font-semibold">
                        {check.key}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {check.description}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {check.exists && (
                      <span className="text-xs text-muted-foreground">
                        {check.length} caractères
                      </span>
                    )}
                    {getStatusBadge(check.status)}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Backend Secrets */}
        {result && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Server className="h-5 w-5" />
                Secrets Backend (Edge Functions)
              </CardTitle>
              <CardDescription>
                Secrets Supabase accessibles uniquement côté serveur
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {result.checks.map((check) => (
                  <div
                    key={check.key}
                    className="flex items-center justify-between p-4 border rounded-lg"
                  >
                    <div className="flex items-center gap-3 flex-1">
                      {getStatusIcon(check.status)}
                      <div className="flex-1">
                        <div className="font-mono text-sm font-semibold">
                          {check.key}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {check.description}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {check.exists && (
                        <span className="text-xs text-muted-foreground">
                          {check.length} caractères
                        </span>
                      )}
                      {getStatusBadge(check.status)}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* System Configuration */}
        {result && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Configuration Système
              </CardTitle>
              <CardDescription>
                Paramètres de configuration système
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Object.entries(result.system_config).map(([key, value]) => (
                  <div key={key} className="p-4 border rounded-lg">
                    <div className="font-mono text-sm font-semibold mb-1">
                      {key}
                    </div>
                    <div className="text-sm">
                      {value || <span className="text-muted-foreground italic">non défini</span>}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Actions */}
        {totalCriticalIssues > 0 && (
          <Card className="border-destructive">
            <CardHeader>
              <CardTitle className="text-destructive">Actions requises</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert>
                <AlertDescription>
                  <strong>Pour corriger les problèmes critiques :</strong>
                  <ol className="list-decimal ml-5 mt-2 space-y-2">
                    <li>Ouvrir <strong>Settings → Environment Variables</strong> dans Lovable</li>
                    <li>Ajouter les variables manquantes (VITE_INTERNAL_API_KEY, etc.)</li>
                    <li>Pour les secrets backend, utiliser l'onglet <strong>Cloud → Secrets</strong></li>
                    <li>Sauvegarder et attendre le redéploiement automatique</li>
                    <li>Revenir sur cette page et cliquer sur "Rafraîchir"</li>
                  </ol>
                </AlertDescription>
              </Alert>
              
              <div className="flex gap-3">
                <Button 
                  onClick={() => navigate('/hds-certification')}
                  variant="outline"
                >
                  Retour à la certification
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
