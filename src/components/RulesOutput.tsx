import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, Clock, Shield, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

interface RulesOutputProps {
  docId: string;
}

interface UrgenceData {
  niveau: string;
  deadline_hours: number | null;
  reason: string;
  scores?: {
    U0: number;
    U1: number;
    U2: number;
    U3: number;
  };
}

const RulesOutput = ({ docId }: RulesOutputProps) => {
  const [urgence, setUrgence] = useState<UrgenceData | null>(null);
  const [consignes, setConsignes] = useState<string[]>([]);
  const [messagePatient, setMessagePatient] = useState<string>("");
  const [flags, setFlags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchRules = async () => {
      setLoading(true);
      
      const { data, error } = await supabase
        .from("rules_outputs")
        .select("urgence_json, consignes_json, message_patient, flags_json")
        .eq("doc_id", docId)
        .single();

      if (error) {
        console.error("Erreur de chargement des règles:", error);
      } else if (data) {
        setUrgence(data.urgence_json as unknown as UrgenceData);
        setConsignes(data.consignes_json as unknown as string[]);
        setMessagePatient(data.message_patient);
        setFlags(data.flags_json as unknown as string[]);
      }

      setLoading(false);
    };

    fetchRules();
  }, [docId]);

  const getUrgenceColor = (niveau: string) => {
    switch (niveau) {
      case "U1": return "bg-red-500";
      case "U2": return "bg-orange-500";
      case "U3": return "bg-yellow-500";
      default: return "bg-green-500";
    }
  };

  const getUrgenceIcon = (niveau: string) => {
    switch (niveau) {
      case "U1": return "⚠️";
      case "U2": return "🔴";
      case "U3": return "🟡";
      default: return "✅";
    }
  };

  if (loading) {
    return (
      <Card className="w-full max-w-4xl mx-auto">
        <CardHeader>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 mt-2" />
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!urgence) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Erreur</AlertTitle>
        <AlertDescription>
          Impossible de charger les règles pour ce document.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-6 w-6 text-primary" />
          Analyse des Règles Pré-Analytiques
        </CardTitle>
        <CardDescription>
          Consignes et niveau d'urgence déterminés automatiquement
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Niveau d'urgence */}
        <div className={`p-6 rounded-lg border-2 ${getUrgenceColor(urgence.niveau)} border-opacity-20 bg-opacity-10`}>
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className={`text-4xl ${getUrgenceColor(urgence.niveau)} p-3 rounded-lg`}>
                {getUrgenceIcon(urgence.niveau)}
              </div>
              <div>
                <h3 className="text-2xl font-bold">Niveau {urgence.niveau}</h3>
                <p className="text-sm text-muted-foreground mt-1">{urgence.reason}</p>
              </div>
            </div>

            {urgence.deadline_hours && (
              <Badge variant="outline" className="flex items-center gap-1">
                <Clock className="h-4 w-4" />
                {urgence.deadline_hours}h
              </Badge>
            )}
          </div>

          {urgence.scores && (
            <div className="grid grid-cols-4 gap-2 mt-4">
              {Object.entries(urgence.scores).map(([level, score]) => (
                <div key={level} className="text-center p-2 bg-background rounded">
                  <div className="text-xs text-muted-foreground">{level}</div>
                  <div className="text-lg font-bold">{score}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Flags */}
        {flags.length > 0 && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Alertes</AlertTitle>
            <AlertDescription>
              <div className="flex flex-wrap gap-2 mt-2">
                {flags.map((flag, i) => (
                  <Badge key={i} variant="secondary">
                    {flag.replace("_", " ")}
                  </Badge>
                ))}
              </div>
            </AlertDescription>
          </Alert>
        )}

        {/* Consignes pré-analytiques */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-500" />
              Consignes Pré-Analytiques
            </CardTitle>
          </CardHeader>
          <CardContent>
            {consignes.length > 0 ? (
              <ul className="space-y-2">
                {consignes.map((consigne, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-primary font-semibold">{i + 1}.</span>
                    <span>{consigne}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Aucune consigne particulière</p>
            )}
          </CardContent>
        </Card>

        {/* Message patient */}
        <Card className="bg-secondary">
          <CardHeader>
            <CardTitle className="text-lg">Message Patient</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
              {messagePatient}
            </pre>
          </CardContent>
        </Card>
      </CardContent>
    </Card>
  );
};

export default RulesOutput;
