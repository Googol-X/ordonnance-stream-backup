# 🧪 Test Orchestrator E2E - Documentation Complète

## Vue d'Ensemble

Le script `test-orchestrator-e2e.sh` est un outil de test End-to-End exhaustif qui valide le pipeline complet de traitement des documents médicaux à travers **8 scénarios critiques**.

---

## 📊 Scénarios Testés

| # | Scénario | Description | Criticité |
|---|----------|-------------|-----------|
| 1 | **Configuration** | Vérifie la configuration des services externes (GCP, Twilio) | 🔴 Critique |
| 2 | **Happy Path** | Document normal → OCR → Parse → Rules → Notifications | 🔴 Critique |
| 3 | **Urgence U1** | Détection urgence cardiaque + double notification (patient + médecin) | 🔴 Critique |
| 4 | **Retry Logic** | Test de résilience avec retry exponentiel (3 tentatives) | 🟡 Important |
| 5 | **Circuit Breaker** | Protection contre les défaillances en cascade | 🟡 Important |
| 6 | **PII Sanitization** | Vérification anonymisation des données sensibles dans les logs | 🔴 Critique |
| 7 | **RLS Policies** | Isolation des données patient (accès restreint) | 🔴 Critique |
| 8 | **Rollback** | Test du mécanisme de retour sécurisé vers PREPROD | 🟡 Important |

---

## 🚀 Installation et Prérequis

### 1. Installer jq (parser JSON)

```bash
# macOS
brew install jq

# Ubuntu/Debian
sudo apt-get update && sudo apt-get install jq

# CentOS/RHEL
sudo yum install jq

# Alpine Linux
apk add jq
```

### 2. Configurer les variables d'environnement

```bash
# Obligatoire: Clé API interne
export INTERNAL_API_KEY="your-internal-api-key"

# Optionnel: URL Supabase custom (par défaut: projet actuel)
export SUPABASE_URL="https://your-project.supabase.co"
```

### 3. Rendre le script exécutable

```bash
chmod +x scripts/test-orchestrator-e2e.sh
```

---

## 📖 Utilisation

### Lancement Simple

```bash
./scripts/test-orchestrator-e2e.sh
```

### Avec Variables d'Environnement Inline

```bash
INTERNAL_API_KEY="your-key" ./scripts/test-orchestrator-e2e.sh
```

### Mode Debug (logs détaillés)

```bash
bash -x scripts/test-orchestrator-e2e.sh
```

---

## 📋 Sortie du Rapport

### 1. Rapport Terminal (temps réel)

Le script affiche un rapport coloré et structuré directement dans le terminal:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
         RAPPORT DE CONFORMITÉ - PIPELINE ORCHESTRATOR
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Date: 2025-01-15 14:30:22
Tests exécutés: 8
Tests réussis: 7
Tests échoués: 0
Avertissements: 1
Taux de réussite: 87%

DÉTAIL DES TESTS:

  ✓ Configuration
    └─ Tous les services externes sont configurés

  ✓ Happy Path
    └─ Pipeline complet exécuté avec succès

  ✓ Urgence U1
    └─ Détection et notifications multiples OK

  ⚠ Retry Logic
    └─ Configuration retry à vérifier

  ✓ Circuit Breaker
    └─ Circuit breaker actif et fonctionnel

  ✓ PII Sanitization
    └─ Logs anonymisés correctement

  ✓ RLS Policies
    └─ Isolation patient correcte

  ✓ Rollback
    └─ Rollback fonctionnel

