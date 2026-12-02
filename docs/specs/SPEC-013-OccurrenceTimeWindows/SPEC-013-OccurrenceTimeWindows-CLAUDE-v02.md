# SPEC-013 · Finestre temporali delle occorrenze in go-report-error-patterns — v02

- **Stato** — bozza.
- **Autore** — Claude.
- Origine: richiesta del committente del 2 dicembre 2026 di un nuovo calcolo delle finestre temporali delle
  occorrenze. Dopo la v01 il committente ha cambiato programma: **una sola modalità**, in cui ogni occorrenza si
  analizza sui singoli datapoint, ciascuno con il proprio `period`. Cadono quindi `maxOccurrenceTimeWindow`,
  l'offset per datapoint e la scelta tra due modalità della v01.

## 1. Perché

### 1.1 Come si calcola oggi la finestra

go-report-error-patterns legge le transizioni verso ALARM con `describeAlarmStateTransitions` e, per ognuna, calcola
la finestra dei log da analizzare con `extractAlarmOccurrenceWindow` (`src/libs/alarm-evaluator.ts`). Il calcolo ha
due rami, secondo il contenuto di `HistoryData`.

**Ramo `newState.stateReasonData`** (il formato che DescribeAlarmHistory restituisce davvero). Ogni datapoint di
`evaluatedDatapoints` porta il timestamp dell'inizio del suo periodo e copre `[timestamp, timestamp + period)`. La
finestra è una sola:

```
inizio = min(startDate, primo datapoint) − timeWindowExtraSeconds
fine   = ultimo datapoint + period         + timeWindowExtraSeconds
```

Senza datapoint, l'inizio è `startDate` (o `Timestamp − period`) e la fine il `Timestamp` della transizione.

**Ramo `trigger.evaluatingDatapoints`** (formato alternativo, letto quando manca `stateReasonData`). Il timestamp è
letto come _fine_ del periodo:

```
inizio = primo datapoint − period − timeWindowExtraSeconds
fine   = ultimo datapoint         + timeWindowExtraSeconds
```

### 1.2 Che cosa non va

La finestra unica copre tutto l'intervallo di valutazione, compresi i periodi in cui la metrica era sotto soglia. Con
una regola «M su N» l'analisi legge anche i log dei periodi che non hanno contribuito all'allarme: più righe (il
limite è 10.000 per lettura con Drain), più byte analizzati e pattern estranei che diluiscono quelli che hanno
attivato l'allarme. Il problema cresce con il periodo: un allarme «3 su 5» a 5 minuti legge 25 minuti di log, di cui
10 sotto soglia.

### 1.3 Quali datapoint hanno attivato l'allarme

`evaluatedDatapoints` contiene tutti i datapoint dell'intervallo di valutazione, sopra e sotto soglia.
`stateReasonData` porta `threshold` e il `value` di ogni datapoint, ma non l'operatore di confronto
(`GreaterThanThreshold`, `LessThanOrEqualToThreshold`, …) né il trattamento dei dati mancanti, che stanno nella
definizione dell'allarme (DescribeAlarms). `@pagopa/go-aws/cloudwatch-alarms` oggi offre solo
`describeAlarmHistory` e `describeAlarmStateTransitions`. L'operatore compare anche nel testo di
`newState.stateReason`, ma è una frase in inglese pensata per le persone.

Questo conta per la nuova regola: le finestre di datapoint **contigui** si toccano e si fondono (§3.1). Se si
prendono tutti i datapoint valutati, che sono contigui per costruzione, si ottiene di nuovo la finestra unica di
oggi. Il calcolo per datapoint cambia il risultato solo se si prendono i datapoint oltre soglia (D1).

## 2. Che cosa vede chi usa lo script

- Nessun parametro nuovo.
- Ogni occorrenza si analizza sui periodi dei datapoint che hanno attivato l'allarme, non più sull'intero intervallo
  di valutazione: meno righe e meno byte analizzati, meno log estranei.
