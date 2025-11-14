/**
 * Extract test lines from OCR text
 */

import { REGEX_PATTERNS } from './parser-config.ts';

export interface ExtractedLine {
  line: string;
  line_number: number;
  confidence: number;
  is_potential_test: boolean;
}

/**
 * Extract potential test lines from text
 */
export function extractTestLines(text: string): ExtractedLine[] {
  const lines = text.split('\n');
  const extracted: ExtractedLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Skip empty lines or very short lines
    if (line.length < 3) continue;

    // Skip common header/footer patterns
    if (isHeaderOrFooter(line)) continue;

    const isPotentialTest = detectPotentialTest(line);

    extracted.push({
      line,
      line_number: i + 1,
      confidence: calculateLineConfidence(line),
      is_potential_test: isPotentialTest,
    });
  }

  return extracted;
}

/**
 * Detect if line is a header or footer
 */
function isHeaderOrFooter(line: string): boolean {
  const headerFooterPatterns = [
    /^page\s+\d+/i,
    /^laboratoire/i,
    /^docteur|^dr\./i,
    /^signature/i,
    /^date.*\d{2}\/\d{2}\/\d{4}/i,
    /^adresse/i,
    /^téléphone|^tél\./i,
    /^email|^e-mail/i,
    /^\d{1,2}\/\d{1,2}\/\d{4}$/,
  ];

  return headerFooterPatterns.some(pattern => pattern.test(line));
}

/**
 * Detect if line is potentially a test
 */
function detectPotentialTest(line: string): boolean {
  // Check against known test patterns
  const testPatterns = [
    REGEX_PATTERNS.blood_test,
    REGEX_PATTERNS.glucose,
    REGEX_PATTERNS.cholesterol,
    REGEX_PATTERNS.liver,
    REGEX_PATTERNS.kidney,
    REGEX_PATTERNS.thyroid,
    REGEX_PATTERNS.vitamin,
    REGEX_PATTERNS.marker,
  ];

  return testPatterns.some(pattern => pattern.test(line));
}

/**
 * Calculate confidence score for a line
 */
function calculateLineConfidence(line: string): number {
  let confidence = 0.5; // Base confidence

  // Increase confidence for medical terms
  if (REGEX_PATTERNS.blood_test.test(line)) confidence += 0.2;
  if (REGEX_PATTERNS.glucose.test(line)) confidence += 0.2;
  if (REGEX_PATTERNS.cholesterol.test(line)) confidence += 0.2;
  if (REGEX_PATTERNS.liver.test(line)) confidence += 0.2;
  if (REGEX_PATTERNS.kidney.test(line)) confidence += 0.2;
  if (REGEX_PATTERNS.thyroid.test(line)) confidence += 0.2;

  // Increase confidence for proper formatting
  if (/^[\s-]*[A-Z]/.test(line)) confidence += 0.1;
  if (/:\s*$/.test(line)) confidence += 0.1;

  // Decrease confidence for very short or very long lines
  if (line.length < 5) confidence -= 0.2;
  if (line.length > 100) confidence -= 0.1;

  return Math.min(1.0, Math.max(0.0, confidence));
}

/**
 * Clean and normalize extracted line
 */
export function cleanTestLine(line: string): string {
  return line
    .replace(/^[\s-•●▪︎▫︎◦⁃∙]+/, '') // Remove leading bullets
    .replace(/[:\s]+$/, '') // Remove trailing colons and spaces
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
}

/**
 * Group related lines (for multi-line tests)
 */
export function groupRelatedLines(lines: ExtractedLine[]): ExtractedLine[][] {
  const groups: ExtractedLine[][] = [];
  let currentGroup: ExtractedLine[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.is_potential_test) {
      if (currentGroup.length > 0) {
        groups.push([...currentGroup]);
        currentGroup = [];
      }
      currentGroup.push(line);
    } else if (currentGroup.length > 0) {
      // Add continuation line to current group
      currentGroup.push(line);
      
      // Check if next line is a new test
      if (i + 1 < lines.length && lines[i + 1].is_potential_test) {
        groups.push([...currentGroup]);
        currentGroup = [];
      }
    }
  }

  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }

  return groups;
}