═══════════════════════════════════════════════════════════════════
STATUT: ✓ PRODUCTION READY
Le système est prêt pour le déploiement en production.
═══════════════════════════════════════════════════════════════════
```

### 2. Fichier de Rapport

Le rapport est automatiquement enregistré dans un fichier horodaté:

```
orchestrator_test_report_20250115_143022.txt
```

Ce fichier contient le même contenu que le rapport terminal, sans les couleurs.

---

## 🎯 Interprétation des Résultats

### Symboles de Statut

- ✓ (vert) = Test réussi
- ✗ (rouge) = Test échoué
- ⚠ (jaune) = Avertissement (nécessite une validation manuelle)

### Niveaux de Conformité

| Taux de Réussite | Statut | Signification | Action Requise |
|------------------|--------|---------------|----------------|
| **≥ 90%** | ✓ **PRODUCTION READY** | Tous les tests critiques passent | ✅ Déploiement autorisé |
| **75-89%** | ⚠ **VALIDATION REQUISE** | Tests critiques OK, mais avertissements présents | ⚠️ Valider les avertissements manuellement |
| **< 75%** | ✗ **BLOCAGE PRODUCTION** | Tests critiques échoués | ❌ Corrections critiques obligatoires |

---

## 🔧 Dépannage

### Erreur: `INTERNAL_API_KEY non définie`

**Problème:** La variable d'environnement n'est pas configurée.

**Solution:**
```bash
export INTERNAL_API_KEY="your-internal-api-key"
```

**Récupérer la clé:**
1. Aller dans Lovable Cloud → Secrets
2. Copier la valeur de `INTERNAL_API_KEY`

---

### Erreur: `jq n'est pas installé`

**Problème:** Le parser JSON `jq` n'est pas présent sur le système.

**Solution:**
```bash
# macOS
brew install jq

# Ubuntu/Debian
sudo apt-get install jq

# Alpine Linux (Docker)
apk add jq
```

---

### Erreur: `Cannot connect to Supabase`

**Problème:** Connexion réseau ou URL incorrecte.

**Vérifications:**
```bash
# 1. Vérifier l'URL configurée
echo $SUPABASE_URL

# 2. Tester la connectivité manuellement
curl -I https://wdkfxozfdegviwkynjag.supabase.co/functions/v1/

# 3. Vérifier les DNS
nslookup wdkfxozfdegviwkynjag.supabase.co

# 4. Vérifier le firewall
telnet wdkfxozfdegviwkynjag.supabase.co 443
```

---

### Test 3 (Urgence U1) échoue

**Problème:** Le test nécessite des données spécifiques dans la base.

**Solution:**
1. Créer un document de test avec troponine élevée:
```sql
INSERT INTO ingestions (doc_id, patient_id, status)
VALUES ('TEST_U1_DOC', 'test-patient-id', 'uploaded');

INSERT INTO parsed_tests (doc_id, test_name, test_value, urgency_level)
VALUES ('TEST_U1_DOC', 'troponine_i', '150', 'U1');
```

2. Relancer le test

---

### Test 5 (Circuit Breaker) affiche "non configuré"

**Problème:** Aucun circuit breaker n'a été initialisé.

**Solution:**
Le circuit breaker s'initialise automatiquement au premier échec. Pour le tester:
```bash
# Appeler un service qui va échouer 3 fois
curl -X POST "$SUPABASE_URL/functions/v1/test-circuit-breaker-fail" \
  -H "x-api-key: $INTERNAL_API_KEY"
```

---

## 🔄 Intégration CI/CD

### GitHub Actions

Créer `.github/workflows/e2e-orchestrator.yml`:

```yaml
name: E2E Tests - Pipeline Orchestrator

on:
  push:
    branches: [main, staging, production]
  pull_request:
    branches: [main]
  schedule:
    # Exécuter tous les jours à 6h UTC
    - cron: '0 6 * * *'

jobs:
  e2e-tests:
    runs-on: ubuntu-latest
    
    steps:
      - name: Checkout Code
        uses: actions/checkout@v3
      
      - name: Install Dependencies
        run: |
          sudo apt-get update
          sudo apt-get install -y jq curl
      
      - name: Run E2E Tests
        env:
          INTERNAL_API_KEY: ${{ secrets.INTERNAL_API_KEY }}
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
        run: |
          chmod +x scripts/test-orchestrator-e2e.sh
          ./scripts/test-orchestrator-e2e.sh
      
      - name: Upload Test Report
        if: always()
        uses: actions/upload-artifact@v3
        with:
          name: e2e-test-report
          path: orchestrator_test_report_*.txt
          retention-days: 30
      
      - name: Comment PR with Results
        if: github.event_name == 'pull_request'
        uses: actions/github-script@v6
        with:
          script: |
            const fs = require('fs');
            const reportFile = fs.readdirSync('.').find(f => f.startsWith('orchestrator_test_report_'));
            const report = fs.readFileSync(reportFile, 'utf8');
            
            github.rest.issues.createComment({
              issue_number: context.issue.number,
              owner: context.repo.owner,
              repo: context.repo.repo,
              body: `## 🧪 E2E Test Results\n\`\`\`\n${report}\n\`\`\``
            });
      
      - name: Fail on Test Failure
        if: failure()
        run: |
          echo "❌ E2E tests failed. Check the report for details."
          exit 1