- Il log di ogni occorrenza elenca le finestre lette:

  ```
  [1/4] Lettura righe per allarme delle 2026-11-01T12:26:00.000Z (3 finestre: 2026-11-01T12:00:00.000Z -> 2026-11-01T12:05:00.000Z, …)...
  ```

  Con una sola finestra il formato resta quello di oggi («finestra: a -> b»).

- I tre report JSON non cambiano: un'occorrenza letta su più finestre resta una sola occorrenza (D3).

### 2.1 Due esempi

**Allarme «3 su 5», periodo 300 secondi.** Datapoint valutati 12:00, 12:05, 12:10, 12:15, 12:20; oltre soglia 12:00,
12:10, 12:20. Finestre `[12:00, 12:05]`, `[12:10, 12:15]`, `[12:20, 12:25]`: 15 minuti di log invece dei 25 di oggi.

**Allarme «5 su 10», periodo 60 secondi.** Oltre soglia 12:02, 12:03, 12:05, 12:07, 12:09. Le prime due si toccano e
si fondono: finestre `[12:02, 12:04]`, `[12:05, 12:06]`, `[12:07, 12:08]`, `[12:09, 12:10]`, 5 minuti invece di 10.

## 3. La proposta

### 3.1 Regola di calcolo

`extractAlarmOccurrenceWindow` resta una funzione pura in `alarm-evaluator.ts`.

1. **Datapoint selezionati**: quelli che hanno attivato l'allarme (D1). Se la selezione non è possibile o resta
   vuota, tutti i datapoint valutati. Se non ci sono datapoint, la finestra di ripiego di oggi, invariata.
2. **Una finestra per datapoint**, lunga il suo periodo: `[timestamp, timestamp + period]`, con `period` letto da
   `stateReasonData` (60 secondi se manca, come oggi).
3. **`timeWindowExtraSeconds`** allarga ogni finestra su entrambi i lati (D2).
4. **Fusione**: le finestre si ordinano e si fondono quando si sovrappongono o si toccano. Logs Insights riceve gli
   estremi al secondo e li include entrambi: due finestre che si toccano restituirebbero due volte le righe del
   secondo di confine.
5. **Ramo `trigger.evaluatingDatapoints`**: la stessa regola con la sua convenzione, cioè la finestra
   `[timestamp − period, timestamp]` (D5).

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
raggruppa insieme le righe di tutte le finestre e i pattern dell'occorrenza restano confrontabili. La risoluzione dei
token statici (`resolvePatternTokens`, che accetta già un elenco di finestre) riceve le finestre delle occorrenze in
cui il pattern compare. Il confronto di `@timestamp` con un epoch in millisecondi va provato su una query reale prima
dello sviluppo.

**Log.** `queryOccurrences` scrive «finestra: a -> b» con una finestra e «N finestre: a -> b, …» con più finestre.

### 3.4 La soglia dell'allarme (con D1 «solo oltre soglia»)

- `AWSCloudWatchAlarmsService` (`@pagopa/go-aws/cloudwatch-alarms`) aggiunge un metodo che legge con DescribeAlarms
  `ComparisonOperator` e `TreatMissingData` di un allarme. Il package è pubblicato: changeset `minor`, test, report
  delle API. Nessun account id o profilo nel codice e nella JSDoc.
- Lo script lo chiama una volta per allarme e profilo, prima di calcolare le finestre.
- Un datapoint è oltre soglia se il suo `value`, confrontato con `threshold`, soddisfa l'operatore. Un datapoint
  senza valore conta come oltre soglia solo con `TreatMissingData = breaching`.
- Con gli operatori a banda dell'anomaly detection, senza `threshold` o con l'allarme non trovato: tutti i datapoint
  valutati.
- Il README aggiunge il permesso IAM `cloudwatch:DescribeAlarms`.

### 3.5 README

Sezione nuova «Finestre di analisi» con la regola e i due esempi della §2.1; descrizione di `timeWindowExtraSeconds`
aggiornata (margine di ogni finestra); permessi IAM.

