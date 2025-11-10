-- Add index on metadata_json for better search performance
CREATE INDEX IF NOT EXISTS idx_audit_logs_metadata_json ON audit_logs USING gin (metadata_json);

-- Add functional index for sanitization flag lookup
CREATE INDEX IF NOT EXISTS idx_audit_logs_sanitized ON audit_logs ((details_json->>'_sanitized'));

-- Add index for redactions count (useful for analytics)
CREATE INDEX IF NOT EXISTS idx_audit_logs_redactions ON audit_logs (((details_json->>'_redactions')::integer)) WHERE (details_json->>'_redactions') IS NOT NULL;

COMMENT ON INDEX idx_audit_logs_metadata_json IS 'GIN index for full-text search in metadata_json';
COMMENT ON INDEX idx_audit_logs_sanitized IS 'Functional index to quickly find unsanitized logs';
COMMENT ON INDEX idx_audit_logs_redactions IS 'Index on redaction count for analytics queries';