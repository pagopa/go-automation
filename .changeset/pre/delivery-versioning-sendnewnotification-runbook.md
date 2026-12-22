---
'@pagopa/go-runbook': minor
---

Nuovo runbook per l'allarme pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm: legge solo ciò che l'allarme conta (righe FATAL e invocazioni fallite) e riconosce il timeout sporadico della Lambda nella chiamata a pn-delivery. Il toolkit SEND esporta CloudWatchLogsQueryStep, per i runbook che usano una query degli errori propria.
