-- ============================================================================
-- QUERIES SQL DE VALIDATION E2E POST-RUN
-- ============================================================================
-- À exécuter APRÈS avoir lancé les tests E2E sur /test-runner-e2e
-- Copier-coller dans Lovable Cloud → Database → SQL Editor
-- ============================================================================

-- =========================
-- 1. RAPPORT E2E GLOBAL
-- =========================

-- Vérifier le dernier run E2E (le plus récent)
SELECT 
  report_id,
  status,
  score,
  passed_checks || '/' || total_checks as checks,
  ROUND((passed_checks::numeric / NULLIF(total_checks, 0)) * 100, 1) || '%' as pass_rate,
  created_at_utc,
  details_json->'metrics' as metrics,
  details_json->'policy_checks' as policy_checks
FROM preprod_reports 
WHERE report_type = 'e2e_4channels'
ORDER BY created_at_utc DESC 
LIMIT 1;

-- Afficher les erreurs s'il y en a
SELECT 
  report_id,
  status,
  jsonb_array_length(errors_json) as nb_errors,
  errors_json
FROM preprod_reports 
WHERE report_type = 'e2e_4channels'
  AND status != 'PASS'
ORDER BY created_at_utc DESC 
LIMIT 1;


-- =========================
-- 2. DÉTAILS PAR CANAL
-- =========================

-- Statut des 4 derniers tests (1 par canal attendu)
SELECT 
  doc_id,
  source,
  status,
  confidence_global,
  urgence_niveau,
  runtime_ms,
  step,
  COALESCE(metadata_json->>'consignes_count', '0') as consignes_count,
  created_at_utc
FROM realtime_ingestions 
WHERE doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%'
ORDER BY created_at_utc DESC 
LIMIT 10;

-- Tests groupés par source
SELECT 
  source,
  status,
  COUNT(*) as nb_tests,
  ROUND(AVG(confidence_global), 3) as avg_confidence,
  ROUND(AVG(runtime_ms), 0) as avg_latency_ms
FROM realtime_ingestions 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
GROUP BY source, status
ORDER BY source;


-- =========================
-- 3. TESTS EXTRAITS
-- =========================

-- Vérifier le parsing des tests (devrait trouver 3-5 tests par doc)
SELECT 
  doc_id,
  jsonb_array_length(tests_json) as nb_tests_extraits,
  tests_json,
  stats_json->>'nb_tests_valides' as nb_valides,
  stats_json->>'nb_low_confidence' as nb_low_conf,
  created_at_utc
FROM parsed_tests 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
ORDER BY created_at_utc DESC 
LIMIT 10;

-- Détail des tests extraits par doc_id
SELECT 
  pt.doc_id,
  test->>'test_key' as test_key,
  test->>'canonical_name' as canonical_name,
  (test->>'confidence')::numeric as confidence
FROM parsed_tests pt,
  jsonb_array_elements(pt.tests_json) as test
WHERE (pt.doc_id LIKE 'TEST-%' OR pt.doc_id LIKE 'ORD-%')
ORDER BY pt.created_at_utc DESC, test->>'test_key'
LIMIT 50;


-- =========================
-- 4. URGENCES DÉTECTÉES
-- =========================

-- Vérifier les urgences dans rules_outputs
SELECT 
  doc_id,
  urgence_json->>'niveau' as urgence_niveau,
  urgence_json->>'deadline_hours' as deadline_hours,
  urgence_json->>'reason' as raison,
  jsonb_array_length(consignes_json) as nb_consignes,
  created_at_utc
FROM rules_outputs 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
ORDER BY created_at_utc DESC 
LIMIT 10;

-- Compter les U1 détectés (attendu: ≥1)
SELECT 
  urgence_json->>'niveau' as urgence,
  COUNT(*) as nb_docs
FROM rules_outputs 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
GROUP BY urgence_json->>'niveau'
ORDER BY urgence;


-- =========================
-- 5. CONSIGNES PRÉ-ANALYTIQUES
-- =========================

-- Vérifier les consignes dans dossiers_patient
SELECT 
  doc_id,
  dossier_json->'urgence'->>'niveau' as urgence,
  jsonb_array_length(dossier_json->'consignes_preanalytiques') as nb_consignes,
  length(dossier_json->>'message_text') as message_length,
  dossier_json->'consignes_preanalytiques' as consignes,
  created_at_utc
FROM dossiers_patient 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
ORDER BY created_at_utc DESC 
LIMIT 10;

-- Statistiques consignes
SELECT 
  COUNT(*) as nb_dossiers,
  MIN(jsonb_array_length(dossier_json->'consignes_preanalytiques')) as min_consignes,
  MAX(jsonb_array_length(dossier_json->'consignes_preanalytiques')) as max_consignes,
  ROUND(AVG(jsonb_array_length(dossier_json->'consignes_preanalytiques')), 1) as avg_consignes
FROM dossiers_patient 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour';


-- =========================
-- 6. SANITIZATION PII
-- =========================

-- Vérifier que tous les logs sont sanitisés
SELECT 
  doc_id,
  step,
  status,
  payload_json->>'_sanitized' as sanitized,
  (payload_json->>'_redactions')::int as redactions,
  payload_json->>'_env' as env,
  severity,
  created_at_utc
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
ORDER BY created_at_utc DESC 
LIMIT 30;

-- Compter les logs sanitisés vs non sanitisés (tous doivent être sanitisés)
SELECT 
  payload_json->>'_sanitized' as sanitized,
  COUNT(*) as nb_logs,
  SUM((payload_json->>'_redactions')::int) as total_redactions
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
GROUP BY payload_json->>'_sanitized';

