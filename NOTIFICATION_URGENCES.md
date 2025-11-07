# Système de Notification Automatique des Urgences

## Vue d'ensemble

Le système de notification automatique détecte les urgences vitales (U1) dans le pipeline et envoie immédiatement des alertes par email et SMS aux destinataires configurés.

## Fonctionnement

### 1. Détection d'urgence

Lorsqu'un document est traité par le pipeline :
1. L'edge function `apply-rules` analyse les tests extraits
2. Elle compare avec le `dictionnaire_urgences` pour détecter :
   - Tests critiques (troponine, d-dimères, lactates, etc.)
   - Mots-clés d'urgence (URGENT, STAT, EN URGENCE, etc.)
3. Elle calcule un niveau d'urgence (U0, U1, U2, U3) avec score de priorité

### 2. Déclenchement automatique

Si une urgence U1 est détectée dans `pipeline-orchestrator` :
1. Appel immédiat de l'edge function `notify-urgency`
2. Envoi parallèle des notifications email et SMS
3. Logging dans `notifications_log`
4. Création d'une alerte système dans `system_alerts`

### 3. Canaux de notification

#### Email (via Resend)
- Template HTML professionnel avec urgence visuelle
- Informations détaillées : doc_id, raison, délai, nombre de tests
- Lien direct vers le dossier de revue
- Envoyé à tous les emails configurés

#### SMS (via Twilio)
- Message court et urgent (~160 caractères)
- Format : "🚨 URGENCE VITALE U1 - Doc [ID]: [Raison]. Action requise sous [délai]h."
- Envoyé à tous les numéros configurés

## Configuration

### Accès à l'interface

Rendez-vous sur `/notification-settings` pour :
- Ajouter/supprimer des emails de notification
- Ajouter/supprimer des numéros de téléphone (format international +33...)
- Voir le résumé de la configuration active

### Variables d'environnement requises

**Pour les emails (Resend) :**
- `RESEND_API_KEY` : Clé API Resend (déjà configurée)
- `RESEND_FROM` : Email expéditeur (déjà configurée)

**Pour les SMS (Twilio) :**
- `TWILIO_ACCOUNT_SID` : SID du compte Twilio (déjà configuré)
- `TWILIO_AUTH_TOKEN` : Token d'authentification (déjà configuré)
- `TWILIO_WHATSAPP_FROM` : Numéro Twilio expéditeur (déjà configuré)

### Configuration des destinataires

Les destinataires sont stockés dans `system_config` :
- `URGENCY_NOTIFICATION_EMAILS` : Liste d'emails séparés par des virgules
- `URGENCY_NOTIFICATION_PHONES` : Liste de téléphones séparés par des virgules

## Règles d'urgence U1

Les règles suivantes déclenchent une urgence U1 (2h maximum) :

### Tests critiques (test_override)
- **troponine** / **troponine_ultrasensible** : Suspicion d'infarctus du myocarde
- **d_dimeres** : Suspicion d'embolie pulmonaire
- **lactates** : Suspicion de choc septique
- **nt_probnp** : Insuffisance cardiaque aiguë (4h)
- **gaz_sang** : Détresse respiratoire ou métabolique (1h)

### Mots-clés (keyword_rule)
- **urgent** : Ordonnance marquée URGENT
- **stat** : Ordonnance marquée STAT (1h)
- **urgence vitale** : Mention explicite (1h)
- **en urgence** : Mention d'urgence

## Monitoring

### Logs de notification

Consultez `notifications_log` pour voir :
- Toutes les tentatives de notification (SENT / FAILED)
- Canal utilisé (EMAIL / SMS)
- Destinataire (hashé si PII activé)
- Payload envoyé
- Erreurs éventuelles

### Alertes système

Les urgences U1 créent automatiquement une alerte dans `system_alerts` :
- Type : `critical_urgency`
- Sévérité : `critical`
- Message détaillé avec raison

### Pipeline events

Chaque notification est loggée dans `pipeline_events` :
- Step : `notification_urgency`
- Status : SUCCESS / FAILED
- Payload : nombre de notifications envoyées

## Exemples d'utilisation

### Tester le système

1. Aller sur `/test-urgency`
2. Cliquer sur "U1 - Troponine (urgence vitale)"
3. Le système détecte l'urgence mais ne notifie pas (mode test)

### Tester les notifications réelles

```typescript
// Appeler directement la fonction avec un doc_id réel
await supabase.functions.invoke("notify-urgency", {
  body: {
    doc_id: "DOC-123456",
    urgence_niveau: "U1",
    urgence_reason: "Troponine détectée - suspicion infarctus",
    deadline_hours: 2,
    nb_tests: 3
  }
});
```

### Ajouter de nouveaux destinataires

1. Aller sur `/notification-settings`
2. Ajouter des emails ou téléphones
3. Cliquer sur "Enregistrer"
4. Les nouveaux destinataires recevront immédiatement les prochaines alertes U1

## Sécurité et conformité

### PII Protection
- Les emails et téléphones dans les logs sont hashés (via `secure-logger`)
- Les messages patients ne sont jamais loggés en clair
- Utilisation de `logEvent` avec `pii: true`

### RGPD
- Consentement implicite pour notifications d'urgence (justification : intérêt vital)
- Logs dans `notifications_log` avec rétention conforme
- Hachage des destinataires pour traçabilité sans exposition

### Failover
- Si l'envoi échoue, l'erreur est loggée mais le pipeline continue
- Les notifications ne bloquent jamais le traitement du document
- Retry possible via l'historique des tentatives

## Dépannage

### Aucune notification reçue
1. Vérifier la configuration dans `/notification-settings`
2. Vérifier les logs dans `notifications_log` pour l'erreur exacte
3. Vérifier que les secrets Resend/Twilio sont bien configurés
4. Vérifier que le niveau est bien U1 (pas U2 ou U3)

### Emails bloqués
- Vérifier que le domaine d'envoi est validé dans Resend
- Vérifier les quotas API Resend
- Vérifier les spams chez les destinataires

### SMS non reçus
- Vérifier le format international du numéro (+33...)
- Vérifier le crédit Twilio
- Vérifier que le numéro Twilio est actif

## Performance

- Notifications envoyées en parallèle (pas de blocage)
- Timeout : 30 secondes maximum
- Pas d'impact sur le temps de traitement du pipeline
- Logging asynchrone avec `waitUntil()`

## Extensions futures

- [ ] Notifications WhatsApp (Twilio)
- [ ] Notifications push (Firebase Cloud Messaging)
- [ ] Escalade automatique si pas d'accusé de réception
- [ ] Routage intelligent selon les gardes/astreintes
- [ ] Dashboard temps réel des notifications
