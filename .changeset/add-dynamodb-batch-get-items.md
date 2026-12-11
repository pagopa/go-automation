---
'@pagopa/go-aws': patch
---

Aggiunge `batchGetItems` ad `AWSDynamoDBService`: legge più item in blocchi da 100 chiavi e ritenta le `UnprocessedKeys` con backoff esponenziale. Esporta il tipo `BatchGetItemsOptions`.
