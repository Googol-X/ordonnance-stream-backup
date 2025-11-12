import { useRef, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { RotateCw, Crop, Sun, Undo, Contrast, Sparkles, Wand2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface ImageEditorProps {
  imageUrl: string;
  onSave: (editedBlob: Blob) => void;
  onCancel: () => void;
}

export default function ImageEditor({ imageUrl, onSave, onCancel }: ImageEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rotation, setRotation] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [sharpness, setSharpness] = useState(0);
  const [cropMode, setCropMode] = useState(false);
  const [cropArea, setCropArea] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [originalImage, setOriginalImage] = useState<HTMLImageElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const { toast } = useToast();

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      setOriginalImage(img);
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = img.width;
        canvas.height = img.height;
        setCropArea({ x: 0, y: 0, width: img.width, height: img.height });
        redrawCanvas(img, 0, 100, 100, 0);
      }
    };
    img.src = imageUrl;
  }, [imageUrl]);

  const redrawCanvas = (img: HTMLImageElement, rot: number, bright: number, contr: number, sharp: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Save context
    ctx.save();

    // Apply rotation
    if (rot !== 0) {
      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;
      ctx.translate(centerX, centerY);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.translate(-centerX, -centerY);
    }

    // Apply filters
    const filters: string[] = [];
    if (bright !== 100) filters.push(`brightness(${bright}%)`);
    if (contr !== 100) filters.push(`contrast(${contr}%)`);
    if (sharp > 0) {
      // Sharpness using SVG filter simulation via blur inversion trick
      // Note: True sharpness requires convolution matrix, this is an approximation
      filters.push(`contrast(${100 + sharp * 0.5}%)`);
    }
    if (filters.length > 0) {
      ctx.filter = filters.join(" ");
    }

    // Draw image
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Restore context
    ctx.restore();

    // Draw crop overlay if in crop mode
    if (cropMode && cropArea.width > 0 && cropArea.height > 0) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.clearRect(cropArea.x, cropArea.y, cropArea.width, cropArea.height);
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 2;
      ctx.strokeRect(cropArea.x, cropArea.y, cropArea.width, cropArea.height);
    }
  };

  useEffect(() => {
    if (originalImage) {
      redrawCanvas(originalImage, rotation, brightness, contrast, sharpness);
    }
  }, [rotation, brightness, contrast, sharpness, cropMode, cropArea, originalImage]);

  const handleRotate = () => {
    setRotation((prev) => (prev + 90) % 360);
  };

  const handleReset = () => {
    setRotation(0);
    setBrightness(100);
    setContrast(100);
    setSharpness(0);
    setCropMode(false);
    if (originalImage) {
      setCropArea({ x: 0, y: 0, width: originalImage.width, height: originalImage.height });
    }
  };

  const handleOCROptimize = () => {
    setBrightness(110);
    setContrast(120);
    setSharpness(30);
    setCropMode(false);
    
    toast({
      title: "Optimisation OCR appliquée",
      description: "Paramètres ajustés pour une meilleure reconnaissance de texte",
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!cropMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * canvas.height) / rect.height;

    setIsDragging(true);
    setDragStart({ x, y });
    setCropArea({ x, y, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!cropMode || !isDragging) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * canvas.height) / rect.height;

    setCropArea({
      x: Math.min(dragStart.x, x),
      y: Math.min(dragStart.y, y),
      width: Math.abs(x - dragStart.x),
      height: Math.abs(y - dragStart.y),
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !originalImage) return;

    const finalCanvas = document.createElement("canvas");
    const ctx = finalCanvas.getContext("2d");
    if (!ctx) return;

    // Apply crop if active
    if (cropMode && cropArea.width > 0 && cropArea.height > 0) {
      finalCanvas.width = cropArea.width;
      finalCanvas.height = cropArea.height;

      // Apply transformations to a temporary canvas first
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      const tempCtx = tempCanvas.getContext("2d");
      if (!tempCtx) return;

      // Apply rotation
      if (rotation !== 0) {
        const centerX = tempCanvas.width / 2;
        const centerY = tempCanvas.height / 2;
        tempCtx.translate(centerX, centerY);
        tempCtx.rotate((rotation * Math.PI) / 180);
        tempCtx.translate(-centerX, -centerY);
      }

      // Apply filters
      const filters: string[] = [];
      if (brightness !== 100) filters.push(`brightness(${brightness}%)`);
      if (contrast !== 100) filters.push(`contrast(${contrast}%)`);
      if (sharpness > 0) filters.push(`contrast(${100 + sharpness * 0.5}%)`);
      if (filters.length > 0) {
        tempCtx.filter = filters.join(" ");
      }

      tempCtx.drawImage(originalImage, 0, 0, tempCanvas.width, tempCanvas.height);

      // Crop from temp canvas
      ctx.drawImage(
        tempCanvas,
        cropArea.x,
        cropArea.y,
        cropArea.width,
        cropArea.height,
        0,
        0,
        cropArea.width,
        cropArea.height
      );
    } else {
      // No crop, just apply transformations
      finalCanvas.width = canvas.width;
      finalCanvas.height = canvas.height;

      if (rotation !== 0) {
        const centerX = finalCanvas.width / 2;
        const centerY = finalCanvas.height / 2;
        ctx.translate(centerX, centerY);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.translate(-centerX, -centerY);
      }

      const filters: string[] = [];
      if (brightness !== 100) filters.push(`brightness(${brightness}%)`);
      if (contrast !== 100) filters.push(`contrast(${contrast}%)`);
      if (sharpness > 0) filters.push(`contrast(${100 + sharpness * 0.5}%)`);
      if (filters.length > 0) {
        ctx.filter = filters.join(" ");
      }

      ctx.drawImage(originalImage, 0, 0, finalCanvas.width, finalCanvas.height);
    }

    // Convert to blob
    finalCanvas.toBlob((blob) => {
      if (blob) {
        onSave(blob);
      }
    }, "image/jpeg", 0.95);
  };

  return (
    <div className="space-y-4">
      {/* Canvas */}
      <div className="bg-muted rounded-lg p-4 flex items-center justify-center">
        <canvas
          ref={canvasRef}
          className="max-w-full max-h-[400px] rounded-lg shadow-lg cursor-crosshair"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />
      </div>

      {/* Controls */}
      <div className="space-y-3">
        {/* Quick Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="default"
            size="sm"
            onClick={handleOCROptimize}
            className="bg-gradient-to-r from-primary to-primary/80"
          >
            <Wand2 className="h-4 w-4 mr-2" />
            Optimisation OCR
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRotate}
          >
            <RotateCw className="h-4 w-4 mr-2" />
            Rotation ({rotation}°)
          </Button>
          <Button
            variant={cropMode ? "default" : "outline"}
            size="sm"
            onClick={() => setCropMode(!cropMode)}
          >
            <Crop className="h-4 w-4 mr-2" />
            {cropMode ? "Mode recadrage actif" : "Recadrer"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleReset}
          >
            <Undo className="h-4 w-4 mr-2" />
            Réinitialiser
          </Button>
        </div>

        {/* Brightness */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Sun className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Luminosité: {brightness}%</span>
          </div>
          <Slider
            value={[brightness]}
            onValueChange={(value) => setBrightness(value[0])}
            min={50}
            max={150}
            step={5}
            className="w-full"
          />
        </div>

        {/* Contrast */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Contrast className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Contraste: {contrast}%</span>
          </div>
          <Slider
            value={[contrast]}
            onValueChange={(value) => setContrast(value[0])}
            min={50}
            max={200}
            step={5}
            className="w-full"
          />
        </div>

        {/* Sharpness */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Netteté: {sharpness}</span>
          </div>
          <Slider
            value={[sharpness]}
            onValueChange={(value) => setSharpness(value[0])}
            min={0}
            max={100}
            step={5}
            className="w-full"
          />
        </div>

        {cropMode && (
          <p className="text-xs text-muted-foreground">
            Cliquez et glissez sur l'image pour sélectionner la zone à recadrer
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="flex gap-2 justify-end">
        <Button variant="outline" onClick={onCancel}>
          Annuler
        </Button>
        <Button variant="default" onClick={handleSave}>
          Confirmer les modifications
        </Button>
      </div>
    </div>
  );
}
