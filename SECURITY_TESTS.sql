-- ============================================================================
-- SECURITY VALIDATION TESTS - PREPROD
-- ============================================================================
-- Run these tests to verify RLS policies and authorization controls
-- Expected: All unauthorized attempts should FAIL with permission errors
-- ============================================================================

-- ============================================================================
-- TEST 1: system_alerts RLS - Reviewer CANNOT write
-- ============================================================================
-- Setup: Create test reviewer user (run as admin)
-- Expected: INSERT should fail due to RLS policy

-- Test reviewer trying to insert alert
SET ROLE reviewer;
INSERT INTO system_alerts (alert_type, severity, message, details_json)
VALUES ('test_alert', 'HIGH', 'Test from reviewer', '{}');
-- Expected: ERROR - new row violates row-level security policy

-- Test reviewer trying to update alert
UPDATE system_alerts 
SET resolved = true 
WHERE id = (SELECT id FROM system_alerts LIMIT 1);
-- Expected: ERROR - new row violates row-level security policy

-- Test reviewer trying to delete alert
DELETE FROM system_alerts 
WHERE id = (SELECT id FROM system_alerts LIMIT 1);
-- Expected: ERROR - new row violates row-level security policy

-- ============================================================================
-- TEST 2: system_alerts RLS - Reviewer CAN read
-- ============================================================================
SET ROLE reviewer;
SELECT id, alert_type, severity, message, created_at_utc 
FROM system_alerts 
LIMIT 5;
-- Expected: SUCCESS - returns rows

-- ============================================================================
-- TEST 3: system_alerts RLS - Operator CAN read
-- ============================================================================
SET ROLE operator;
SELECT id, alert_type, severity, message, created_at_utc 
FROM system_alerts 
LIMIT 5;
-- Expected: SUCCESS - returns rows

-- ============================================================================
-- TEST 4: system_alerts RLS - Admin CAN write
-- ============================================================================
SET ROLE admin;
INSERT INTO system_alerts (alert_type, severity, message, details_json)
VALUES ('test_admin_alert', 'MEDIUM', 'Test from admin', '{"test": true}');
-- Expected: SUCCESS - 1 row inserted

UPDATE system_alerts 
SET resolved = true 
WHERE alert_type = 'test_admin_alert';
-- Expected: SUCCESS - 1 row updated

DELETE FROM system_alerts 
WHERE alert_type = 'test_admin_alert';
-- Expected: SUCCESS - 1 row deleted

-- ============================================================================
-- TEST 5: Audit log verification
-- ============================================================================
-- Verify that system_alerts changes are audited
SELECT 
  action,
  resource_type,
  metadata->>'alert_type' as alert_type,
  created_at_utc
FROM audit_logs
WHERE resource_type = 'system_alerts'
ORDER BY created_at_utc DESC
LIMIT 10;
-- Expected: Shows audit trail of system_alerts modifications

-- ============================================================================
-- TEST 6: SECURITY DEFINER functions - Authorization checks
-- ============================================================================

-- Test get_pipeline_stats without admin/operator role
SET ROLE reviewer;
SELECT * FROM get_pipeline_stats(50);
-- Expected: ERROR - Unauthorized: admin or operator role required

-- Test calculate_kpis without admin role
SET ROLE reviewer;
SELECT * FROM calculate_kpis(NOW() - INTERVAL '7 days', NOW());
-- Expected: ERROR - Unauthorized: admin role required for KPI access

-- Test cleanup function without admin role
SET ROLE reviewer;
SELECT cleanup_old_realtime_ingestions();
-- Expected: ERROR - Unauthorized: admin role required

-- ============================================================================
-- TEST 7: Document access control
-- ============================================================================

-- Test accessing dossier without document_access grant
-- Create test document and reviewer without access
INSERT INTO ingestions (doc_id, storage_uri, ocr_vendor, status)
VALUES ('TEST-DOC-001', 'test/path', 'test', 'SUCCESS');

-- Try to access without grant (as reviewer without document_access)
SET ROLE reviewer;
SELECT * FROM dossiers_patient WHERE doc_id = 'TEST-DOC-001';
-- Expected: Returns 0 rows (RLS blocks access)

-- Grant access and retry
SET ROLE admin;
INSERT INTO document_access (doc_id, user_id, access_type)
VALUES ('TEST-DOC-001', '<reviewer_user_id>', 'review');

SET ROLE reviewer;
SELECT * FROM dossiers_patient WHERE doc_id = 'TEST-DOC-001';
-- Expected: Returns the document (access granted)

-- Cleanup
SET ROLE admin;
DELETE FROM document_access WHERE doc_id = 'TEST-DOC-001';
DELETE FROM ingestions WHERE doc_id = 'TEST-DOC-001';

-- ============================================================================
-- SUMMARY QUERY: Count RLS policies per critical table
-- ============================================================================
SELECT 
  schemaname,
  tablename,
  COUNT(*) as policy_count,
  ARRAY_AGG(policyname) as policies
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'system_alerts',
    'dossiers_patient',
    'ingestions',
    'parsed_tests',
    'rules_outputs',
    'ocr_payloads',
    'patients',
    'audit_logs'
  )
GROUP BY schemaname, tablename
ORDER BY tablename;
-- Expected: Each table should have multiple policies

-- ============================================================================
-- RESET
-- ============================================================================
RESET ROLE;