## 4. Test e verifica

### 4.1 Calcolo delle finestre

Test su `extractAlarmOccurrenceWindow`:

- una finestra per datapoint lunga il periodo, con periodo di 60 e di 300 secondi;
- fusione delle finestre contigue e sovrapposte, finestre separate quando tra due datapoint c'è un periodo sotto
  soglia;
- `timeWindowExtraSeconds` su ogni finestra, con la fusione che ne segue;
- selezione oltre soglia per ogni operatore statico, dato mancante con e senza `breaching`, operatore a banda e
  operatore assente (tutti i datapoint);
- nessun datapoint: finestra di ripiego di oggi;
- ramo `trigger.evaluatingDatapoints`.

### 4.2 Analisi

- `analyzeLogOccurrences` con Drain: un'occorrenza a tre finestre fa tre letture e tre voci di cache, e le righe
  arrivano concatenate e ordinate; con la cache piena nessuna query.
- `analyzeLogOccurrences` con CloudWatch: una query per occorrenza sull'inviluppo, con il filtro delle finestre prima
  di `pattern`.
- `buildDrainPatterns`: sorgenti a più finestre che si alternano nel tempo con quelle di altre occorrenze.
- go-aws: il nuovo metodo, con allarme presente, assente e con operatore a banda.

### 4.3 Verifica su dati reali

Un'esecuzione su un allarme con regola «M su N» e periodo di almeno 5 minuti, e una su un allarme a periodo di 60
secondi, confrontando con l'esecuzione di oggi finestre, byte analizzati e pattern. Lint, type check, test e build
dello script e di go-aws.

## 5. Fuori da questa specifica

- **Durata massima dell'occorrenza e offset per datapoint** (v01): sostituiti dalla regola unica per scelta del
  committente.
- **Un'occorrenza per datapoint nei report**: cambierebbe il significato dei conteggi e delle percentuali dei tre
  report (D3).
- **Un nuovo formato o una nuova versione della cache**: la chiave contiene già la finestra.
- **Un limite di righe per occorrenza invece che per finestra**: richiederebbe di ripartire il limite tra le
  finestre; il limite per lettura di oggi basta.
- **Cambi ai tre report JSON.**

## 6. Le scelte del committente

- **Modalità unica, finestra del periodo di ogni datapoint.** Deciso dal committente il 2 dicembre 2026.
- **D1 — Quali datapoint «hanno attivato l'allarme».** Tutti i datapoint valutati oppure solo quelli oltre soglia,
  con la definizione dell'allarme letta da un nuovo metodo di go-aws (§3.4). L'alternativa senza modifiche a go-aws è
  interpretare il testo di `stateReason`, che è fragile. Proposta: solo oltre soglia, tramite go-aws; con tutti i
  datapoint valutati le finestre si fondono nella finestra unica di oggi (§1.3).
- **D2 — `timeWindowExtraSeconds`.** Resta, come margine su entrambi i lati di ogni finestra prima della fusione.
  Proposta: sì; il predefinito resta `0`, che lascia le finestre esattamente sui periodi.
- **D3 — Più finestre, una sola occorrenza.** Un'occorrenza letta su più finestre conta una volta nei report.
  Proposta: sì.
- **D4 — Motore CloudWatch con più finestre.** Una query sull'inviluppo con filtro su `@timestamp` (pattern calcolati
  su tutte le righe dell'occorrenza insieme, byte analizzati pari all'inviluppo) oppure una query per finestra con i
  pattern sommati per testo (meno byte, ma lo stesso errore può dare pattern diversi in finestre diverse). Proposta:
  una query con filtro.
- **D5 — Ramo `trigger.evaluatingDatapoints`.** Se è un formato che si incontra davvero, la stessa regola con la sua
  convenzione (timestamp alla fine del periodo); se non lo è, il committente decide se tenerlo. Proposta: stessa
  regola, ramo mantenuto.
