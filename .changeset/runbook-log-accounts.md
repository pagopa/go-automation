---
'@pagopa/go-runbook': major
---

Ogni log group dei runbook SEND dichiara il suo account AWS logico (`send/core` o `send/confinfo`) e il suo nome per
ambiente, con il nuovo tipo `AccountLogGroup`. L'occorrenza dà solo l'ambiente: un runbook legge ogni log group
nell'account che dichiara, anche quando l'allarme è scattato nell'altro account dello stesso ambiente.

- Nuovo modo di selezione `environment` in `AwsAccountSelection`, con i log group che la giustificano; un'occorrenza di
  un altro prodotto si rifiuta prima di leggere (`AWS_OCCURRENCE_ACCOUNT_MISMATCH`).
- `AwsAccountsPort` ha il metodo nuovo `isOccurrenceOf(product)`: chi implementa la porta deve aggiungerlo.
- Gli step e i lettori dichiarano i log group che leggono con `logTargets()`; quelli con un `AccountLogGroup` chiedono
  il servizio `awsAccounts`.
- Il motore aggiunge il parametro `awsAccountEnvironment`; output, variabili e riepilogo riportano il nome del log
  group dell'ambiente dell'esecuzione.
- I log di esecuzione del runbook `pn-delivery-B2B-ApiGwAlarm` sono quelli della sua API.
- `Lambda-DailyExport-DynamoDbTable-LogInvocationErrors-Alarm` legge `send/core` e `send/confinfo` dell'ambiente
  dell'esecuzione, non più tutti i profili configurati.
