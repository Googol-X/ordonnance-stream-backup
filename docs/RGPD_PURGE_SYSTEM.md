# RGPD Purge and Anonymization System

This document describes the new RGPD-compliant data purge and anonymization system.

## Overview

The system provides automated data retention and anonymization capabilities to comply with RGPD/GDPR requirements:

- **Daily Purge (7 days)**: Removes completed/failed data older than 7 days
- **Weekly Purge (30 days)**: Removes completed/failed data older than 30 days  
- **Manual Anonymization**: Anonymize PII data for specific intake records
- **Audit Trail**: All operations logged in `rgpd_audit` table

## Components

### 1. Database Table: `rgpd_audit`

Tracks all anonymization and purge operations.

**Columns:**
- `id` - Unique identifier
- `operation_type` - Type: `anonymize`, `purge_7d`, `purge_30d`
- `intake_id` - Related intake (for anonymize operations)
- `doc_id` - Related document
- `executed_at` - Timestamp of operation
- `executed_by` - User who triggered (NULL for automated)
- `records_affected` - Number of records affected
- `tables_affected` - Array of table names affected
- `reason` - Reason for operation
- `metadata` - Additional operation details (JSON)

### 2. SQL Functions

#### `anonymize_pii(intake_id UUID)`

Anonymizes PII data for a specific intake.

**What it does:**
- Anonymizes `patient_messages` (content, instructions, status)
- Anonymizes `parsing_results` (tests, stats)
- Anonymizes `document_intake` (metadata, filename)
- Logs operation in `rgpd_audit`

**Security:**
- Admin role required
- Service role allowed (for automation)

**Example:**
```sql
SELECT public.anonymize_pii('uuid-here');
```

**Response:**
```json
{
  "success": true,
  "intake_id": "uuid",
  "records_affected": 5,
  "tables_affected": ["patient_messages", "parsing_results", "document_intake"]
}
```

#### `purge_old_data_7d()`

Daily purge of data older than 7 days.

**What it purges:**
- `patient_messages` (DELIVERED or FAILED status)
- `ocr_jobs` (COMPLETED or FAILED status)

**Runs:** Every day at 3:00 AM UTC

**Example:**
```sql
SELECT public.purge_old_data_7d();
```

**Response:**
```json
{
  "success": true,
  "records_purged": 42,
  "tables_affected": ["patient_messages", "ocr_jobs"],
  "cutoff_date": "2024-01-08T03:00:00Z"
}
```

#### `purge_old_data_30d()`

Weekly purge of data older than 30 days.

**What it purges:**
- `parsing_results` (COMPLETED or FAILED status)
- `urgency_evaluations` (all records)
- `document_intake` (COMPLETED or FAILED status)

**Runs:** Every Sunday at 2:00 AM UTC

**Example:**
```sql
SELECT public.purge_old_data_30d();
```

**Response:**
```json
{
  "success": true,
  "records_purged": 156,
  "tables_affected": ["parsing_results", "urgency_evaluations", "document_intake"],
  "cutoff_date": "2023-12-15T02:00:00Z"
}
```

### 3. Cron Jobs

#### Daily Purge (7 days)
- **Name:** `rgpd-daily-purge-7d`
- **Schedule:** `0 3 * * *` (3:00 AM UTC daily)
- **Function:** `purge_old_data_7d()`

#### Weekly Purge (30 days)
- **Name:** `rgpd-weekly-purge-30d`
- **Schedule:** `0 2 * * 0` (2:00 AM UTC on Sundays)
- **Function:** `purge_old_data_30d()`

## Usage

### Manual Anonymization

From SQL:
```sql
SELECT public.anonymize_pii('intake-uuid-here');
```

From Edge Function (create if needed):
```typescript
const { data, error } = await supabase.rpc('anonymize_pii', {
  _intake_id: 'intake-uuid-here'
});
```

### Manual Purge Trigger

From SQL:
```sql
-- Trigger 7-day purge manually
SELECT public.purge_old_data_7d();

-- Trigger 30-day purge manually
SELECT public.purge_old_data_30d();
```

