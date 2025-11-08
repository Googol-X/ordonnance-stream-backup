import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { CheckCircle2, XCircle, AlertTriangle, Loader2, ExternalLink, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

interface DiagnosticResult {
  status: 'SUCCESS' | 'WARNING' | 'ERROR';
  checks: {
    credentials_valid: boolean;
    project_id_match: boolean;
    billing_enabled: boolean;
    api_accessible: boolean;
  };
  details: {
    gcp_project_id?: string;
    gcp_project_number?: string;
    service_account?: string;
    error_message?: string;
    billing_error?: string;
  };
  recommendations: string[];
}

export default function GCPDiagnostic() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DiagnosticResult | null>(null);

  const runDiagnostic = async () => {
    setLoading(true);
    setResult(null);
    
    try {
      const { data, error } = await supabase.functions.invoke('gcp-diagnostic-check');
      
      if (error) throw error;
      
      setResult(data as DiagnosticResult);
      
      if (data.status === 'SUCCESS') {
        toast.success('Diagnostic réussi !');
      } else if (data.status === 'WARNING') {
        toast.warning('Diagnostic complété avec des avertissements');
      } else {
        toast.error('Diagnostic échoué');
      }
    } catch (err: any) {
      toast.error('Erreur lors du diagnostic');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: 'SUCCESS' | 'WARNING' | 'ERROR') => {
    switch (status) {
      case 'SUCCESS':
        return <CheckCircle2 className="h-6 w-6 text-green-600" />;
      case 'WARNING':
        return <AlertTriangle className="h-6 w-6 text-yellow-600" />;
      case 'ERROR':
        return <XCircle className="h-6 w-6 text-red-600" />;
    }
  };

  const getStatusColor = (status: 'SUCCESS' | 'WARNING' | 'ERROR') => {
    switch (status) {
      case 'SUCCESS':
        return 'default';
      case 'WARNING':
        return 'secondary';
      case 'ERROR':
        return 'destructive';
    }
  };

  const CheckItem = ({ label, passed }: { label: string; passed: boolean }) => (
    <div className="flex items-center gap-2">
      {passed ? (
        <CheckCircle2 className="h-5 w-5 text-green-600" />
      ) : (
        <XCircle className="h-5 w-5 text-red-600" />
      )}
      <span className={passed ? 'text-foreground' : 'text-muted-foreground'}>
        {label}
      </span>
    </div>
  );

  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold mb-2">Diagnostic Google Cloud Platform</h1>
          <p className="text-muted-foreground">
            Vérifiez la configuration de vos credentials GCP, project ID et billing status
          </p>
        </div>

        {/* Action Button */}
        <div className="flex gap-4">
          <Button
            onClick={runDiagnostic}
            disabled={loading}
            size="lg"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Diagnostic en cours...
              </>
            ) : (
              <>
                <RefreshCw className="mr-2 h-4 w-4" />
                Lancer le diagnostic
              </>
            )}
          </Button>
        </div>

        {/* Results */}
        {result && (
          <div className="space-y-6">
            {/* Status Card */}
            <Card className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  {getStatusIcon(result.status)}
                  <h2 className="text-xl font-semibold">Statut du diagnostic</h2>
                </div>
                <Badge variant={getStatusColor(result.status)}>
                  {result.status}
                </Badge>
              </div>

              <Separator className="my-4" />

              {/* Checks */}
              <div className="space-y-3">
                <h3 className="font-medium mb-3">Vérifications</h3>
                <CheckItem 
                  label="Credentials GCP valides" 
                  passed={result.checks.credentials_valid} 
                />
                <CheckItem 
                  label="Project ID correspond" 
                  passed={result.checks.project_id_match} 
                />
                <CheckItem 
                  label="API Google Vision accessible" 
                  passed={result.checks.api_accessible} 
                />
                <CheckItem 
                  label="Facturation activée" 
                  passed={result.checks.billing_enabled} 
                />
              </div>

              {/* Details */}
              {result.details && Object.keys(result.details).length > 0 && (
                <>
                  <Separator className="my-4" />
                  <div className="space-y-2">
                    <h3 className="font-medium mb-3">Détails de configuration</h3>
                    {result.details.service_account && (
                      <div className="text-sm">
                        <span className="font-medium">Service Account: </span>
                        <span className="font-mono text-muted-foreground">
                          {result.details.service_account}
                        </span>
                      </div>
                    )}
                    {result.details.gcp_project_id && (
                      <div className="text-sm">
                        <span className="font-medium">GCP Project ID: </span>
                        <span className="font-mono text-muted-foreground">
                          {result.details.gcp_project_id}
                        </span>
                      </div>
                    )}
                    {result.details.gcp_project_number && (
                      <div className="text-sm">
                        <span className="font-medium">GCP Project Number: </span>
                        <span className="font-mono text-muted-foreground">
                          {result.details.gcp_project_number}
                        </span>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Error Message */}
              {result.details.error_message && (
                <>
                  <Separator className="my-4" />
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Erreur détectée</AlertTitle>
                    <AlertDescription className="mt-2 text-sm font-mono">
                      {result.details.error_message}
                    </AlertDescription>
                  </Alert>
                </>
              )}

              {/* Billing Error Details */}
              {result.details.billing_error && (
                <>
                  <Separator className="my-4" />
                  <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Détails de l'erreur billing</AlertTitle>
                    <AlertDescription className="mt-2 text-xs font-mono whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {result.details.billing_error}
                    </AlertDescription>
                  </Alert>
                </>
              )}
            </Card>

            {/* Recommendations */}
            {result.recommendations.length > 0 && (
              <Card className="p-6">
                <h3 className="font-semibold mb-4 flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5" />
                  Recommandations
                </h3>
                <ul className="space-y-2">
                  {result.recommendations.map((rec, index) => (
                    <li key={index} className="flex items-start gap-2">
                      <span className="text-muted-foreground mt-1">•</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {/* Instructions for Billing Activation */}
            {!result.checks.billing_enabled && result.details.gcp_project_number && (
              <Card className="p-6 bg-muted/50">
                <h3 className="font-semibold mb-4 flex items-center gap-2">
                  <ExternalLink className="h-5 w-5" />
                  Instructions pour activer la facturation
                </h3>
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Pour activer la facturation sur votre projet GCP et débloquer l'API Google Vision :
                  </p>
                  
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <Badge variant="outline" className="mt-1">1</Badge>
                      <div>
                        <p className="font-medium">Accédez à la console de facturation Google Cloud</p>
                        <a
                          href={`https://console.developers.google.com/billing/enable?project=${result.details.gcp_project_number}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-primary hover:underline flex items-center gap-1 mt-1"
                        >
                          Ouvrir la page de facturation
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Badge variant="outline" className="mt-1">2</Badge>
                      <div>
                        <p className="font-medium">Associez un compte de facturation</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          Si vous n'avez pas encore de compte de facturation, créez-en un. Google offre 300$ de crédits gratuits pour commencer.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Badge variant="outline" className="mt-1">3</Badge>
                      <div>
                        <p className="font-medium">Activez l'API Cloud Vision</p>
                        <a
                          href="https://console.cloud.google.com/apis/library/vision.googleapis.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm text-primary hover:underline flex items-center gap-1 mt-1"
                        >
                          Activer l'API Vision
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <Badge variant="outline" className="mt-1">4</Badge>
                      <div>
                        <p className="font-medium">Attendez quelques minutes</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          La propagation des changements peut prendre 5 à 10 minutes. Relancez ensuite ce diagnostic.
                        </p>
                      </div>
                    </div>
                  </div>

                  <Alert>
                    <AlertTitle>💡 Astuce</AlertTitle>
                    <AlertDescription>
                      Une fois la facturation activée, pensez à mettre à jour le secret MOCK_OCR en mettant{' '}
                      <code className="px-1 py-0.5 bg-background rounded">
                        {`{"enabled": false}`}
                      </code>{' '}
                      pour utiliser l'OCR réel en production.
                    </AlertDescription>
                  </Alert>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* Info Card */}
        {!result && (
          <Card className="p-6 bg-muted/50">
            <h3 className="font-semibold mb-3">À propos de ce diagnostic</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Cet outil vérifie automatiquement :
            </p>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>La validité de vos credentials GCP (Service Account JSON)</span>
              </li>
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>La cohérence entre les Project IDs configurés</span>
              </li>
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>L'accessibilité de l'API Google Cloud Vision</span>
              </li>
              <li className="flex items-start gap-2">
                <span>•</span>
                <span>Le statut de facturation de votre projet GCP</span>
              </li>
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
