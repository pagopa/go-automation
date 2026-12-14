# SPEC-013 · Finestre temporali delle occorrenze in go-report-error-patterns — v06

- **Stato** — bozza da approvare, tutte le decisioni (D1–D8) chiuse.
- **Autore** — Claude.
- Origine: richiesta del committente del 2 dicembre 2026 di un nuovo calcolo delle finestre temporali delle
  occorrenze. Dopo la v01 il committente ha scelto una sola modalità: ogni occorrenza si analizza sui singoli
  datapoint, ciascuno con il proprio `period`; con la v04 ha chiesto la durata della finestra di analisi di ogni
  occorrenza nei report (§3.5). La v06 rivede D8: `formatDuration` in go-common si appoggia a luxon invece di
  formattare a mano (§3.6).

## 1. Perché

### 1.1 Come si calcola oggi la finestra

go-report-error-patterns legge le transizioni verso ALARM con `describeAlarmStateTransitions` e, per ognuna, calcola
la finestra dei log da analizzare con `extractAlarmOccurrenceWindow` (`src/libs/alarm-evaluator.ts`).

Nel formato che DescribeAlarmHistory restituisce, `newState.stateReasonData` contiene `period`, `startDate`
(l'inizio dell'intervallo di valutazione), `threshold` ed `evaluatedDatapoints`. Ogni datapoint porta il timestamp
dell'**inizio** del suo periodo e riassume i dati di `[timestamp, timestamp + period)`. Lo stesso timestamp compare,
in UTC, nel testo di `newState.stateReason`. La finestra di oggi è una sola:

```
inizio = min(startDate, primo datapoint) − timeWindowExtraSeconds
fine   = ultimo datapoint + period         + timeWindowExtraSeconds
```

Senza datapoint, l'inizio è `startDate` (o `Timestamp − period`) e la fine il `Timestamp` della transizione.

Un secondo ramo legge `trigger.evaluatingDatapoints` (o `evaluatingDatapoints` alla radice) quando manca
`stateReasonData`. Nessuna sorgente AWS produce quel formato: né DescribeAlarmHistory, né le notifiche SNS (il cui
`Trigger` non ha datapoint), né gli eventi EventBridge (`state.reasonData`). Nel repository compare solo in un test
con dati sintetici, e tratta il timestamp come fine del periodo, al contrario del ramo principale.

### 1.2 Che cosa non va

La finestra copre tutto l'intervallo di valutazione, compresi i periodi in cui la metrica era sotto soglia o non
aveva dati. Un esempio reale (allarme a 5 minuti, «3 su 12»):

```
Threshold Crossed: 3 out of the last 12 datapoints [4.0 (26/11/26 20:28:00), 1.0 (26/11/26 20:23:00),
2.0 (26/11/26 20:18:00)] were greater than or equal to the threshold (1.0) and 9 missing datapoints were treated
as [NonBreaching] (minimum 3 datapoints for OK -> ALARM transition).
```

L'intervallo di valutazione è l'ultima ora: con 12 periodi da 5 minuti, `startDate` è attesa alle 19:33. La finestra di
oggi va quindi dalle 19:33 alle 20:33, un'ora di log, mentre i periodi che hanno attivato l'allarme sono tre: dalle
20:18 alle 20:33. Più righe da leggere (il limite è 10.000 per lettura con Drain), più byte analizzati, pattern
estranei che diluiscono quelli dell'allarme. Con una regola «M su N» la finestra include anche i periodi sotto
soglia.

### 1.3 Quali datapoint hanno attivato l'allarme

`stateReasonData` porta `threshold` e il `value` di ogni datapoint, ma non l'operatore di confronto
(`GreaterThanThreshold`, `LessThanOrEqualToThreshold`, …), che sta nella definizione dell'allarme e si legge con
DescribeAlarms. `@pagopa/go-aws/cloudwatch-alarms` oggi offre solo `describeAlarmHistory` e
`describeAlarmStateTransitions`.