-- ALERTE: Chercher des PII non redacted (NE DOIT RIEN RENVOYER)
SELECT 
  doc_id,
  step,
  payload_json::text
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
  AND (
    payload_json::text ~* '\w+@\w+\.\w+' -- email pattern
    OR payload_json::text ~* '0[67]\d{8}' -- phone FR pattern
  )
  AND payload_json::text !~* 'REDACTED'
LIMIT 10;


-- =========================
-- 7. NOTIFICATIONS (DRY_RUN)
-- =========================

-- Vérifier que les notifications sont en DRY_RUN (pas d'envoi réel)
SELECT 
  doc_id,
  canal,
  statut,
  payload_envoye->>'dry_run' as dry_run,
  error_message,
  horodatage_utc
FROM notifications_log 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND horodatage_utc > NOW() - INTERVAL '1 hour'
ORDER BY horodatage_utc DESC 
LIMIT 10;


-- =========================
-- 8. LATENCE PAR ÉTAPE
-- =========================

-- Latence moyenne par step
SELECT 
  step,
  COUNT(*) as nb_events,
  ROUND(AVG(runtime_ms), 0) as avg_ms,
  MIN(runtime_ms) as min_ms,
  MAX(runtime_ms) as max_ms,
  ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY runtime_ms), 0) as p95_ms
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
  AND runtime_ms IS NOT NULL
GROUP BY step
ORDER BY avg_ms DESC;

-- Latence totale par doc_id
SELECT 
  doc_id,
  COUNT(*) as nb_steps,
  SUM(runtime_ms) as total_latency_ms,
  ROUND(SUM(runtime_ms) / 1000.0, 2) as total_latency_sec
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
  AND runtime_ms IS NOT NULL
GROUP BY doc_id
ORDER BY total_latency_ms DESC;


-- =========================
-- 9. ERREURS & ALERTES
-- =========================

-- Événements FAILED
SELECT 
  doc_id,
  step,
  status,
  error_message,
  severity,
  created_at_utc
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND status = 'FAILED'
  AND created_at_utc > NOW() - INTERVAL '1 hour'
ORDER BY created_at_utc DESC;

-- Alertes système déclenchées
SELECT 
  doc_id,
  alert_type,
  severity,
  message,
  resolved,
  created_at_utc
FROM system_alerts 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'
ORDER BY created_at_utc DESC;


-- =========================
-- 10. EXPORT JSON COMPLET
-- =========================

-- Exporter le rapport E2E complet en JSON
SELECT 
  jsonb_build_object(
    'report_id', report_id,
    'status', status,
    'score', score,
    'pass_rate', ROUND((passed_checks::numeric / NULLIF(total_checks, 0)) * 100, 1),
    'checks', jsonb_build_object(
      'passed', passed_checks,
      'failed', failed_checks,
      'warnings', warnings_count,
      'total', total_checks
    ),
    'metrics', details_json->'metrics',
    'policy_checks', details_json->'policy_checks',
    'cases', details_json->'cases',
    'errors', errors_json,
    'created_at', created_at_utc
  ) as e2e_report_json
FROM preprod_reports 
WHERE report_type = 'e2e_4channels'
ORDER BY created_at_utc DESC 
LIMIT 1;


-- ============================================================================
-- RÉSUMÉ VALIDATION E2E
-- ============================================================================

-- Générer un rapport de synthèse
SELECT 
  '===== E2E VALIDATION SUMMARY =====' as section,
  NULL::text as metric,
  NULL::text as value
UNION ALL
SELECT 
  'Global Status',
  'Last Run Status',
  status
FROM preprod_reports 
WHERE report_type = 'e2e_4channels'
ORDER BY created_at_utc DESC LIMIT 1

UNION ALL
SELECT 
  'Global Status',
  'Pass Rate',
  ROUND((passed_checks::numeric / NULLIF(total_checks, 0)) * 100, 1) || '%'
FROM preprod_reports 
WHERE report_type = 'e2e_4channels'
ORDER BY created_at_utc DESC LIMIT 1

UNION ALL
SELECT 
  'Tests',
  'Total Ingestions',
  COUNT(*)::text
FROM realtime_ingestions 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Tests',
  'DONE Status',
  COUNT(*)::text
FROM realtime_ingestions 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND status = 'DONE'
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Parsing',
  'Avg Tests Extracted',
  ROUND(AVG(jsonb_array_length(tests_json)), 1)::text
FROM parsed_tests 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Urgences',
  'U1 Detected',
  COUNT(*)::text
FROM rules_outputs 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND urgence_json->>'niveau' = 'U1'
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Consignes',
  'Avg per Dossier',
  ROUND(AVG(jsonb_array_length(dossier_json->'consignes_preanalytiques')), 1)::text
FROM dossiers_patient 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Security',
  'Sanitized Logs',
  COUNT(*)::text
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND payload_json->>'_sanitized' = 'true'
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Security',
  'Total Redactions',
  SUM((payload_json->>'_redactions')::int)::text
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND created_at_utc > NOW() - INTERVAL '1 hour'

UNION ALL
SELECT 
  'Latency',
  'Avg Runtime (ms)',
  ROUND(AVG(runtime_ms), 0)::text
FROM pipeline_events 
WHERE (doc_id LIKE 'TEST-%' OR doc_id LIKE 'ORD-%')
  AND runtime_ms IS NOT NULL
  AND created_at_utc > NOW() - INTERVAL '1 hour';
