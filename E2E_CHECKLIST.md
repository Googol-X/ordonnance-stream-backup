# ✅ Checklist Finale E2E avec MOCK_OCR

## 🎯 Objectif
Obtenir un **PASS 4/4** sur `/test-runner-e2e` avec:
- Consignes ≥ 2
- Urgence U1 détectée (troponine_i)
- Latence P95 < 15s
- Aucune PII en clair dans les logs

---

## ✅ Étape 1: Configuration des Secrets

### 1.1 Configurer MOCK_OCR

**Via Lovable Cloud → Settings → Secrets:**

**Nom du secret:** `MOCK_OCR`

**Valeur (copier-coller exactement):**
```json
{"enabled": true, "payload": {"text": "GLYCEMIE\nCHOLESTEROL TOTAL\nTROPONINE I", "confidence": 0.92, "lang": "fr"}}
```

> ⚠️ **Important:** Bien copier toute la ligne JSON sur une seule ligne, sans retour à la ligne!

### 1.2 Vérifier ALLOW_RAW_LOGS

**Nom du secret:** `ALLOW_RAW_LOGS`

**Valeur:** `false`

---

## ✅ Étape 2: Vérifications Base de Données

### 2.1 Vérifier les consignes

```sql
SELECT test_key, consignes, flags 
FROM dictionnaire_preanalytiques 
WHERE test_key IN ('glycemie', 'cholesterol_total', 'troponine_i');
```

**Attendu:**
- `glycemie`: ["Jeûne de 10-12 heures. Eau uniquement autorisée."]
- `cholesterol_total`: ["Jeûne de 10-12 heures. Pas d'alcool 48 heures avant."]
- `troponine_i`: ["Prélèvement immédiat", "Patient au repos 15-30 min avant prélèvement", "Éviter effort physique intense avant"] + flags: ["urgence"]

### 2.2 Vérifier les règles d'urgence

```sql
SELECT rule_key, urgence_niveau, score_weight, deadline_hours 
FROM dictionnaire_urgences 
WHERE rule_key IN ('troponine_i', 'd_dimeres', 'nt_probnp');
```

**Attendu:**
- `troponine_i`: U1, score 100, deadline 2h
- `d_dimeres`: U1, score 90, deadline 4h
- `nt_probnp`: U1, score 85, deadline 6h

---

## ✅ Étape 3: Exécution Tests E2E

### 3.1 Accéder à la page de test

1. Ouvrir: `/test-runner-e2e`
2. Vérifier que la page affiche les boutons "Lancer Tests" et "Exporter JSON"

### 3.2 Lancer les tests

1. Cliquer sur **"Lancer Tests"**
2. Attendre ~10-20 secondes (4 tests en parallèle)
3. Observer l'affichage du rapport

---

## ✅ Étape 4: Validation des Résultats

### 4.1 Statut Global Attendu

**Statut:** `PASS` (badge vert)

**Métriques:**
- ✅ Pass Rate: `100%` (4/4)
- ✅ Latence P95: `< 15000ms`
- ✅ Confiance moyenne: `> 75%` (devrait être ~92%)

**Policy Checks:**
- ✅ Aucune PII en clair dans les logs
- ✅ DRY_RUN respecté

### 4.2 Par Test Case (4 sources)

Pour **chaque test** (Camera, Upload, Email, WhatsApp):

| Check | Valeur attendue |
|-------|----------------|
| Status | `DONE` (badge vert) |
| Confiance | `92%` |
| Consignes | `≥ 2` (devrait être 2-3) |
| Latence | `< 15000ms` |
| Urgence | `U1` |
| Notification | `DRY_RUN` |

**Checks détaillés (5/5 verts):**
- ✅ `latency_ok`: true
- ✅ `confidence_ok`: true
- ✅ `message_ok`: true
- ✅ `consignes_ok`: true (≥ 2)
- ✅ `no_pii_leak`: true

---

## ✅ Étape 5: Vérification Logs Pipeline

### 5.1 Vérifier la sanitization

