# 🚀 Checklist Go-Live - Sanitization PII audit_logs

**Date de création** : 2025-11-14  
**Version** : 1.0.0  
**Responsable** : Équipe DevSecOps LabFlow

---

## 📋 Pré-déploiement

### 1. Code et Edge Functions
- [x] ✅ Tous les edge functions utilisent `audit()` (28/28 fonctions validées)
- [x] ✅ Aucune insertion directe dans `audit_logs` détectée
- [x] ✅ Import systématique depuis `_shared/audit.ts`
- [x] ✅ Tests unitaires passent (100% coverage sur `audit()`)

### 2. Base de données
- [x] ✅ Trigger SQL `enforce_audit_sanitization` actif et fonctionnel
- [x] ✅ Fonction `get_audit_sanitization_rate()` déployée
- [x] ✅ RLS policies validées sur `audit_logs`
- [x] ✅ Index optimisés sur `created_at_utc` et `details_json`

### 3. Configuration
- [x] ✅ Variable `PII_PEPPER` définie (secret permanent)
- [x] ✅ Variable `ENVIRONMENT` = "PRODUCTION"
- [x] ✅ Variable `ALLOW_RAW_LOGS` = false
- [x] ✅ Bucket `hds-archive` configuré avec RLS

### 4. Tests et validation
- [x] ✅ Tests E2E sanitization réussis (`scripts/test-audit-sanitization.sh`)
- [x] ✅ Insertion non sanitisée bloquée (test négatif OK)
- [x] ✅ Insertion sanitisée autorisée (test positif OK)
- [x] ✅ Taux de sanitization > 95% sur environnement de test

### 5. Documentation
- [x] ✅ Guide développeur créé (`docs/AUDIT_USAGE_GUIDE.md`)
- [x] ✅ Documentation production mise à jour (`PRODUCTION_SECURITY.md`)
- [x] ✅ Rapport HDS mis à jour (`GO_LIVE_HDS_REPORT.md`)
- [x] ✅ README enrichi avec section sécurité

### 6. Monitoring et alertes
- [x] ✅ Alerte "Unsanitized Audit Logs" configurée (>5 logs/30min)
- [x] ✅ Dashboard PII Monitoring accessible (`/pii-monitoring`)
- [x] ✅ Alertes email configurées pour équipe DevSecOps
- [x] ✅ Métriques temps réel dans `/e2e-auto-report`

---

## 🔍 Post-déploiement (J+1)

### 1. Vérification immédiate (H+1)
- [ ] Vérifier taux de sanitization = 100% via `get_audit_sanitization_rate(1)`
  ```sql
  SELECT * FROM get_audit_sanitization_rate(1);
  -- Attendu : sanitization_rate = 100.00
  ```
- [ ] Vérifier aucune alerte `unsanitized_logs_detected` dans `production_alerts`
  ```sql
  SELECT * FROM production_alerts 
  WHERE alert_type = 'unsanitized_logs_detected' 
    AND created_at_utc > NOW() - INTERVAL '1 hour'
  ORDER BY created_at_utc DESC;
  -- Attendu : 0 résultats
  ```
