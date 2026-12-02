---
'@pagopa/go-aws': minor
---

**`AWSCloudWatchAlarmsService.describeAlarmComparisonOperator`** (`@pagopa/go-aws/cloudwatch-alarms`). Legge con DescribeAlarms l'operatore di confronto di un metric alarm dal nome esatto (gli spazi ai lati si ignorano); restituisce `undefined` se l'allarme non esiste o non ha un operatore e propaga gli errori AWS. Richiede il permesso `cloudwatch:DescribeAlarms`. Il sottopercorso esporta anche il tipo `ComparisonOperator`.
