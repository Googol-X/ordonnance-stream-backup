# 🚀 Guide Go Live HDS Automatisé

## Vue d'ensemble

Ce guide décrit le processus automatisé de certification HDS et d'activation en production. Le système valide automatiquement tous les critères réglementaires et bascule en production uniquement si tous les contrôles sont satisfaits.

## Pré-requis

Avant de lancer le Go Live, assurez-vous que tous les critères suivants sont respectés :

### Critères Obligatoires (Bloquants)

- [ ] **Score HDS** ≥ 90/100
- [ ] **PII Sanitization** ≥ 99%
- [ ] **Cron Success Rate** ≥ 95%
- [ ] **Alertes Critiques Actives** = 0
- [ ] **Archive HDS** = Active
- [ ] **E2E Pass Rate** ≥ 95%
- [ ] **Tables RLS Activées** = 41/41

### Critères Recommandés (Non-bloquants)

- [ ] **Audit Error Rate** ≤ 5%

## Étapes du Processus

### 1. Accéder au Dashboard Go Live

Naviguez vers `/hds-go-live` dans l'application.

### 2. Vérifier les Critères

1. Le système affiche automatiquement l'état de tous les critères
2. Cliquez sur "Refresh" pour obtenir les dernières métriques
3. Vérifiez que tous les critères critiques sont ✅ PASS

**Statuts possibles :**
- ✅ **PASS** : Critère validé
- ❌ **FAIL** : Critère en échec
- ⏳ **Checking** : Validation en cours

### 3. Lancer le Go Live

Une fois que tous les critères critiques sont validés :

1. Le bouton "Launch Go Live" devient actif
2. Cliquez sur le bouton pour démarrer le processus
3. Surveillez la progression à l'écran

**Le processus prend environ 5-10 minutes** et passe par 5 phases :

#### Phase 1 : Pré-vérification
- Collecte des métriques HDS
- Appel `hds-postlive-monitor`
- Appel `generate-hds-go-live-report`
- Vérification des alertes critiques
- Validation du statut des archives

#### Phase 2 : Validation des Critères
- Comparaison des métriques avec les seuils requis
- Génération de la liste des critères validés/échoués
- Décision GO/NO-GO

#### Phase 3 : Exécution (si validé)
- Appel `hds-auto-correction`
- Basculement vers PRODUCTION
- Mise à jour de la configuration système

#### Phase 4 : Archivage
- Génération du certificat HDS
- Upload vers `hds-archive/certifications/`
- Création des logs d'audit

#### Phase 5 : Finalisation
- Enregistrement dans `pipeline_events`
- Création d'alertes de production
- Affichage du résultat final

## En Cas de Blocage

Si le Go Live est **refusé** (status: BLOCKED) :

### 1. Consulter le Rapport de Blocage

Le système génère automatiquement un rapport détaillé contenant :
- Liste des critères en échec
- Valeurs attendues vs actuelles
- Recommandations de correction
- Étapes suivantes

### 2. Corriger les Critères en Échec

Pour chaque critère échoué, appliquez les corrections nécessaires :

| Critère | Actions Correctives |
|---------|---------------------|
| Score HDS < 90 | Exécuter `hds-postlive-monitor` et résoudre les alertes |
| PII Sanitization < 99% | Vérifier les logs `audit_logs` et corriger les sanitization rules |
| Cron Success < 95% | Consulter `/cron-jobs` et réactiver les jobs en erreur |
| Alertes Critiques > 0 | Résoudre toutes les alertes dans `/production-status` |
| Archive Inactive | Vérifier le bucket `hds-archive` et régénérer les archives |
| E2E Pass Rate < 95% | Exécuter `/e2e-monitoring` et corriger les tests en échec |
| RLS Tables < 41 | Exécuter une migration pour activer RLS sur les tables manquantes |

### 3. Re-lancer le Processus

Une fois les corrections appliquées :
1. Retourner sur `/hds-go-live`
2. Cliquer sur "Refresh Metrics"
3. Vérifier que les critères sont validés
4. Re-lancer "Launch Go Live"

