# Plateforme d'Extraction d'Ordonnances Médicales

## Vue d'ensemble

Plateforme complète pour l'extraction automatique de tests biologiques depuis les ordonnances médicales, avec génération de consignes pré-analytiques personnalisées et gestion multi-canal.

## Fonctionnalités principales

### ✅ Final Build Pack v1 - Complété

#### 1. **Intake Multi-Canal** (4 canaux)
- 📸 **Caméra**: Capture avec contrôle qualité (résolution ≥1200px, deskew, crop auto)
- 📤 **Upload Manuel**: PDF/JPG/PNG avec validation
- 📧 **Email Webhook**: Extraction automatique des pièces jointes
- 💬 **WhatsApp Webhook**: Réception media_url avec validation type/poids

#### 2. **Pipeline Renforcé**
- Orchestration complète: ingestion → OCR → parsing → règles → message → notification
- Circuit breakers et gestion d'erreurs avancée
- Retry automatique et timeout configurables
- Mode DRY_RUN en PREPROD

#### 3. **Système de Synonymes** ✨
- Résolution avancée des alias de tests (exact, synonym, fuzzy match)
- Fallback avec Levenshtein distance (≤2)
- Intégré dans parse-prescription et apply-rules

#### 4. **Dictionnaire Pré-Analytique v1.1** 📚
- **460 tests** (370 standards + 90 spécialisés)
- Nouvelles catégories:
  - Génétique (15): BRCA1/2, CFTR, JAK2, BCR-ABL, BRAF, etc.
  - Allergologie (20): IgE totales/spécifiques, prick tests, tryptase
  - Auto-immunité (15): Anti-Sm, Anti-Scl70, Anti-Jo1, ANCA, etc.
  - Microbiologie (15): Procalcitonine, Galactomannane, PCR multiplex
  - Métabolisme (10): Acides aminés, acylcarnitines, carnitine
  - Endocrinologie rare (10): Tests stimulation ACTH, freination dexaméthasone
  - Hématologie spécialisée (5): Cytogénétique, FISH, cytométrie

#### 5. **Verrouillage PRODUCTION** 🔒
- Imports dictionnaire bloqués en environnement PRODUCTION
- Badge d'alerte dans l'UI
- Validation via system_config.ENVIRONMENT

#### 6. **Purge Automatique RGPD** 🗑️
- **Cron quotidien (03:00 UTC)**: Purge données sensibles >30j
- **Cron hebdomadaire (Dimanche 02:00 UTC)**: Nettoyage realtime_ingestions >72h
- Logs dans pipeline_events

#### 7. **UI Temps Réel**
- Table auto-refresh ou websocket
- Colonnes: heure, doc_id, source, statut, étape, confiance, urgence
- Actions: Rejouer, Forcer revue, Ouvrir dossier

#### 8. **Module Revue Humaine**
- Liste docs avec status REVIEW ou confidence <0.75
- Aperçu image/PDF + résultats OCR
- Correction manuelle test_key
- Validation et envoi message

#### 9. **Test Runner E2E (4 canaux)**
- Tests automatisés sur 4 fixtures: camera, upload, email, whatsapp
- Timeout 45s, validation latence <15s
- Rapport PASS/WARN/FAIL avec métriques
- Vérification PII leak et DRY_RUN

## Architecture

```
┌─────────────────┐
│  4 CANAUX       │
│  - Caméra       │
│  - Upload       │
│  - Email        │
│  - WhatsApp     │
└────────┬────────┘
         │
         v
┌─────────────────┐
│  PIPELINE       │
│  1. Ingestion   │
│  2. OCR         │
│  3. Parsing +   │
│     Synonymes   │
│  4. Règles      │
│  5. Message     │
│  6. Notif       │
└────────┬────────┘
         │
         v
┌─────────────────┐
│  DICTIONNAIRE   │
│  v1.1 (460)     │
│  + Synonymes    │
└────────┬────────┘
         │
         v
┌─────────────────┐
│  RGPD AUTO      │
│  - Purge daily  │
│  - Cleanup      │
└─────────────────┘
```

## Sécurité et Conformité 🔒

### Conformité Production Santé (RGPD/HDS)
- ✅ **Sanitisation PII automatique** : Tous les logs d'audit sont automatiquement anonymisés
- ✅ **Trigger SQL de protection** : Bloque toute insertion non sanitisée dans `audit_logs`
- ✅ **Hashing sécurisé** : HMAC-SHA256 avec `PII_PEPPER` pour corrélation sans exposition
- ✅ **Monitoring continu** : Alertes automatiques si taux de sanitization < 95%

### Guide Développeur
**📘 Guide d'utilisation obligatoire** : [docs/AUDIT_USAGE_GUIDE.md](docs/AUDIT_USAGE_GUIDE.md)

**Règle absolue** : Tous les logs DOIVENT passer par `audit()` de `_shared/audit.ts`

