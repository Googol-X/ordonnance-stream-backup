# Evaluate Urgency Edge Function

This Edge Function evaluates the urgency level of medical test results based on configured rules.

## Features

- ✅ Load tests from `parsing_results` or accept direct test array
- ✅ Match tests against active `urgency_rules`
- ✅ Support multiple rule types: `test_match`, `keyword`
- ✅ Compute highest urgency level (U1 > U2 > U3 > NORMAL)
- ✅ Store evaluation in `urgency_evaluations` table
- ✅ Return detailed evaluation results

## API Usage

### Endpoint
```
POST /evaluate-urgency
```

### Request Body Options

**Option 1: Using intake_id**
```json
{
  "intake_id": "uuid-here"
}
```

**Option 2: Using parsing_result_id**
```json
{
  "parsing_result_id": "uuid-here"
}
```

**Option 3: Direct tests array**
```json
{
  "tests": [
    {
      "test_key": "troponine",
      "canonical_name": "Troponine",
      "raw_label": "TROPONINE",
      "match_type": "exact",
      "confidence": 0.95
    }
  ]
}
```

**Option 4: With intake_id for saving**
```json
{
  "intake_id": "uuid-here",
  "tests": [...]
}
```

### Response

**Success:**
```json
{
  "success": true,
  "evaluation_id": "uuid-here",
  "urgency_level": "U1",
  "matched_rules": 2,
  "details": {
    "total_tests": 5,
    "matched_rules_count": 2,
    "evaluation_timestamp": "2024-01-15T10:30:00Z",
    "rules_applied": [
      {
        "rule_id": "uuid",
        "rule_name": "Troponine High",
        "urgency_level": "U1",
        "reason": "Cardiac emergency indicator",
        "matched_test_key": "troponine",
        "matched_test_name": "Troponine"
      }
    ]
  }
}
```

**Error:**
```json
{
  "success": false,
  "error": "Error message"
}
```

## Urgency Rule Types

### test_match
Matches when a specific test key is found in the results.

**Example:**
```sql
INSERT INTO urgency_rules (rule_name, rule_type, test_key, urgency_level, priority, reason)
VALUES ('Troponine High', 'test_match', 'troponine', 'U1', 10, 'Cardiac emergency');
```

### keyword
Matches when a keyword is found in test labels or names.

**Example:**
```sql
INSERT INTO urgency_rules (rule_name, rule_type, keyword, urgency_level, priority, reason)
VALUES ('Emergency Marker', 'keyword', 'urgent', 'U1', 20, 'Contains urgent keyword');
```

## Urgency Levels

Priority order (highest to lowest):
1. **U1** - Critical/Emergency
2. **U2** - High priority
3. **U3** - Medium priority
4. **NORMAL** - Standard

The function returns the highest urgency level found.

## Database Tables

### urgency_rules
Stores the rules for determining urgency.

### urgency_evaluations
Stores the evaluation results:
- `intake_id` - Link to document intake
- `parsing_result_id` - Link to parsing results
- `urgency_level` - Final urgency level
- `matched_rules` - Array of matched rules
- `evaluation_details` - Full evaluation details

## Error Handling

- Missing required parameters → 400 error
- Database errors → 400 error with message
- Invalid data → 400 error with details

## Logging

All operations are logged with:
- Request parameters
- Tests loaded
- Rules matched
- Final urgency level
- Evaluation save status

## Example Usage from Client

```typescript
import { supabase } from '@/integrations/supabase/client';

const { data, error } = await supabase.functions.invoke('evaluate-urgency', {
  body: {
    intake_id: 'your-intake-id-here'
  }
});

if (error) {
  console.error('Urgency evaluation failed:', error);
} else {
  console.log('Urgency level:', data.urgency_level);
  console.log('Matched rules:', data.matched_rules);
}
```

## Configuration

The function uses these environment variables:
- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` - Service role key for bypassing RLS

## Notes

- Only active rules are evaluated
- Rules are processed by priority (ascending)
- If no rules match, urgency level is `NORMAL`
- Evaluation is only saved if `intake_id` is provided
