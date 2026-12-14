# SPEC-013 · Finestre temporali delle occorrenze in go-report-error-patterns — v01

- **Stato** — bozza.
- **Autore** — Claude.
- Origine: richiesta del committente del 2 dicembre 2026: una nuova modalità di calcolo delle finestre temporali
  associate alle occorrenze, che si adatti alla durata dell'occorrenza tramite un parametro `maxOccurrenceTimeWindow`
  (predefinito 15 minuti) e un offset per datapoint (predefinito 3 minuti). Il committente ha chiesto anche di
  verificare se la modalità «dal primo all'ultimo datapoint» sia quella in uso oggi.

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

Le due convenzioni sono diverse; nei test il secondo formato compare solo come dato sintetico.

### 1.2 La modalità in uso oggi è «dal primo all'ultimo datapoint»?

In parte. Oggi c'è una sola finestra per occorrenza e va dal primo all'ultimo datapoint, ma con quattro differenze
rispetto alla descrizione del committente:

1. **Usa tutti i datapoint valutati**, non quelli che hanno attivato l'allarme. Con una regola «M su N»
   `evaluatedDatapoints` contiene gli N datapoint dell'intervallo di valutazione, compresi quelli sotto soglia: la
   finestra di un allarme «3 su 5» copre sempre tutti e cinque i periodi.
2. **La fine include il periodo dell'ultimo datapoint** (`+ period`): è corretto, perché il timestamp ne segna
   l'inizio e le righe che l'hanno prodotto vengono dopo.
3. **L'inizio considera anche `startDate`**, che di norma coincide con il primo datapoint valutato.
4. **`timeWindowExtraSeconds` è applicato** su entrambi i lati (la configurazione di esempio usa 90 secondi).

Nessun confronto con una durata massima: una transizione valutata su molti periodi lunghi produce una finestra
lunga, con più righe da leggere (il limite è 10.000 righe per occorrenza con Drain), più byte analizzati e più
rumore estraneo all'allarme.

### 1.3 Quali datapoint hanno attivato l'allarme

`stateReasonData` contiene `threshold` e il `value` di ogni datapoint, ma non l'operatore di confronto
(`GreaterThanThreshold`, `LessThanOrEqualToThreshold`, …) né il trattamento dei dati mancanti: stanno nella
definizione dell'allarme, che si legge con DescribeAlarms. `@pagopa/go-aws/cloudwatch-alarms` oggi offre solo
`describeAlarmHistory` e `describeAlarmStateTransitions`. L'operatore compare anche nel testo di
`newState.stateReason` («were greater than or equal to the threshold»), ma è una frase in inglese pensata per le
persone.

### 1.4 Un effetto da tenere presente: le finestre per datapoint si fondono

Una finestra per datapoint larga ± 3 minuti è lunga 6 minuti. Due datapoint a distanza di 6 minuti o meno danno
finestre che si sovrappongono e vanno fuse, altrimenti le stesse righe si leggerebbero due volte. Ne segue che con
datapoint **contigui** e periodo fino a 6 minuti la modalità per datapoint produce un'unica finestra, poco diversa da
quella di oggi. Le finestre restano separate solo quando tra due datapoint selezionati ci sono più di 6 minuti: con
periodi più lunghi oppure, soprattutto, quando si selezionano i soli datapoint oltre soglia di una regola «M su N».
È il motivo di D1.

## 2. Che cosa vede chi usa lo script

- Due valori nuovi, con un predefinito, impostabili da riga di comando per tutta l'esecuzione e, per il singolo
  allarme, nel file di configurazione: `maxOccurrenceTimeWindow` (900 secondi) e `datapointTimeWindowOffset` (180
  secondi).
- Le occorrenze brevi si analizzano come oggi, su un intervallo dal primo all'ultimo datapoint.
- Le occorrenze più lunghe di `maxOccurrenceTimeWindow` si analizzano su finestre strette attorno ai singoli
  datapoint: meno righe, meno byte analizzati, meno log estranei all'allarme.
