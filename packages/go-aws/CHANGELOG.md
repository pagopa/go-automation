# @pagopa/go-aws

## 1.0.0-next.14

### Patch Changes

- [#344](https://github.com/pagopa/go-automation/pull/344) [`e386a17`](https://github.com/pagopa/go-automation/commit/e386a17702ea8d21d6239782275bd2f8f800bf33) - Aggiorna i client AWS SDK alla 3.1195.0 in go-aws e go-runbook.

## 1.0.0-next.13

### Major Changes

- [#341](https://github.com/pagopa/go-automation/pull/341) [`9eda180`](https://github.com/pagopa/go-automation/commit/9eda18084507e659f4003f1462dc609b8e4d0c0c) - Le letture di CloudWatch non restituiscono più dati incompleti come se fossero interi.

  - **`getMetricData` fallisce se la metrica non è letta per intero.** Prima, con un esito `PartialData`, `Forbidden` o `InternalError`, restituiva i dati disponibili o un elenco vuoto, e leggeva solo la prima pagina. Ora segue tutte le pagine. Chi vuole anche i dati parziali usa `getMetricSeries`, che dice di ogni metrica come è finita la lettura.
  - **Una pagina che si ripete è un errore** per `getMetricData`, `getMetricSeries`, `listMetrics` e `describeAlarmHistory`. Prima `getMetricSeries`, `listMetrics` e `describeAlarmHistory` si fermavano e restituivano quanto letto fino a lì.

### Minor Changes

- [#341](https://github.com/pagopa/go-automation/pull/341) [`aa89d43`](https://github.com/pagopa/go-automation/commit/aa89d43b17f478d71883896fb9febe48a65b4501) - `AWSCloudWatchAlarmsService` legge la definizione di tutti gli allarmi di un account (`describeAlarms`), e `AWSProfileClientCache` può entrare in un account con un ruolo (`role`).

## 1.0.0-next.12

### Minor Changes

- [#339](https://github.com/pagopa/go-automation/pull/339) [`cd8727c`](https://github.com/pagopa/go-automation/commit/cd8727c0084855cee26b9760edfbb22e30860a2a) - `AWSCloudWatchMetricsService` legge molte metriche insieme, anche di altri account, e dice di ciascuna se la lettura è completa (`getMetricSeries`), ed elenca le metriche di un namespace (`listMetrics`).

## 1.0.0-next.11

### Patch Changes

- [#337](https://github.com/pagopa/go-automation/pull/337) [`be998bd`](https://github.com/pagopa/go-automation/commit/be998bdd3f2d8e8361437b760222ff6b847c0516) - Aggiorna i client AWS SDK alla 3.1191.0 in go-aws e go-runbook.

## 1.0.0-next.10

### Patch Changes

- [#317](https://github.com/pagopa/go-automation/pull/317) [`196cc94`](https://github.com/pagopa/go-automation/commit/196cc943947065a65ce34b5416d8d91c8e5e4052) - Aggiunge `batchGetItems` ad `AWSDynamoDBService`: legge più item in blocchi da 100 chiavi e ritenta le `UnprocessedKeys` con backoff esponenziale. Esporta il tipo `BatchGetItemsOptions`.

## 1.0.0-next.9

### Patch Changes

- [#329](https://github.com/pagopa/go-automation/pull/329) [`737120a`](https://github.com/pagopa/go-automation/commit/737120af92f6290533600028e3d20d5c46f4ee28) - Aggiorna i client AWS SDK alla 3.1189.0 in go-aws e go-runbook.

## 1.0.0-next.8

### Patch Changes

- [`ccc4657`](https://github.com/pagopa/go-automation/commit/ccc465730e8281efb23dd6017f4531d3cf8febbe) - Aggiorna le dipendenze: `undici` alla 8.14.1 in go-common, i client AWS SDK alla 3.1187.0 in go-aws e go-runbook.
- Updated dependencies [[`ccc4657`](https://github.com/pagopa/go-automation/commit/ccc465730e8281efb23dd6017f4531d3cf8febbe)]:
  - @pagopa/go-common@1.0.0-next.7

## 1.0.0-next.7

### Minor Changes

- [#323](https://github.com/pagopa/go-automation/pull/323) [`4aff30a`](https://github.com/pagopa/go-automation/commit/4aff30ae780e5a792cbd4cdff1712243f37af80e) - Aggiunge `updateItemIfUnchanged` ad `AWSDynamoDBService`: un compare-and-set su un singolo attributo che restituisce `false` se il valore letto è cambiato.

  Aggiunge `updateItemIfExists`: aggiorna un attributo solo se l'elemento esiste ancora e restituisce `false` invece di crearlo.

## 1.0.0-next.6

### Patch Changes

- Updated dependencies [[`dbc4fb3`](https://github.com/pagopa/go-automation/commit/dbc4fb3d285d042435fec6159e2e07332ede1314)]:
  - @pagopa/go-common@1.0.0-next.6

## 1.0.0-next.5

### Patch Changes

- [#321](https://github.com/pagopa/go-automation/pull/321) [`dd4ec70`](https://github.com/pagopa/go-automation/commit/dd4ec70a7b6a02108187dddaebfd186af1bcc964) - Aggiorna le dipendenze: `undici` alla 8.14 in go-common, i client AWS SDK alla 3.1184.0 in go-aws e go-runbook.
- Updated dependencies [[`dd4ec70`](https://github.com/pagopa/go-automation/commit/dd4ec70a7b6a02108187dddaebfd186af1bcc964)]:
  - @pagopa/go-common@1.0.0-next.5

## 1.0.0-next.4

### Patch Changes

- [#318](https://github.com/pagopa/go-automation/pull/318) [`b9725f1`](https://github.com/pagopa/go-automation/commit/b9725f16780fe8394c54571e8f7a04cb4e513f98) - Corregge i link alle guide nel README, spostate in `docs/guides/`.
- Updated dependencies [[`b9725f1`](https://github.com/pagopa/go-automation/commit/b9725f16780fe8394c54571e8f7a04cb4e513f98)]:
  - @pagopa/go-common@1.0.0-next.4

## 1.0.0-next.3

### Minor Changes

- [#313](https://github.com/pagopa/go-automation/pull/313) [`c14fc63`](https://github.com/pagopa/go-automation/commit/c14fc6355c8ea6053f2d85d2633f46f4ece55f2d) - Aggiunge `scanRaw`, `updateItemRaw` e `batchWriteItemRaw` ad `AWSDynamoDBService`.

### Patch Changes

- Updated dependencies [[`1f43b6c`](https://github.com/pagopa/go-automation/commit/1f43b6ce4623a04ba88b65e6519aea0ebc7e586a), [`801ab79`](https://github.com/pagopa/go-automation/commit/801ab7987e5356973a4d89e703552877d9a6abc9)]:
  - @pagopa/go-common@1.0.0-next.3

## 1.0.0-next.2

### Minor Changes

- [#298](https://github.com/pagopa/go-automation/pull/298) [`811f211`](https://github.com/pagopa/go-automation/commit/811f211d37f8c9b7e9d79ac856b6ec1bca2789fc) - Logs Insights: risultati parziali e completezza per query.

  - Ogni `AWSCloudWatchLogsQueryExecution` riporta le righe restituite (`rowsReturned`) e le pagine non lette (`unreadPages`: `budget` o `failed`).
  - Con la nuova opzione `partialResults` una lettura fallita o troncata non butta più quanto già letto: si restituiscono le righe delle query e delle pagine riuscite, le pagine non lette restano sull'esecuzione e le letture fallite dopo aver provato tutti i candidati finiscono in `failedReads`. L'annullamento e gli errori di configurazione del target continuano a lanciare un'eccezione. Senza l'opzione il comportamento non cambia.

### Patch Changes

- Updated dependencies [[`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74), [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74)]:
  - @pagopa/go-common@1.0.0-next.2

## 1.0.0-next.1

### Patch Changes

- Updated dependencies [[`879bba9`](https://github.com/pagopa/go-automation/commit/879bba9bd33cbf10e513d4cc37ba04d5f34b8543), [`95d3639`](https://github.com/pagopa/go-automation/commit/95d3639b92e919dbc0b7729f5d4668c1f46fcf43)]:
  - @pagopa/go-common@1.0.0-next.1

## 1.0.0-next.0

### Major Changes

- [#281](https://github.com/pagopa/go-automation/pull/281) [`1d670e4`](https://github.com/pagopa/go-automation/commit/1d670e42e86757f418d9839f920473b4e9d30501) Thanks [@maxoly-pagopa](https://github.com/maxoly-pagopa)! - Prima pubblicazione su GitHub Packages (EVO-PKGPUB-OPUS-01): go-common diviso per area in sottopercorsi, go-aws con un sottopercorso per servizio AWS e gli SDK come peer facoltativi, go-runbook con engine, toolkit, inventory e runtime separati.

### Patch Changes

- Updated dependencies [[`1d670e4`](https://github.com/pagopa/go-automation/commit/1d670e42e86757f418d9839f920473b4e9d30501)]:
  - @pagopa/go-common@1.0.0-next.0
