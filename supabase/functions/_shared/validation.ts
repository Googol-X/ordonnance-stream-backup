/**
 * ============================================================================
 * Shared Validation Schemas (Zod)
 * ============================================================================
 * Centralized validation schemas for consistent input validation across functions
 * All schemas enforce strict validation with max lengths and format checks
 * ============================================================================
 */

import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

/**
 * Document ID validation
 * Format: ORD-{timestamp}-{uuid}, TEST-{number}, or similar alphanumeric with hyphens
 */
export const DocIdSchema = z.string()
  .min(1, "doc_id requis")
  .max(100, "doc_id trop long")
  .regex(/^[A-Z0-9-_]+$/i, "doc_id format invalide");

/**
 * Email validation (RFC 5322 compliant)
 */
export const EmailSchema = z.string()
  .email("Email invalide")
  .max(255, "Email trop long")
  .transform(s => s.toLowerCase().trim());

/**
 * Phone validation (E.164 format recommended)
 */
export const PhoneSchema = z.string()
  .min(10, "Numéro trop court")
  .max(20, "Numéro trop long")
  .regex(/^\+?[0-9\s\-().]{10,20}$/, "Format de téléphone invalide");

/**
 * File upload validation schema
 */
export const FileUploadSchema = z.object({
  filename: z.string().min(1).max(255),
  size: z.number().int().positive().max(10 * 1024 * 1024), // 10 MB max
  mimeType: z.enum([
    "application/pdf",
    "image/jpeg",
    "image/jpg", 
    "image/png"
  ]),
  content: z.string().optional() // base64 encoded
}).strict();

/**
 * Generic doc_id request schema
 */
export const DocIdRequestSchema = z.object({
  doc_id: DocIdSchema
}).strict();

/**
 * Email intake attachment schema
 */
export const EmailAttachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  content: z.string().min(1), // base64
  contentType: z.enum(["application/pdf", "image/jpeg", "image/jpg", "image/png"]),
  size: z.number().int().positive().max(5 * 1024 * 1024) // 5 MB
}).strict();

/**
 * Email intake request schema
 */
export const EmailIntakeSchema = z.object({
  from: EmailSchema,
  to: z.string().max(500),
  subject: z.string().max(1000).optional(),
  html: z.string().max(100000).optional(),
  text: z.string().max(100000).optional(),
  attachments: z.array(EmailAttachmentSchema).max(10)
}).strict();

/**
 * WhatsApp intake request schema
 */
export const WhatsAppIntakeSchema = z.object({
  from: PhoneSchema,
  media_url: z.string().url().max(1000),
  media_type: z.enum(["image/jpeg", "image/png", "application/pdf"]),
  timestamp: z.string().max(100).optional(),
  num_media: z.union([z.string(), z.number()]).optional()
}).strict();

/**
 * Pipeline orchestrator request schema
 */
export const PipelineRequestSchema = z.object({
  doc_id: DocIdSchema
}).strict();

/**
 * Safe validation wrapper that returns typed result or throws 400 Response
 * 
 * Usage:
 * const { doc_id } = await validateRequest(req, DocIdRequestSchema);
 */
export async function validateRequest<T>(
  req: Request,
  schema: z.ZodSchema<T>
): Promise<T> {
  try {
    const rawBody = await req.json();
    const validationResult = schema.safeParse(rawBody);

    if (!validationResult.success) {
      console.error("[VALIDATION] Schema validation failed:", validationResult.error.format());
      throw new Response(
        JSON.stringify({
          error: "Données invalides",
          details: validationResult.error.format()
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    return validationResult.data;
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }
    
    // Invalid JSON
    throw new Response(
      JSON.stringify({ error: "Invalid JSON body" }),
      {
        status: 400,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
}
