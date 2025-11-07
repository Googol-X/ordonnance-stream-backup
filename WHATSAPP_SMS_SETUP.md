# Configuration WhatsApp/SMS Intake v1

Guide de configuration pour l'ingestion d'ordonnances via WhatsApp et SMS.

## Vue d'ensemble

Le système **WhatsApp/SMS Intake v1** permet de recevoir des photos d'ordonnances via WhatsApp ou SMS (MMS), de les stocker et de déclencher automatiquement le pipeline de traitement.

### Fonctionnalités

- ✅ Réception de photos via WhatsApp/SMS
- ✅ Validation stricte (type, taille)
- ✅ Téléchargement et stockage automatique
- ✅ Un `doc_id` par média
- ✅ Réponse automatique < 5s
- ✅ Hash du numéro de téléphone (SHA-256)
- ✅ Support Twilio WhatsApp API

---

## Règles de validation

### Types de médias acceptés
- JPEG (`.jpg`, `.jpeg`)
- PNG (`.png`)
- PDF (`.pdf`)

### Limites
- **Taille maximum** : 5 MB par média
- **Multi-médias** : Seul le premier média est traité, les autres sont ignorés avec avertissement

---

## Configuration Twilio WhatsApp

### 1. Créer un compte Twilio

1. Inscrivez-vous sur https://www.twilio.com/
2. Créez un nouveau projet
3. Activez WhatsApp Sandbox (pour les tests) ou demandez un numéro WhatsApp Business

### 2. Configurer le webhook

Dans la console Twilio :

1. Allez dans **Messaging** → **Settings** → **WhatsApp Sandbox Settings**
2. Configurez le webhook "WHEN A MESSAGE COMES IN" :

```
https://[VOTRE_PROJET_ID].supabase.co/functions/v1/whatsapp-intake
```

3. Méthode : **HTTP POST**
4. Sauvegardez

### 3. Tester avec WhatsApp Sandbox

1. Envoyez le code d'activation au numéro sandbox (ex: `join [code]`)
2. Envoyez une photo d'ordonnance
3. Vous devriez recevoir : `✅ Dossier ORD-XXX en cours de traitement...`

---

## Configuration Twilio SMS (MMS)

### 1. Obtenir un numéro Twilio

1. Dans la console Twilio, allez dans **Phone Numbers** → **Buy a number**
2. Achetez un numéro avec capacité MMS

### 2. Configurer le webhook

1. Sélectionnez votre numéro
2. Dans **Messaging Configuration**, configurez :
   - **A MESSAGE COMES IN** :
     ```
     https://[VOTRE_PROJET_ID].supabase.co/functions/v1/whatsapp-intake
     ```
   - Méthode : **HTTP POST**

### 3. Tester

1. Envoyez un MMS (message avec photo) au numéro Twilio
2. Vous recevrez un SMS de confirmation avec le `doc_id`

---

## Format des données attendues

L'endpoint `/whatsapp-intake` reçoit de Twilio :

```json
{
  "From": "whatsapp:+33612345678",
  "MediaUrl0": "https://api.twilio.com/2010-04-01/Accounts/.../Media/ME...",
  "MediaContentType0": "image/jpeg",
  "NumMedia": "1",
  "Body": "Voici mon ordonnance",
  "MessageSid": "SM..."
}
```

Le code normalise automatiquement ces champs en :
```json
{
  "from": "+33612345678",
  "media_url": "https://...",
  "media_type": "image/jpeg",
  "num_media": "1",
  "timestamp": "2024-01-15T10:30:00Z"
}
```

---

## Flux de traitement

```
1. Message reçu → Validation type/taille
2. Téléchargement média depuis Twilio
3. Upload vers storage (/ordonnances/YYYY-MM-DD/whatsapp-ORD-XXX.jpg)
4. Création doc_id = ORD-{timestamp}-{uuid}
5. Insertion ingestion (source="whatsapp_mms")
6. Création OCR payload
7. Déclenchement pipeline-orchestrator
8. Réponse immédiate au patient (< 5s)
```

---

## Messages de réponse

### Succès
```
✅ Dossier ORD-1234567890-abc1 en cours de traitement. 
Vous recevrez vos consignes dès qu'elles seront prêtes.
```

### Erreurs courantes

**Type non supporté :**
```
❌ Type de média non supporté: video/mp4. Acceptés: JPEG, PNG, PDF
```

**Fichier trop volumineux :**
```
❌ Fichier trop volumineux: 7.2 MB > 5 MB
```

**Plusieurs médias :**
```
⚠️ 3 médias reçus, traitement du premier uniquement
✅ Dossier ORD-XXX en cours...
```

---

## Sécurité et confidentialité

### Hash des numéros
- Les numéros de téléphone sont hashés (SHA-256)
- Seul le hash est stocké : `from_hash`
- Permet la traçabilité sans exposer les numéros