```

### GitLab CI

Créer `.gitlab-ci.yml`:

```yaml
e2e-tests:
  stage: test
  image: alpine:latest
  before_script:
    - apk add --no-cache bash curl jq
  script:
    - chmod +x scripts/test-orchestrator-e2e.sh
    - ./scripts/test-orchestrator-e2e.sh
  artifacts:
    when: always
    paths:
      - orchestrator_test_report_*.txt
    expire_in: 30 days
  only:
    - main
    - staging
    - merge_requests
```

---

## 📊 Notifications Slack

Ajouter à la fin du script pour envoyer les résultats sur Slack:

```bash
# Configuration Slack
SLACK_WEBHOOK_URL="${SLACK_WEBHOOK_URL}"

if [ -n "$SLACK_WEBHOOK_URL" ]; then
    if [ $FAILED_TESTS -eq 0 ]; then
        STATUS_EMOJI=":white_check_mark:"
        STATUS_TEXT="PRODUCTION READY"
        COLOR="good"
    elif [ $WARNING_TESTS -gt 0 ]; then
        STATUS_EMOJI=":warning:"
        STATUS_TEXT="VALIDATION REQUISE"
        COLOR="warning"
    else
        STATUS_EMOJI=":x:"
        STATUS_TEXT="TESTS FAILED"
        COLOR="danger"
    fi

    curl -X POST "$SLACK_WEBHOOK_URL" \
      -H "Content-Type: application/json" \
      -d "{
        \"text\": \"$STATUS_EMOJI E2E Pipeline Orchestrator: $STATUS_TEXT\",
        \"attachments\": [{
          \"color\": \"$COLOR\",
          \"fields\": [
            {\"title\": \"Tests Réussis\", \"value\": \"$PASSED_TESTS/$TOTAL_TESTS\", \"short\": true},
            {\"title\": \"Taux de Réussite\", \"value\": \"$pass_rate%\", \"short\": true},
            {\"title\": \"Échecs\", \"value\": \"$FAILED_TESTS\", \"short\": true},
            {\"title\": \"Avertissements\", \"value\": \"$WARNING_TESTS\", \"short\": true}
          ],
          \"footer\": \"Pipeline E2E Tests\",
          \"ts\": $(date +%s)
        }]
      }"
fi
```

**Configuration:**
```bash
export SLACK_WEBHOOK_URL="https://hooks.slack.com/services/YOUR/WEBHOOK/URL"
```

---

## 📈 Métriques et KPIs

Le script génère automatiquement ces métriques:

| Métrique | Description | Cible |
|----------|-------------|-------|
| **Pass Rate** | Pourcentage de tests réussis | ≥ 90% |
| **Critical Pass Rate** | Tests critiques uniquement (1,2,3,6,7) | 100% |
| **Execution Time** | Durée totale des tests | < 3 minutes |
| **Failed Tests** | Nombre de tests échoués | 0 |
| **Warnings** | Nombre d'avertissements | ≤ 2 |

---

## 🔐 Sécurité

### Bonnes Pratiques

1. **Ne jamais commit la clé API** dans le code ou les fichiers de config
2. **Utiliser des secrets CI/CD** pour stocker `INTERNAL_API_KEY`
3. **Rotation régulière** des clés API (tous les 90 jours)
4. **Logs sécurisés** - Le script ne log jamais les secrets

### Vérification de Sécurité

```bash
# Vérifier qu'aucune clé n'est exposée
grep -r "INTERNAL_API_KEY" . --exclude-dir=.git --exclude="*.sh"

