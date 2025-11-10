import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Shield,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileCheck,
  Lock,
  Archive,
  GitBranch,
  Loader2,
  Download,
  Rocket,
} from "lucide-react";

export default function HDSCertification() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const checkAdminRole = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        toast.error("Vous devez être connecté pour accéder à cette page");
        setCheckingAuth(false);
        return;
      }

      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();

      if (!roleData || roleData.role !== 'admin') {
        toast.error("Accès refusé : rôle admin requis");
        setIsAdmin(false);
      } else {
        setIsAdmin(true);
      }
      
      setCheckingAuth(false);
    };

    checkAdminRole();
  }, []);

  if (checkingAuth) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Accès refusé : vous devez être administrateur pour accéder à la certification HDS.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const generateReport = async (autoValidate: boolean = false) => {
    setLoading(true);
    try {
      const response = await supabase.functions.invoke('generate-hds-go-live-report', {
        body: { archive: true, auto_validate: autoValidate },
        // JWT token is automatically sent by Supabase client
      });

      if (response.error) throw response.error;

      setReport(response.data.report);
      
      if (response.data.report.certification.status === 'CERTIFIED') {
        toast.success(`🎉 Certification HDS validée ! Score: ${response.data.report.compliance_score.overall}/100`);
      } else {
        toast.warning(`Score: ${response.data.report.compliance_score.overall}/100 - Seuil requis: 90`);
      }
    } catch (error: any) {
      console.error('Error generating report:', error);
      toast.error(`Erreur: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const downloadReport = () => {
    if (!report) return;
    
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `HDS_GO_LIVE_REPORT_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success('Rapport téléchargé');
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'CERTIFIED':
      case 'COMPLIANT':
      case 'PASS':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'WARN':
      case 'PENDING':
        return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
      default:
        return <XCircle className="h-5 w-5 text-red-500" />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'CERTIFIED':
      case 'COMPLIANT':
      case 'PASS':
        return <Badge className="bg-green-500">✓ {status}</Badge>;
      case 'WARN':
      case 'PENDING':
        return <Badge variant="outline" className="border-yellow-500 text-yellow-500">⚠ {status}</Badge>;
      default:
        return <Badge variant="destructive">✗ {status}</Badge>;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Shield className="h-8 w-8 text-primary" />
            Certification HDS Production
          </h1>
          <p className="text-muted-foreground mt-1">
            Validation finale et mise en production certifiée HDS
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => navigate('/hds-auto-correction')}
            variant="default"
            className="bg-gradient-to-r from-primary to-primary/80"
          >
            <Rocket className="h-4 w-4 mr-2" />
            Auto-Correction
          </Button>
          <Button
            onClick={() => generateReport(false)}
            disabled={loading}
            variant="outline"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Génération...
              </>
            ) : (
              <>
                <FileCheck className="h-4 w-4 mr-2" />
                Pré-validation
              </>
            )}
          </Button>
          <Button
            onClick={() => generateReport(true)}
            disabled={loading || (report && report.compliance_score.overall < 90)}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Certification...
              </>
            ) : (
              <>
                <Lock className="h-4 w-4 mr-2" />
                Certifier Production
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Instructions */}
      <Alert>
        <Rocket className="h-4 w-4" />
        <AlertDescription>
          <strong>🚀 Nouveau : Auto-Correction Automatique</strong>
          <p className="mt-2 mb-3">
            Utilisez l'<strong>Auto-Correction</strong> pour valider automatiquement tous les pré-requis HDS 
            et basculer en production en un seul clic (tests E2E, vérifications de sécurité, génération de rapport).
          </p>
          <Separator className="my-3" />
          <strong>Ou suivez les étapes manuelles:</strong>
          <ol className="list-decimal ml-6 mt-2 space-y-1">
            <li>Lancer une <strong>pré-validation</strong> pour vérifier le score</li>
            <li>Corriger les éventuels blockers si score &lt; 90</li>
            <li>Lancer la <strong>certification production</strong> pour activer HDS_COMPLIANT_PRODUCTION</li>
            <li>Le rapport sera automatiquement archivé dans le bucket hds-archive/</li>
          </ol>
        </AlertDescription>
      </Alert>

      {/* Report Display */}
      {report && (
        <>
          {/* Overall Score */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  {getStatusIcon(report.certification.status)}
                  Score de Conformité HDS
                </span>
                {getStatusBadge(report.certification.status)}
              </CardTitle>
              <CardDescription>
                Seuil requis: {report.compliance_score.threshold}/100
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-center">
                <div className="text-center">
                  <div className={`text-6xl font-bold ${
                    report.compliance_score.overall >= 90 ? 'text-green-500' : 'text-red-500'
                  }`}>
                    {report.compliance_score.overall}
                  </div>
                  <div className="text-muted-foreground">/ 100</div>
                </div>
              </div>

              <Separator className="my-4" />

              {/* Breakdown */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {Object.entries(report.compliance_score.breakdown).map(([key, data]: [string, any]) => (
                  <div key={key} className="text-center">
                    <div className="flex items-center justify-center mb-2">
                      {getStatusIcon(data.status)}
                    </div>
                    <div className="font-semibold capitalize">{key}</div>
                    <div className="text-2xl font-bold">{data.score}</div>
                    <div className="text-xs text-muted-foreground">Poids: {data.weight}%</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Security Checks */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Vérifications de Sécurité
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(report.security_checks).map(([key, data]: [string, any]) => (
                <div key={key} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                  <div className="flex items-center gap-3">
                    {getStatusIcon(data.status)}
                    <span className="font-medium capitalize">{key.replace(/_/g, ' ')}</span>
                  </div>
                  {getStatusBadge(data.status)}
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Blockers & Warnings */}
          {(report.blockers.length > 0 || report.warnings.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-yellow-500" />
                  Attention Requise
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {report.blockers.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-red-500 mb-2">🚫 Blockers (Certification impossible)</h4>
                    <ul className="list-disc ml-6 space-y-1">
                      {report.blockers.map((blocker: string, i: number) => (
                        <li key={i} className="text-sm">{blocker}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {report.warnings.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-yellow-500 mb-2">⚠️ Warnings (Non bloquants)</h4>
                    <ul className="list-disc ml-6 space-y-1">
                      {report.warnings.map((warning: string, i: number) => (
                        <li key={i} className="text-sm">{warning}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Actions */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Archive className="h-5 w-5" />
                Actions Post-Certification
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                onClick={downloadReport}
                variant="outline"
                className="w-full"
              >
                <Download className="h-4 w-4 mr-2" />
                Télécharger le rapport JSON
              </Button>

              {report.archived_reports.length > 0 && (
                <Alert>
                  <Archive className="h-4 w-4" />
                  <AlertDescription>
                    <strong>Rapport archivé:</strong>
                    <ul className="mt-2">
                      {report.archived_reports.map((path: string, i: number) => (
                        <li key={i} className="text-sm font-mono">{path}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              {report.certification.status === 'CERTIFIED' && (
                <Alert className="border-green-500">
                  <GitBranch className="h-4 w-4" />
                  <AlertDescription>
                    <strong>Prochaines étapes CI/CD:</strong>
                    <ol className="list-decimal ml-6 mt-2 space-y-1 text-sm">
                      <li>Tag git: <code className="bg-muted px-1">v-HDS_PRODUCTION-{new Date().toISOString().split('T')[0]}</code></li>
                      <li>Commit: <code className="bg-muted px-1">chore(hds): certification HDS validée et passage en production</code></li>
                      <li>Variable: <code className="bg-muted px-1">HDS_COMPLIANT_PRODUCTION=true</code></li>
                    </ol>
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Metadata */}
          <Card>
            <CardHeader>
              <CardTitle>Métadonnées</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="font-semibold">Date de génération</dt>
                  <dd className="text-muted-foreground">
                    {new Date(report.certification.generated_at).toLocaleString('fr-FR')}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Prochain audit</dt>
                  <dd className="text-muted-foreground">
                    {new Date(report.certification.next_audit_date).toLocaleDateString('fr-FR')}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">Environnement</dt>
                  <dd className="text-muted-foreground">{report.metadata.environment}</dd>
                </div>
                <div>
                  <dt className="font-semibold">Version</dt>
                  <dd className="text-muted-foreground">{report.certification.version}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
