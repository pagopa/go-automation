---
'@pagopa/go-runbook': minor
---

Nuovo runbook pn-oidc-api-ErrorAlarm: riconosce il parametro Origin mancante, lo stato OIDC non trovato e l'origin non consentito, leggendo i log di pn-oidcLambda per integrationRequestId. Il toolkit API Gateway accetta ora una Lambda di integrazione (`integrationLambda`) al posto del microservizio di ingresso, e la lettura dei log Lambda per richiesta (`QueryApiGwLambdaLogsStep`) è condivisa.
