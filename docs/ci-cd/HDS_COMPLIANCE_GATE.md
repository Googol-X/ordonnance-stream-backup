# 🚦 HDS Compliance Gate - CI/CD Integration

## Vue d'ensemble

Le **HDS Compliance Gate** est un point de contrôle automatisé dans le pipeline CI/CD qui valide la conformité HDS avant tout déploiement en production.

## Architecture

```mermaid
graph TD
    A[Push to main/production] --> B[CI/CD Pipeline Start]
    B --> C[HDS Compliance Gate]
    C --> D{Score ≥ 90?}
    D -->|Yes| E{HDS_LOCKED = true?}
    D -->|No| F[❌ BLOCKED]
    E -->|Yes| G{No Critical Alerts?}
    E -->|No| F
    G -->|Yes| H[✅ PASSED]
    G -->|No| F
    H --> I[Create Tag v-HDS_PRODUCTION-DATE]
    I --> J[Commit Certification]
    J --> K[Deploy to Production]
    F --> L[Send Alert]
    L --> M[Block Deployment]
```

## Critères de Validation

Le gate vérifie automatiquement:

### 1. Score HDS ≥ 90
```sql
SELECT score FROM hds_audit_manual_runs 
ORDER BY executed_at DESC LIMIT 1;
```
- **Seuil**: 90/100
- **Blocker**: Oui si < 90

### 2. Absence de SECURITY DEFINER non autorisé
```sql
SELECT COUNT(*) FROM pg_views 
WHERE schemaname = 'public' 
AND NOT (reloptions && ARRAY['security_invoker=true']);
```
- **Seuil**: 0
- **Blocker**: Oui si > 0

### 3. HDS_LOCKED = true
```sql
SELECT config_value FROM system_config 
WHERE config_key = 'HDS_LOCKED';
```
- **Valeur attendue**: `true`
- **Blocker**: Oui si `false`

### 4. Alertes critiques résolues
```sql
SELECT COUNT(*) FROM system_alerts 
WHERE resolved = false AND severity = 'CRITICAL';
```
- **Seuil**: 0
- **Blocker**: Oui si > 0

### 5. HDS_COMPLIANT_PRODUCTION = true
```sql
SELECT config_value FROM system_config 
WHERE config_key = 'HDS_COMPLIANT_PRODUCTION';
```
- **Valeur attendue**: `true`
- **Blocker**: Oui si `false`

### 6. Tests E2E récents (Warning)
```sql
SELECT pass_rate FROM preprod_reports 
WHERE report_type = 'e2e_4channels' 
ORDER BY created_at_utc DESC LIMIT 1;
```
- **Seuil**: 95%
- **Blocker**: Non (Warning seulement)

## Configuration GitHub Actions

### Fichier: `.github/workflows/hds-compliance-gate.yml`

```yaml
name: HDS Compliance Gate

on:
  push:
    branches: [main, production]
  pull_request:
    branches: [main, production]

jobs:
  hds-compliance-check:
    runs-on: ubuntu-latest
    steps:
      - name: HDS Gate Check
        run: |
          curl -X POST \
            "${{ secrets.SUPABASE_URL }}/functions/v1/hds-compliance-gate" \
            -H "Authorization: Bearer ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}"
```

### Secrets Requis

Configurer dans GitHub Settings > Secrets:

- `SUPABASE_URL`: URL du projet Supabase
- `SUPABASE_SERVICE_ROLE_KEY`: Clé service role

## Edge Function: `hds-compliance-gate`

### Endpoint
```
POST /functions/v1/hds-compliance-gate
```

### Response Format
```json
{
  "gate_status": "PASS|BLOCKED|ERROR",
  "passed": true,
  "can_deploy": true,
  "score": 95,
  "blockers": [],
  "warnings": [],
  "checks": {
    "hds_score": { "passed": true, "value": 95 },
    "security_views": { "passed": true },
    "hds_locked": { "passed": true },
    "critical_alerts": { "passed": true, "count": 0 },
    "hds_compliant_production": { "passed": true },
    "e2e_tests": { "passed": true, "pass_rate": 98 }
  },
  "deployment_authorized": true,
  "timestamp": "2025-01-10T12:00:00Z"
}
```

## Actions Automatiques

### En cas de PASS ✅

1. **Création du tag git**
   ```bash
   git tag -a "v-HDS_PRODUCTION-20250110" \
     -m "chore(hds): certification HDS validée - Score: 95/100"
   ```

