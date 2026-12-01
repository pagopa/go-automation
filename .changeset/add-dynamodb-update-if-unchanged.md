---
'@pagopa/go-aws': minor
---

Aggiunge `updateItemIfUnchanged` ad `AWSDynamoDBService`: un compare-and-set su un singolo attributo che restituisce `false` se il valore letto è cambiato.
