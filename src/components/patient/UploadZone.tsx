import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Upload, Camera, Loader2, CheckCircle, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface UploadZoneProps {
  onUploadComplete?: () => void;
}

export default function UploadZone({ onUploadComplete }: UploadZoneProps) {
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const handleFileUpload = async (file: File) => {
    // Valider le type de fichier - SEULEMENT des images pour Google Vision API
    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type.toLowerCase())) {
      toast({
        title: "Format non supporté",
        description: "Veuillez uploader une IMAGE (JPG, PNG, WEBP). Les PDFs ne sont pas supportés pour le moment car Google Vision API nécessite des images.",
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

    setUploading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const docId = `PATIENT-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const fileName = `${docId}.${file.name.split(".").pop()}`;

      // Upload to storage
      const { error: uploadError } = await supabase.storage
        .from("ordonnances")
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      // Call edge function to create database records
      const { data, error: functionError } = await supabase.functions.invoke(
        "patient-upload-prescription",
        {
          body: { fileName, docId },
        }
      );

      if (functionError) throw functionError;

      toast({
        title: "Upload réussi",
        description: "Votre prescription est en cours d'analyse",
      });

      if (onUploadComplete) onUploadComplete();
    } catch (error: any) {
      console.error("Upload error:", error);
      toast({
        title: "Erreur d'upload",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setUploading(false);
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
      handleFileUpload(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      handleFileUpload(e.target.files[0]);
    }
  };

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
        accept="image/jpeg,image/jpg,image/png,image/webp"
        onChange={handleChange}
        className="hidden"
      />

      {uploading ? (
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Upload en cours...</p>
        </div>
      ) : (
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
              Formats acceptés: JPG, PNG, WEBP (max 15MB)
            </p>
            <p className="text-xs text-blue-600 flex items-center gap-1 justify-center">
              <Info className="h-3 w-3" />
              Analyse IA professionnelle activée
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
              onClick={() => {
                const input = fileInputRef.current;
                if (input) {
                  input.setAttribute("capture", "environment");
                  input.click();
                }
              }}
            >
              <Camera className="h-4 w-4 mr-2" />
              Prendre une photo
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
