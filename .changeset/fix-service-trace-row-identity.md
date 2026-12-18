---
'@pagopa/go-runbook': patch
---

Nei runbook di servizio l'errore che ha fatto partire l'analisi non viene più contato una seconda volta fra gli errori della sua traccia quando CloudWatch restituisce lo stesso log con un identificativo diverso.