I datapoint valutati sono contigui per costruzione: se si prendessero tutti, le loro finestre si fonderebbero (§3.1)
nella finestra unica di oggi. Il calcolo per datapoint ha effetto perché si prendono i soli datapoint oltre soglia
(D1).

## 2. Che cosa vede chi usa lo script

- Nessun parametro nuovo. Il README chiede in più il permesso `cloudwatch:DescribeAlarms`.
- Ogni occorrenza si analizza sui periodi dei datapoint che hanno attivato l'allarme, non più sull'intero intervallo
  di valutazione.
- Il log di ogni occorrenza elenca le finestre lette e la loro durata:

  ```
  [1/4] Lettura righe per allarme delle 2026-11-01T12:26:00.000Z (3 finestre, 15 min: 2026-11-01T12:00:00.000Z -> 2026-11-01T12:05:00.000Z, …)...
  ```

  Con una sola finestra: «finestra di 15 min: a -> b».

- Un'occorrenza letta su più finestre resta una sola occorrenza (D3): conteggi e percentuali dei report non cambiano
  significato.
- I tre report JSON e la pagina HTML riportano, per ogni occorrenza, l'ora della transizione, le finestre lette e la
  durata dell'analisi (§3.5).

### 2.1 Esempi

**L'allarme della §1.2.** Oltre soglia 20:18, 20:23, 20:28, periodo 300 secondi. Le tre finestre si toccano e si
fondono: `[20:18, 20:33]`, 15 minuti invece di 60.

**Allarme «3 su 5», periodo 300 secondi.** Datapoint valutati 12:00, 12:05, 12:10, 12:15, 12:20; oltre soglia 12:00,
12:10, 12:20. Finestre `[12:00, 12:05]`, `[12:10, 12:15]`, `[12:20, 12:25]`: 15 minuti invece di 25.

**Allarme «5 su 10», periodo 60 secondi.** Oltre soglia 12:02, 12:03, 12:05, 12:07, 12:09. Finestre `[12:02, 12:04]`,
`[12:05, 12:06]`, `[12:07, 12:08]`, `[12:09, 12:10]`: 5 minuti invece di 10.

## 3. La proposta

### 3.1 Regola di calcolo

`extractAlarmOccurrenceWindow` resta una funzione pura in `alarm-evaluator.ts` e riceve, oltre alla transizione e a
`timeWindowExtraSeconds`, l'operatore di confronto dell'allarme.

1. **Datapoint selezionati**: quelli con un `value` che, confrontato con `threshold`, soddisfa l'operatore (D1). Un
   datapoint senza valore non si seleziona mai (D6).
2. **Ripiego**: senza operatore utilizzabile (§3.4) o senza datapoint selezionati, tutti i datapoint valutati con un
   valore; senza datapoint, la finestra di ripiego di oggi, invariata.
3. **Una finestra per datapoint**, lunga il suo periodo: `[timestamp, timestamp + period]`, con `period` letto da
   `stateReasonData` (60 secondi se manca, come oggi). `startDate` non serve più.
4. **`timeWindowExtraSeconds`** allarga ogni finestra su entrambi i lati (D2).
5. **Fusione**: le finestre si ordinano e si fondono quando si sovrappongono o si toccano. Logs Insights riceve gli
   estremi al secondo e li include entrambi: due finestre che si toccano restituirebbero due volte le righe del
   secondo di confine.

Il ramo `trigger.evaluatingDatapoints` si elimina, con il suo test e i suoi tipi (D5).

### 3.2 Modello dati

`AlarmOccurrence` (`src/types/PatternTypes.ts`) sostituisce `queryStartTime` e `queryEndTime` con
`queryWindows: ReadonlyArray<AWSCloudWatchLogsTimeRange>`: almeno una finestra, ordinate e disgiunte. Il cambio di
nome si fa ovunque, senza alias. Un'occorrenza resta una sola occorrenza nei report anche con più finestre (D3): i
conteggi dei report A, B e C mantengono il loro significato.

### 3.3 Lettura dei log

