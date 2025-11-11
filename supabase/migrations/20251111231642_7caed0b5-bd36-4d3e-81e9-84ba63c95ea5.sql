-- Add unique constraint on doc_id for ocr_payloads table
-- This prevents duplicate OCR payloads and enables ON CONFLICT DO UPDATE

ALTER TABLE ocr_payloads 
ADD CONSTRAINT ocr_payloads_doc_id_key 
UNIQUE (doc_id);