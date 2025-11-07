import { useState, useRef, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  Camera,
  CheckCircle,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Upload,
  FileCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

interface CaptureResult {
  doc_id: string;
  status: string;
  confidence_global: number;
  urgence_niveau: string;
  review_required: boolean;
  url_dossier: string;
}

const Scanner = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [patientId, setPatientId] = useState("");
  const [consentNotifications, setConsentNotifications] = useState(false);
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [stream]);

  const startCamera = async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      toast.success("Caméra activée");
    } catch (error) {
      console.error("Erreur caméra:", error);
      toast.error("Impossible d'accéder à la caméra");
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  };

  const enhanceImage = (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    // Amélioration du contraste et réduction des reflets
    const contrastFactor = 1.2;
    const brightnessFactor = 1.1;

    for (let i = 0; i < data.length; i += 4) {
      // Contraste
      data[i] = Math.min(255, Math.max(0, (data[i] - 128) * contrastFactor + 128 * brightnessFactor));
      data[i + 1] = Math.min(255, Math.max(0, (data[i + 1] - 128) * contrastFactor + 128 * brightnessFactor));
      data[i + 2] = Math.min(255, Math.max(0, (data[i + 2] - 128) * contrastFactor + 128 * brightnessFactor));
    }

    ctx.putImageData(imageData, 0, 0);
  };

  const detectBlur = (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): number => {
    // Détection simple de flou via variance du Laplacien
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    let sum = 0;
    let count = 0;

    for (let i = 0; i < data.length; i += 4) {
      const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      sum += gray;
      count++;
    }

    const mean = sum / count;
    let variance = 0;

    for (let i = 0; i < data.length; i += 4) {
      const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      variance += Math.pow(gray - mean, 2);
    }

    return Math.sqrt(variance / count);
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;

    setProcessing(true);
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      toast.error("Erreur de traitement");
      setProcessing(false);
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);

    // Détection de flou
    const blurScore = detectBlur(canvas, ctx);
    if (blurScore < 30) {
      toast.error("⚠️ Photo floue détectée. Veuillez reprendre.");
      setProcessing(false);
      return;
    }

    // Amélioration de l'image
    enhanceImage(canvas, ctx);

    const imageDataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCapturedImage(imageDataUrl);
    setImageDimensions({ width: canvas.width, height: canvas.height });
    stopCamera();
    setProcessing(false);
    toast.success("Photo capturée avec succès");
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setProcessing(true);
    const reader = new FileReader();

    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);

        // Détection de flou
        const blurScore = detectBlur(canvas, ctx);
        if (blurScore < 30) {
          toast.error("⚠️ Photo floue détectée. Choisissez une autre image.");
          setProcessing(false);
          return;
        }

        // Amélioration
        enhanceImage(canvas, ctx);

        const imageDataUrl = canvas.toDataURL("image/jpeg", 0.92);
        setCapturedImage(imageDataUrl);
        setImageDimensions({ width: canvas.width, height: canvas.height });
        setProcessing(false);
        toast.success("Image chargée avec succès");
      };

      img.src = e.target?.result as string;
    };

    reader.readAsDataURL(file);
  };

  const dataURLtoBlob = (dataurl: string): Blob => {
    const arr = dataurl.split(",");
    const mime = arr[0].match(/:(.*?);/)?.[1] || "image/jpeg";
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  };

  const uploadAndProcess = async () => {
    if (!capturedImage) {
      toast.error("Aucune image capturée");
      return;
    }

    // Validation taille
    const minSize = 1200;
    if (imageDimensions.width < minSize && imageDimensions.height < minSize) {
      toast.error(`L'image doit faire au moins ${minSize}px sur le côté le plus long`);
      return;
    }

    setUploading(true);
    setProgress(10);

    try {
      const blob = dataURLtoBlob(capturedImage);
      const file = new File([blob], `ordonnance-${Date.now()}.jpg`, { type: "image/jpeg" });

      const formData = new FormData();
      formData.append("image", file);
      formData.append("patient_id", patientId || "");
      formData.append("consent_notifications", consentNotifications.toString());
      formData.append("image_width", imageDimensions.width.toString());
      formData.append("image_height", imageDimensions.height.toString());

      setProgress(30);

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/scanner-upload`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: formData,
        }
      );

      setProgress(60);

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Erreur lors de l'upload");
      }

      const data = await response.json();
      setProgress(100);
      setResult(data);

      toast.success(
        `✅ Ordonnance traitée avec succès${data.review_required ? " (révision requise)" : ""}`,
        { duration: 5000 }
      );

      // Rediriger après 3 secondes
      setTimeout(() => {
        navigate(data.url_dossier);
      }, 3000);
    } catch (error: any) {
      console.error("Erreur upload:", error);
      toast.error(error.message);
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const resetCapture = () => {
    setCapturedImage(null);
    setResult(null);
    setProgress(0);
    setImageDimensions({ width: 0, height: 0 });
  };

  return (
    <div className="container mx-auto p-4 max-w-2xl">
      <h1 className="text-3xl font-bold mb-6">📸 Scanner Mobile</h1>

      <Card className="p-6 mb-6">
        <div className="space-y-6">
          {!capturedImage && !stream && (
            <div className="space-y-4">
              <Button onClick={startCamera} className="w-full" size="lg">
                <Camera className="mr-2 h-5 w-5" />
                Ouvrir la caméra
              </Button>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-background px-2 text-muted-foreground">Ou</span>
                </div>
              </div>

              <Button
                onClick={() => fileInputRef.current?.click()}
                variant="outline"
                className="w-full"
                size="lg"
              >
                <Upload className="mr-2 h-5 w-5" />
                Choisir une image
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
            </div>
          )}

          {stream && (
            <div className="space-y-4">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                className="w-full rounded-lg border"
              />
              <div className="flex gap-2">
                <Button onClick={capturePhoto} className="flex-1" disabled={processing}>
                  <Camera className="mr-2 h-4 w-4" />
                  {processing ? "Traitement..." : "Capturer"}
                </Button>
                <Button onClick={stopCamera} variant="outline">
                  <XCircle className="mr-2 h-4 w-4" />
                  Annuler
                </Button>
              </div>
            </div>
          )}

          {capturedImage && !result && (
            <div className="space-y-4">
              <img src={capturedImage} alt="Aperçu" className="w-full rounded-lg border" />

              <div className="space-y-4 p-4 bg-muted/50 rounded-lg">
                <div>
                  <Label htmlFor="patientId">ID Patient (optionnel)</Label>
                  <Input
                    id="patientId"
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
                    placeholder="Ex: PAT-123456"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <Label htmlFor="consent">Consentement notifications</Label>
                  <Switch
                    id="consent"
                    checked={consentNotifications}
                    onCheckedChange={setConsentNotifications}
                  />
                </div>
              </div>

              {uploading && (
                <div className="space-y-2">
                  <Progress value={progress} />
                  <p className="text-sm text-center text-muted-foreground">
                    Traitement en cours... {progress}%
                  </p>
                </div>
              )}

              <div className="flex gap-2">
                <Button
                  onClick={uploadAndProcess}
                  className="flex-1"
                  size="lg"
                  disabled={uploading}
                >
                  <FileCheck className="mr-2 h-5 w-5" />
                  {uploading ? "Traitement..." : "Confirmer et traiter"}
                </Button>
                <Button onClick={resetCapture} variant="outline" disabled={uploading}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Reprendre
                </Button>
              </div>
            </div>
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
                    <strong>Document:</strong> {result.doc_id}
                  </p>
                  <p>
                    <strong>Confiance OCR:</strong>{" "}
                    {(result.confidence_global * 100).toFixed(1)}%
                  </p>
                  <p>
                    <strong>Urgence:</strong>{" "}
                    <span
                      className={`font-bold ${
                        result.urgence_niveau === "U1"
                          ? "text-red-600"
                          : result.urgence_niveau === "U2"
                          ? "text-orange-600"
                          : "text-green-600"
                      }`}
                    >
                      {result.urgence_niveau}
                    </span>
                  </p>
                  {result.review_required && (
                    <div className="flex items-center gap-2 text-orange-600">
                      <AlertTriangle className="h-4 w-4" />
                      <span>Révision manuelle requise (confiance &lt; 75%)</span>
                    </div>
                  )}
                </div>
              </div>

              <p className="text-sm text-center text-muted-foreground">
                Redirection vers le dossier dans 3 secondes...
              </p>

              <Button onClick={() => navigate(result.url_dossier)} className="w-full">
                Voir le dossier
              </Button>
            </div>
          )}

          <canvas ref={canvasRef} className="hidden" />
        </div>
      </Card>
    </div>
  );
};

export default Scanner;