# Vérifier les permissions du script
ls -la scripts/test-orchestrator-e2e.sh
# Attendu: -rwxr-xr-x (755)
```

---

## 🆚 Comparaison avec pre-go-live-check.sh

| Caractéristique | pre-go-live-check.sh | test-orchestrator-e2e.sh |
|----------------|----------------------|--------------------------|
| **Objectif** | Validation pré-déploiement rapide | Tests E2E complets et détaillés |
| **Durée** | ~30-60 secondes | ~2-3 minutes |
| **Nombre de tests** | 8 vérifications rapides | 8 scénarios détaillés |
| **Profondeur** | Configuration + smoke tests | Tests fonctionnels complets |
| **Rapport** | Texte simple (PASS/FAIL) | Rapport de conformité détaillé |
| **Cas d'usage** | CI/CD gate (pre-deployment) | Validation qualité + non-régression |
| **Fréquence** | Avant chaque déploiement | Daily/Weekly + avant releases majeures |
| **Exit code** | 0 = Ready, 1 = Not ready | 0 = Success, 1 = Failures |

**Recommandation:**
- Utiliser `pre-go-live-check.sh` comme **gate CI/CD rapide**
- Utiliser `test-orchestrator-e2e.sh` pour **validation qualité complète**

---

## 📅 Fréquence Recommandée

| Environnement | Fréquence | Déclencheur |
|---------------|-----------|-------------|
| **CI/CD** | À chaque PR | Automatique (GitHub Actions) |
| **Staging** | Quotidien | Cron (6h UTC) |
| **Pre-Production** | Avant chaque release | Manuel + automatique |
| **Production** | Hebdomadaire | Cron (dimanche 2h) |

---

## 🐛 Mode Debug Avancé

### Activer les logs détaillés

```bash
# Option 1: Bash debug mode
bash -x scripts/test-orchestrator-e2e.sh 2>&1 | tee debug.log

# Option 2: Modifier le script temporairement
# Ajouter en ligne 6:
set -x  # Active le trace
```

### Logs des Edge Functions

```bash
# Consulter les logs des edge functions appelées
supabase functions logs pipeline-orchestrator --tail 100
supabase functions logs pre-go-live-validator --tail 100
```

### Requêtes SQL Manuelles

```sql
-- Vérifier les derniers tests exécutés
SELECT * FROM pipeline_events 
WHERE doc_id LIKE 'TEST_%' 
ORDER BY event_timestamp DESC 
LIMIT 50;

-- Vérifier les notifications envoyées
SELECT * FROM notifications_log 
WHERE doc_id LIKE 'TEST_%' 
ORDER BY sent_at_utc DESC 
LIMIT 20;

-- Vérifier les alertes système
SELECT * FROM system_alerts 
WHERE created_at_utc > NOW() - INTERVAL '1 hour'
ORDER BY created_at_utc DESC;
```

---

## 📚 Ressources Additionnelles

- [Documentation Pipeline Orchestrator](../supabase/functions/pipeline-orchestrator/)
- [Guide HDS Compliance](../docs/production/HDS_GO_LIVE_GUIDE.md)
- [Circuit Breaker Pattern](../supabase/functions/_shared/circuit-breaker.ts)
- [Security Best Practices](../PRODUCTION_SECURITY.md)

---

## 🤝 Contribution

Pour améliorer ce script:

1. **Ajouter un nouveau test:**
   - Créer la fonction `test_X_nom_du_test()` dans le script
   - Incrémenter `TOTAL_TESTS`
   - Appeler la fonction dans `main()`

2. **Modifier le format du rapport:**
   - Éditer la fonction `generate_report()`

3. **Ajouter des checks:**
   - Utiliser les fonctions `print_success()`, `print_error()`, `print_warning()`
   - Appeler `record_result()` pour enregistrer le résultat

---

## 📞 Support

En cas de problème:

1. Vérifier les [erreurs courantes](#-dépannage)
2. Consulter les logs détaillés (mode debug)
3. Contacter l'équipe DevOps avec le fichier de rapport

---

**Version:** 1.0.0  
**Dernière mise à jour:** 2025-01-15