- Il log di ogni occorrenza dice quale calcolo ha usato:

  ```
  [1/4] Lettura righe per allarme delle 2026-11-01T12:26:00.000Z (finestra: 2026-11-01T12:00:00.000Z -> 2026-11-01T12:10:00.000Z)...
  [2/4] Lettura righe per allarme delle 2026-11-01T14:26:00.000Z (3 finestre per datapoint: 2026-11-01T13:59:30.000Z -> 2026-11-01T14:05:30.000Z, …)...
  ```

- I tre report JSON non cambiano: un'occorrenza con più finestre resta una sola occorrenza (D4). La pagina HTML
  mostra i due valori nel contesto dell'analisi.
- Per avere sempre la finestra unica basta un `maxOccurrenceTimeWindow` molto alto: non serve un selettore di
  modalità.

### 2.1 Due esempi

**Allarme «5 su 10», periodo 60 secondi.** Datapoint valutati dalle 12:00 alle 12:09, oltre soglia 12:02, 12:03,
12:05, 12:07, 12:09. Distanza tra primo e ultimo: 7 minuti ≤ 15. Finestra unica `[12:02, 12:10]`, più
`timeWindowExtraSeconds`.

**Allarme «3 su 5», periodo 300 secondi.** Datapoint valutati 12:00, 12:05, 12:10, 12:15, 12:20; oltre soglia 12:00,
12:10, 12:20. Distanza: 20 minuti > 15. Con il centro sul centro del periodo (D2) le finestre sono
`[11:59:30, 12:05:30]`, `[12:09:30, 12:15:30]`, `[12:19:30, 12:25:30]`: 18 minuti analizzati invece dei 25 di oggi, e
fuori restano i due periodi sotto soglia. Con tutti i datapoint valutati le cinque finestre si fonderebbero in
`[11:59:30, 12:25:30]` (§1.4).

## 3. La proposta

### 3.1 Regola di calcolo

`extractAlarmOccurrenceWindow` resta una funzione pura in `alarm-evaluator.ts` e riceve, oltre alla transizione, le
impostazioni della finestra (`timeWindowExtraSeconds`, `maxOccurrenceTimeWindow`, `datapointTimeWindowOffset`) e,
con D1, l'operatore di confronto dell'allarme.

1. **Datapoint selezionati**: quelli che hanno attivato l'allarme (D1). Se la selezione non è possibile o resta
   vuota, tutti i datapoint valutati. Se non ci sono datapoint, la finestra di ripiego di oggi, invariata.
2. **Durata dell'occorrenza**: `ultimo − primo` sui timestamp selezionati. Né `timeWindowExtraSeconds` né il periodo
   entrano nel confronto (D3).
3. **Durata ≤ `maxOccurrenceTimeWindow` → intervallo.** Una finestra `[primo, ultimo + period]`, che copre il
   periodo dell'ultimo datapoint come oggi, allargata di `timeWindowExtraSeconds` su entrambi i lati (D3).
4. **Durata > `maxOccurrenceTimeWindow` → per datapoint.** Per ogni datapoint selezionato una finestra
   `[c − offset, c + offset]`, con `c` il riferimento del datapoint (D2). Le finestre si ordinano e si fondono quando
   si sovrappongono o si toccano al secondo: Logs Insights riceve gli estremi arrotondati al secondo, e due finestre
   a meno di un secondo l'una dall'altra restituirebbero le stesse righe. `timeWindowExtraSeconds` non si applica
   (D3).
5. **Ramo `trigger.evaluatingDatapoints`**: la stessa regola, con la sua convenzione sul timestamp (D7).

### 3.2 Modello dati

`AlarmOccurrence` (`src/types/PatternTypes.ts`) sostituisce `queryStartTime` e `queryEndTime` con:

- `queryWindows: ReadonlyArray<AWSCloudWatchLogsTimeRange>`: almeno una finestra, ordinate e disgiunte;
- `windowMode: OccurrenceWindowMode`, con `OccurrenceWindowMode = 'range' | 'datapoints'` in un file proprio.

Il cambio di nome si fa ovunque, senza alias. Un'occorrenza resta una sola occorrenza nei report anche con più
finestre (D4): i conteggi dei report A, B e C mantengono il loro significato.

### 3.3 Lettura dei log