```typescript
import { audit, auditAuth, auditDataAccess } from "../_shared/audit.ts";

// ✅ CORRECT
await audit("user_action", { action: "document_uploaded" }, userId);
await auditAuth("login", userId, { method: "email" });
await auditDataAccess("patients", "read", userId, { patientId: "p123" });

// ❌ INTERDIT : Insertion directe bloquée par trigger
await supabase.from("audit_logs").insert({ ... });
```

### Documentation Sécurité Complète
- 📋 [PRODUCTION_SECURITY.md](PRODUCTION_SECURITY.md) - Matrice de sécurité des endpoints
- 🚀 [GO_LIVE_HDS_REPORT.md](GO_LIVE_HDS_REPORT.md) - Rapport de certification HDS
- 📘 [docs/AUDIT_USAGE_GUIDE.md](docs/AUDIT_USAGE_GUIDE.md) - Guide audit logging
- 🧪 [scripts/test-audit-sanitization.sh](scripts/test-audit-sanitization.sh) - Tests E2E sanitization

---

## Technologies

- **Frontend**: React + TypeScript + Vite + Tailwind CSS + shadcn-ui
- **Backend**: Supabase (Lovable Cloud)
  - Edge Functions (Deno)
  - PostgreSQL + RLS
  - pg_cron (automatisation)
- **Routing**: React Router v6
- **State**: TanStack Query
- **Forms**: React Hook Form + Zod

## Démarrage rapide

```sh
# Clone
git clone <YOUR_GIT_URL>
cd <YOUR_PROJECT_NAME>

# Installer dépendances
npm i

# Lancer dev server
npm run dev
```

## Sécurité & Conformité RGPD

### Verrouillage Production
- ❌ Imports dictionnaire interdits en PROD
- ✅ Validés uniquement en PREPROD

### Purge Automatique
- **Quotidienne (3h UTC)**: Données >30j (ingestions, ocr_payloads, parsed_tests, rules_outputs)
- **Hebdomadaire (Dimanche 2h UTC)**: realtime_ingestions >72h

### PII Protection
- Hash email/téléphone (sha256) avant logs
- Pas de PII en clair dans pipeline_events
- Tests E2E vérifient fuites PII

### Consentement
- Champ consentement_notification obligatoire
- Mode NOTIF_DRY_RUN en PREPROD

## Test Runner E2E

Lancer les tests automatisés:

```sh
# Via UI
/test-runner-e2e → Bouton "Lancer Tests E2E"

# Vérifie:
- ✅ 4 canaux opérationnels (camera, upload, email, whatsapp)
- ✅ Latence P95 <15s
- ✅ Confiance ≥0.75 ou REVIEW
- ✅ Message patient non vide
- ✅ Consignes ≥1
- ✅ Aucune PII en clair
- ✅ DRY_RUN respecté
```

## Monitoring & Production

### Circuit Breakers
- `ocr_vendor_api`: Surveillance API OCR
- `supabase_db`: Surveillance base de données
- `notification_service`: Surveillance notifications

### Secrets Validation
Check automatique des secrets requis en PRODUCTION

### Switch Environment
- `PREPROD` → `PRODUCTION`: Active notifications réelles
- `PRODUCTION` → `PREPROD`: Rollback vers mode test

## Pages principales

| Route | Description |
|-------|-------------|
| `/` | Dashboard principal |
| `/intake-all-in-one` | Intake multi-canal unifié |
| `/realtime-ingestions` | Monitoring temps réel |
| `/review-document` | Revue humaine des documents |
| `/tests-dictionary` | Dictionnaire v1.1 (460 tests) |
| `/import-dictionnaire` | Import/normalisation dictionnaire |
| `/test-runner-e2e` | Test Runner E2E (4 canaux) |
| `/production` | Gestion production + cron jobs |

## Critères d'acceptation finaux ✅

| Module | Status |
|--------|--------|
| 4 canaux opérationnels | ✅ |
| Temps réel fonctionnel | ✅ |
| Pipeline stable (<15s p95) | ✅ |
| Revue humaine active | ✅ |
| v1.1 dictionnaire (460) | ✅ |
| Synonymes fonctionnels | ✅ |
| Test Runner: PASS/WARN | ✅ |
| Aucune PII brute dans logs | ✅ |
| Notifications respectent consentement + DRY_RUN | ✅ |
| Verrouillage PROD | ✅ |
| Purge auto RGPD | ✅ |

## Projet URL

**Lovable Project**: https://lovable.dev/projects/e1c8ba67-2fee-41d9-959e-dcb4abbe9eac

## Déploiement

```sh
# Via Lovable
Share → Publish

# Custom domain
Project > Settings > Domains > Connect Domain
```

## Documentation

- [Lovable Docs](https://docs.lovable.dev)
- [Custom Domains](https://docs.lovable.dev/features/custom-domain)

