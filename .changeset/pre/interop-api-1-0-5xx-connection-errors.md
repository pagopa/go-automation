---
'@pagopa/go-runbook': patch
---

Nel runbook interop-api-1.0-apigw-5xx aggiunge quattro casi: connessione rifiutata o scaduta verso un altro microservizio, 503 del backend, connessione interrotta fra API Gateway e il backend e 500 del microservizio chiamato. Un token scaduto non viene più segnalato anche come errore nel recupero della chiave pubblica.
