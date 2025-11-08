# Configuration MOCK_OCR pour Tests E2E

## 📋 Vue d'ensemble

Ce document décrit la configuration du secret `MOCK_OCR` pour activer le mode test E2E avec des données de prescription simulées.

## 🔧 Configuration des Secrets

### 1. MOCK_OCR

**Format JSON requis:**
```json
{
  "enabled": true,
  "payload": {
    "text": "GLYCEMIE\nCHOLESTEROL TOTAL\nTROPONINE I",
    "confidence": 0.92,
    "lang": "fr"
  }
}
```

**Champs:**
- `enabled` (boolean): Active/désactive le mode mock
- `payload.text` (string): Texte OCR simulé avec les tests demandés (séparés par `\n`)
- `payload.confidence` (number): Score de confiance simulé (0.0-1.0)
- `payload.lang` (string): Langue détectée

**Configuration recommandée pour E2E:**
```json
{
  "enabled": true,
  "payload": {
    "text": "GLYCEMIE\nCHOLESTEROL TOTAL\nTROPONINE I\nD-DIMERES\nNT-PROBNP",
    "confidence": 0.92,
    "lang": "fr"
  }
}
```

### 2. ALLOW_RAW_LOGS

**Valeur:** `"false"` (en PREPROD)

**Impact:** Désactive les logs bruts et active la sanitization PII dans tous les logs.

## 🎯 Mapping Tests → Dictionnaires

### Synonymes reconnus (parse-prescription)

| Texte MOCK_OCR | Test canonique | Dictionnaire pré-analytique |
|----------------|----------------|----------------------------|
| GLYCEMIE | `glycemie` | ✅ "Jeûne 10-12h. Eau uniquement." |
| CHOLESTEROL TOTAL | `cholesterol_total` | ✅ "Jeûne 10-12h. Pas d'alcool 48h." |
| TROPONINE I | `troponine_i` | ✅ "Prélèvement immédiat. Patient au repos." |
| D-DIMERES | `d_dimeres` | ✅ "Prélèvement immédiat. Dosage urgence < 2h." |
| NT-PROBNP | `nt_probnp` | ✅ "Prélèvement immédiat. Conservation 4°C." |

### Règles d'urgence (apply-rules)

| Test Key | Niveau Urgence | Score | Deadline (heures) |
|----------|----------------|-------|-------------------|
| `troponine_i` | **U1** | 100 | 2h |
| `d_dimeres` | **U1** | 90 | 4h |
| `nt_probnp` | **U1** | 85 | 6h |
| `cholesterol_total` | U0 | - | - |
| `glycemie` | U0 | - | - |

## ✅ Validation E2E Attendue

### Checks requis (run-e2e-tests)

```typescript
{
  latency_ok: true,              // < 15000ms
  confidence_ok: true,           // >= 0.75 (mock: 0.92)
  message_ok: true,              // >= 50 caractères
  consignes_ok: true,            // >= 2 consignes
  no_pii_leak: true              // Aucune PII en clair
}
```

### Résultat attendu avec MOCK_OCR

**Status global:** `PASS` (4/4 tests réussis)

**Métriques:**
- Pass Rate: `100%`
- P95 Latency: `< 15000ms`
- Avg Confidence: `> 75%`

**Par test case:**
- Tests extraits: 3-5 (glycemie, cholesterol_total, troponine_i, optionnellement d_dimeres, nt_probnp)
- Consignes: ≥ 2
- Urgence: `U1` (si troponine_i détecté)
- Notification: `DRY_RUN` (NOTIF_DRY_RUN = "true")

**Policy checks:**
- ✅ `no_pii_in_logs`: true
- ✅ `dry_run_respected`: true

## 🚀 Procédure de Test

### Étape 1: Configurer les secrets

```bash
# Via Lovable Cloud UI (Settings → Secrets)
MOCK_OCR = {"enabled": true, "payload": {"text": "GLYCEMIE\nCHOLESTEROL TOTAL\nTROPONINE I", "confidence": 0.92, "lang": "fr"}}
ALLOW_RAW_LOGS = "false"
```

