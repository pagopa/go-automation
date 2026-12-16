---
'@pagopa/go-runbook': patch
---

Il runbook `pn-delivery-push-B2B-ApiGwAlarm` riconosce sette nuovi errori (documento rimosso da Safe Storage, conflitto S3 409 sul restore, fileKey malformata, memoria direct buffer esaurita su Safe Storage, 503 di pn-delivery, pn-data-vault non disponibile o in timeout) e legge anche i log di pn-delivery. L’authorizer dell’API è ora quello reale, `pn-ApiKeyAuthorizerV2Lambda`: i suoi timeout a 10 secondi non sono più classificati come errori. Rimosso il caso 403 per header Authorization malformato: l’allarme scatta solo sui 5xx e quel caso poteva nascondere un errore non riconosciuto.
