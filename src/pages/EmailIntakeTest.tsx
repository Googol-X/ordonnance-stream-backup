import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Mail,
  Upload,
  CheckCircle,
  XCircle,
  AlertTriangle,
  FileText,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

interface AttachmentFile {
  file: File;
  preview: string;
  status: "pending" | "valid" | "invalid";
  error?: string;
}

interface ProcessingResult {
  success: boolean;
  processed: number;
  rejected: number;
  doc_ids: string[];
  errors: string[];
  acknowledgment_sent: boolean;
}

const EmailIntakeTest = () => {
  const [fromEmail, setFromEmail] = useState("");
  const [subject, setSubject] = useState("Ordonnance médicale");
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ProcessingResult | null>(null);

  const validateFile = (file: File): { valid: boolean; error?: string } => {
    const MAX_SIZE = 15 * 1024 * 1024; // 15 MB
    const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
    const ALLOWED_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];

    if (file.size > MAX_SIZE) {
      return {
        valid: false,
        error: `Fichier trop volumineux: ${(file.size / 1024 / 1024).toFixed(1)} MB > 15 MB`,
      };
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return { valid: false, error: `Type non supporté: ${file.type}` };
    }

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
      return { valid: false, error: `Extension non supportée: ${ext}` };
    }

    return { valid: true };
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    const MAX_EMAIL_SIZE = 30 * 1024 * 1024;

    const currentSize = attachments.reduce((sum, att) => sum + att.file.size, 0);
    const newFilesSize = files.reduce((sum, file) => sum + file.size, 0);

    if (currentSize + newFilesSize > MAX_EMAIL_SIZE) {
      toast.error("Taille totale maximale dépassée (30 MB)");
      return;
    }

    const newAttachments: AttachmentFile[] = files.map((file) => {
      const validation = validateFile(file);
      return {
        file,
        preview: URL.createObjectURL(file),
        status: validation.valid ? "valid" : "invalid",
        error: validation.error,
      };
    });

    setAttachments([...attachments, ...newAttachments]);
  };

  const removeAttachment = (index: number) => {
    URL.revokeObjectURL(attachments[index].preview);
    setAttachments(attachments.filter((_, i) => i !== index));
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(",")[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = async () => {
    if (!fromEmail) {
      toast.error("Veuillez saisir un email expéditeur");
      return;
    }

    if (attachments.length === 0) {
      toast.error("Veuillez ajouter au moins une pièce jointe");
      return;
    }

    const validAttachments = attachments.filter((att) => att.status === "valid");
    if (validAttachments.length === 0) {
      toast.error("Aucune pièce jointe valide");
      return;
    }

    setProcessing(true);
    setProgress(10);
    setResult(null);

    try {
      // Convertir les fichiers en base64
      const attachmentsData = await Promise.all(
        validAttachments.map(async (att) => ({
          filename: att.file.name,
          content: await fileToBase64(att.file),
          contentType: att.file.type,
          size: att.file.size,
        }))
      );

      setProgress(40);

      // Envoyer à l'edge function
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/email-intake`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({
            from: fromEmail,
            to: "ordonnances@domaine.fr",
            subject,
            attachments: attachmentsData,
          }),
        }
      );

      setProgress(80);

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Erreur lors du traitement");
      }

      const data = await response.json();
      setProgress(100);
      setResult(data);

      toast.success(
        `✅ ${data.processed} document(s) traité(s)${data.rejected > 0 ? `, ${data.rejected} rejeté(s)` : ""}`,
        { duration: 5000 }
      );
    } catch (error: any) {
      console.error("Erreur traitement:", error);
      toast.error(error.message);
      setProgress(0);
    } finally {
      setProcessing(false);
    }
  };

  const totalSize = attachments.reduce((sum, att) => sum + att.file.size, 0);

  return (
    <div className="container mx-auto p-4 max-w-4xl">
      <h1 className="text-3xl font-bold mb-6">📧 Email Intake Test</h1>

      <Card className="p-6 mb-6">
        <div className="space-y-6">
          <div>
            <Label htmlFor="fromEmail">Email expéditeur *</Label>
            <Input
              id="fromEmail"
              type="email"
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="patient@example.com"
            />
          </div>

          <div>
            <Label htmlFor="subject">Sujet</Label>
            <Input
              id="subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Ordonnance médicale"
            />
          </div>

          <div>
            <Label>Pièces jointes (PDF, JPG, PNG - max 15 MB/fichier, 30 MB total)</Label>
            <div className="mt-2 space-y-2">
              <Button
                onClick={() => document.getElementById("fileInput")?.click()}
                variant="outline"
                className="w-full"
              >
                <Upload className="mr-2 h-4 w-4" />
                Ajouter des fichiers
              </Button>
              <input
                id="fileInput"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                multiple
                onChange={handleFileSelect}
                className="hidden"
              />

              {attachments.length > 0 && (
                <div className="space-y-2 mt-4">
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>
                      {attachments.length} fichier(s) - {(totalSize / 1024 / 1024).toFixed(2)} MB
                      / 30 MB
                    </span>
                    <span>
                      Valides: {attachments.filter((a) => a.status === "valid").length}
                    </span>
                  </div>
                  {attachments.map((att, index) => (
                    <div
                      key={index}
                      className={`flex items-center gap-3 p-3 border rounded-lg ${
                        att.status === "valid"
                          ? "bg-green-50 dark:bg-green-900/20"
                          : "bg-red-50 dark:bg-red-900/20"
                      }`}
                    >
                      <FileText className="h-5 w-5" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{att.file.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {(att.file.size / 1024 / 1024).toFixed(2)} MB
                        </p>
                        {att.error && (
                          <p className="text-xs text-red-600 flex items-center gap-1 mt-1">
                            <AlertTriangle className="h-3 w-3" />
                            {att.error}
                          </p>
                        )}
                      </div>
                      {att.status === "valid" ? (
                        <CheckCircle className="h-5 w-5 text-green-600" />
                      ) : (
                        <XCircle className="h-5 w-5 text-red-600" />
                      )}
                      <Button
                        onClick={() => removeAttachment(index)}
                        variant="ghost"
                        size="icon"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {processing && (
            <div className="space-y-2">
              <Progress value={progress} />
              <p className="text-sm text-center text-muted-foreground">
                Traitement en cours... {progress}%
              </p>
            </div>
          )}

          {!result && (
            <Button
              onClick={handleSubmit}
              className="w-full"
              size="lg"
              disabled={processing || attachments.filter((a) => a.status === "valid").length === 0}
            >
              <Mail className="mr-2 h-5 w-5" />
              {processing ? "Traitement..." : "Simuler réception email"}
            </Button>
          )}

          {result && (
            <div className="space-y-4">
              <div className="p-4 border rounded-lg bg-green-50 dark:bg-green-900/20">
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <h3 className="font-semibold">Traitement terminé</h3>
                </div>
                <div className="space-y-2 text-sm">
                  <p>
                    <strong>Documents traités:</strong> {result.processed}
                  </p>
                  {result.doc_ids.length > 0 && (
                    <div>
                      <strong>IDs générés:</strong>
                      <ul className="list-disc ml-5 mt-1">
                        {result.doc_ids.map((id) => (
                          <li key={id}>{id}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.rejected > 0 && (
                    <div className="text-orange-600">
                      <strong>Fichiers rejetés:</strong> {result.rejected}
                      <ul className="list-disc ml-5 mt-1">
                        {result.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p>
                    <strong>Accusé envoyé:</strong>{" "}
                    {result.acknowledgment_sent ? "✅ Oui" : "❌ Non (consentement non donné)"}
                  </p>
                </div>
              </div>

              <Button
                onClick={() => {
                  setResult(null);
                  setAttachments([]);
                  setProgress(0);
                }}
                variant="outline"
                className="w-full"
              >
                Nouveau test
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl font-semibold mb-4">ℹ️ Configuration Email</h2>
        <div className="space-y-3 text-sm">
          <p>
            Pour recevoir automatiquement les emails, configurez un webhook sur votre service email
            (SendGrid, Mailgun, AWS SES, etc.) pointant vers :
          </p>
          <code className="block p-3 bg-muted rounded text-xs break-all">
            {import.meta.env.VITE_SUPABASE_URL}/functions/v1/email-intake
          </code>
          <div className="space-y-2">
            <p>
              <strong>Règles de validation :</strong>
            </p>
            <ul className="list-disc ml-5">
              <li>Types acceptés : PDF, JPG, JPEG, PNG</li>
              <li>Taille max par fichier : 15 MB</li>
              <li>Taille max totale : 30 MB</li>
              <li>Un doc_id créé par pièce jointe valide</li>
            </ul>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default EmailIntakeTest;
