# Configuration Email Intake v1

Ce guide explique comment configurer l'ingestion automatique des ordonnances par email.

## Vue d'ensemble

Le système **Email Intake v1** permet de recevoir automatiquement des ordonnances par email (PDF/JPG/PNG), de les stocker, et de déclencher le pipeline de traitement complet.

### Fonctionnalités

- ✅ Réception automatique d'emails avec pièces jointes
- ✅ Validation stricte (type, taille, format)
- ✅ Un `doc_id` créé par pièce jointe valide
- ✅ Stockage sécurisé dans le bucket `ordonnances`
- ✅ Déclenchement automatique du pipeline OCR → règles → message
- ✅ Accusé de réception automatique (si consentement patient)
- ✅ Logs complets dans `notifications_log` et `pipeline_events`
- ✅ Hash de l'email expéditeur (SHA-256) pour la confidentialité

---

## Règles de validation

### Types de fichiers acceptés
- PDF (`.pdf`)
- JPEG (`.jpg`, `.jpeg`)
- PNG (`.png`)

### Limites de taille
- **Par pièce jointe** : 15 MB maximum
- **Par email** : 30 MB maximum (total de toutes les PJ)

### Comportement multi-pièces
- 1 email avec 2 pièces jointes valides → 2 `doc_id` créés et traités
- Les fichiers rejetés sont listés dans la réponse et dans les logs

---

## Configuration du webhook

### URL de l'endpoint

```
https://[VOTRE_PROJET_ID].supabase.co/functions/v1/email-intake
```

Remplacez `[VOTRE_PROJET_ID]` par l'ID de votre projet Supabase.

---

## Intégrations possibles

### 1. SendGrid Inbound Parse

**Étapes :**
1. Connectez-vous à SendGrid → Settings → Inbound Parse
2. Ajoutez un nouveau hostname (ex: `ordonnances.votredomaine.com`)
3. Configurez l'URL de destination :
   ```
   https://[VOTRE_PROJET_ID].supabase.co/functions/v1/email-intake
   ```
4. Activez "POST the raw, full MIME message"

**Documentation :** https://sendgrid.com/docs/for-developers/parsing-email/setting-up-the-inbound-parse-webhook/

---

### 2. Mailgun Routes

**Étapes :**
1. Connectez-vous à Mailgun → Receiving → Routes
2. Créez une nouvelle route avec :
   - **Filter Expression** : `match_recipient("ordonnances@votredomaine.com")`
   - **Actions** : Forward to URL
   - **URL** : `https://[VOTRE_PROJET_ID].supabase.co/functions/v1/email-intake`

**Documentation :** https://documentation.mailgun.com/en/latest/user_manual.html#routes

---

### 3. AWS SES + Lambda

**Étapes :**
1. Configurez AWS SES pour recevoir des emails
2. Créez une règle de réception SES
3. Associez une fonction Lambda qui appelle l'endpoint :
   ```javascript
   await fetch('https://[VOTRE_PROJET_ID].supabase.co/functions/v1/email-intake', {
     method: 'POST',
     headers: { 'Content-Type': 'application/json' },
     body: JSON.stringify(parsedEmail)
   });
   ```

**Documentation :** https://docs.aws.amazon.com/ses/latest/dg/receiving-email.html

---

### 4. Cloudflare Email Workers

**Étapes :**
1. Configurez Cloudflare Email Routing
2. Créez un Email Worker qui parse et transmet les emails à l'endpoint

**Documentation :** https://developers.cloudflare.com/email-routing/email-workers/

---

## Format des données attendues

L'endpoint `/email-intake` attend un JSON avec cette structure :

```json
{
  "from": "patient@example.com",
  "to": "ordonnances@domaine.fr",
  "subject": "Ordonnance médicale",
  "attachments": [
    {
      "filename": "ordonnance.pdf",
      "content": "base64_encoded_content",
      "contentType": "application/pdf",
      "size": 1234567
    }
  ]
}
```

---

## Flux de traitement

```mermaid
graph TD
    A[Email reçu] --> B{Validation PJ}
    B -->|Valide| C[Stocker dans storage]
    B -->|Invalide| D[Ajouter au log des rejets]
    C --> E[Créer doc_id unique]
    E --> F[Créer ingestion]
    F --> G[Créer OCR payload]
    G --> H[Déclencher pipeline]
    H --> I[Parser tests]
    I --> J[Appliquer règles]
    J --> K[Générer message patient]
    K --> L{Patient connu?}
    L -->|Oui + consentement| M[Envoyer accusé]
    L -->|Non| N[Logger sans email]
    M --> O[Fin]
    N --> O
    D --> O
```

---

## Environnement et configuration

