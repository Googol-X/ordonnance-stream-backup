import { useState } from "react";
import { Upload, FileText, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Progress } from "@/components/ui/progress";

interface PrescriptionUploadProps {
  onUploadSuccess: (docId: string) => void;
}

export const PrescriptionUpload = ({ onUploadSuccess }: PrescriptionUploadProps) => {
  const [file, setFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<string>("inconnu");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const { toast } = useToast();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    
    if (!selectedFile) return;

    // Validation du format
    const allowedTypes = ["application/pdf", "image/jpeg", "image/png"];
    if (!allowedTypes.includes(selectedFile.type)) {
      toast({
        title: "Format non supporté",
        description: "Seuls les fichiers PDF, JPG et PNG sont acceptés.",
        variant: "destructive",
      });
      return;
    }

    // Validation de la taille (15 Mo max)
    const maxSize = 15 * 1024 * 1024;
    if (selectedFile.size > maxSize) {
      toast({
        title: "Fichier trop volumineux",
        description: "La taille maximale est de 15 Mo.",
        variant: "destructive",
      });
      return;
    }

    setFile(selectedFile);
  };

  const handleSubmit = async () => {
    if (!file) {
      toast({
        title: "Aucun fichier",
        description: "Veuillez sélectionner un fichier.",
        variant: "destructive",
      });
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);

    try {
      // Générer un doc_id unique
      const timestamp = Date.now();
      const shortId = Math.random().toString(36).substring(2, 8);
      const docId = `ORD-${timestamp}-${shortId}`;
      
      setUploadProgress(30);

      // Simuler l'OCR pour cette v1 (données mockées)
      const mockOcrPayload = {
        text_full: "ANALYSE MEDICALE - BILAN SANGUIN\n\nGLYCEMIE 1.12 g/L (0.70-1.10)\nHEMOGLOBINE 14.5 g/dL (12.0-16.0)\nCHOLESTEROL TOTAL 2.10 g/L (1.50-2.00)\nHDL CHOLESTEROL 0.55 g/L (>0.40)\nLDL CHOLESTEROL 1.30 g/L (<1.60)\nTRIGLYCERIDES 1.20 g/L (<1.50)",
        blocks: [
          { type: "text", content: "GLYCEMIE 1.12 g/L (0.70-1.10)", confidence: 0.96, bbox: [100, 200, 400, 220], page: 1 },
          { type: "text", content: "HEMOGLOBINE 14.5 g/dL (12.0-16.0)", confidence: 0.95, bbox: [100, 230, 400, 250], page: 1 },
          { type: "text", content: "CHOLESTEROL TOTAL 2.10 g/L (1.50-2.00)", confidence: 0.94, bbox: [100, 260, 400, 280], page: 1 },
          { type: "text", content: "HDL CHOLESTEROL 0.55 g/L (>0.40)", confidence: 0.93, bbox: [100, 290, 400, 310], page: 1 },
          { type: "text", content: "LDL CHOLESTEROL 1.30 g/L (<1.60)", confidence: 0.92, bbox: [100, 320, 400, 340], page: 1 },
          { type: "text", content: "TRIGLYCERIDES 1.20 g/L (<1.50)", confidence: 0.91, bbox: [100, 350, 400, 370], page: 1 }
        ],
        tokens: [
          { text: "GLYCEMIE", confidence: 0.97, bbox: [100, 200, 180, 220] },
          { text: "1.12", confidence: 0.99, bbox: [190, 200, 230, 220] },
          { text: "g/L", confidence: 0.98, bbox: [240, 200, 270, 220] }
        ]
      };

      setUploadProgress(50);

      // Insérer dans la table ingestions
      const { error: ingestionError } = await supabase
        .from("ingestions")
        .insert({
          doc_id: docId,
          storage_uri: `mock://${file.name}`,
          ocr_vendor: "mock_ocr_v1",
          ocr_version: "1.0",
          status: "PENDING",
          pages: 1,
          created_at_utc: new Date().toISOString()
        });

      if (ingestionError) throw ingestionError;

      setUploadProgress(60);

      // Insérer le payload OCR
      const { error: ocrError } = await supabase
        .from("ocr_payloads")
        .insert({
          doc_id: docId,
          payload_json: mockOcrPayload
        });

      if (ocrError) throw ocrError;

      setUploadProgress(60);

      // Appeler l'edge function de parsing
      const { data, error: parseError } = await supabase.functions.invoke("parse-prescription", {
        body: { doc_id: docId }
      });

      if (parseError) throw parseError;

      setUploadProgress(75);

      // Appeler l'edge function des règles
      const { error: rulesError } = await supabase.functions.invoke("apply-rules", {
        body: { doc_id: docId }
      });

      if (rulesError) throw rulesError;

      setUploadProgress(90);

      // Générer le message patient final
      const { error: messageError } = await supabase.functions.invoke("generate-patient-message", {
        body: { doc_id: docId }
      });

      if (messageError) throw messageError;

      setUploadProgress(100);

      toast({
        title: "Ordonnance traitée",
        description: `${data.nb_tests_extraits} tests extraits, règles appliquées et message généré.`,
      });

      onUploadSuccess(docId);

    } catch (error) {
      console.error("Erreur lors du traitement:", error);
      toast({
        title: "Erreur de traitement",
        description: error instanceof Error ? error.message : "Une erreur est survenue.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-6 w-6 text-primary" />
          Upload d'Ordonnance
        </CardTitle>
        <CardDescription>
          Chargez une ordonnance (PDF, JPG ou PNG) pour extraction automatique des tests
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="file-upload" className="text-sm font-medium">
            Fichier *
          </label>
          <div className="border-2 border-dashed border-border rounded-lg p-6 text-center hover:border-primary transition-colors cursor-pointer">
            <input
              id="file-upload"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onChange={handleFileChange}
              disabled={isUploading}
              className="hidden"
            />
            <label htmlFor="file-upload" className="cursor-pointer">
              <Upload className="h-10 w-10 mx-auto mb-2 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {file ? file.name : "Cliquez pour sélectionner ou glissez un fichier"}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                PDF, JPG ou PNG • Max 15 Mo
              </p>
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">Type de document</label>
          <Select value={docType} onValueChange={setDocType} disabled={isUploading}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="imprime">Imprimé</SelectItem>
              <SelectItem value="manuscrit">Manuscrit</SelectItem>
              <SelectItem value="inconnu">Inconnu</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isUploading && (
          <div className="space-y-2">
            <Progress value={uploadProgress} className="w-full" />
            <p className="text-sm text-center text-muted-foreground">
              Traitement en cours... {uploadProgress}%
            </p>
          </div>
        )}

        <div className="flex items-start gap-2 p-3 bg-secondary rounded-lg">
          <AlertCircle className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
          <div className="text-sm">
            <p className="font-medium">RGPD & Sécurité</p>
            <p className="text-muted-foreground">
              Vos données sont traitées de manière confidentielle et sécurisée.
            </p>
          </div>
        </div>

        <Button
          onClick={handleSubmit}
          disabled={!file || isUploading}
          className="w-full"
          size="lg"
        >
          {isUploading ? "Traitement en cours..." : "Envoyer l'ordonnance"}
        </Button>
      </CardContent>
    </Card>
  );
};
