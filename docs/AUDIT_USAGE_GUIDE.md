# 📘 Guide d'utilisation de audit() - Obligatoire pour tous les développeurs

## ⚠️ RÈGLE ABSOLUE
**JAMAIS d'insertion directe dans `audit_logs`**. 
**TOUJOURS utiliser `audit()` de `_shared/audit.ts`**

## ✅ Utilisation correcte

```typescript
import { audit, auditAuth, auditDataAccess } from "../_shared/audit.ts";

// 1. Log générique
await audit("user_action", { 
  action: "document_uploaded", 
  docId: "abc123" 
}, userId);

// 2. Log d'authentification
await auditAuth("login", userId, { method: "email" });

// 3. Log d'accès aux données
await auditDataAccess("patients", "read", userId, { patientId: "p123" });
```

## ❌ À NE JAMAIS FAIRE

```typescript
// ❌ INTERDIT : Insertion directe
await supabase.from("audit_logs").insert({
  event: "test",
  details_json: { ... }
});
// BLOQUÉ par le trigger enforce_audit_sanitization
```

## 🔍 Vérification

Les logs générés par `audit()` contiennent automatiquement :
- `_sanitized: true`
- `_redactions: X` (nombre de PII redactés)
- `_timestamp: ISO8601` (horodatage UTC)

## 🛡️ Sécurité

### PII automatiquement redacté
- **Emails** : `user@example.com` → `[EMAIL_REDACTED]` ou `[EMAIL_sha6:abc123]`
- **Téléphones** : `0612345678` → `[PHONE_REDACTED]` ou `[PHONE_sha6:def456]`
- **Noms propres** : `Jean Dupont` → `[NAME_REDACTED]`
- **Adresses** : `12 rue de la Paix, Paris` → `[ADDRESS_REDACTED]`
- **Numéros de sécurité sociale** : `1 85 03 75 123 456 78` → `[SSN_REDACTED]`
- **IBAN** : `FR76 1234 5678 9012 3456 7890 123` → `[IBAN_REDACTED]`

### Hashing sécurisé
- Utilise HMAC-SHA256 avec `PII_PEPPER` pour permettre la corrélation sans exposer les données
- Format : `[EMAIL_sha6:abc123]` (6 premiers caractères du hash)
- Identique pour le même email/téléphone, différent pour chaque instance

### Respect RGPD/HDS
- ✅ Conformité article 32 RGPD (sécurité du traitement)
- ✅ Conformité exigence HDS #7 (anonymisation systématique)
- ✅ Traçabilité sans exposition de données personnelles

## 📊 Monitoring

### Taux de sanitization
```sql
-- Taux de sanitization des 7 derniers jours
SELECT * FROM get_audit_sanitization_rate(7);
```

**Résultat attendu** :
```
total_logs | sanitized_logs | sanitization_rate | total_redactions
-----------|----------------|-------------------|------------------
    1500   |      1500      |      100.00      |        234
```

### Alertes automatiques
- **Alerte critique** : Taux de sanitization < 95% sur 24h
- **Alerte bloquante** : Trigger SQL désactivé (anomalie système)
- **Surveillance continue** : `security-alert-monitor` vérifie toutes les 5 min

## 🚨 En cas d'erreur

### Erreur : `BLOCKED: audit_logs insertion must be sanitized`

**Cause** : Tentative d'insertion directe dans `audit_logs` sans passer par `audit()`

**Solution** :
```typescript
// ❌ AVANT (insertion directe)
await supabase.from("audit_logs").insert({
  event: "user_login",
  details_json: { email: "user@example.com" }
});

// ✅ APRÈS (utiliser audit())
await audit("user_login", { 
  email: "user@example.com"  // Sera automatiquement redacté
});
```

### Erreur : `_sanitized flag missing`

**Cause** : Fonction `audit()` non utilisée ou modification manuelle du payload

**Solution** : Toujours utiliser `audit()`, `auditAuth()` ou `auditDataAccess()` fournis par `_shared/audit.ts`

## 🧪 Tests et validation

### Test unitaire
```typescript
import { audit } from "../_shared/audit.ts";

// Test : vérifier que PII est redacté
const result = await audit("test_event", {
  email: "test@example.com",
  phone: "0612345678"
});

// Vérifier dans audit_logs
const logs = await supabase
  .from("audit_logs")
  .select("*")
  .eq("event", "test_event")
  .single();

console.assert(logs.details_json._sanitized === true);
console.assert(logs.details_json._redactions >= 2);
console.assert(!JSON.stringify(logs.details_json).includes("test@example.com"));
```

### Test de régression
Exécuter le script automatisé :
```bash
bash scripts/test-audit-sanitization.sh
```

## 📚 Ressources

- **Documentation complète** : [PRODUCTION_SECURITY.md](../PRODUCTION_SECURITY.md)
- **Guide HDS** : [GO_LIVE_HDS_REPORT.md](../GO_LIVE_HDS_REPORT.md)
- **Monitoring PII** : `/pii-monitoring` (dashboard admin)
- **Alertes temps réel** : `/security-alerts` (dashboard admin)

## 🔗 Liens utiles

- **Code source** : `supabase/functions/_shared/audit.ts`
- **Trigger SQL** : Migration `20250109000001_enforce_audit_sanitization.sql`
- **Tests E2E** : `scripts/test-audit-sanitization.sh`

---

**Dernière mise à jour** : 2025-11-14  
**Version** : 1.0.0  
**Contact** : Équipe DevSecOps LabFlow