**Drain.** Una lettura e una voce di cache per finestra. La chiave della cache contiene già `start` e `end`, quindi
il formato della cache non cambia e le voci delle occorrenze a finestra unica restano valide. La sorgente di
un'occorrenza (`OccurrenceRowSource.rows()`) concatena le righe delle sue finestre nell'ordine delle finestre: sono
disgiunte, quindi le righe restano nell'ordine di addestramento. `mergeSources` apre la sorgente all'inizio della
prima finestra. Il limite di 10.000 righe e l'avviso di troncamento valgono per finestra, come per ogni query di
oggi.

**CloudWatch** (D5). Una sola query per occorrenza sull'inviluppo `[inizio della prima, fine dell'ultima]`, con un
`filter` su `@timestamp` che tiene le sole righe delle finestre, prima del comando `pattern`. Il comando nativo
raggruppa così le righe di tutte le finestre insieme e i pattern di un'occorrenza restano confrontabili tra loro. La
risoluzione dei token statici (`resolvePatternTokens`, che accetta già un elenco di finestre) riceve le finestre
delle occorrenze in cui il pattern compare. Il confronto di `@timestamp` con un epoch in millisecondi va provato su
una query reale prima dello sviluppo.

**Log.** `queryOccurrences` scrive «finestra: a -> b» per l'intervallo e «N finestre per datapoint: a -> b, …» per
l'altra modalità.

### 3.4 Parametri

| Dove                                                         | Nome                                                              | Tipo         | Predefinito |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ------------ | ----------- |
| Riga di comando (`config.ts`, `GoReportErrorPatternsConfig`) | `max.occurrence.time.window` (`--max-occurrence-time-window`)     | INT, secondi | 900         |
| Riga di comando                                              | `datapoint.time.window.offset` (`--datapoint-time-window-offset`) | INT, secondi | 180         |
| Voce dell'allarme (`AlarmPatternConfigFile`)                 | `maxOccurrenceTimeWindow`, `datapointTimeWindowOffset`            | number       | dalla CLI   |

- Priorità: voce dell'allarme, poi riga di comando, poi predefinito.
- `prepareAlarmConfigs` (`alarm-config.ts`) risolve i due valori e li mette in `AlarmAnalysisConfig` accanto a
  `timeWindowExtraSeconds`; `assertAlarmFields` li valida (numeri finiti, `maxOccurrenceTimeWindow ≥ 0`,
  `datapointTimeWindowOffset > 0`).
- `AlarmAnalysisSettings` include i due valori, che la pagina HTML mostra nel contesto dell'analisi.
- Unità in secondi, come `timeWindowExtraSeconds`; i nomi sono quelli indicati dal committente (D6).

### 3.5 La soglia dell'allarme (con D1 «solo oltre soglia»)

- `AWSCloudWatchAlarmsService` (`@pagopa/go-aws/cloudwatch-alarms`) aggiunge un metodo che legge con DescribeAlarms
  `ComparisonOperator` e `TreatMissingData` di un allarme. Il package è pubblicato: changeset `minor`, test, report
  delle API. Nessun account id o profilo nel codice e nella JSDoc.
- Lo script lo chiama una volta per allarme e profilo, prima di calcolare le finestre.
- Un datapoint è oltre soglia se il suo `value` confrontato con `threshold` di `stateReasonData` soddisfa
  l'operatore. Un datapoint senza valore conta come oltre soglia solo con `TreatMissingData = breaching`.
- Con gli operatori a banda dell'anomaly detection, senza `threshold` o con un allarme non trovato: tutti i datapoint
  valutati.
- Il README aggiunge il permesso IAM `cloudwatch:DescribeAlarms`.

### 3.6 README

Tabella delle proprietà, «Priorità di configurazione», permessi IAM e una sezione nuova «Finestre di analisi» con la
regola e i due esempi della §2.1.

## 4. Test e verifica

### 4.1 Calcolo delle finestre

Test su `extractAlarmOccurrenceWindow`:

- durata minore, uguale e maggiore di `maxOccurrenceTimeWindow` (l'uguale va all'intervallo);
- intervallo: `[primo, ultimo + period]` più `timeWindowExtraSeconds`;
- per datapoint: centro secondo D2, `timeWindowExtraSeconds` ignorato, fusione delle finestre sovrapposte e di
  quelle a meno di un secondo, finestre separate oltre i 6 minuti;
- selezione oltre soglia per ogni operatore statico, dato mancante con e senza `breaching`, operatore a banda e
  operatore assente (tutti i datapoint);
- nessun datapoint: finestra di ripiego di oggi;
- ramo `trigger.evaluatingDatapoints`.

### 4.2 Configurazione e analisi

- `prepareAlarmConfigs`: priorità voce–CLI–predefinito e messaggi di validazione.
- `analyzeLogOccurrences` con Drain: un'occorrenza a tre finestre fa tre letture e tre voci di cache, e le righe
  arrivano concatenate e ordinate; con la cache piena nessuna query.
- `analyzeLogOccurrences` con CloudWatch: una query per occorrenza sull'inviluppo, con il filtro delle finestre prima
  di `pattern`.
- `buildDrainPatterns`: sorgenti a più finestre che si sovrappongono nel tempo con quelle di altre occorrenze.
- go-aws: il nuovo metodo, con allarme presente, assente e con operatore a banda.

### 4.3 Verifica su dati reali

Un'esecuzione su un allarme con regola «M su N» e periodo di almeno 5 minuti, e una su un allarme a periodo di 60
secondi, confrontando con l'esecuzione di oggi finestre, byte analizzati e pattern. Lint, type check, test e build
dello script e di go-aws.

## 5. Fuori da questa specifica

- **Un selettore esplicito della modalità** (`range`, `datapoints`, automatico): `maxOccurrenceTimeWindow` molto alto
  dà già la finestra unica.
- **Finestre per datapoint come occorrenze separate nei report**: cambierebbe il significato dei conteggi e delle
  percentuali dei tre report (D4).
- **Un nuovo formato o una nuova versione della cache**: la chiave contiene già la finestra.
- **Un limite di righe per occorrenza invece che per finestra**: richiederebbe di ripartire il limite tra le
  finestre; il limite per query di oggi basta.
- **Cambi ai tre report JSON.**

## 6. Le scelte del committente

- **D1 — Quali datapoint «hanno attivato l'allarme».** Tutti i datapoint valutati, come oggi, oppure solo quelli
  oltre soglia, con la definizione dell'allarme letta da un nuovo metodo di go-aws (§3.5). L'alternativa senza
  modifiche a go-aws è interpretare il testo di `stateReason`, che è fragile. Proposta: solo oltre soglia, tramite
  go-aws; senza questo filtro la modalità per datapoint quasi non cambia il risultato (§1.4).
- **D2 — Centro della finestra per datapoint.** Il timestamp del datapoint, cioè l'inizio del suo periodo (lettura
  letterale della richiesta), oppure il centro del periodo (`timestamp + period / 2`). Proposta: il centro del
  periodo; con un periodo di 300 secondi una finestra centrata sul timestamp include 3 minuti prima del periodo e ne
  lascia fuori 2 dei 5 che hanno prodotto il valore. Con periodo di 60 secondi la differenza è di 30 secondi.
- **D3 — `timeWindowExtraSeconds`.** Escluso dal confronto con `maxOccurrenceTimeWindow`; applicato alla finestra
  «intervallo» e non alle finestre per datapoint, dove l'offset fa già da margine. Proposta: sì.
- **D4 — Più finestre, una sola occorrenza.** Un'occorrenza analizzata su più finestre conta una volta nei report.
  Proposta: sì.
- **D5 — Motore CloudWatch con più finestre.** Una query sull'inviluppo con filtro su `@timestamp` (pattern
  calcolati su tutte le righe dell'occorrenza insieme, byte analizzati pari all'inviluppo) oppure una query per
  finestra con i pattern sommati per testo (meno byte, ma lo stesso errore può dare pattern diversi in finestre
  diverse). Proposta: una query con filtro.
- **D6 — Nomi, unità e livello dei parametri.** Proposta: i nomi indicati dal committente nel file di configurazione,
  `max.occurrence.time.window` e `datapoint.time.window.offset` da riga di comando, valori in secondi, impostabili
  sia per l'esecuzione sia per il singolo allarme (§3.4).
- **D7 — Ramo `trigger.evaluatingDatapoints`.** Se è un formato che si incontra davvero, la stessa regola con la sua
  convenzione (timestamp alla fine del periodo); se non lo è, il committente decide se tenerlo. Proposta: stessa
  regola, ramo mantenuto.
