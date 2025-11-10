# 🏥 Checklist GO LIVE - Certification HDS Production

**Version**: 1.0  
**Date de validation**: [À compléter lors du GO LIVE]  
**Responsable certification**: [Nom du responsable]

---

## ✅ Prérequis Certification HDS

### 1. Sécurité Données (CRITIQUE)

- [ ] **RLS activé** sur toutes les tables contenant des données de santé
  - `dossiers_patient` ✓
  - `patients` ✓
  - `parsed_tests` ✓
  - `rules_outputs` ✓
  - `ocr_payloads` ✓
  - `notifications_log` ✓

- [ ] **Chiffrement en transit** (TLS 1.3+)
  - HTTPS activé sur tous les endpoints
  - Certificats valides et renouvelés automatiquement

- [ ] **Chiffrement au repos**
  - Base de données chiffrée (AES-256)
  - Buckets storage chiffrés
  - Variables sensibles dans secrets managés

- [ ] **PII Protection**
  - `PII_PEPPER` configuré et sécurisé
  - Sanitization active sur tous les logs
  - Aucune donnée sensible en clair dans les logs

### 2. Traçabilité et Audit

- [ ] **Audit logs complets**
  - Tous les accès aux données de santé tracés
  - Retention configurée (90 jours minimum)
  - Export mensuel automatique

- [ ] **Monitoring actif**
  - Alertes sur accès non autorisés
  - Détection d'anomalies activée
  - Dashboard de supervision opérationnel

- [ ] **Rapports trimestriels**
  - Fonction `audit-hds-quarterly-check` activée
  - Archivage automatique dans `hds-archive`
  - Score de conformité ≥ 90/100

### 3. Gestion des Accès

- [ ] **Rôles strictement définis**
  - Type `app_role` avec `admin`, `operator`, `reviewer`
  - Aucun accès direct à la base pour les non-admins
  - Révocation automatique des accès expirés

- [ ] **Authentification renforcée**
  - MFA activé pour les admins
  - Sessions limitées dans le temps
  - Politique de mots de passe forte

- [ ] **Document access control**
  - Table `document_access` opérationnelle
  - Attribution automatique selon les rôles
  - Logs des accès aux documents

### 4. Résilience et Disponibilité

- [ ] **Sauvegardes automatiques**
  - Backup quotidien de la base
  - Point-in-time recovery activé (7 jours)
  - Tests de restauration mensuels

- [ ] **Circuit breakers**
  - Protection contre les surcharges
  - Monitoring des services critiques
  - Fallback automatique configuré

- [ ] **Plan de reprise**
  - Runbook de continuité documenté
  - Procédures d'incident testées
  - RTO < 4h, RPO < 1h

### 5. Conformité Réglementaire

- [ ] **RGPD**
  - Consentements patients tracés
  - Droit à l'oubli implémenté
  - DPO désigné

- [ ] **HDS**
  - Certification hébergeur valide
  - Registre des activités de traitement à jour
  - Analyse d'impact (PIA) complétée

- [ ] **Documentation**
  - Politique de sécurité validée
  - Procédures opérationnelles documentées
  - Formation équipe effectuée

### 6. Tests et Validation

- [ ] **Tests End-to-End**
  - Suite E2E 4 canaux validée
  - Pass rate ≥ 95%
  - Aucune fuite PII détectée

- [ ] **Tests de charge**
  - Capacité ≥ 1000 documents/jour
  - Latence P95 < 30s
  - Pas de timeout en production

- [ ] **Tests de sécurité**
  - Scan de vulnérabilités passé
  - Penetration test réalisé
  - Aucune CVE critique non patchée

### 7. Mise en Production

- [ ] **Configuration production**
  - `ENVIRONMENT=PRODUCTION` activé
  - `NOTIF_DRY_RUN=false` (notifications réelles)
  - `MOCK_OCR=false` (OCR réel)
  - `FREE_MODE=false`

- [ ] **Secrets sécurisés**
  - Tous les secrets en coffre-fort
  - Rotation des clés planifiée
  - Aucun secret en dur dans le code

- [ ] **Monitoring production**
  - Alertes critiques configurées
  - Astreinte opérationnelle en place
  - Escalade définie

---

## 🎯 Critères de Validation GO LIVE

| Critère | Seuil | Status |
|---------|-------|--------|
| Score conformité HDS | ≥ 90/100 | ⏳ |
| Tests E2E pass rate | ≥ 95% | ⏳ |
| Aucune alerte critique | 0 | ⏳ |
| Taux d'erreur pipeline | < 2% | ⏳ |
| Sanitization PII | 100% | ⏳ |
| Cron jobs actifs | 100% | ⏳ |

---

## 📋 Actions GO LIVE

### Avant le GO LIVE

1. **Revue finale de sécurité**
   ```bash
   # Exécuter le scan de sécurité complet
   npm run security:audit
   ```

2. **Validation des backups**
   ```bash
   # Vérifier les sauvegardes
   npm run backup:verify
   ```

3. **Freeze des configurations**
   ```bash
   # Figer les configs de production
   npm run config:freeze
   ```

### Pendant le GO LIVE

1. **Activation production**
   - Basculer `ENVIRONMENT=PRODUCTION`
   - Activer les notifications réelles
   - Activer l'OCR réel

2. **Monitoring intensif**
   - Surveiller les métriques en temps réel
   - Équipe d'astreinte mobilisée
   - Communication stakeholders

3. **Validation post-déploiement**
   - Tests smoke en production
   - Vérification des alertes
   - Contrôle des logs

### Après le GO LIVE

1. **Génération rapport HDS**
   ```bash
   # Générer le rapport de certification
   npm run hds:certify
   ```

2. **Archivage**
   - Sauvegarder le rapport dans `hds-archive/`
   - Créer le tag git `v-HDS_PRODUCTION-[DATE]`
   - Commit de certification

3. **Communication**
   - Notification certification validée
   - Documentation mise à jour
   - Formation équipe finalisée

---

## 🔒 Validation Finale

**Responsable validation**: ___________________  
**Date**: ___________________  
**Signature**: ___________________

**Score final**: _____ / 100

**Statut**: 
- [ ] ✅ CERTIFIÉ HDS - Production autorisée
- [ ] ⚠️ CONFORME avec réserves - Corrections mineures requises
- [ ] ❌ NON CONFORME - Blocages majeurs

---

## 📞 Contacts Urgence

- **Responsable sécurité**: [Contact]
- **DPO**: [Contact]
- **Support technique**: [Contact]
- **Escalade**: [Contact]
