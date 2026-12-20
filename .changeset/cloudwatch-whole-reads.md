---
'@pagopa/go-aws': major
---

Le letture di CloudWatch non restituiscono più dati incompleti come se fossero interi.

- **`getMetricData` fallisce se la metrica non è letta per intero.** Prima, con un esito `PartialData`, `Forbidden` o `InternalError`, restituiva i dati disponibili o un elenco vuoto, e leggeva solo la prima pagina. Ora segue tutte le pagine. Chi vuole anche i dati parziali usa `getMetricSeries`, che dice di ogni metrica come è finita la lettura.
- **Una pagina che si ripete è un errore** per `getMetricData`, `getMetricSeries`, `listMetrics` e `describeAlarmHistory`. Prima `getMetricSeries`, `listMetrics` e `describeAlarmHistory` si fermavano e restituivano quanto letto fino a lì.
