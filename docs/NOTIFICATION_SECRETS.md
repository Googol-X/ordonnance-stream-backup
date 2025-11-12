# Configuration des Secrets de Notification

## Vue d'ensemble
Les notifications patient utilisent **Resend** pour les emails et **Twilio** pour les SMS.

## Secrets requis

### 1. RESEND_FROM
- **Format** : `"Nom Expéditeur <email@domaine-verifie.com>"`
- **Exemple** : `"Laboratoire Dupont <resultats@labdupont.fr>"`
- **⚠️ IMPORTANT** : Le domaine doit être vérifié dans votre compte Resend
- **Vérification** : https://resend.com/domains
- **Erreur typique** : `Invalid 'from' field` → domaine non vérifié ou format incorrect

### 2. RESEND_API_KEY
- **Format** : `re_XXXXXXXXXXXXXXXXXXXX`
- **Obtention** : https://resend.com/api-keys
- **⚠️ IMPORTANT** : Utiliser une clé avec les permissions d'envoi d'emails

### 3. TWILIO_ACCOUNT_SID
- **Format** : `ACXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX`
- **Obtention** : https://console.twilio.com/
- **Localisation** : Dashboard principal, section "Account Info"

### 4. TWILIO_AUTH_TOKEN
- **Format** : Token alphanumérique (32 caractères)
- **Obtention** : https://console.twilio.com/
- **⚠️ SÉCURITÉ** : Ne jamais partager ce token

### 5. TWILIO_WHATSAPP_FROM
- **Format** : `+XXXXXXXXXXX` (format international E.164)
- **Exemple** : `+14155238886`
- **⚠️ IMPORTANT** : Doit correspondre à un numéro actif dans votre compte Twilio
- **Vérification** : https://console.twilio.com/us1/develop/phone-numbers/manage/incoming
- **Erreur typique** : `Mismatch between the 'From' number` → numéro incorrect ou compte différent

## Test de configuration

Après avoir configuré les secrets, uploader une ordonnance de test et vérifier :

1. **Logs de l'edge function `notify-patient`** :
   - Doit afficher `✅ YES` pour tous les secrets
   - Pas de valeurs par défaut utilisées

2. **Table `notifications_log`** :
   - Statut `SUCCESS` pour email et SMS
   - Pas de `error_message`

## Dépannage

### Email non reçu
- Vérifier que le domaine est vérifié dans Resend
- Vérifier le format de `RESEND_FROM`
- Consulter les logs Resend : https://resend.com/emails

### SMS non reçu
- Vérifier que `TWILIO_WHATSAPP_FROM` correspond exactement au numéro Twilio
- Vérifier que le numéro est actif : https://console.twilio.com/us1/develop/phone-numbers
- Consulter les logs Twilio : https://console.twilio.com/monitor/logs/sms

## Logs attendus après correction

```
[notify-patient] 📧 RESEND_FROM loaded: ✅ YES
[notify-patient] 📧 RESEND_API_KEY loaded: ✅ YES
[notify-patient] Email sent to patient@example.com
[notify-patient] 📱 TWILIO_ACCOUNT_SID loaded: ✅ YES
[notify-patient] 📱 TWILIO_AUTH_TOKEN loaded: ✅ YES
[notify-patient] 📱 TWILIO_WHATSAPP_FROM loaded: ✅ YES (+14155238886)
[notify-patient] SMS sent to +33666068366
```

## Sécurité

- Tous les secrets sont chiffrés dans Lovable Cloud
- Ne jamais exposer ces secrets dans le code frontend
- Utiliser uniquement dans les edge functions (backend)
- Rotation régulière des tokens recommandée
