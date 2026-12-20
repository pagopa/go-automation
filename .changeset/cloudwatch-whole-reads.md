---
'@pagopa/go-aws': patch
---

Le letture di CloudWatch non restituiscono più dati incompleti come se fossero interi: `getMetricData` segue tutte le pagine e fallisce se CloudWatch non dà tutti i dati della metrica; `getMetricData`, `getMetricSeries`, `listMetrics` e `describeAlarmHistory` falliscono se una pagina si ripete.