**Drain.** Una lettura e una voce di cache per finestra. La chiave della cache contiene già `start` e `end`, quindi il
formato della cache non cambia. La sorgente di un'occorrenza (`OccurrenceRowSource.rows()`) concatena le righe delle
sue finestre nel loro ordine: sono disgiunte, quindi le righe restano nell'ordine di addestramento. `mergeSources`
apre la sorgente all'inizio della prima finestra. Il limite di 10.000 righe e l'avviso di troncamento valgono per
finestra, come per ogni lettura di oggi.

**CloudWatch** (D4). Una sola query per occorrenza sull'inviluppo `[inizio della prima, fine dell'ultima]`, con un
`filter` su `@timestamp` che tiene le sole righe delle finestre, prima del comando `pattern`: il comando nativo
raggruppa insieme le righe di tutte le finestre e i pattern dell'occorrenza restano confrontabili. Con una finestra
sola il filtro non si aggiunge. La risoluzione dei token statici (`resolvePatternTokens`, che accetta già un elenco
di finestre) riceve le finestre delle occorrenze in cui il pattern compare.

Il committente ha scelto la query unica «se tecnicamente non è un problema»: il primo passo dello sviluppo è provare
su una query reale il confronto di `@timestamp` con un epoch in millisecondi. Se non funziona, si torna al committente
con l'alternativa: una query per finestra e i pattern sommati per testo.

**Log.** `queryOccurrences` scrive «finestra di D: a -> b» con una finestra e «N finestre, D: a -> b, …» con più
finestre, con `D` la durata della §3.5.

### 3.4 L'operatore di confronto

- `AWSCloudWatchAlarmsService` (`@pagopa/go-aws/cloudwatch-alarms`) aggiunge un metodo che legge con DescribeAlarms
  il `ComparisonOperator` di un allarme. Il package è pubblicato: changeset `minor`, test, report delle API. Nessun
  account id o profilo nel codice e nella JSDoc.
- Lo script lo chiama una volta per allarme e profilo, prima di calcolare le finestre.
- Operatori statici: `GreaterThanOrEqualToThreshold`, `GreaterThanThreshold`, `LessThanThreshold`,
  `LessThanOrEqualToThreshold`. Con gli operatori a banda dell'anomaly detection, senza `threshold` o con l'allarme
  non trovato si usa il ripiego della §3.1 e il log lo segnala.

### 3.5 Durata dell'analisi di ogni occorrenza nei report

Oggi i tre report sono solo aggregati: contano le occorrenze ma non le elencano. Si aggiunge l'elenco delle
occorrenze con le loro finestre.

**Durata.** La somma delle lunghezze delle finestre dopo la fusione, margine `timeWindowExtraSeconds` compreso: il
tempo di log effettivamente letto. Nell'esempio della §2.1 a 300 secondi: tre finestre, 900 secondi. Con la
finestra di ripiego (nessun datapoint) la durata è quella della finestra unica.

**Dati.** Due tipi nuovi, uno per file:

- `OccurrenceAnalysisWindow`: `start` e `end` in ISO 8601;
- `OccurrenceAnalysis`: `timestamp` della transizione in ISO 8601, `windows: ReadonlyArray<OccurrenceAnalysisWindow>`,
  `durationSeconds: number`.

Una funzione di `report.ts` costruisce l'elenco una volta da `OccurrenceQueryResult[]`, nell'ordine delle occorrenze,
e `buildAllReports` lo passa ai tre moduli.

**JSON.** `DominantPatternReport`, `PatternCoverageReport` e `TiedPatternCombinationsReport` aggiungono in fondo il
campo `occurrences: ReadonlyArray<OccurrenceAnalysis>`. È lo stesso elenco nei tre file, perché ognuno si legge da
solo (D7). I campi esistenti non cambiano.

```json
"occurrences": [
  {
    "timestamp": "2026-11-26T20:34:12.000Z",
    "windows": [{ "start": "2026-11-26T20:18:00.000Z", "end": "2026-11-26T20:33:00.000Z" }],
    "durationSeconds": 900
  }
]
```

**HTML.** Ogni sezione allarme–profilo aggiunge, dopo i tre report, una tabella «Occorrenze» con le colonne #, ora
della transizione (UTC), finestre lette e durata, una sola volta per sezione (D7). La riga di indicatori aggiunge la
durata totale analizzata. La tabella legge l'elenco da `dominantReport.occurrences`: `GeneratedReports` non cambia.

**Log.** Oltre alla riga di lettura della §3.3, la stampa dei report aggiunge una tabella «Occorrenze» con le stesse
colonne, una volta per allarme e profilo dopo i tre report (D7).

**Formato della durata** nell'HTML e nel log: «15 min», «1 h e 5 min», «45 s», «2 min e 30 s», con `formatDuration`
di go-common in italiano (§3.6, D8).

### 3.6 go-common: `formatDuration`

`@pagopa/go-common/dates` ha `parseDuration` ma nessuna funzione che formatti una durata. Si aggiunge
`formatDuration(ms: number, locale = 'en'): string`, in un file nuovo `GODurationFormat.ts` accanto a
`GODurationParse.ts`, esportata dall'indice del modulo.

La funzione non formatta a mano: usa luxon, che è già una dipendenza di go-common e che il modulo `dates` racchiude
per tutto il kernel.

```ts
Duration.fromMillis(ms).rescale().reconfigure({ locale }).toHuman({ unitDisplay: 'short' });
```

- `rescale()` distribuisce i millisecondi su giorni, ore, minuti, secondi e millisecondi e toglie le unità a zero.
- Risultati provati con luxon 3.7.2 su Node 26, in `it`: `1 h e 5 min`, `2 min e 30 s`, `15 min`, `45 s`, `250 ms`,
  `1 giorno, 1 h, 1 min e 1 s`; in `en`: `1 hr, 5 min`, `2 min, 30 sec`.
- Zero, per cui luxon restituisce una stringa vuota, diventa la sola unità dei secondi formattata nella stessa
  lingua con luxon (`0 s` in `it`, `0 sec` in `en`).
- Un valore negativo o non finito lancia un errore.
- JSDoc con esempi, test, changeset `minor` di `@pagopa/go-common`, report delle API aggiornato.

Lo script passa `'it'`, come il resto dei report. Le durate delle finestre sono in secondi interi, quindi i
millisecondi non compaiono.

Scartati: `Intl.DurationFormat` di Node, che non c'è su Node 22, ancora supportato dal repository; luxon importato
direttamente dallo script, che aggiungerebbe una dipendenza e porterebbe luxon fuori da go-common.

### 3.7 README

Sezione nuova «Finestre di analisi» con la regola e gli esempi della §2.1; descrizione di `timeWindowExtraSeconds`
aggiornata (margine di ogni finestra); la funzionalità «Finestra temporale automatica e mirata» riscritta; permesso
IAM `cloudwatch:DescribeAlarms`; campo `occurrences` e tabella «Occorrenze» nella sezione «Output».

## 4. Test e verifica

### 4.1 Calcolo delle finestre

Test su `extractAlarmOccurrenceWindow`:

- l'esempio della §1.2 come `HistoryData` completo: una finestra `[20:18, 20:33]`;
- una finestra per datapoint lunga il periodo, con periodo di 60 e di 300 secondi;
- fusione delle finestre contigue e sovrapposte; finestre separate quando tra due datapoint c'è un periodo sotto
  soglia;
- `timeWindowExtraSeconds` su ogni finestra, con la fusione che ne segue;
- ognuno dei quattro operatori statici, con un valore uguale alla soglia;
- datapoint senza valore mai selezionato;
- operatore a banda, operatore assente, nessun datapoint oltre soglia: ripiego;
- nessun datapoint: finestra di ripiego di oggi.

### 4.2 Analisi

- `analyzeLogOccurrences` con Drain: un'occorrenza a tre finestre fa tre letture e tre voci di cache, e le righe
  arrivano concatenate e ordinate; con la cache piena nessuna query.
- `analyzeLogOccurrences` con CloudWatch: una query per occorrenza sull'inviluppo, con il filtro delle finestre prima
  di `pattern`; senza filtro con una finestra.
- `buildDrainPatterns`: sorgenti a più finestre che si alternano nel tempo con quelle di altre occorrenze.
- go-aws: il nuovo metodo, con allarme presente e assente.

### 4.3 Report

- L'elenco delle occorrenze: ordine, finestre e durata con una e con più finestre, con `timeWindowExtraSeconds` e
  con la finestra di ripiego.
- I tre report JSON contengono lo stesso `occurrences`; un'esecuzione senza occorrenze ha l'elenco vuoto.
- `renderHtmlReport`: tabella «Occorrenze» una volta per sezione, durata totale negli indicatori, nessuna tabella
  senza occorrenze.
- `formatDuration` (go-common): in `it` e in `en`, zero, millisecondi, secondi, minuti, ore, giorni e combinazioni,
  unità a zero omesse, errore su valore negativo e non finito.

### 4.4 Verifica su dati reali

- Prima dello sviluppo: la query con il filtro su `@timestamp` (§3.3).
- Dopo: un'esecuzione sull'allarme della §1.2 e una su un allarme a periodo di 60 secondi, confrontando con
  l'esecuzione di oggi finestre, byte analizzati e pattern. Lint, type check, test e build dello script, di go-aws e
  di go-common; gate dei package pubblicati.

## 5. Fuori da questa specifica

- **Durata massima dell'occorrenza e offset per datapoint** (v01): sostituiti dalla regola unica per scelta del
  committente.
- **Un'occorrenza per datapoint nei report**: cambierebbe il significato dei conteggi e delle percentuali dei tre
  report (D3).
- **`TreatMissingData`**: un datapoint mancante non ha righe da analizzare, qualunque sia il trattamento (D6).
- **Un nuovo formato o una nuova versione della cache**: la chiave contiene già la finestra.
- **Un limite di righe per occorrenza invece che per finestra**: il limite per lettura di oggi basta.
- **Pattern di ogni occorrenza nei report** (pattern dominante, pattern presenti): l'elenco della §3.5 porta solo
  finestre e durata.
- **Cambi ai campi esistenti dei tre report JSON**: si aggiunge solo `occurrences`.

## 6. Le scelte del committente

- **Modalità unica, finestra del periodo di ogni datapoint.** Deciso il 2 dicembre 2026.
- **D1 — Quali datapoint.** Solo quelli oltre soglia, con l'operatore letto da go-aws. Deciso il 2 dicembre 2026.
- **D2 — `timeWindowExtraSeconds`.** Resta, come margine su entrambi i lati di ogni finestra prima della fusione.
  Deciso il 2 dicembre 2026.
- **D3 — Più finestre, una sola occorrenza.** Sì. Deciso il 2 dicembre 2026.
- **D4 — Motore CloudWatch.** Una sola query con filtro su `@timestamp`, se tecnicamente non è un problema (§3.3).
  Deciso il 2 dicembre 2026.
- **D5 — Ramo `trigger.evaluatingDatapoints`.** Eliminato. Deciso il 2 dicembre 2026.
- **D6 — Datapoint senza valore.** Mai selezionati; il metodo di go-aws legge il solo `ComparisonOperator`. Deciso
  il 2 dicembre 2026.
- **Durata della finestra di analisi di ogni occorrenza nei report, anche nell'HTML.** Richiesta del committente del
  2 dicembre 2026 (§3.5).
- **D7 — Dove compare l'elenco delle occorrenze.** In tutti e tre i JSON; nell'HTML e nel log una sola volta per
  allarme e profilo, dopo i tre report. Deciso il 2 dicembre 2026.
- **D8 — Formato della durata.** `formatDuration` in `@pagopa/go-common/dates`, accanto a `parseDuration`, scritta
  sopra luxon (§3.6). Deciso il 2 dicembre 2026, rivisto lo stesso giorno: il committente ha chiesto se esistesse
  già una funzione pronta e ha accettato il wrapper di luxon.
