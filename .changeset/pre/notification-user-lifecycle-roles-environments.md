---
'@pagopa/go-runbook': patch
---

Nel runbook k8s-interop-be-notification-user-lifecycle-consumer-errors riconosce il 409 sulla rimozione di qualsiasi ruolo dalla configurazione delle notifiche, estende gli ambienti dei casi Kafka già documentati e aggiunge quattro casi: consumer non riconosciuto dal coordinator, timeout di Heartbeat e Fetch, uscita dal gruppo non riuscita e connessione rifiutata dal servizio di configurazione delle notifiche.