- [ ] Contrôler les logs de `security-alert-monitor` (pas d'anomalie)
- [ ] Vérifier que tous les nouveaux logs ont `_sanitized: true`
  ```sql
  SELECT 
    COUNT(*) FILTER (WHERE details_json->>'_sanitized' = 'true') as sanitized,
    COUNT(*) as total
  FROM audit_logs
  WHERE created_at_utc > NOW() - INTERVAL '1 hour';
  -- Attendu : sanitized = total
  ```

### 2. Tests manuels (J+1)
- [ ] Tester un upload de prescription (générer un audit log)
- [ ] Vérifier dans `audit_logs` que le log contient :
  - `_sanitized: true`
  - `_redactions: X` (nombre de PII redactés)
  - `_timestamp: ISO8601`
- [ ] Vérifier qu'aucune PII n'est visible dans `details_json`
- [ ] Tester l'alerte manuelle : tenter une insertion directe (doit être bloquée)
  ```sql
  INSERT INTO audit_logs (event, details_json) 
  VALUES ('test_manual', '{}'::jsonb);
  -- Attendu : ERROR BLOCKED
  ```

### 3. Monitoring (J+1)
- [ ] Dashboard `/pii-monitoring` accessible et à jour
- [ ] Graphique sanitization rate affiche 100%
- [ ] Pas d'alerte critique ou d'anomalie détectée
- [ ] Logs archivés dans `hds-archive` (si cron actif)

---

## 📊 Post-déploiement (J+7)

### 1. Audit hebdomadaire
- [ ] Taux de sanitization global > 98%
  ```sql
  SELECT * FROM get_audit_sanitization_rate(7);
  -- Attendu : sanitization_rate >= 98.00
  ```
- [ ] Nombre total de redactions PII enregistré
  ```sql
  SELECT SUM((details_json->>'_redactions')::int) as total_redactions
  FROM audit_logs
  WHERE created_at_utc > NOW() - INTERVAL '7 days'
    AND details_json->>'_sanitized' = 'true';
  ```
- [ ] Vérifier distribution des redactions (types PII)
- [ ] Pas de régression sur performance (durée d'exécution edge functions)

### 2. Archivage automatique
- [ ] Vérifier archivage automatique des logs > 90 jours
  ```sql
  SELECT COUNT(*) FROM audit_logs WHERE created_at_utc < NOW() - INTERVAL '90 days';
  -- Attendu : 0 ou très faible (archivés dans hds-archive)
  ```
- [ ] Vérifier présence de fichiers dans bucket `hds-archive`
- [ ] Vérifier intégrité des archives (checksums)

### 3. Revue de sécurité
- [ ] Examen des `audit_reports` (score ≥ 95)
- [ ] Pas d'incident de sécurité lié aux PII
- [ ] Vérification conformité RGPD/HDS maintenue
- [ ] Revue des politiques RLS si nécessaire

---

## 📈 Post-déploiement (M+1)

### 1. Audit mensuel HDS complet
- [ ] Génération rapport HDS automatique
  ```bash
  # Appeler edge function
  curl -X POST https://[PROJECT].supabase.co/functions/v1/generate-hds-compliance-report \
    -H "Authorization: Bearer [ANON_KEY]" \
    -H "x-internal-key: [INTERNAL_KEY]"
  ```
- [ ] Score global HDS ≥ 95/100
- [ ] Tous les indicateurs PII au vert
- [ ] Archivage mensuel complet effectué

### 2. Validation conformité RGPD/HDS
- [ ] Article 32 RGPD (sécurité du traitement) : **CONFORME**
- [ ] Exigence HDS #7 (anonymisation systématique) : **CONFORME**
- [ ] Exigence HDS #2 (archivage 3 ans) : **CONFORME**
- [ ] Traçabilité sans exposition PII : **VALIDÉE**

### 3. Révision et amélioration continue
- [ ] Analyse des métriques de sanitization sur 30 jours
- [ ] Identification des patterns PII les plus fréquents
- [ ] Mise à jour du guide si nouvelles règles ajoutées
- [ ] Formation équipe si recrutement/onboarding

---

## 🚨 Procédure d'urgence

### En cas de détection PII non sanitisée

**1. Arrêt immédiat**
```sql
-- Désactiver temporairement les edge functions problématiques
-- (via Supabase dashboard si nécessaire)
```

**2. Analyse des logs**
```sql
-- Identifier les logs non sanitisés
SELECT * FROM audit_logs
WHERE details_json->>'_sanitized' IS NULL 
   OR (details_json->>'_sanitized')::boolean = false
ORDER BY created_at_utc DESC
LIMIT 100;
```

**3. Purge d'urgence**
```sql
-- Sauvegarder les logs non sanitisés dans hds-archive (si nécessaire)
-- Puis les supprimer de audit_logs
DELETE FROM audit_logs
WHERE details_json->>'_sanitized' IS NULL 
   OR (details_json->>'_sanitized')::boolean = false;
```

**4. Investigation et correction**
- Identifier l'edge function à l'origine du problème
- Corriger le code pour utiliser `audit()`
- Redéployer et tester

**5. Notification**
- Alerter l'équipe DevSecOps
- Documenter l'incident dans `incidents` table
- Rapport CNIL si nécessaire (selon gravité)

---

## 📞 Contacts

- **DevSecOps Lead** : [Email équipe]
- **DPO (RGPD)** : [Email DPO]
- **Responsable HDS** : [Email responsable]
- **Astreinte sécurité** : [Téléphone astreinte]

---

## 📚 Ressources

- [PRODUCTION_SECURITY.md](PRODUCTION_SECURITY.md)
- [GO_LIVE_HDS_REPORT.md](GO_LIVE_HDS_REPORT.md)
- [docs/AUDIT_USAGE_GUIDE.md](docs/AUDIT_USAGE_GUIDE.md)
- [scripts/test-audit-sanitization.sh](scripts/test-audit-sanitization.sh)
- Dashboard PII : `/pii-monitoring`
- Alertes : `/security-alerts`

---

**Dernière mise à jour** : 2025-11-14  
**Version** : 1.0.0  
**Statut** : ✅ Prêt pour Go-Live