### Variables d'environnement requises

Ces variables sont déjà configurées dans votre projet :

- `SUPABASE_URL` : URL de votre projet Supabase
- `SUPABASE_SERVICE_ROLE_KEY` : Clé service role
- `RESEND_API_KEY` : Clé API Resend (pour les accusés de réception)
- `RESEND_FROM` : Adresse email expéditeur (ex: `ordonnances@votredomaine.com`)
- `RESEND_BASE` : Base URL Resend (par défaut: `https://api.resend.com`)
- `NOTIF_DRY_RUN` : `true` pour simuler les envois sans vraiment envoyer (utile en préproduction)

---

## Test de l'intégration

### Page de test web

Accédez à `/email-intake-test` pour tester manuellement :

1. Saisissez un email expéditeur
2. Ajoutez des fichiers (PDF/JPG/PNG)
3. Cliquez sur "Simuler réception email"
4. Vérifiez les résultats et les logs

### Test avec cURL

```bash
# Préparer un fichier en base64
FILE_B64=$(base64 -w 0 ordonnance.pdf)

# Envoyer la requête
curl -X POST \
  https://[VOTRE_PROJET_ID].supabase.co/functions/v1/email-intake \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer [VOTRE_ANON_KEY]" \
  -d '{
    "from": "patient@example.com",
    "to": "ordonnances@domaine.fr",
    "subject": "Test",
    "attachments": [{
      "filename": "ordonnance.pdf",
      "content": "'"$FILE_B64"'",
      "contentType": "application/pdf",
      "size": 12345
    }]
  }'
```

---

## Sécurité et confidentialité

### Hashing des emails
- Les emails expéditeurs sont automatiquement hashés (SHA-256)
- Seul le hash est stocké dans la base (`from_hash`)
- Permet la traçabilité sans exposer les emails

### RLS (Row Level Security)
- Toutes les tables sensibles ont des politiques RLS actives
- Les logs de notifications ne sont accessibles qu'aux admins

### Consentement
- L'accusé de réception n'est envoyé que si :
  - Le patient existe dans la table `patients` ET
  - `consentement_notification = true`
- Sinon, les documents sont traités mais aucun email n'est envoyé

---

## Logs et monitoring

### Table `notifications_log`
Chaque traitement d'email crée une entrée avec :
- `doc_id` : Premier document créé (ou "NONE")
- `canal` : "email"
- `statut` : "SUCCESS" ou "FAILED"
- `payload_envoye` : Hash expéditeur, docs traités, fichiers rejetés
- `error_message` : Détails des erreurs éventuelles

### Table `pipeline_events`
Chaque `doc_id` génère des événements de pipeline permettant de tracer :
- OCR → parsing → règles → message
- Temps d'exécution, erreurs, etc.

---

## Dépannage

### Problème : Aucun email reçu
- ✅ Vérifiez la configuration de votre service email (SendGrid, Mailgun, etc.)
- ✅ Vérifiez que le webhook pointe vers la bonne URL
- ✅ Vérifiez les logs du service email pour voir si des erreurs sont remontées

### Problème : Fichiers rejetés
- ✅ Vérifiez que le type MIME est bien `application/pdf`, `image/jpeg`, ou `image/png`
- ✅ Vérifiez la taille des fichiers (15 MB max par fichier, 30 MB total)
- ✅ Consultez les logs dans `notifications_log` pour voir les raisons exactes

### Problème : Pipeline ne se déclenche pas
- ✅ Vérifiez que l'ingestion a bien été créée dans la table `ingestions`
- ✅ Vérifiez les logs de l'edge function `email-intake`
- ✅ Vérifiez que l'edge function `pipeline-orchestrator` est bien déployée

### Problème : Pas d'accusé de réception
- ✅ Vérifiez que `RESEND_API_KEY` et `RESEND_FROM` sont configurés
- ✅ Vérifiez que le patient existe dans la table `patients` avec `consentement_notification = true`
- ✅ Si `NOTIF_DRY_RUN = true`, les emails ne sont pas vraiment envoyés (mode test)

---

## Support

Pour toute question ou problème :
1. Consultez les logs dans Supabase → Functions → Logs
2. Vérifiez la table `pipeline_events` pour tracer un `doc_id` spécifique
3. Consultez la table `notifications_log` pour les détails d'envoi

---

## Roadmap

- [ ] Support des emails multi-langues
- [ ] Détection automatique du type de document (ordonnance vs résultats)
- [ ] Extraction automatique des métadonnées (nom patient, date, médecin)
- [ ] Intégration avec des systèmes de messagerie sécurisée (MS2, Zeppelinmail)
- [ ] Support des fichiers DICOM (imagerie médicale)
