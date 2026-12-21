---
'@pagopa/go-runbook': minor
---

Nuovo runbook per l'allarme pn-legalConservationStarter-LogInvocationErrors-Alarm: riconosce l'host di CSost non risolto che manda la Lambda in timeout e il timeout di connessione verso CSost di Konecta, con o senza il timeout della Lambda, e legge l'ora che precede l'allarme. Nelle Lambda con log JSON le righe di piattaforma del runtime restano nell'invocazione a cui si riferiscono, non prendono il posto del messaggio d'errore e il loro `platform.report` dà durata e memoria dell'invocazione; i runbook Lambda possono dichiarare una finestra di analisi propria.
