# Parse Lab Report Edge Function

## Purpose

This Edge Function parses medical laboratory reports from OCR text. It extracts test names using regex patterns and matches them against the test dictionary (`dictionnaire_tests`) using exact, synonym, and fuzzy matching.

Results are stored in the `parsing_results` table.

## Features

- ✅ Line extraction with confidence scoring
- ✅ Regex-based test detection
- ✅ Exact match against canonical names
- ✅ Synonym matching
- ✅ Fuzzy matching with Levenshtein distance
- ✅ Header/footer filtering
- ✅ Multi-line test grouping
- ✅ Comprehensive statistics

## API

### Request

```bash
POST /functions/v1/parse-lab-report
Content-Type: application/json

{
  "intake_id": "uuid",       # OR
  "ocr_job_id": "job-id",    # OR
  "ocr_text": "raw text..."  # Direct text
}
```

**Parameters:**
- `intake_id` (UUID): Get OCR text from most recent completed job for this intake
- `ocr_job_id` (string): Get OCR text from specific job
- `ocr_text` (string): Parse provided text directly

**Note:** One of the three must be provided.

### Response (Success)

```json
{
  "success": true,
  "result_id": "uuid",
  "tests_extracted": [
    {
      "test_key": "natremie",
      "canonical_name": "Natrémie",
      "raw_label": "Sodium",
      "confidence": 0.95,
      "match_type": "synonym",
      "panel_id": null
    }
  ],
  "test_count": 5,
  "low_confidence_count": 1,
  "stats": {
    "total_lines_extracted": 45,
    "potential_tests_found": 12,
    "matched_tests": 5,
    "unmatched_tests": 7,
    "low_confidence_count": 1,
    "match_types": {
      "exact": 3,
      "synonym": 1,
      "fuzzy": 1
    },
    "avg_confidence": 0.87
  },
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

## Parsing Pipeline

### 1. Line Extraction

Extracts lines from OCR text with:
- Line confidence scoring
- Potential test detection
- Header/footer filtering

```typescript
{
  line: "Hémogramme complet",
  line_number: 5,
  confidence: 0.85,
  is_potential_test: true
}
```

### 2. Test Detection (Regex)

Uses pattern matching for common medical tests:
- Blood tests: `hémogramme`, `NFS`, `formule sanguine`
- Glucose: `glycémie`, `glucose`, `sucre`
- Cholesterol: `cholestérol`, `lipides`, `bilan lipidique`
- Liver: `transaminases`, `ALAT`, `ASAT`, `bilan hépatique`
- Kidney: `créatinine`, `urée`, `clearance`
- Thyroid: `TSH`, `T3`, `T4`, `thyroïde`
- Vitamins: `vitamine`, `Vit. D`, `25-OH`
- Markers: `PSA`, `CEA`, `CA 125`, `marqueur`

### 3. Dictionary Matching

Three-tier matching strategy:

**Tier 1: Exact Match** (confidence: 1.0)
- Canonical name match
- Test key match

**Tier 2: Synonym Match** (confidence: 0.95)
- Checks all synonyms in dictionary

**Tier 3: Fuzzy Match** (confidence: varies)
- Levenshtein distance calculation
- Minimum similarity: 0.8
- Applies to both canonical names and synonyms

### 4. Line Cleaning

Normalizes extracted text:
- Removes bullets (•, ●, ▪︎)
- Trims trailing colons
- Normalizes whitespace
- Converts diacritics

## Configuration

```typescript
{
  min_confidence_threshold: 0.6,
  max_tests_per_document: 50,
  enable_fuzzy_matching: true
}
```

## Database Storage

Inserts into `parsing_results` table:

```sql
{
  intake_id: UUID,
  ocr_job_id: UUID,
  status: 'COMPLETED',
  tests_extracted: JSONB,
  test_count: INTEGER,
  low_confidence_count: INTEGER,
  stats: JSONB,
  parsed_at: TIMESTAMPTZ
}
```

## Statistics Tracked

- `total_lines_extracted`: Total lines in OCR text
- `potential_tests_found`: Lines identified as potential tests
- `matched_tests`: Successfully matched against dictionary
- `unmatched_tests`: Not found in dictionary
- `low_confidence_count`: Tests below confidence threshold
- `match_types`: Breakdown by match type (exact/synonym/fuzzy)
- `avg_confidence`: Average confidence across all matches

## Usage Examples

### With intake_id

```typescript
const { data } = await supabase.functions.invoke('parse-lab-report', {
  body: {
    intake_id: 'a1b2c3d4-...',
  },
});

console.log(data.tests_extracted); // Array of matched tests
```

### With OCR job ID

```typescript
const { data } = await supabase.functions.invoke('parse-lab-report', {
  body: {
    ocr_job_id: 'OCR-GCVISION-...',
  },
});
```

### With direct text

```typescript
const { data } = await supabase.functions.invoke('parse-lab-report', {
  body: {
    ocr_text: `
      ANALYSES PRESCRITES:
      - Hémogramme complet
      - Glycémie à jeun
      - Cholestérol total
    `,
  },
});
```

## Matching Algorithm

### Exact Match
```
"Natrémie" → "natremie" (test_key)
Confidence: 1.0
```

### Synonym Match
```
"Sodium" → "natremie" (via synonym)
Confidence: 0.95
```

### Fuzzy Match
```
"Natremye" → "natremie" (similarity: 0.87)
Confidence: 0.87
```

## Error Handling

The function handles:
- Invalid request parameters (400)
- Missing OCR jobs (500)
- No text in OCR response (500)
- Dictionary loading failures (500)

All errors are logged with context.

## Performance

- **Line extraction**: O(n) where n = lines in text
- **Dictionary matching**: O(m × d) where m = potential tests, d = dictionary size
- **Fuzzy matching**: O(k × l) where k = string length
- **Typical processing**: 500ms - 2s depending on text length

## Security

- Uses `SUPABASE_SERVICE_ROLE_KEY` for database operations
- No JWT verification (internal service)
- All results stored in JSONB for audit trail

## Next Steps

After parsing completion, results can be used by:
1. Urgency evaluation functions
2. Patient messaging functions
3. Test validation workflows
4. Clinical review interfaces

## Troubleshooting

**"No completed OCR job found for intake"**
- Verify OCR job completed successfully
- Check intake_id exists in document_intake

**"No text found in OCR response"**
- Verify OCR job has raw_response populated
- Check OCR provider format matches expected structure

**Low match rate**
- Review unmatched tests in stats
- Consider adding synonyms to dictionnaire_tests
- Adjust fuzzy matching threshold if needed
