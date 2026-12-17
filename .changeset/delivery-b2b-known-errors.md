---
'@pagopa/go-runbook': patch
---

Il runbook `pn-delivery-B2B-ApiGwAlarm` riconosce sette nuovi errori (risposta HTML al posto del JSON, transazione DynamoDB in conflitto su pn-data-vault, memoria direct buffer esaurita su pn-delivery e Safe Storage, 502 di SelfcarePG e SelfcarePA, invocazione della Lambda fallita con 500), legge anche i log di pn-delivery-push e riconosce il timeout verso pn-data-vault anche alla lettura dei destinatari. L’authorizer dell’API è ora quello reale, `pn-ApiKeyAuthorizerV2Lambda`: i suoi timeout a 10 secondi non sono più classificati come errori.