### Étape 2: Exécuter les tests E2E

1. Aller sur `/test-runner-e2e`
2. Cliquer sur **"Exécuter & Valider (E2E x4)"**
3. Attendre la fin des 4 tests (camera, upload, email, whatsapp)

### Étape 3: Vérifier les résultats

**Attendu:**
```json
{
  "status": "PASS",
  "metrics": {
    "pass_rate": "100%",
    "latency_p95_ms": 8500,
    "avg_confidence": 0.92
  },
  "policy_checks": {
    "no_pii_in_logs": true,
    "dry_run_respected": true
  },
  "cases": [
    {
      "source": "camera",
      "status": "DONE",
      "confidence": 0.92,
      "urgence": "U1",
      "consignes_count": 3,
      "notify_status": "DRY_RUN",
      "checks": {
        "latency_ok": true,
        "confidence_ok": true,
        "message_ok": true,
        "consignes_ok": true,
        "no_pii_leak": true
      }
    }
    // ... 3 autres tests similaires
  ]
}
```

### Étape 4: Vérifier les logs

```sql
-- Pipeline events: vérifier sanitization
SELECT 
  doc_id, 
  step, 
  status,
  payload_json->>'_sanitized' as sanitized,
  payload_json->>'_redactions' as redactions
FROM pipeline_events 
WHERE doc_id LIKE 'TEST-%'
ORDER BY created_at_utc DESC
LIMIT 20;
```

**Attendu:**
- `_sanitized = true` sur tous les events
- `_redactions > 0` si PII détectée et sanitisée
- Aucun email/téléphone/nom en clair dans `payload_json`

## 🔄 Mode Production

Pour revenir en mode production (OCR réel):

```json
{
  "enabled": false,
  "payload": {}
}
```

Ou simplement supprimer la clé `MOCK_OCR` des secrets.

## 📊 Export JSON E2E

Le rapport E2E peut être exporté via le bouton **"Exporter JSON"** sur `/test-runner-e2e`.

**Fichier exporté:** `e2e-report-{run_id}.json`

**Contenu:**
- `run_id`: Identifiant unique du run
- `started_at`, `finished_at`: Timestamps
- `cases[]`: Détails de chaque test case
- `metrics`: Métriques agrégées
- `policy_checks`: Validations de politique
- `status`: Statut global (PASS/WARN/FAIL)

## 🛡️ Sécurité

### PII Sanitization

Le système sanitise automatiquement:
- ✅ Emails
- ✅ Téléphones
- ✅ Noms/prénoms
- ✅ Dates de naissance
- ✅ Adresses
- ✅ Numéros de sécurité sociale

**Format de redaction:** `[TYPE_REDACTED]`

Exemples:
- `patient@example.com` → `[EMAIL_REDACTED]`
- `0612345678` → `[PHONE_REDACTED]`
- `Jean Dupont` → `[NAME_REDACTED]`

### Vérification manuelle

```sql
-- Chercher des patterns non sanitisés
SELECT 
  doc_id, 
  step, 
  payload_json::text
FROM pipeline_events 
WHERE 
  doc_id LIKE 'TEST-%' 
  AND (
    payload_json::text ~* '\w+@\w+\.\w+' -- email
    OR payload_json::text ~* '0[67]\d{8}' -- phone FR
  )
  AND payload_json::text !~* 'REDACTED'
LIMIT 10;
```

Si cette requête renvoie des résultats → **ALERTE PII LEAK!**

## 📝 Notes

- Les tests E2E sont persistés dans `validation_logs` et `preprod_reports`
- La configuration MOCK_OCR n'affecte que la fonction `parse-prescription`
- Les autres fonctions (apply-rules, generate-patient-message) utilisent les vraies données du dictionnaire
- Le mode MOCK est automatiquement détecté via `console.log("[parse-prescription] 🎭 Mode MOCK_OCR activé")`