```sql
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
- Colonne `sanitized`: `true` sur tous les events
- Colonne `redactions`: `0` ou plus (si PII détectée)
- Aucun email/téléphone en clair dans `payload_json`

### 5.2 Vérifier les dossiers patients

```sql
SELECT 
  doc_id,
  dossier_json->'urgence'->>'niveau' as urgence,
  jsonb_array_length(dossier_json->'consignes_preanalytiques') as nb_consignes,
  length(dossier_json->>'message_text') as message_length
FROM dossiers_patient
WHERE doc_id LIKE 'TEST-%'
ORDER BY created_at_utc DESC
LIMIT 10;
```

**Attendu:**
- `urgence`: `U1`
- `nb_consignes`: `≥ 2`
- `message_length`: `≥ 50`

---

## ✅ Étape 6: Export du Rapport

### 6.1 Exporter le JSON

1. Sur `/test-runner-e2e`, cliquer sur **"Exporter JSON"**
2. Télécharger le fichier `e2e-report-{run_id}.json`

### 6.2 Vérifier le contenu

```json
{
  "run_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "status": "PASS",
  "started_at": "2025-01-XX...",
  "finished_at": "2025-01-XX...",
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
      "doc_id": "TEST-...",
      "source": "camera",
      "status": "DONE",
      "confidence": 0.92,
      "urgence": "U1",
      "consignes_count": 3,
      "latency_ms": 5234,
      "notify_status": "DRY_RUN",
      "checks": {
        "latency_ok": true,
        "confidence_ok": true,
        "message_ok": true,
        "consignes_ok": true,
        "no_pii_leak": true
      },
      "errors": []
    }
    // ... 3 autres tests similaires
  ]
}
```

---

## 🎯 Livrables Finaux

### Captures d'écran requises:

1. **Page `/test-runner-e2e` avec:**
   - Statut global: PASS
   - Métriques: 100%, < 15s, > 75%
   - Policy checks: 2/2 verts
   - Les 4 test cases en vert

2. **Extrait SQL `pipeline_events`:**
   - Montrer `_sanitized: true`
   - Aucune PII en clair visible

3. **Fichier JSON exporté:**
   - `status: "PASS"`
   - `consignes_count >= 2` pour tous les tests
   - `urgence: "U1"` détecté

---

## 🚨 Troubleshooting

### Problème: Consignes < 2

**Cause:** Tests non reconnus ou dictionnaire incomplet

**Solution:**
1. Vérifier que `MOCK_OCR` est bien configuré (étape 1.1)
2. Vérifier les synonymes dans `parse-prescription` (voir logs)
3. Relancer les tests

### Problème: Urgence != U1

**Cause:** Règle d'urgence non appliquée

**Solution:**
1. Vérifier la table `dictionnaire_urgences` (étape 2.2)
2. Vérifier que `troponine_i` est bien extrait (check logs `parsed_tests`)
3. Relancer les tests

### Problème: Confiance < 75%

**Cause:** Mock OCR mal configuré

**Solution:**
1. Vérifier que `MOCK_OCR` contient bien `"confidence": 0.92`
2. Vérifier qu'il n'y a pas de caractères invisibles dans le JSON
3. Relancer les tests

### Problème: PII leak détecté

**Cause:** Sanitization désactivée

**Solution:**
1. Vérifier `ALLOW_RAW_LOGS = "false"`
2. Vérifier que `secure-logger.ts` est bien utilisé
3. Relancer les tests

---

## ✅ Validation Finale

**Checklist complète:**

- [ ] Secret `MOCK_OCR` configuré avec le payload requis
- [ ] Secret `ALLOW_RAW_LOGS = "false"`
- [ ] Table `dictionnaire_preanalytiques` contient 3 entrées avec consignes
- [ ] Table `dictionnaire_urgences` contient règle `troponine_i → U1`
- [ ] Page `/test-runner-e2e` accessible
- [ ] Tests lancés: 4/4 PASS
- [ ] Consignes: ≥ 2 pour tous les tests
- [ ] Urgence: U1 détectée
- [ ] Latence P95: < 15s
- [ ] PII sanitization: active (no leaks)
- [ ] Rapport JSON exporté
- [ ] Logs `pipeline_events` vérifiés (aucune PII)

**Si tous les checks sont verts → 🎉 E2E PASS complet!**