### Données dans les réponses
- ❌ Jamais de données médicales dans les réponses
- ✅ Uniquement : `doc_id`, statut, messages génériques
- ✅ Les consignes détaillées sont envoyées plus tard via le canal préféré du patient

### RLS
- Toutes les tables sensibles ont des politiques RLS
- Les logs ne sont accessibles qu'aux admins

---

## Variables d'environnement

Déjà configurées dans votre projet :

- `SUPABASE_URL` : URL du projet
- `SUPABASE_SERVICE_ROLE_KEY` : Clé service
- `NOTIF_DRY_RUN` : `true` pour simuler (préproduction)

---

## Monitoring et logs

### Table `ingestions`
Chaque message crée une entrée avec :
- `doc_id` : Identifiant unique
- `source` : "whatsapp_mms"
- `storage_uri` : Chemin du fichier
- `metadata_json.from_hash` : Hash du numéro

### Table `notifications_log`
Logs des réponses envoyées :
- `canal` : "whatsapp"
- `statut` : "SUCCESS" ou "FAILED"
- `payload_envoye` : Hash et doc_id

### Table `pipeline_events`
Suivi complet du traitement pour chaque `doc_id`

---

## Test manuel

### Via cURL

```bash
curl -X POST https://[PROJECT_ID].supabase.co/functions/v1/whatsapp-intake \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer [ANON_KEY]" \
  -d '{
    "from": "+33612345678",
    "media_url": "https://example.com/ordonnance.jpg",
    "media_type": "image/jpeg",
    "num_media": "1",
    "timestamp": "2024-01-15T10:30:00Z"
  }'
```

### Via Twilio Console

1. Allez dans **Develop** → **Phone Numbers** → **Manage** → **Active numbers**
2. Cliquez sur votre numéro
3. Dans **Messaging Configuration**, testez avec "Test your webhook"

---

## Dépannage

### Problème : Pas de réponse reçue
- ✅ Vérifiez que le webhook est bien configuré dans Twilio
- ✅ Vérifiez les logs Twilio : **Monitor** → **Logs** → **Messaging**
- ✅ Vérifiez les logs de l'edge function dans Supabase

### Problème : "Type non supporté"
- ✅ Vérifiez que vous envoyez bien une image (JPEG/PNG) ou un PDF
- ✅ Les vidéos ne sont pas supportées

### Problème : "Fichier trop volumineux"
- ✅ Compressez l'image avant envoi
- ✅ Limite actuelle : 5 MB

### Problème : Pipeline ne se déclenche pas
- ✅ Vérifiez que l'ingestion est créée dans la table `ingestions`
- ✅ Consultez les logs de `pipeline-orchestrator`

---

## Coûts Twilio

### WhatsApp Business
- **Messages entrants** : Gratuit
- **Messages sortants** : ~0.005 USD par message (varie selon le pays)
- **Numéro WhatsApp Business** : Demande à Twilio (process d'approbation)

### SMS/MMS
- **SMS entrants** : Gratuit
- **SMS sortants** : ~0.01 USD par SMS
- **MMS entrants** : ~0.01 USD par MMS
- **MMS sortants** : ~0.02 USD par MMS
- **Numéro de téléphone** : ~1 USD/mois

---

## Intégrations alternatives

### 1. WhatsApp Business API (Meta)
Pour une intégration directe avec Meta sans passer par Twilio.

**Avantages :**
- Pas de frais Twilio
- Plus de contrôle

**Inconvénients :**
- Plus complexe à mettre en place
- Nécessite une entreprise vérifiée

### 2. Vonage (Nexmo)
Alternative à Twilio pour SMS/MMS.

### 3. MessageBird
Autre alternative pour messaging.

---

## Roadmap

- [ ] Support des vidéos (extraction de frames)
- [ ] Reconnaissance vocale (audio → texte)
- [ ] Chatbot conversationnel pour guider la prise de photo
- [ ] Détection automatique de la qualité de l'image avant traitement
- [ ] Support multi-langues dans les réponses
- [ ] Intégration WhatsApp Business API directe (sans Twilio)

---

## Exemple de workflow complet

```
Patient : [Envoie photo via WhatsApp]
         ↓
Twilio : POST /whatsapp-intake
         {from, media_url, media_type}
         ↓
Edge Function :
  1. Valide type/taille
  2. Télécharge média
  3. Upload storage
  4. Crée doc_id
  5. Lance pipeline
         ↓
Patient : ✅ "Dossier ORD-XXX en cours..."
         ↓
[Pipeline OCR → Règles → Message]
         ↓
Patient : 📋 "Vos consignes : à jeun 12h, tube sec..."
```

---

## Support

Logs disponibles dans :
1. **Twilio Console** : Monitor → Logs → Messaging
2. **Supabase** : Functions → whatsapp-intake → Logs
3. **Base de données** : Tables `pipeline_events`, `notifications_log`, `ingestions`
