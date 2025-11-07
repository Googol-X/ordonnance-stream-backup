import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Normalise une clé de test en snake_case ASCII
 * Étapes:
 * 1. Trim
 * 2. Minuscule
 * 3. Remplacer accents → ASCII
 * 4. Remplacer séparateurs → underscore
 * 5. Supprimer caractères non [a-z0-9_]
 * 6. Compacter double underscores
 * 7. Enlever underscores début/fin
 */
export function normalizeTestKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    // Remplacer accents courants
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Supprimer les diacritiques
    // Remplacer caractères spéciaux courants
    .replace(/[éèêë]/g, "e")
    .replace(/[àâä]/g, "a")
    .replace(/[ùûü]/g, "u")
    .replace(/[ôö]/g, "o")
    .replace(/[îï]/g, "i")
    .replace(/[ç]/g, "c")
    .replace(/[œ]/g, "oe")
    .replace(/[æ]/g, "ae")
    .replace(/[µ]/g, "u")
    .replace(/[β]/g, "beta")
    .replace(/[⁺]/g, "")
    .replace(/[⁻]/g, "")
    // Remplacer séparateurs par underscore
    .replace(/[\s\-\/\.\,\(\)]+/g, "_")
    // Supprimer caractères non alphanumériques ou underscore
    .replace(/[^a-z0-9_]/g, "")
    // Compacter doubles underscores
    .replace(/_+/g, "_")
    // Enlever underscores début/fin
    .replace(/^_+|_+$/g, "");
}

/**
 * Génère un hash court de 4 caractères pour résoudre les collisions
 */
export function generateHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convertir en 32bit integer
  }
  return Math.abs(hash).toString(36).substring(0, 4);
}
