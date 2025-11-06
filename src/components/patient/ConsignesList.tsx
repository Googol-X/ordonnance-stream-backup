import { CheckCircle } from "lucide-react";

interface ConsignesListProps {
  consignes: string[];
}

export function ConsignesList({ consignes }: ConsignesListProps) {
  if (!consignes || consignes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground italic">
        Aucune consigne particulière pour ces analyses
      </p>
    );
  }

  // Sort alphabetically and remove duplicates
  const sortedConsignes = Array.from(new Set(consignes)).sort((a, b) =>
    a.localeCompare(b, "fr")
  );

  return (
    <ul className="space-y-3">
      {sortedConsignes.map((consigne, index) => (
        <li key={index} className="flex items-start gap-3">
          <CheckCircle className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <span className="text-sm leading-relaxed">{consigne}</span>
        </li>
      ))}
    </ul>
  );
}