## Rollback en Production

En cas de problème **après** le passage en production :

### Rollback Automatique (Recommandé)

1. Aller sur `/hds-production-control`
2. Cliquer sur "Emergency Rollback"
3. Fournir une raison détaillée
4. Confirmer l'action

Le système reviendra automatiquement en **PREPROD** et :
- Restaurera la configuration pré-production
- Créera une alerte critique
- Enregistrera le rollback dans les audit logs

### Rollback Manuel (Si automatique échoue)

```sql
-- Exécuter via Supabase SQL Editor
UPDATE system_config
SET config_value = 'PREPROD'
WHERE config_key = 'ENVIRONMENT';

-- Créer une alerte
INSERT INTO production_alerts (alert_type, severity, status, message)
VALUES ('MANUAL_ROLLBACK', 'CRITICAL', 'ACTIVE', 'Manual rollback executed');
```

## Surveillance Post-Activation

Après un Go Live réussi, surveillez les indicateurs suivants :

### Premières 24 heures
- Taux d'erreur pipeline < 1%
- Latence moyenne < 3000ms
- Aucune alerte critique
- Score HDS maintenu ≥ 90

### Première semaine
- Stabilité du score HDS (variation < 5 points)
- Taux de sanitization PII ≥ 99%
- Cron jobs success rate ≥ 95%
- Aucun incident de sécurité

### Vérifications continues
- **Quotidien** : `/hds-postlive-monitor` (automatique)
- **Hebdomadaire** : Revue des audit logs
- **Mensuel** : Génération rapport mensuel
- **Trimestriel** : Audit HDS complet via `hds-quarterly-report`

## Export de Données d'Audit

Pour exporter les données d'audit (requis pour audits externes) :

### Via API

```bash
# Export monitoring reports (JSON)
curl -X POST https://your-project.supabase.co/functions/v1/hds-export-audit-data \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "format": "json",
    "data_type": "monitoring_reports",
    "start_date": "2025-01-01T00:00:00Z",
    "end_date": "2025-03-31T23:59:59Z"
  }'

# Export alerts (CSV)
curl -X POST https://your-project.supabase.co/functions/v1/hds-export-audit-data \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "format": "csv",
    "data_type": "alerts",
    "start_date": "2025-01-01T00:00:00Z"
  }'
```

### Types d'Export Disponibles

- `monitoring_reports` : Rapports de monitoring HDS
- `recovery_diagnostics` : Diagnostics de récupération
- `quarterly_reports` : Rapports trimestriels
- `alerts` : Alertes de production

### Formats Supportés

- **JSON** : Format structuré, idéal pour import/analyse
- **CSV** : Format tabulaire, compatible Excel/Google Sheets

## Rapports Trimestriels

Les rapports trimestriels sont générés automatiquement le premier jour de chaque trimestre.

### Contenu du Rapport

- Moyenne HDS sur 90 jours
- Score min/max
- Moyennes glissantes (30j, 60j, 90j)
- Statut de conformité (COMPLIANT/AT_RISK/NON_COMPLIANT)
- Liste des incidents critiques
- Recommandations

### Accès aux Rapports

Les rapports sont stockés dans le bucket `hds-archive/quarterly/` :
- `HDS_QUARTERLY_Q1_2025.json`
- `HDS_QUARTERLY_Q2_2025.json`
- etc.

## Support et Contact

En cas de problème ou de questions :

1. **Consulter les logs** : `/hds-logs`
2. **Vérifier les alertes** : `/production-status`
3. **Contacter l'équipe HDS** : hds-admin@your-org.com
4. **Documentation** : `/docs/production/`

## Références

- [HDS Certification Requirements](./HDS_GO_LIVE_CHECKLIST.md)
- [HDS Post-Live Monitoring](./GO_LIVE_HDS_REPORT.md)
- [Security Hardening Guide](../security/PRODUCTION_SECURITY.md)
