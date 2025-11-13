import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { AlertTriangle, CheckCircle2, XCircle, RefreshCw, Shield, Database, Bell, Cog, Eye } from "lucide-react";
import { toast } from "sonner";

interface SecretCheck {
  key: string;
  configured: boolean;
  length?: number;
  category: "OCR" | "Notification" | "Security" | "System" | "Database";
  usage: string;
  critical: boolean;
  recommendation?: string;
}

interface ConfigReport {
  timestamp: string;
  environment: string;
  summary: {
    total_secrets: number;
    configured: number;
    missing: number;
    critical_missing: number;
  };
  secrets: SecretCheck[];
  coherence_checks: {
    status: "OK" | "WARNING" | "ERROR";
    message: string;
    details?: string;
  }[];
  security_recommendations: string[];
}

const categoryIcons = {
  OCR: Eye,
  Notification: Bell,
  Security: Shield,
  System: Cog,
  Database: Database,
};

const categoryColors = {
  OCR: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  Notification: "bg-purple-500/10 text-purple-700 dark:text-purple-400",
  Security: "bg-red-500/10 text-red-700 dark:text-red-400",
  System: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
  Database: "bg-green-500/10 text-green-700 dark:text-green-400",
};

export default function ConfigReport() {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data: report, isLoading, error, refetch } = useQuery({
    queryKey: ["config-report"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<ConfigReport>("generate-config-report");
      if (error) throw error;
      return data;
    },
  });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refetch();
      toast.success("Rapport actualisé");
    } catch (err) {
      toast.error("Erreur lors de l'actualisation");
    } finally {
      setIsRefreshing(false);
    }
  };

  if (isLoading) {
    return (
      <div className="container mx-auto p-6">
        <div className="flex items-center justify-center h-64">
          <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <XCircle className="h-4 w-4" />
          <AlertTitle>Erreur</AlertTitle>
          <AlertDescription>
            Impossible de charger le rapport de configuration: {error?.message}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const groupedSecrets = report.secrets.reduce((acc, secret) => {
    if (!acc[secret.category]) acc[secret.category] = [];
    acc[secret.category].push(secret);
    return acc;
  }, {} as Record<string, SecretCheck[]>);

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Rapport de Configuration</h1>
          <p className="text-muted-foreground">
            Analyse complète des secrets et configuration système
          </p>
        </div>
        <Button onClick={handleRefresh} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          Actualiser
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Secrets</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{report.summary.total_secrets}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Configurés</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{report.summary.configured}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Manquants</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{report.summary.missing}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Critiques Manquants</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{report.summary.critical_missing}</div>
          </CardContent>
        </Card>
      </div>

      {/* Environment Info */}
      <Card>
        <CardHeader>
          <CardTitle>Environnement</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Environnement:</span>
            <Badge variant={report.environment === "PRODUCTION" ? "destructive" : "secondary"}>
              {report.environment}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Généré le:</span>
            <span className="font-mono text-sm">{new Date(report.timestamp).toLocaleString()}</span>
          </div>
        </CardContent>
      </Card>

      {/* Coherence Checks */}
      {report.coherence_checks.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Vérifications de Cohérence</CardTitle>
            <CardDescription>Analyse des incohérences de configuration</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {report.coherence_checks.map((check, idx) => (
              <Alert
                key={idx}
                variant={check.status === "ERROR" ? "destructive" : "default"}
                className={check.status === "WARNING" ? "border-orange-500" : ""}
              >
                {check.status === "ERROR" ? (
                  <XCircle className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
                <AlertTitle className="flex items-center gap-2">
                  <Badge variant={check.status === "ERROR" ? "destructive" : "secondary"}>
                    {check.status}
                  </Badge>
                  {check.message}
                </AlertTitle>
                {check.details && (
                  <AlertDescription className="mt-2">{check.details}</AlertDescription>
                )}
              </Alert>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Security Recommendations */}
      {report.security_recommendations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Recommandations de Sécurité
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {report.security_recommendations.map((rec, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 mt-0.5 text-orange-600 flex-shrink-0" />
                  <span className="text-sm">{rec}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Secrets by Category */}
      <div className="space-y-4">
        {Object.entries(groupedSecrets).map(([category, secrets]) => {
          const Icon = categoryIcons[category as keyof typeof categoryIcons];
          return (
            <Card key={category}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Icon className="h-5 w-5" />
                  {category}
                  <Badge variant="outline" className="ml-auto">
                    {secrets.filter(s => s.configured).length} / {secrets.length}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {secrets.map((secret, idx) => (
                    <div key={secret.key}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1 flex-1">
                          <div className="flex items-center gap-2">
                            <code className="text-sm font-mono bg-muted px-2 py-0.5 rounded">
                              {secret.key}
                            </code>
                            {secret.critical && (
                              <Badge variant="destructive" className="text-xs">
                                Critique
                              </Badge>
                            )}
                            {secret.configured ? (
                              <CheckCircle2 className="h-4 w-4 text-green-600" />
                            ) : (
                              <XCircle className="h-4 w-4 text-red-600" />
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">{secret.usage}</p>
                          {secret.recommendation && (
                            <p className="text-xs text-orange-600 dark:text-orange-400">
                              💡 {secret.recommendation}
                            </p>
                          )}
                          {secret.configured && secret.length && (
                            <p className="text-xs text-muted-foreground">
                              Longueur: {secret.length} caractères
                            </p>
                          )}
                        </div>
                        <Badge
                          variant={secret.configured ? "default" : "secondary"}
                          className={secret.configured ? "bg-green-600" : ""}
                        >
                          {secret.configured ? "Configuré" : "Manquant"}
                        </Badge>
                      </div>
                      {idx < secrets.length - 1 && <Separator className="mt-3" />}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
