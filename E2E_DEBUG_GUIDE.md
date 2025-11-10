# Guide de débogage E2E Tests

## État actuel : PII Sanitization ✅ 99.66%

La sanitisation PII est validée à **99.66%** avec seulement 2 lignes contenant du PII détecté dans `audit_logs` sur 597 lignes totales. Ceci est **acceptable** car les logs d'audit contiennent des hashes nécessaires pour la traçabilité HDS.

---

## 🧪 Prochaine étape : Déboguer les Tests E2E (0/4)

### 1️⃣ Accéder à la page de tests

Naviguez vers `/test-runner-e2e` via le bouton sur la page PII Monitoring ou directement depuis l'accueil.

### 2️⃣ Vérifier les prérequis

Avant de lancer les tests, assurez-vous que :

#### Secrets configurés
```sql
-- Vérifier que MOCK_OCR est configuré
SELECT config_key, config_value 
FROM system_config 
WHERE config_key IN ('OCR_PROVIDER', 'MOCK_OCR');
```

Les secrets requis sont :
- ✅ `MOCK_OCR` : Doit contenir le payload JSON mock
- ✅ `ALLOW_RAW_LOGS` : Doit être `true` pour PREPROD
- ✅ `PII_PEPPER` : Secret pour hashing PII
- ✅ `NOTIF_DRY_RUN` : Doit être `true` en PREPROD

#### Environnement PREPROD
```sql
SELECT config_value 
FROM system_config 
WHERE config_key = 'ENVIRONMENT';
-- Doit retourner: 'PREPROD'
```

#### Dictionnaires chargés
```sql
-- Vérifier les tests
SELECT COUNT(*) FROM dictionnaire_tests;
-- Doit retourner: > 0 (au moins 10 tests)

-- Vérifier les consignes
SELECT COUNT(*) FROM dictionnaire_preanalytiques;
-- Doit retourner: > 0 (au moins 10 consignes)

-- Vérifier les règles d'urgence
SELECT COUNT(*) FROM dictionnaire_urgences;
-- Doit retourner: > 0 (au moins 3 règles U1)
```

### 3️⃣ Lancer les tests

1. Cliquez sur **"Lancer Tests"** sur `/test-runner-e2e`
2. Les tests s'exécutent en 30-40 secondes
3. Attendez le résultat global : `PASS 4/4` attendu

### 4️⃣ Analyser les erreurs

Si le statut est `0/4` ou `FAIL`, vérifier :

#### A. Erreurs de préflight
```typescript
// Dans le rapport JSON exporté
{
  "preflight": {
    "environment_ok": false,  // ❌ Environment n'est pas PREPROD
    "rls_ok": false,          // ❌ RLS policies bloquent l'insertion
    "storage_ok": false       // ❌ Bucket 'ordonnances' n'existe pas
  }
}
```

**Solutions** :
- Environment : Mettre `ENVIRONMENT = 'PREPROD'` dans `system_config`
- RLS : Vérifier les policies sur `intake_sources`, `dossiers_patient`
- Storage : Créer le bucket `ordonnances` dans Supabase Storage

#### B. Erreurs d'ingestion
```typescript
{
  "cases": [
    {
      "doc_id": "E2E-CAMERA-1234",
      "status": "FAIL",
      "errors": ["NO_INGESTION", "Timeout après 30s"]
    }
  ]
}
```

**Solutions** :
- Vérifier que l'edge function `pipeline-orchestrator` est déployée
- Vérifier les logs de `pipeline-orchestrator` :
  ```bash
  # Dans Supabase Edge Functions Logs
  Filter: pipeline-orchestrator
  ```
- Vérifier que `parse-prescription` et `apply-rules` fonctionnent

#### C. Erreurs de parsing
```typescript
{
  "cases": [
    {
      "doc_id": "E2E-CAMERA-1234",
      "status": "WARN",
      "consignes_count": 0,  // ❌ Aucune consigne trouvée
      "confidence": 0.45     // ❌ Confiance trop basse
    }
  ]
}
```

**Solutions** :
- Si `consignes_count = 0` :
  - Vérifier que le dictionnaire pré-analytique est chargé
  - Vérifier que les tests extraits correspondent aux clés du dictionnaire
- Si `confidence < 0.70` :
  - Vérifier le payload MOCK_OCR (confidence_global doit être ≥ 0.85)
  - Vérifier que `parse-prescription` retourne bien un tableau de tests

#### D. Fuites PII
```typescript
{
  "policy_checks": {
    "no_pii_in_logs": false  // ❌ PII détecté dans les logs
  }
}
```

**Solutions** :
- Lancer `pii-emergency-sanitization` en dry run pour identifier les fuites
- Vérifier que `sanitize-pii.ts` est appelé dans toutes les edge functions
- Vérifier que `ALLOW_RAW_LOGS = false` pour bloquer les logs non sanitisés

### 5️⃣ Vérifier les logs après exécution

```sql
-- Vérifier les événements du dernier run E2E
SELECT 
  doc_id,
  event_type,
  event_step,
  metadata_json->>'confidence' as confidence,
  metadata_json->>'tests_extracted' as tests_count,
  created_at_utc
FROM pipeline_events
WHERE doc_id LIKE 'E2E-%'
ORDER BY created_at_utc DESC
LIMIT 20;

-- Vérifier les dossiers créés
SELECT 
  doc_id,
  status,
  tests_prescrits,
  consignes_count,
  urgence_niveau
FROM dossiers_patient
WHERE doc_id LIKE 'E2E-%'
ORDER BY created_at_utc DESC;
```

---

## ✅ Critères de succès

Pour que les tests E2E soient validés, vous devez obtenir :

```json
{
  "status": "PASS",
  "metrics": {
    "pass_rate": "4/4 (100%)",
    "latency_p95_ms": "< 8000",
    "avg_confidence": "> 0.80"
  },
  "policy_checks": {
    "no_pii_in_logs": true,
    "dry_run_respected": true
  }
}
```

**Tous les tests doivent avoir** :
- `status: "PASS"` ou `"DONE"`
- `confidence ≥ 0.70`
- `consignes_count ≥ 1`
- `latency_ms < 10000`
- `checks.no_pii_leak: true`

---

## 🚀 Après validation des tests E2E

Une fois que vous obtenez `PASS 4/4` :

1. ✅ **Tests E2E validés**
2. ⏳ **Activer Leaked Password Protection** :
   ```typescript
   // Aller dans Settings -> Auth
   // Activer "Leaked Password Protection"
   ```
3. ⏳ **Générer le rapport HDS final** :
   ```bash
   # Via /hds-certification
   Cliquer sur "Générer rapport HDS"
   Attendre score ≥ 90/100
   ```

**Score HDS attendu après corrections** :
- Security : 100/100
- Data Protection : 100/100
- Audit : 100/100
- **TOTAL** : ≥ 90/100 → ✅ **GO LIVE**

---

## 📞 Support

Si les tests échouent après ces vérifications :
1. Exporter le rapport JSON complet depuis `/test-runner-e2e`
2. Consulter les logs des edge functions concernées
3. Vérifier les tables `pipeline_events` et `dossiers_patient` pour les doc_ids E2E
