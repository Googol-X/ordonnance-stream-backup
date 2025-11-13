import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Upload, Camera, Loader2, X, FileText, CheckCircle, Info, Edit } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import ImageEditor from "./ImageEditor";

interface UploadZoneProps {
  onUploadComplete?: () => void;
}

export default function UploadZone({ onUploadComplete }: UploadZoneProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'storage' | 'processing' | 'done'>('idle');
  const [dragActive, setDragActive] = useState(false);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [uploadTimeout, setUploadTimeout] = useState(false);
  const [email, setEmail] = useState("");
  const [telephone, setTelephone] = useState("");
  const [consentement, setConsentement] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  // Nettoyer l'URL de prévisualisation
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const validateAndPreviewFile = (file: File) => {
    // Valider le type de fichier - PDFs et images supportés
    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"];
    if (!validTypes.includes(file.type.toLowerCase())) {
      toast({
        title: "Format non supporté",
        description: "Veuillez uploader une image (JPG, PNG, WEBP) ou un PDF.",
        variant: "destructive",
      });
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      toast({
        title: "Fichier trop volumineux",
        description: "La taille maximale est de 15MB",
        variant: "destructive",
      });
      return;
    }

    // Créer URL de prévisualisation pour les images et PDFs
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);

    setPreviewFile(file);
  };

  const handleSaveEdited = (editedBlob: Blob) => {
    const editedFile = new File([editedBlob], previewFile!.name, {
      type: "image/jpeg",
    });
    setPreviewFile(editedFile);
    
    // Update preview URL
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    const newUrl = URL.createObjectURL(editedBlob);
    setPreviewUrl(newUrl);
    setEditMode(false);
    
    toast({
      title: "Modifications appliquées",
      description: "Votre image a été optimisée pour l'OCR",
    });
  };

  const handleConfirmUpload = async () => {
    if (!previewFile) return;

    // Validation des coordonnées
    if (!email || !telephone) {
      toast({
        title: "Coordonnées requises",
        description: "Veuillez saisir votre email et téléphone pour recevoir les résultats",
        variant: "destructive",
      });
      return;
    }

    if (!consentement) {
      toast({
        title: "Consentement requis",
        description: "Vous devez accepter de recevoir les notifications pour continuer",
        variant: "destructive",
      });
      return;
    }

    setUploading(true);
    setUploadStage('storage');
    setUploadTimeout(false);

    // Set timeout to detect if function takes too long
    const timeoutId = setTimeout(() => {
      setUploadTimeout(true);
    }, 30000); // 30 seconds

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const docId = `PATIENT-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const fileName = `${docId}.${previewFile.name.split(".").pop()}`;

      // Upload to storage
      const { error: uploadError } = await supabase.storage
        .from("ordonnances")
        .upload(fileName, previewFile);

      if (uploadError) throw uploadError;

      setUploadStage('processing');

      // Call edge function to create database records with patient info
      const { error: functionError } = await supabase.functions.invoke(
        "patient-upload-prescription",
        {
          body: { 
            fileName, 
            docId,
            email,
            telephone,
            consentement
          },
        }
      );

      if (functionError) throw functionError;

      clearTimeout(timeoutId);
      setUploadStage('done');

      toast({
        title: "✅ Upload réussi",
        description: "Votre prescription est enregistrée. Vous recevrez les résultats par email/SMS.",
        duration: 5000,
      });

      // Reset
      setEmail("");
      setTelephone("");
      setConsentement(false);
      handleCancelPreview();
      
      if (onUploadComplete) onUploadComplete();
    } catch (error: any) {
      clearTimeout(timeoutId);
      console.error("Upload error:", error);
      toast({
        title: "Erreur d'upload",
        description: error.message,
        variant: "destructive",
      });
      setUploadStage('idle');
    } finally {
      setUploading(false);
    }
  };

  const handleCancelPreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewFile(null);
    setPreviewUrl(null);
    setEditMode(false);
    
    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndPreviewFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      validateAndPreviewFile(e.target.files[0]);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  // Mode édition
  if (editMode && previewFile && previewUrl && !previewFile.type.includes('pdf')) {
    return (
      <div className="border-2 border-primary rounded-lg p-6 bg-background">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold">Édition de l'image</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditMode(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <ImageEditor
            imageUrl={previewUrl}
            onSave={handleSaveEdited}
            onCancel={() => setEditMode(false)}
          />
        </div>
      </div>
    );
  }

  // Mode prévisualisation
  if (previewFile && !uploading) {
    const isPDF = previewFile.type === 'application/pdf';
    const isImage = previewFile.type.startsWith('image/');
    
    return (
      <div className="border-2 border-primary rounded-lg p-6 bg-background">
        <div className="space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold">Prévisualisation du document</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCancelPreview}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* Preview */}
          <div className="bg-muted rounded-lg p-4 min-h-[300px] flex items-center justify-center">
            {isPDF ? (
              <div className="text-center space-y-4">
                <FileText className="h-24 w-24 mx-auto text-primary" />
                <div>
                  <p className="text-sm font-medium">{previewFile.name}</p>
                  <p className="text-xs text-muted-foreground">
                    PDF • {formatFileSize(previewFile.size)}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground max-w-sm">
                  Les PDFs seront analysés via l'IA Gemini pour une extraction optimale du texte médical
                </p>
              </div>
            ) : (
              <div className="space-y-4 w-full">
                <img
                  src={previewUrl!}
                  alt="Preview"
                  className="max-h-[400px] w-auto mx-auto rounded-lg shadow-lg object-contain"
                />
                <div className="text-center">
                  <p className="text-sm font-medium">{previewFile.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatFileSize(previewFile.size)}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Coordonnées patient */}
          <div className="space-y-4 bg-muted/50 rounded-lg p-4">
            <h4 className="text-sm font-medium">Coordonnées pour recevoir les résultats</h4>
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="email">Email *</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="votre@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="telephone">Téléphone *</Label>
                <Input
                  id="telephone"
                  type="tel"
                  placeholder="+33 6 12 34 56 78"
                  value={telephone}
                  onChange={(e) => setTelephone(e.target.value)}
                  required
                />
              </div>
              <div className="flex items-start gap-2">
                <Checkbox
                  id="consentement"
                  checked={consentement}
                  onCheckedChange={(checked) => setConsentement(checked as boolean)}
                />
                <Label htmlFor="consentement" className="text-xs leading-tight cursor-pointer">
                  J'accepte de recevoir les résultats et consignes par email/SMS (requis)
                </Label>
              </div>
            </div>
          </div>

          {/* Info qualité */}
          <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
            <div className="flex items-start gap-2">
              <Info className="h-4 w-4 text-blue-600 mt-0.5" />
              <div className="text-xs text-blue-800 dark:text-blue-200">
                <p className="font-medium mb-1">Conseils pour une meilleure qualité :</p>
                <ul className="list-disc list-inside space-y-0.5 text-blue-700 dark:text-blue-300">
                  <li>Photo nette et bien éclairée</li>
                  <li>Document entièrement visible</li>
                  <li>Texte lisible sans reflets</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 justify-end">
            <Button
              variant="outline"
              onClick={handleCancelPreview}
            >
              Annuler
            </Button>
            {isImage && (
              <Button
                variant="secondary"
                onClick={() => setEditMode(true)}
              >
                <Edit className="h-4 w-4 mr-2" />
                Éditer l'image
              </Button>
            )}
            <Button
              variant="default"
              onClick={handleConfirmUpload}
            >
              <CheckCircle className="h-4 w-4 mr-2" />
              Confirmer et analyser
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Mode upload en cours
  if (uploading) {
    const stageMessages = {
      storage: {
        title: '📤 Upload en cours...',
        subtitle: 'Transfert du fichier vers le serveur'
      },
      processing: {
        title: '📝 Document enregistré',
        subtitle: 'Démarrage de l\'analyse IA en arrière-plan'
      },
      done: {
        title: '✅ Terminé !',
        subtitle: 'Retour au tableau de bord'
      }
    };

    const currentMessage = stageMessages[uploadStage as keyof typeof stageMessages] || stageMessages.storage;

    return (
      <div className="border-2 border-dashed rounded-lg p-8 text-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
          <div>
            <p className="text-sm font-medium text-foreground">{currentMessage.title}</p>
            <p className="text-xs text-muted-foreground mt-1">{currentMessage.subtitle}</p>
          </div>
          {uploadTimeout && uploadStage === 'processing' && (
            <div className="bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg p-3 max-w-md">
              <p className="text-xs text-blue-800 dark:text-blue-200">
                L'upload prend plus de temps que prévu, mais continue en arrière-plan. 
                Votre document apparaîtra dans la liste une fois l'analyse terminée.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Mode sélection fichier
  return (
    <div
      className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
        dragActive ? "border-primary bg-primary/5" : "border-border"
      }`}
      onDragEnter={handleDrag}
      onDragLeave={handleDrag}
      onDragOver={handleDrag}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp,application/pdf"
        onChange={handleChange}
        className="hidden"
      />
      
      {/* Input caméra dédié pour la prise de photo */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleChange}
        className="hidden"
      />

      <div className="flex flex-col items-center gap-4">
        <div className="flex gap-4">
          <Upload className="h-12 w-12 text-muted-foreground" />
          <Camera className="h-12 w-12 text-muted-foreground" />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">
            Glissez-déposez votre prescription ici
          </p>
          <p className="text-xs text-muted-foreground">
            Formats acceptés: JPG, PNG, WEBP, PDF (max 15MB)
          </p>
          <p className="text-xs text-blue-600 flex items-center gap-1 justify-center">
            <Info className="h-3 w-3" />
            Analyse IA optimisée • Prévisualisation et édition avant envoi
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4 mr-2" />
            Sélectionner un fichier
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => cameraInputRef.current?.click()}
            className="md:hidden"
          >
            <Camera className="h-4 w-4 mr-2" />
            Prendre une photo
          </Button>
        </div>
        <p className="text-xs text-muted-foreground text-center md:hidden">
          💡 Conseil: Utilisez "Prendre une photo" pour activer votre appareil photo
        </p>
      </div>
    </div>
  );
}
