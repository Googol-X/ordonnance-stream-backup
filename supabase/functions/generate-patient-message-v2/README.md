# Generate Patient Message V2 Edge Function

This Edge Function generates deterministic patient messages based on urgency levels using predefined templates. This is a new implementation that doesn't modify existing message generation logic.

## Features

- ✅ Deterministic message templates for each urgency level
- ✅ Load urgency evaluation and test data automatically
- ✅ Generate messages with test summaries
- ✅ Save to `patient_messages` table
- ✅ Support for categorized instructions
- ✅ Flexible input options

## API Usage

### Endpoint
```
POST /generate-patient-message-v2
```

### Request Body Options

**Option 1: Using urgency_evaluation_id**
```json
{
  "urgency_evaluation_id": "uuid-here",
  "patient_name": "Jean Dupont"
}
```

**Option 2: Using intake_id**
```json
{
  "intake_id": "uuid-here",
  "patient_name": "Marie Martin"
}
```

**Option 3: Direct generation (no save)**
```json
{
  "urgency_level": "U1",
  "tests": [
    {
      "canonical_name": "Troponine",
      "test_key": "troponine"
    }
  ],
  "patient_name": "Pierre Durand"
}
```

**Option 4: With parsing_result_id**
```json
{
  "intake_id": "uuid-here",
  "parsing_result_id": "uuid-here",
  "patient_name": "Sophie Bernard"
}
```

### Response

**Success (with save):**
```json
{
  "success": true,
  "message_id": "uuid-here",
  "message_content": "Bonjour Jean Dupont,\n\n🚨 URGENT - Votre analyse nécessite...",
  "urgency_level": "U1",
  "tests_count": 5
}
```

**Success (without save):**
```json
{
  "success": true,
  "message_content": "Bonjour Marie Martin,\n\n✅ Votre analyse est disponible...",
  "urgency_level": "NORMAL",
  "tests_count": 3
}
```

**Error:**
```json
{
  "success": false,
  "error": "Error message"
}
```

## Message Templates

### U1 - Critical/Emergency
```
🚨 URGENT - Votre analyse nécessite une attention immédiate.
Veuillez contacter immédiatement votre médecin ou vous rendre aux urgences.
⏱️ Action requise : IMMÉDIATEMENT
```

### U2 - High Priority
```
⚠️ IMPORTANT - Votre analyse nécessite une attention rapide.
Veuillez prendre rendez-vous avec votre médecin dans les prochains jours.
⏱️ Action recommandée : sous 48-72 heures
```

### U3 - Medium Priority
```
📋 Votre analyse est disponible.
Nous vous recommandons de consulter votre médecin pour discuter des résultats.
⏱️ Action recommandée : dans la semaine
```

### NORMAL - Standard
```
✅ Votre analyse est disponible.
Les résultats sont disponibles. Consultez votre médecin selon votre convenance.
⏱️ Aucune urgence détectée
```

## Message Structure

Each generated message includes:

1. **Greeting** - Personalized with patient name
2. **Urgency Level** - Clear indicator with emoji
3. **Test Summary** - List of tests performed (up to 5 shown)
4. **Instructions** - Action to take based on urgency
5. **Categorized Instructions** - Pre-analytical instructions if available
6. **Timeline** - When to take action
7. **Closing** - Professional sign-off

## Database Integration

### patient_messages Table
Messages are saved with:
- `intake_id` - Link to document intake
- `parsing_result_id` - Link to parsing results
- `urgency_evaluation_id` - Link to urgency evaluation
- `message_type` - Set to 'instructions'
- `message_content` - Generated message text
- `categorized_instructions` - Structured instructions
- `delivery_status` - Set to 'PENDING'

## Example Generated Messages

### U1 Example
```
Bonjour Jean Dupont,

🚨 URGENT - Votre analyse nécessite une attention immédiate.

Analyses effectuées (3):
- Troponine
- D-dimères
- CRP

Veuillez contacter immédiatement votre médecin ou vous rendre aux urgences.

⏱️ Action requise : IMMÉDIATEMENT

Ne tardez pas. Votre santé est prioritaire.
```

### NORMAL Example
```
Bonjour Marie Martin,

✅ Votre analyse est disponible.

Analyses effectuées (2):
- Glycémie
- Cholestérol

Les résultats sont disponibles. Consultez votre médecin selon votre convenance.

⏱️ Aucune urgence détectée

Merci de votre confiance.
```

## Error Handling

- Missing required data → 400 error
- Database errors → 400 error with message
- Invalid urgency level → Falls back to NORMAL

## Logging

All operations are logged with:
- Request parameters
- Data loading status
- Message generation
- Save operation result

## Example Usage from Client

```typescript
import { supabase } from '@/integrations/supabase/client';

const { data, error } = await supabase.functions.invoke('generate-patient-message-v2', {
  body: {
    intake_id: 'your-intake-id-here',
    patient_name: 'Jean Dupont'
  }
});

if (error) {
  console.error('Message generation failed:', error);
} else {
  console.log('Message generated:', data.message_content);
  console.log('Message ID:', data.message_id);
}
```

## Configuration

The function uses these environment variables:
- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` - Service role key for bypassing RLS

## Workflow Integration

This function integrates with:
1. **evaluate-urgency** - Uses urgency evaluation results
2. **parse-lab-report** - Uses parsed test data
3. **patient_messages** table - Stores generated messages

Typical pipeline:
```
run-ocr-job → parse-lab-report → evaluate-urgency → generate-patient-message-v2 → notify-patient
```

## Differences from V1

This V2 implementation:
- Uses simpler, deterministic templates
- Focuses on urgency-based messaging
- Does not modify existing message generation logic
- Can run in parallel with V1 without conflicts

## Notes

- Messages are deterministic based on urgency level
- Patient name defaults to "Madame/Monsieur" if not provided
- Test summary shows up to 5 tests, then "X autres"
- Message is only saved if `intake_id` is provided
- All messages are in French
- Does not interfere with existing `generate-patient-message` function
