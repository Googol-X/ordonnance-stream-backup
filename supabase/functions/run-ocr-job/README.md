# Run OCR Job Edge Function

## Purpose

This Edge Function executes OCR (Optical Character Recognition) on documents using either a MOCK provider (for testing) or Google Cloud Vision (for production).

Results are stored in the `ocr_jobs` table with full traceability.

## OCR Providers

### 1. MOCK (Default for testing)

Returns a predefined static response without calling external APIs.

**Use cases:**
- Development and testing
- CI/CD pipelines
- Cost-free validation

**Configuration:**
```bash
OCR_PROVIDER=MOCK
```

**Response:**
- Predefined French medical prescription text
- Fixed confidence: 0.95
- Single page
- Instant processing (<500ms)

### 2. GCVISION (Google Cloud Vision)

Calls Google Cloud Vision API for real OCR processing.

**Use cases:**
- Production environment
- Real document processing
- Multi-language support

**Configuration:**
```bash
OCR_PROVIDER=GCVISION
GCP_VISION_CREDENTIALS_JSON={"type":"service_account",...}
```

**Features:**
- Document text detection
- Multi-language support (FR, EN)
- Confidence scoring per page
- Full raw response storage

## API

### Request

```bash
POST /functions/v1/run-ocr-job
Content-Type: application/json

{
  "intake_id": "uuid",        # OR
  "file_url": "https://...",  # Direct file URL
  "provider": "MOCK"          # Optional: override default provider
}
```

**Parameters:**
- `intake_id` (UUID): Reference to document_intake record
- `file_url` (URL): Direct URL to document file
- `provider` (enum): "MOCK" or "GCVISION" (optional)

**Note:** Either `intake_id` OR `file_url` must be provided.

### Response (Success)

```json
{
  "success": true,
  "job_id": "OCR-MOCK-1234567890-abc123",
  "provider": "MOCK",
  "text": "Full extracted text...",
  "confidence": 0.95,
  "page_count": 1,
  "status": "COMPLETED"
}
```

### Response (Error)

```json
{
  "success": false,
  "error": "Error message",
  "details": {} // Validation errors if applicable
}
```

## Database Storage

Inserts and updates records in `ocr_jobs` table:

```sql
{
  job_id: TEXT UNIQUE,
  intake_id: UUID,
  provider: TEXT,
  status: TEXT, -- 'PENDING' -> 'PROCESSING' -> 'COMPLETED'/'FAILED'
  started_at: TIMESTAMPTZ,
  completed_at: TIMESTAMPTZ,
  duration_ms: INTEGER,
  page_count: INTEGER,
  confidence_score: NUMERIC(5,4),
  raw_response: JSONB,
  error_message: TEXT,
  retry_count: INTEGER
}
```

## Job Lifecycle

```
1. INSERT job with status='PROCESSING'
2. Download file (if file_url provided)
3. Execute OCR (MOCK or GCVISION)
4. UPDATE job with results and status='COMPLETED'
   OR
   UPDATE job with error and status='FAILED'
```

## Error Handling

The function handles:
- Invalid request parameters (400)
- Missing intake records (500)
- OCR processing failures (500)
- Network errors (500)

All errors are logged and stored in `ocr_jobs.error_message`.

## Usage Examples

### With intake_id

```typescript
const { data } = await supabase.functions.invoke('run-ocr-job', {
  body: {
    intake_id: 'a1b2c3d4-...',
  },
});

console.log(data.text); // Extracted text
```

### With direct file URL

```typescript
const { data } = await supabase.functions.invoke('run-ocr-job', {
  body: {
    file_url: 'https://storage.url/prescription.pdf',
    provider: 'GCVISION',
  },
});
```

### Mock for testing

```typescript
const { data } = await supabase.functions.invoke('run-ocr-job', {
  body: {
    file_url: 'https://any-url.com/test.pdf',
    provider: 'MOCK', // Force MOCK mode
  },
});
```

## Configuration

### Environment Variables

```bash
# OCR Provider (default: MOCK)
OCR_PROVIDER=MOCK # or GCVISION

# Google Cloud Vision (required for GCVISION)
GCP_VISION_CREDENTIALS_JSON={"type":"service_account",...}
```

### Provider Selection Priority

1. `provider` in request body (highest)
2. `OCR_PROVIDER` environment variable
3. Default: "MOCK"

## Performance

- **MOCK**: ~500ms (simulated delay)
- **GCVISION**: 2-10s (depending on file size and complexity)
- **Timeout**: 30s (configurable in ocr-config.ts)

## Security

- Uses `SUPABASE_SERVICE_ROLE_KEY` for database operations
- No JWT verification (internal service)
- GCP credentials from secure environment variables
- All raw responses stored in JSONB for audit trail

## Next Steps

After OCR completion, the results can be used by:
1. Test parsing functions
2. Rule application
3. Urgency evaluation
4. Patient messaging

## Troubleshooting

**"No text detected in image"**
- Check image quality
- Ensure document contains readable text
- Verify image is not corrupted

**"GCP_VISION_CREDENTIALS_JSON not configured"**
- Set environment variable in Supabase dashboard
- Ensure JSON is valid

**"Failed to find intake"**
- Verify intake_id exists in document_intake
- Check intake has storage_uri populated
