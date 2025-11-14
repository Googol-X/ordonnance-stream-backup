# Pre-Go-Live Validation Scripts

Scripts bash pour valider la conformité HDS avant la mise en production.

## Scripts Disponibles

### 1. `pre-go-live-check.sh` - Validation Pré-Déploiement
### 2. `test-orchestrator-e2e.sh` ⭐ - Tests E2E Complets

---

## 📋 Pre-Go-Live Check Script

Le script `pre-go-live-check.sh` exécute tous les checks de validation et affiche un rapport formaté dans le terminal.

### Prérequis

1. **jq** - Parser JSON en ligne de commande
   ```bash
   # macOS
   brew install jq
   
   # Linux (Ubuntu/Debian)
   sudo apt-get install jq
   
   # Linux (CentOS/RHEL)
   sudo yum install jq
   ```

2. **INTERNAL_API_KEY** - Clé API interne Supabase
   - Disponible dans le Cloud dashboard sous Secrets

### Utilisation

```bash
# Rendre le script exécutable (première fois uniquement)
chmod +x scripts/pre-go-live-check.sh

# Exécuter le script
INTERNAL_API_KEY=your_internal_api_key ./scripts/pre-go-live-check.sh
```

Ou définir la variable d'environnement de manière permanente :

```bash
# Dans votre ~/.bashrc ou ~/.zshrc
export INTERNAL_API_KEY="your_internal_api_key"

# Puis exécuter simplement
./scripts/pre-go-live-check.sh
```

### Sortie du script

Le script affiche :

#### ✅ Checks validés (8 au total)
1. **Configuration** - Secrets et variables d'environnement
2. **OCR Test** - Test du service OCR Google Vision
3. **Twilio Test** - Test de connectivité Twilio
4. **HDS Validation** - Score de conformité HDS (>= 90%)
5. **Critical Alerts** - Absence d'alertes critiques
6. **Monitoring Status** - État du monitoring et coûts OCR
7. **Rollback Test** - Capacité de rollback d'urgence
8. **Summary** - Résumé global

#### 📊 Résultat final

- **✅ GO LIVE READY** (exit code 0) - Tous les checks passent
- **❌ NOT READY FOR GO LIVE** (exit code 1) - Au moins un check échoue

### Exemples

#### Succès (tous les checks passent)

```bash
╔═══════════════════════════════════════════════════════════╗
║        PRE-GO-LIVE VALIDATION REPORT                      ║
╚═══════════════════════════════════════════════════════════╝

🚀 Starting validation checks...

📋 VALIDATION CHECKS:

✅ 1/8 Configuration: PASS
   └─ All secrets configured

✅ 2/8 OCR Test: PASS
   └─ Confidence: 0.92

✅ 3/8 Twilio Test: PASS
   └─ Connectivity verified

✅ 4/8 HDS Validation: PASS
   └─ Score: 92%

✅ 5/8 Critical Alerts: PASS
   └─ Critical alerts: 0

✅ 6/8 Monitoring Status: PASS
   └─ Documents: 13, Cost: $0

✅ 7/8 Rollback Test: PASS
   └─ Rollback capability verified

📊 Summary: All systems PASS — System eligible for HDS Production Go Live

═══════════════════════════════════════════════════════════

✅ GO LIVE READY
All systems PASS — System eligible for HDS Production Go Live

╚═══════════════════════════════════════════════════════════╝

⏱️  Total execution time: 42573ms
```

#### Échec (au moins un check échoue)

```bash
❌ 4/8 HDS Validation: FAIL
   └─ Score: 75%

❌ 7/8 Rollback Test: FAIL
   └─ Rollback test failed: Missing authorization

═══════════════════════════════════════════════════════════

❌ NOT READY FOR GO LIVE
Some checks failed — Please resolve issues before going live
```

### Intégration CI/CD

Le script peut être intégré dans un pipeline CI/CD :

```yaml
# Exemple GitHub Actions
- name: Pre-Go-Live Validation
  run: |
    chmod +x scripts/pre-go-live-check.sh
    INTERNAL_API_KEY=${{ secrets.INTERNAL_API_KEY }} ./scripts/pre-go-live-check.sh
```

```yaml
# Exemple GitLab CI
pre-go-live-check:
  script:
    - chmod +x scripts/pre-go-live-check.sh
    - INTERNAL_API_KEY=$INTERNAL_API_KEY ./scripts/pre-go-live-check.sh
```

### Dépannage

#### Erreur : jq not found
```bash
# Installer jq selon votre OS (voir Prérequis)
```

#### Erreur : INTERNAL_API_KEY not set
```bash
# Définir la variable d'environnement
export INTERNAL_API_KEY="your_key"
```

#### Erreur : Failed to connect to validator service
```bash
# Vérifier que l'URL Supabase est correcte
# Vérifier que l'edge function est déployée
```

---

## 🧪 Test Orchestrator E2E Script

Le script `test-orchestrator-e2e.sh` exécute 8 scénarios de test complets du pipeline orchestrator et génère un rapport de conformité détaillé.

### 📊 Vue d'Ensemble

Ce script valide le pipeline complet de traitement des documents médicaux à travers des tests fonctionnels exhaustifs:

| Test | Scénario | Criticité |
|------|----------|-----------|
| 1 | Configuration services externes | 🔴 Critique |
| 2 | Happy Path (OCR → Parse → Rules) | 🔴 Critique |
| 3 | Urgence U1 + double notification | 🔴 Critique |
| 4 | Retry logic (résilience) | 🟡 Important |
| 5 | Circuit breaker | 🟡 Important |
| 6 | PII Sanitization | 🔴 Critique |
| 7 | RLS Policies | 🔴 Critique |
| 8 | Rollback | 🟡 Important |

### Utilisation

```bash
# Rendre exécutable
chmod +x scripts/test-orchestrator-e2e.sh

# Exécuter les tests
INTERNAL_API_KEY=your_key ./scripts/test-orchestrator-e2e.sh
```

### Sortie du Rapport

Le script génère deux sorties:

1. **Rapport terminal coloré** (temps réel)
2. **Fichier de rapport** (`orchestrator_test_report_YYYYMMDD_HHMMSS.txt`)

### Interprétation des Résultats

| Taux de Réussite | Statut | Action |
|------------------|--------|--------|
| ≥ 90% | ✓ PRODUCTION READY | Déploiement autorisé |
| 75-89% | ⚠ VALIDATION REQUISE | Valider manuellement |
| < 75% | ✗ BLOCAGE PRODUCTION | Corrections obligatoires |

### 📚 Documentation Complète

Pour plus de détails (intégration CI/CD, dépannage, notifications Slack, etc.), consultez:

**[📖 Documentation Complète → README_E2E.md](./README_E2E.md)**

### Comparaison des Scripts

| Caractéristique | pre-go-live-check | test-orchestrator-e2e |
|----------------|-------------------|----------------------|
| Objectif | Validation rapide | Tests E2E complets |
| Durée | ~30-60s | ~2-3 min |
| Profondeur | Smoke tests | Tests fonctionnels |
| Fréquence | Avant chaque déploiement | Daily/Weekly |

---

## 🔧 Maintenance

Pour mettre à jour l'URL Supabase dans le script :

```bash
# Éditer scripts/pre-go-live-check.sh
SUPABASE_URL="https://your-project.supabase.co"
```

## 📚 Ressources

- [Documentation HDS Go-Live](../docs/production/HDS_GO_LIVE_GUIDE.md)
- [Pre-Go-Live Validator](../src/pages/PreGoLiveValidator.tsx)
- [Edge Function pre-go-live-validator](../supabase/functions/pre-go-live-validator/)
