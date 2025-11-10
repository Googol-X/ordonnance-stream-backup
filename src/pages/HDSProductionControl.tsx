import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { 
  Shield, 
  Lock, 
  AlertTriangle, 
  CheckCircle2, 
  Rocket,
  ArrowLeft,
  Download,
  GitBranch,
  Activity,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface ConfigFlag {
  config_key: string;
  config_value: string;
  updated_at_utc: string;
}

interface HDSReport {
  success: boolean;
  score: number;
  status: string;
  archived_reports?: string[];
}

const HDSProductionControl = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [flags, setFlags] = useState<ConfigFlag[]>([]);
  const [report, setReport] = useState<HDSReport | null>(null);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [activationSuccess, setActivationSuccess] = useState(false);

  const loadCurrentFlags = async () => {
    const { data } = await supabase
      .from('system_config')
      .select('*')
      .in('config_key', ['ENVIRONMENT', 'HDS_LOCKED', 'AUDIT_MODE', 'HDS_COMPLIANT_PRODUCTION'])
      .order('config_key');
    
    if (data) setFlags(data);
  };

  const checkHDSScore = async () => {
    setLoading(true);
    try {
      // Use protected proxy function - no API key needed, JWT authentication only
      const response = await supabase.functions.invoke('admin-hds-report', {
        body: { archive: false, auto_validate: false },
      });

      if (response.error) throw response.error;
      
      setReport(response.data);
      
      if (response.data.score >= 90) {
        toast({
          title: "Score HDS validé",
          description: `${response.data.score}/100 - Prêt pour l'activation`,
        });
        setShowConfirmDialog(true);
      } else {
        toast({
          title: "Score insuffisant",
          description: `${response.data.score}/100 - Seuil requis: 90`,
          variant: "destructive",
        });
      }
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const activateProduction = async () => {
    setLoading(true);
    try {
      // 1. Update all flags in system_config
      const updates = [
        { config_key: 'ENVIRONMENT', config_value: 'PRODUCTION' },
        { config_key: 'HDS_LOCKED', config_value: 'true' },
        { config_key: 'AUDIT_MODE', config_value: 'production' },
        { config_key: 'HDS_COMPLIANT_PRODUCTION', config_value: 'true' },
      ];

      for (const update of updates) {
        const { error } = await supabase
          .from('system_config')
          .update({ config_value: update.config_value, updated_at_utc: new Date().toISOString() })
          .eq('config_key', update.config_key);
        
        if (error) throw error;
      }

      // 2. Generate and archive final report (using protected proxy)
      const response = await supabase.functions.invoke('admin-hds-report', {
        body: { archive: true, auto_validate: true },
      });

      if (response.error) throw response.error;

      setReport(response.data);
      setActivationSuccess(true);
      await loadCurrentFlags();

      toast({
        title: "🎉 Production HDS activée",
        description: "Configuration mise à jour avec succès",
      });
    } catch (error: any) {
      toast({
        title: "Erreur d'activation",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setShowConfirmDialog(false);
    }
  };

  const getFlagBadge = (key: string, value: string) => {
    const isProduction = value === 'PRODUCTION' || value === 'true' || value === 'production';
    return (
      <Badge variant={isProduction ? "default" : "secondary"}>
        {value}
      </Badge>
    );
  };

  const currentEnv = flags.find(f => f.config_key === 'ENVIRONMENT')?.config_value || 'PREPROD';
  const isLocked = flags.find(f => f.config_key === 'HDS_LOCKED')?.config_value === 'true';
  const isCompliant = flags.find(f => f.config_key === 'HDS_COMPLIANT_PRODUCTION')?.config_value === 'true';

  return (
    <div className="container mx-auto p-6 max-w-6xl">
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Shield className="h-8 w-8" />
            Contrôle Production HDS
          </h1>
          <p className="text-muted-foreground">Activation et gestion de l'environnement de production certifié HDS</p>
        </div>
      </div>

      {/* Current Status */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            Statut Actuel
          </CardTitle>
          <CardDescription>Configuration HDS en vigueur</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-2 mb-4">
            <Button onClick={loadCurrentFlags} variant="outline">
              Actualiser
            </Button>
            <Link to="/hds-postlive-monitoring">
              <Button variant="outline" className="flex items-center gap-2">
                <Activity className="h-4 w-4" />
                Surveillance Continue
              </Button>
            </Link>
            <Link to="/hds-recovery-monitor">
              <Button variant="outline" className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                Mode Recovery
              </Button>
            </Link>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {flags.map((flag) => (
              <div key={flag.config_key} className="flex justify-between items-center p-3 border rounded-lg">
                <span className="font-medium">{flag.config_key}</span>
                {getFlagBadge(flag.config_key, flag.config_value)}
              </div>
            ))}
          </div>

          {report && (
            <div className="mt-4 p-4 bg-muted rounded-lg">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Score HDS</span>
                <Badge variant={report.score >= 90 ? "default" : "destructive"}>
                  {report.score}/100
                </Badge>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Actions */}
      {currentEnv !== 'PRODUCTION' && !isLocked && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Rocket className="h-5 w-5" />
              Activation Production
            </CardTitle>
            <CardDescription>Vérifier la conformité et activer l'environnement de production</CardDescription>
          </CardHeader>
          <CardContent>
            <Alert className="mb-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                L'activation production est irréversible. Assurez-vous que tous les tests sont validés.
              </AlertDescription>
            </Alert>

            <div className="space-y-2">
              <Button 
                onClick={checkHDSScore} 
                disabled={loading}
                className="w-full"
              >
                {loading ? "Vérification..." : "1. Vérifier Score HDS"}
              </Button>

              {report && report.score >= 90 && (
                <Button 
                  onClick={() => setShowConfirmDialog(true)}
                  disabled={loading}
                  className="w-full"
                  variant="default"
                >
                  <Lock className="h-4 w-4 mr-2" />
                  2. Activer Production HDS
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Success Message */}
      {activationSuccess && report && (
        <Card className="border-green-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-green-600">
              <CheckCircle2 className="h-5 w-5" />
              Production Activée
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <GitBranch className="h-4 w-4" />
              <AlertDescription>
                <strong>Prochaines étapes CI/CD:</strong>
                <pre className="mt-2 p-2 bg-muted rounded text-xs">
                  git tag -a "v-HDS_PRODUCTION-{new Date().toISOString().split('T')[0].replace(/-/g, '')}" -m "chore(hds): production certifiée"
                  {'\n'}git push origin --tags
                </pre>
              </AlertDescription>
            </Alert>

            {report.archived_reports && report.archived_reports.length > 0 && (
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4" />
                <span className="text-sm">Rapport archivé: {report.archived_reports[0]}</span>
              </div>
            )}

            <Button onClick={() => navigate('/hds-monitoring')} className="w-full">
              Voir le Monitoring HDS
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Locked State */}
      {isLocked && isCompliant && (
        <Card className="border-blue-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-blue-600" />
              Production Verrouillée
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert>
              <AlertDescription>
                L'environnement est en mode production HDS certifié. Les flags sont en lecture seule.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      )}

      {/* Confirmation Dialog */}
      <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer l'activation Production</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action va:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Passer ENVIRONMENT en PRODUCTION</li>
                <li>Activer HDS_LOCKED (verrouillage)</li>
                <li>Passer AUDIT_MODE en production</li>
                <li>Activer HDS_COMPLIANT_PRODUCTION</li>
                <li>Générer et archiver le rapport final</li>
              </ul>
              <p className="mt-3 font-semibold">Cette opération est irréversible.</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={activateProduction} disabled={loading}>
              {loading ? "Activation..." : "Confirmer et Activer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default HDSProductionControl;