### View Audit Trail

```sql
-- All operations
SELECT * FROM public.rgpd_audit 
ORDER BY executed_at DESC 
LIMIT 50;

-- Anonymization operations only
SELECT * FROM public.rgpd_audit 
WHERE operation_type = 'anonymize'
ORDER BY executed_at DESC;

-- Recent purges
SELECT * FROM public.rgpd_audit 
WHERE operation_type IN ('purge_7d', 'purge_30d')
ORDER BY executed_at DESC;
```

## Monitoring

### Check Cron Job Status

```sql
-- View all cron jobs
SELECT jobid, jobname, schedule, active 
FROM cron.job 
WHERE jobname LIKE 'rgpd%';

-- View recent cron runs
SELECT * FROM cron.job_run_details 
WHERE jobid IN (
  SELECT jobid FROM cron.job WHERE jobname LIKE 'rgpd%'
)
ORDER BY start_time DESC 
LIMIT 10;
```

### Monitor Purge Effectiveness

```sql
-- Records by age (check what will be purged)
SELECT 
  '< 7 days' as age_range,
  COUNT(*) as patient_messages_count
FROM public.patient_messages 
WHERE created_at >= NOW() - INTERVAL '7 days'

UNION ALL

SELECT 
  '7-30 days' as age_range,
  COUNT(*) as patient_messages_count
FROM public.patient_messages 
WHERE created_at < NOW() - INTERVAL '7 days'
  AND created_at >= NOW() - INTERVAL '30 days'

UNION ALL

SELECT 
  '> 30 days' as age_range,
  COUNT(*) as patient_messages_count
FROM public.patient_messages 
WHERE created_at < NOW() - INTERVAL '30 days';
```

## Data Retention Policy

| Table | Retention Period | Purge Method |
|-------|------------------|--------------|
| `patient_messages` | 7 days | Daily purge (DELIVERED/FAILED only) |
| `ocr_jobs` | 7 days | Daily purge (COMPLETED/FAILED only) |
| `parsing_results` | 30 days | Weekly purge (COMPLETED/FAILED only) |
| `urgency_evaluations` | 30 days | Weekly purge (all records) |
| `document_intake` | 30 days | Weekly purge (COMPLETED/FAILED only) |
| `rgpd_audit` | Indefinite | Manual cleanup if needed |

## Security

- All functions use `SECURITY DEFINER` with `search_path = public`
- Admin role required for manual operations
- Service role allowed for automated operations
- All operations logged in audit table
- RLS policies protect audit data (admin read-only)

## Troubleshooting

### Cron Job Not Running

1. Check if job is active:
```sql
SELECT * FROM cron.job WHERE jobname LIKE 'rgpd%';
```

2. Check recent errors:
```sql
SELECT * FROM cron.job_run_details 
WHERE status = 'failed' 
  AND jobid IN (SELECT jobid FROM cron.job WHERE jobname LIKE 'rgpd%')
ORDER BY start_time DESC;
```

3. Manually trigger to test:
```sql
SELECT public.purge_old_data_7d();
```

### No Records Purged

This is normal if:
- No records meet age criteria
- Records are still in PENDING status
- All matching records already purged

Check audit logs:
```sql
SELECT * FROM public.rgpd_audit 
WHERE operation_type = 'purge_7d'
ORDER BY executed_at DESC 
LIMIT 1;
```

## Compliance Notes

- **RGPD Article 5(1)(e)**: Storage limitation principle
- **RGPD Article 17**: Right to erasure (anonymization)
- **RGPD Article 30**: Records of processing activities (audit trail)

This system helps maintain compliance with these requirements by:
1. Automatically purging old data
2. Providing anonymization capabilities
3. Maintaining comprehensive audit trail
4. Respecting data minimization principles

## Future Enhancements

Potential improvements:
- Configurable retention periods via environment variables
- Email notifications for purge operations
- More granular purge policies per data type
- Automated anonymization based on triggers
- Integration with GDPR deletion requests