2. **Commit automatique**
   ```bash
   git commit -m "chore(hds): certification HDS validée et passage en production
   
   Score HDS: 95/100
   Gate passed: true
   Deployment authorized: true"
   ```

3. **Déploiement autorisé**
   - Le pipeline continue vers la production
   - Les services sont déployés
   - Monitoring renforcé activé

### En cas de BLOCKED ❌

1. **Arrêt du pipeline**
   ```bash
   exit 1  # Fail le job CI/CD
   ```

2. **Notification d'échec**
   - GitHub Actions échoue
   - Notification Slack/Email (optionnel)
   - Summary détaillé dans GitHub Actions

3. **Actions requises**
   - Corriger les blockers identifiés
   - Relancer la certification HDS
   - Pousser les corrections

## Intégration Manuelle

### CLI

```bash
# Check HDS compliance
curl -X POST \
  "${SUPABASE_URL}/functions/v1/hds-compliance-gate" \
  -H "Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}" \
  | jq .

# Si passed = true, créer le tag
git tag -a "v-HDS_PRODUCTION-$(date +%Y%m%d)" \
  -m "chore(hds): certification HDS validée"
git push origin --tags
```

### Via UI (Page /hds-certification)

1. Aller sur `/hds-certification`
2. Cliquer sur "Pré-validation" pour tester
3. Si score ≥ 90, cliquer sur "Certifier Production"
4. Le rapport est généré et archivé automatiquement

## Monitoring

### Logs d'Audit

Tous les passages du gate sont tracés dans `audit_logs`:

```sql
SELECT 
  created_at_utc,
  event,
  success,
  details_json->>'gate_status' as status,
  details_json->>'blockers_count' as blockers
FROM audit_logs
WHERE function_name = 'hds-compliance-gate'
ORDER BY created_at_utc DESC
LIMIT 10;
```

### Alertes

En cas de blocage répété (> 3 fois), une alerte est créée:

```sql
INSERT INTO system_alerts (
  alert_type, severity, message
) VALUES (
  'hds_gate_blocked_repeatedly',
  'HIGH',
  'HDS Compliance Gate blocked 3+ times - investigation required'
);
```

## Troubleshooting

### Gate bloqué par score < 90

**Solution**: 
1. Aller sur `/hds-monitoring`
2. Consulter les métriques détaillées
3. Corriger les points faibles identifiés
4. Relancer l'audit trimestriel
5. Revérifier le score

### Gate bloqué par alertes critiques

**Solution**:
```sql
-- Identifier les alertes
SELECT * FROM system_alerts 
WHERE resolved = false AND severity = 'CRITICAL';

-- Résoudre manuellement (après correction)
UPDATE system_alerts 
SET resolved = true, resolved_at_utc = NOW()
WHERE id = '<alert_id>';
```

### Gate bloqué par HDS_LOCKED = false

**Solution**:
```sql
UPDATE system_config 
SET config_value = 'true'
WHERE config_key = 'HDS_LOCKED';
```

### Gate bloqué par HDS_COMPLIANT_PRODUCTION = false

**Solution**:
1. Aller sur `/hds-certification`
2. Cliquer sur "Certifier Production"
3. Cela mettra automatiquement `HDS_COMPLIANT_PRODUCTION = true`

## Maintenance

### Audit Trimestriel

Le gate vérifie la date du dernier audit:

```sql
SELECT executed_at FROM hds_audit_manual_runs
ORDER BY executed_at DESC LIMIT 1;
```

Si > 90 jours, un warning est émis (non bloquant).

### Mise à jour des Seuils

Pour modifier les seuils de validation, éditer:
- `supabase/functions/hds-compliance-gate/index.ts`
- Mettre à jour les constantes de seuils
- Déployer la fonction

## Exemples d'Usage

### Test Local

```bash
# Exécuter le gate localement
supabase functions serve hds-compliance-gate

# Appeler
curl http://localhost:54321/functions/v1/hds-compliance-gate \
  -H "Authorization: Bearer ${SUPABASE_ANON_KEY}" \
  -d '{}'
```

### Dans une PR

Le gate s'exécute automatiquement sur chaque PR vers `main` ou `production`.

### Manuel avant déploiement

```bash
# Vérifier avant de merger
./scripts/check-hds-compliance.sh

# Si OK, merger
git merge feature-branch
git push origin main
```

## Références

- [HDS Checklist](../production/GO_LIVE_HDS_CHECKLIST.md)
- [Security Tests](../../SECURITY_TESTS.sql)
- [HDS Monitoring](../../src/pages/HDSMonitoring.tsx)
- [Certification UI](../../src/pages/HDSCertification.tsx)
