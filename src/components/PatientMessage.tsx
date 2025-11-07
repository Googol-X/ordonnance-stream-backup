import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Copy, Download, FileText, CheckCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface PatientMessageProps {
  docId: string;
}

interface DossierPatient {
  doc_id: string;
  urgence: {
    niveau: string;
    deadline_hours: number | null;
    reason: string;
  };
  consignes_preanalytiques: string[];
  message_text: string;
  message_markdown: string;
  flags: string[];
  statut: string;
  stats: {
    confidence_global: number;
    nb_tests_extraits: number;
  };
  generated_at_utc: string;
}

const PatientMessage = ({ docId }: PatientMessageProps) => {
  const [dossier, setDossier] = useState<DossierPatient | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    const fetchDossier = async () => {
      setLoading(true);
      
      const { data, error } = await supabase
        .from("dossiers_patient")
        .select("dossier_json")
        .eq("doc_id", docId)
        .single();

      if (error) {
        console.error("Erreur de chargement du dossier:", error);
      } else if (data) {
        setDossier(data.dossier_json as unknown as DossierPatient);
      }

      setLoading(false);
    };

    fetchDossier();
  }, [docId]);

  const copyToClipboard = (text: string, format: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: "Copié !",
      description: `Message ${format} copié dans le presse-papiers.`,
    });
  };

  const downloadAsFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    
    toast({
      title: "Téléchargement",
      description: `Fichier ${filename} téléchargé.`,
    });
  };

  const testApiEndpoint = async () => {
    try {
      const { data, error } = await supabase.functions.invoke(`get-dossier/${docId}`);
      
      if (error) throw error;
      
      toast({
        title: "API testée avec succès",
        description: "Le dossier a été récupéré via l'API REST.",
      });
      
      console.log("Réponse API:", data);
    } catch (error) {
      toast({
        title: "Erreur API",
        description: error instanceof Error ? error.message : "Erreur inconnue",
        variant: "destructive",
      });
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
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!dossier) {
    return (
      <Card className="w-full max-w-4xl mx-auto">
        <CardHeader>
          <CardTitle>Aucun message disponible</CardTitle>
          <CardDescription>Le message patient n'a pas encore été généré.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const getStatutColor = (statut: string) => {
    return statut === "VALIDE" ? "bg-green-500" : "bg-yellow-500";
  };

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-6 w-6 text-primary" />
              Message Patient Final
            </CardTitle>
            <CardDescription className="mt-2">
              Document {docId} • Généré le {new Date(dossier.generated_at_utc).toLocaleString("fr-FR")}
            </CardDescription>
          </div>
          
          <div className="flex flex-col gap-2 items-end">
            <Badge className={getStatutColor(dossier.statut)}>
              {dossier.statut}
            </Badge>
            <div className="text-sm text-muted-foreground">
              {dossier.stats.nb_tests_extraits} tests • {(dossier.stats.confidence_global * 100).toFixed(0)}% confiance
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <Tabs defaultValue="text" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="text">Format Text</TabsTrigger>
            <TabsTrigger value="markdown">Format Markdown</TabsTrigger>
            <TabsTrigger value="json">Format JSON</TabsTrigger>
          </TabsList>

          <TabsContent value="text" className="space-y-4">
            <Card>
              <CardContent className="pt-6">
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                  {dossier.message_text}
                </pre>
              </CardContent>
            </Card>
            
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(dossier.message_text, "texte")}
              >
                <Copy className="h-4 w-4 mr-2" />
                Copier
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadAsFile(dossier.message_text, `message-${docId}.txt`)}
              >
                <Download className="h-4 w-4 mr-2" />
                Télécharger
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="markdown" className="space-y-4">
            <Card>
              <CardContent className="pt-6">
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
                  {dossier.message_markdown}
                </pre>
              </CardContent>
            </Card>
            
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(dossier.message_markdown, "markdown")}
              >
                <Copy className="h-4 w-4 mr-2" />
                Copier
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadAsFile(dossier.message_markdown, `message-${docId}.md`)}
              >
                <Download className="h-4 w-4 mr-2" />
                Télécharger
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="json" className="space-y-4">
            <Card>
              <CardContent className="pt-6">
                <pre className="whitespace-pre-wrap font-mono text-xs bg-muted p-4 rounded-lg overflow-x-auto">
                  {JSON.stringify(dossier, null, 2)}
                </pre>
              </CardContent>
            </Card>
            
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToClipboard(JSON.stringify(dossier, null, 2), "JSON")}
              >
                <Copy className="h-4 w-4 mr-2" />
                Copier
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadAsFile(JSON.stringify(dossier, null, 2), `dossier-${docId}.json`)}
              >
                <Download className="h-4 w-4 mr-2" />
                Télécharger
              </Button>
            </div>
          </TabsContent>
        </Tabs>

        {/* Test API */}
        <Card className="bg-secondary">
          <CardHeader>
            <CardTitle className="text-lg">API REST</CardTitle>
            <CardDescription>
              Endpoint: GET /get-dossier/{docId}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={testApiEndpoint} className="w-full">
              <CheckCircle className="h-4 w-4 mr-2" />
              Tester l'API REST
            </Button>
          </CardContent>
        </Card>

        {/* Informations complémentaires */}
        {dossier.flags.length > 0 && (
          <Card className="border-yellow-500">
            <CardHeader>
              <CardTitle className="text-lg text-yellow-600">Alertes</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1">
                {dossier.flags.map((flag, i) => (
                  <li key={i} className="text-sm">
                    • {flag.replace("_", " ")}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </CardContent>
    </Card>
  );
};

export default PatientMessage;
