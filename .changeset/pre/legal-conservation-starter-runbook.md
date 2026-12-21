---
'@pagopa/go-runbook': minor
---

Nuovo runbook per l'allarme pn-legalConservationStarter-CSost-downstream-detection-Alarm: riconosce l'errore del servizio CSost di Konecta, il timeout E_GEN_9999 e il 503 con pagina HTML. Le Lambda che scrivono log in JSON ora si ricostruiscono per requestId, e il timeout della Lambda si riconosce solo dai segnali del runtime, non più dalla parola «timeout» in un messaggio applicativo.
