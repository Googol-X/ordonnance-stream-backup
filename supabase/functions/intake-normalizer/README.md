# Intake Normalizer Edge Function

## Purpose

This Edge Function normalizes document intake from multiple sources into a single canonical format. It handles:

- **Camera uploads**: Direct capture from mobile/web camera
- **Manual uploads**: File selection from device
- **Email intake**: Documents received via email
- **WhatsApp intake**: Documents received via WhatsApp

All intakes are standardized and stored in the `document_intake` table.

## API Endpoints

### Camera Upload

```bash
POST /functions/v1/intake-normalizer
Content-Type: multipart/form-data

FormData:
- source: "camera"
- file: <File>
- patient_id: <UUID> (optional)
- metadata: <JSON string> (optional)
```

### Manual Upload

```bash
POST /functions/v1/intake-normalizer
Content-Type: multipart/form-data

FormData:
- source: "manual"
- file: <File>
- patient_id: <UUID> (optional)
- metadata: <JSON string> (optional)
```

### Email Intake

```bash
POST /functions/v1/intake-normalizer
Content-Type: application/json

{
  "source": "email",
  "from_address": "patient@example.com",
  "subject": "Test results",
  "body": "Email body text",
  "attachments": [
    {
      "filename": "prescription.pdf",
      "content_type": "application/pdf",
      "size": 123456,
      "storage_path": "gs://bucket/path/to/file"
    }
  ],
  "patient_id": "uuid",
  "metadata": {}
}
```

### WhatsApp Intake

```bash
POST /functions/v1/intake-normalizer
Content-Type: application/json

{
  "source": "whatsapp",
  "from_number": "+33123456789",
  "message_sid": "SM...",
  "media_url": "https://...",
  "media_content_type": "image/jpeg",
  "patient_id": "uuid",
  "metadata": {}
}
```

## Response Format

All intakes return the same standardized response:

```json
{
  "intake_id": "INTAKE-CAMERA-1234567890-abc123",
  "source_channel": "camera",
  "file_url": "https://storage.url/path/to/file",
  "status": "RECEIVED",
  "received_at": "2025-01-14T17:00:00.000Z"
}
```

## Database Schema

Inserts into `document_intake` table:

```sql
{
  intake_id: TEXT UNIQUE,
  source_type: TEXT, -- 'camera', 'upload', 'email', 'whatsapp'
  source_metadata: JSONB,
  patient_id: UUID,
  storage_uri: TEXT,
  file_size_bytes: BIGINT,
  mime_type: TEXT,
  original_filename: TEXT,
  status: TEXT, -- 'RECEIVED'
  received_at: TIMESTAMPTZ
}
```

## Error Handling

Returns 400 with error details:

```json
{
  "error": "Error message",
  "details": "Stack trace (if available)"
}
```

## Security

- Uses `SUPABASE_SERVICE_ROLE_KEY` for database operations
- No JWT verification (public intake endpoint)
- Files uploaded to `ordonnances` bucket with unique paths
- All metadata validated with Zod schemas

## Usage Example

```typescript
// Camera upload from React
const formData = new FormData();
formData.append('source', 'camera');
formData.append('file', capturedImage);
formData.append('patient_id', userId);

const response = await supabase.functions.invoke('intake-normalizer', {
  body: formData,
});

console.log(response.data.intake_id); // INTAKE-CAMERA-...
```

## Next Steps

After normalization, the intake can be processed by:
1. OCR extraction (`ocr_jobs`)
2. Test parsing (`parsing_results`)
3. Urgency evaluation (`urgency_evaluations`)
4. Patient messaging (`patient_messages`)
