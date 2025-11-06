import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ZoomIn, ZoomOut, RotateCw, Download } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ImageViewerProps {
  storageUri: string;
}

export function ImageViewer({ storageUri }: ImageViewerProps) {
  const [zoom, setZoom] = useState(100);
  const [rotation, setRotation] = useState(0);

  const handleZoomIn = () => setZoom((z) => Math.min(z + 25, 300));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 25, 50));
  const handleRotate = () => setRotation((r) => (r + 90) % 360);

  // For demo purposes - in production, integrate with storage bucket
  const imageUrl = storageUri || "/placeholder.svg";

  return (
    <Card className="h-full flex flex-col">
      <div className="border-b p-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={handleZoomOut}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="text-sm font-medium px-2">{zoom}%</span>
          <Button size="sm" variant="outline" onClick={handleZoomIn}>
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button size="sm" variant="outline" onClick={handleRotate}>
            <RotateCw className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="outline">
            <Download className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1 p-4">
        <div className="flex items-center justify-center min-h-full">
          <img
            src={imageUrl}
            alt="Document"
            style={{
              transform: `scale(${zoom / 100}) rotate(${rotation}deg)`,
              transition: "transform 0.2s ease",
              maxWidth: "100%",
              height: "auto",
            }}
            className="shadow-lg"
          />
        </div>
      </ScrollArea>
    </Card>
  );
}
