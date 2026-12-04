# SPEC-013 · Finestre temporali delle occorrenze in go-report-error-patterns — v07

- **Stato** — bozza da approvare, tutte le decisioni (D1–D8) chiuse.
- **Autore** — Claude.
- Origine: richiesta del committente del 2 dicembre 2026 di un nuovo calcolo delle finestre temporali delle
  occorrenze. Dopo la v01 il committente ha scelto una sola modalità: ogni occorrenza si analizza sui singoli
  datapoint, ciascuno con il proprio `period`; con la v04 ha chiesto la durata della finestra di analisi di ogni
  occorrenza nei report (§3.5). La v07 riporta i rilievi della revisione di Codex della v06 approvati dal
  committente uno a uno (§6.1).

## 1. Perché

### 1.1 Come si calcola oggi la finestra

go-report-error-patterns legge le transizioni da OK ad ALARM con `describeAlarmStateTransitions` e, per ognuna,
calcola la finestra dei log da analizzare con `extractAlarmOccurrenceWindow` (`src/libs/alarm-evaluator.ts`). Le
altre transizioni verso ALARM (da `INSUFFICIENT_DATA`) non si analizzano, oggi come dopo questa specifica.

Nel formato che DescribeAlarmHistory restituisce, `newState.stateReasonData` contiene `period`, `startDate`
(l'inizio dell'intervallo di valutazione), `threshold` ed `evaluatedDatapoints`. Ogni datapoint porta il timestamp
dell'**inizio** del suo periodo e riassume i dati di `[timestamp, timestamp + period)`. Lo stesso timestamp compare,
in UTC, nel testo di `newState.stateReason`. La finestra di oggi è una sola:

```
inizio = min(startDate, primo datapoint) − timeWindowExtraSeconds
fine   = ultimo datapoint + period         + timeWindowExtraSeconds
```

Senza datapoint, l'inizio è `startDate` (o `Timestamp − period`) e la fine il `Timestamp` della transizione, con lo
stesso margine. Oggi un datapoint senza valore conta come gli altri: il suo timestamp entra nella finestra.

Un secondo ramo legge `trigger.evaluatingDatapoints` (o `evaluatingDatapoints` alla radice) quando manca
`stateReasonData`. Nessuna sorgente AWS produce quel formato: né DescribeAlarmHistory, né le notifiche SNS (il cui
`Trigger` non ha datapoint), né gli eventi EventBridge (`state.reasonData`). Nel repository compare solo in un test
con dati sintetici, e tratta il timestamp come fine del periodo, al contrario del ramo principale.

### 1.2 Che cosa non va

La finestra copre tutto l'intervallo di valutazione, compresi i periodi in cui la metrica era sotto soglia o non
aveva dati. Un esempio (allarme a 5 minuti, «3 su 12»), dal testo reale di `stateReason`:

```
Threshold Crossed: 3 out of the last 12 datapoints [4.0 (26/11/26 20:28:00), 1.0 (26/11/26 20:23:00),
2.0 (26/11/26 20:18:00)] were greater than or equal to the threshold (1.0) and 9 missing datapoints were treated
as [NonBreaching] (minimum 3 datapoints for OK -> ALARM transition).
```

Se i 12 datapoint sono gli ultimi 12 periodi, l'intervallo di valutazione è l'ultima ora e `startDate` cade alle
19:33: la finestra di oggi va dalle 19:33 alle 20:33, un'ora di log. Può essere anche più ampia, perché quando
mancano dati AWS può valutare datapoint più vecchi degli ultimi N periodi. I periodi che hanno attivato l'allarme
sono invece tre: dalle 20:18 alle 20:33. Il `startDate` reale di questo esempio non è stato letto: l'esempio vale
come caso tipico, non come misura.

Una finestra più ampia del necessario porta più righe da leggere (il limite è 10.000 per lettura con Drain), più
byte analizzati e pattern estranei che diluiscono quelli dell'allarme. Con una regola «M su N» la finestra include
anche i periodi sotto soglia.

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

Le finestre sono semiaperte: `[12:00, 12:05)` comprende le 12:00 ed esclude le 12:05 (§3.1).

**L'allarme della §1.2.** Oltre soglia 20:18, 20:23, 20:28, periodo 300 secondi. Le tre finestre si toccano e si
fondono: `[20:18, 20:33)`, 15 minuti invece di almeno 60.

**Allarme «3 su 5», periodo 300 secondi.** Datapoint valutati 12:00, 12:05, 12:10, 12:15, 12:20; oltre soglia 12:00,
12:10, 12:20. Finestre `[12:00, 12:05)`, `[12:10, 12:15)`, `[12:20, 12:25)`: 15 minuti invece di 25.

**Allarme «5 su 10», periodo 60 secondi.** Oltre soglia 12:02, 12:03, 12:05, 12:07, 12:09. Finestre `[12:02, 12:04)`,
`[12:05, 12:06)`, `[12:07, 12:08)`, `[12:09, 12:10)`: 5 minuti invece di 10.

## 3. La proposta

### 3.1 Regola di calcolo

`extractAlarmOccurrenceWindow` resta una funzione pura in `alarm-evaluator.ts` e riceve, oltre alla transizione e a
`timeWindowExtraSeconds`, l'operatore di confronto dell'allarme.

1. **Datapoint selezionati**: quelli con un `value` che, confrontato con `threshold`, soddisfa l'operatore (D1). Un
   datapoint senza valore non si seleziona mai: non ha un valore da confrontare con la soglia (D6).
2. **Ripiego**:
   - senza operatore utilizzabile (§3.4) o senza datapoint selezionati: tutti i datapoint valutati con un valore;
   - senza datapoint con un valore (nessun datapoint, oppure tutti senza valore): la finestra di ripiego di oggi,
     `[startDate (o Timestamp − period), Timestamp)` con il margine. `startDate` serve solo qui.
3. **Una finestra per datapoint**, lunga il suo periodo: `[timestamp, timestamp + period)`, con `period` letto da
   `stateReasonData` (60 secondi se manca, come oggi).
4. **`timeWindowExtraSeconds`** allarga ogni finestra su entrambi i lati (D2).
5. **Fusione**: le finestre si ordinano e si fondono quando si sovrappongono o si toccano (la fine di una è uguale o
   successiva all'inizio della seguente).

**Estremi.** Tutte le finestre, comprese quelle di ripiego, sono semiaperte e hanno gli estremi in millisecondi: una
riga con `@timestamp` uguale alla fine appartiene al periodo successivo e non si analizza. Il §3.3 dice come le due
letture rispettano questa regola, dato che Logs Insights riceve estremi al secondo e li include entrambi.

Il ramo `trigger.evaluatingDatapoints` si elimina, con il suo test e i suoi tipi (D5).

### 3.2 Modello dati

`AlarmOccurrence` sostituisce `queryStartTime` e `queryEndTime` con
`queryWindows: ReadonlyArray<AWSCloudWatchLogsTimeRange>`: almeno una finestra, ordinate, disgiunte e semiaperte. Il
cambio di nome si fa ovunque, senza alias. Un'occorrenza resta una sola occorrenza nei report anche con più finestre
(D3): i conteggi dei report A, B e C mantengono il loro significato.

`src/types/PatternTypes.ts` contiene oggi più interfacce, contro la regola «un tipo per file». I tipi che questa
specifica modifica escono in file propri: `AlarmOccurrence.ts`, `DominantPatternReport.ts`,
`PatternCoverageReport.ts` e `TiedPatternCombinationsReport.ts`. L'indice `src/types/index.ts` li esporta dai nuovi
file. Gli altri tipi restano dove sono.

### 3.3 Lettura dei log

I due motori leggono le finestre in modo diverso, per scelta del committente (D4).

**Estremi delle query.** Le query ricevono l'intervallo arrotondato al secondo verso l'esterno: l'inizio per
difetto, la fine per eccesso. Il taglio esatto della finestra semiaperta lo fa il filtro con CloudWatch e la lettura
con Drain. Il wrapper di go-aws non cambia.

**Drain: una query per finestra.** Ogni finestra si legge con la sua query e ha la sua voce di cache: si leggono e si
pagano solo i byte delle finestre, non quelli dei buchi tra l'una e l'altra.

- **Righe fuori finestra**: in lettura si scartano le righe con `@timestamp` fuori da `[inizio, fine)`, prima di
  salvarle in cache.
- **Righe senza `@timestamp` valido**: prendono l'inizio della finestra invece dell'ora della transizione. Il valore
  dipende solo dalla finestra, quindi resta valido quando la cache è condivisa da più occorrenze, e la riga resta
  dentro la sua finestra.
- **Cache**: la chiave contiene già `start` e `end`, quindi il formato della cache non cambia. Con
  `--cache-refresh`, una stessa chiave si rilegge al massimo una volta per esecuzione: se due occorrenze condividono
  una finestra, la seconda usa la lettura appena fatta dalla prima.
- **Sorgente dell'occorrenza**: `OccurrenceRowSource.rows()` concatena le righe delle sue finestre nel loro ordine.
  Sono disgiunte, quindi le righe restano nell'ordine di addestramento. `mergeSources` apre la sorgente all'inizio
  della prima finestra.
- **Limite**: le 10.000 righe e l'avviso di troncamento valgono per finestra, come per ogni lettura di oggi.

**CloudWatch: una query per occorrenza.** La query copre l'inviluppo `[inizio della prima, fine dell'ultima)`, con un
`filter` su `toMillis(@timestamp)` che tiene le sole righe delle finestre, una clausola `>= inizio and < fine` per
finestra unite da `or`. Il filtro sta prima del comando `pattern` e c'è sempre, anche con una finestra sola, perché
taglia la finestra semiaperta.

- Il comando nativo raggruppa insieme le righe di tutte le finestre, quindi i pattern dell'occorrenza restano
  confrontabili. Con una query per finestra lo stesso errore potrebbe dare in due finestre pattern con testo diverso,
  che non si sommano in modo affidabile.
- Logs Insights legge tutti i byte dell'inviluppo e applica il filtro dopo: con CloudWatch la nuova regola rende
  l'analisi più precisa, non più economica. L'inviluppo non è mai più ampio della finestra di oggi, quindi i byte non
  crescono.
- **Risoluzione dei token statici**: `resolvePatternTokens` riceve le finestre raggruppate per occorrenza, solo per
  le occorrenze in cui il pattern compare. Fa una query per occorrenza sull'inviluppo, con lo stesso filtro sulle
  finestre inserito prima di `parse`. Una finestra dell'occorrenza senza righe del pattern non blocca la
  risoluzione.

Il committente ha scelto la query unica «se tecnicamente non è un problema». Il primo passo dello sviluppo è provare,
su una query reale, il filtro `toMillis(@timestamp)` con epoch in millisecondi, compreso il caso di una riga
esattamente sulla fine di una finestra. Se il filtro non funziona, si torna al committente.

**Log.** `queryOccurrences` scrive «finestra di D: a -> b» con una finestra e «N finestre, D: a -> b, …» con più
finestre, con `D` la durata della §3.5.

### 3.4 L'operatore di confronto

- `AWSCloudWatchAlarmsService` (`@pagopa/go-aws/cloudwatch-alarms`) aggiunge un metodo che legge con DescribeAlarms
  il `ComparisonOperator` di un allarme. Il package è pubblicato: changeset `minor`, test, report delle API. Nessun
  account id o profilo nel codice e nella JSDoc.
- Lo script lo chiama con lo stesso client e lo stesso nome di allarme usati per lo storico, una volta per allarme e
  profilo e solo se lo storico ha transizioni da analizzare.
- Operatori statici: `GreaterThanOrEqualToThreshold`, `GreaterThanThreshold`, `LessThanThreshold`,
  `LessThanOrEqualToThreshold`. Con gli operatori a banda dell'anomaly detection, senza `threshold` o con l'allarme
  non trovato si usa il ripiego della §3.1 e il log lo segnala.
- Un errore AWS della chiamata ferma l'analisi come gli altri errori AWS dello script: non fa scattare il ripiego.
- DescribeAlarms restituisce l'operatore di oggi. Se è stato cambiato dopo una transizione, per quella transizione
  si selezionano i datapoint con l'operatore nuovo: è un limite noto (§5).

### 3.5 Durata dell'analisi di ogni occorrenza nei report

Oggi i tre report sono solo aggregati: contano le occorrenze ma non le elencano. Si aggiunge l'elenco delle
occorrenze con le loro finestre.

**Durata.** La somma delle lunghezze delle finestre dopo la fusione, margine `timeWindowExtraSeconds` compreso: il
tempo di log analizzato. Dipende solo dalle finestre: non cambia se la lettura viene dalla cache, non ha righe o è
troncata. Nell'esempio della §2.1 a 300 secondi: tre finestre, 900 secondi. Con la finestra di ripiego la durata è
quella della finestra unica.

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
durata totale analizzata: la somma delle durate delle occorrenze, con le eventuali sovrapposizioni tra occorrenze
contate per ognuna. La tabella legge l'elenco da `dominantReport.occurrences`: `GeneratedReports` non cambia.

**Log.** Oltre alla riga di lettura della §3.3, la stampa dei report aggiunge una tabella «Occorrenze» con le stesse
colonne, una volta per allarme e profilo dopo i tre report (D7). La tabella ha una riga per finestra: la prima riga
dell'occorrenza porta #, transizione e durata, le seguenti solo la finestra. Gli estremi sono interi, senza
millisecondi, e la tabella passa a `simpleTable` un `maxColumnWidth` che li contiene senza troncarli: il limite
predefinito di 50 caratteri taglierebbe già una finestra.

**Formato della durata** nell'HTML e nel log: «15 min», «1 h e 5 min», «45 s», «2 min e 30 s», con `formatDuration`
di go-common in italiano (§3.6, D8).

### 3.6 go-common: `formatDuration`

`@pagopa/go-common/dates` ha `parseDuration` ma nessuna funzione che formatti una durata. Si aggiunge
`formatDuration(ms: number, locale = 'en'): string`, in un file nuovo `GODurationFormat.ts` accanto a
`GODurationParse.ts`, esportata dall'indice del modulo.

La funzione non formatta a mano: usa luxon, che è già una dipendenza di go-common e che il modulo `dates` racchiude
per tutto il kernel.

```ts
Duration.fromMillis(ms)
  .shiftTo('days', 'hours', 'minutes', 'seconds', 'milliseconds')
  .reconfigure({ locale })
  .toHuman({ unitDisplay: 'short', showZeros: false });
```

- `shiftTo` distribuisce i millisecondi su giorni, ore, minuti, secondi e millisecondi, senza settimane, mesi o
  anni; `showZeros: false` toglie le unità a zero. `rescale()`, proposto nella v06, rende sette giorni come
  «1 sett.» e 365 giorni come «1 anno, 1 mese e 1 giorno», ed è scartato.
- Risultati provati con luxon 3.7.2 su Node 26, in `it`: `1 h e 5 min`, `2 min e 30 s`, `15 min`, `45 s`, `250 ms`,
  `1 giorno, 1 h, 1 min e 1 s`, `7 giorni`, `365 giorni`; in `en`: `1 hr, 5 min`, `2 min, 30 sec`, `7 days`.
- Zero, per cui luxon restituisce una stringa vuota, diventa la sola unità dei secondi formattata nella stessa
  lingua con luxon (`0 s` in `it`, `0 sec` in `en`).
- Un valore negativo o non finito lancia un errore.
- JSDoc con esempi, test, changeset `minor` di `@pagopa/go-common`, report delle API aggiornato.

Lo script passa `'it'`, come il resto dei report. Le durate delle finestre sono in secondi interi, quindi i
millisecondi non compaiono.

Scartati: `Intl.DurationFormat` di Node, che non c'è su Node 22, ancora supportato dal repository; luxon importato
direttamente dallo script, che aggiungerebbe una dipendenza e porterebbe luxon fuori da go-common.

### 3.7 Documentazione

**README dello script.**

- Sezione nuova «Finestre di analisi» con la regola, le finestre semiaperte e gli esempi della §2.1.
- Descrizione di `timeWindowExtraSeconds` aggiornata (margine di ogni finestra); funzionalità «Finestra temporale
  automatica e mirata» riscritta; permesso IAM `cloudwatch:DescribeAlarms`.
- «Volume di log e ripetibilità»: con Drain il limite di 10.000 righe vale per finestra e si leggono solo le
  finestre; con CloudWatch la query copre l'inviluppo dell'occorrenza.
- «Cache delle righe»: una voce per finestra; con `--cache-refresh` ogni finestra si rilegge una volta per
  esecuzione.
- «Output»: campo `occurrences` nei tre JSON e tabella «Occorrenze» nell'HTML e nel log. La frase «I JSON non
  cambiano: il contesto dell'analisi compare solo nell'HTML» si corregge: i JSON aggiungono l'elenco delle
  occorrenze.

**`STATIC_TOKEN_RESOLUTION.md`.** La risoluzione con CloudWatch fa una query per occorrenza sull'inviluppo, con il
filtro sulle finestre, invece di una query per finestra; con Drain la lettura è per finestra, e il limite di 10.000
righe vale per finestra invece che per occorrenza.

## 4. Test e verifica

### 4.1 Calcolo delle finestre

Test su `extractAlarmOccurrenceWindow`:

- l'esempio della §1.2 come `HistoryData` completo: una finestra `[20:18, 20:33)`. L'`HistoryData` è sintetico,
  coerente con il testo di `stateReason`; se il committente fornisce quello reale anonimizzato, lo sostituisce;
- una finestra per datapoint lunga il periodo, con periodo di 60 e di 300 secondi;
- fusione delle finestre contigue e sovrapposte; finestre separate quando tra due datapoint c'è un periodo sotto
  soglia;
- `timeWindowExtraSeconds` su ogni finestra, con la fusione che ne segue;
- ognuno dei quattro operatori statici, con un valore uguale alla soglia;
- datapoint senza valore mai selezionato;
- operatore a banda, operatore assente, nessun datapoint oltre soglia: ripiego sui datapoint con un valore;
- nessun datapoint, e datapoint tutti senza valore: finestra di ripiego `[startDate, Timestamp)`.

### 4.2 Analisi

- `analyzeLogOccurrences` con Drain:
  - un'occorrenza a tre finestre fa tre letture e tre voci di cache, e le righe arrivano concatenate e ordinate; con
    la cache piena nessuna query;
  - una riga con `@timestamp` uguale alla fine della finestra si scarta;
  - una riga senza `@timestamp` prende l'inizio della sua finestra;
  - con `--cache-refresh`, due occorrenze che condividono una finestra fanno una sola lettura.
- `analyzeLogOccurrences` con CloudWatch: una query per occorrenza sull'inviluppo, con il filtro delle finestre prima
  di `pattern`, anche con una finestra sola.
- `resolvePatternTokens`: una query per occorrenza con il filtro; un'occorrenza con una finestra senza righe del
  pattern risolve comunque il token.
- `buildDrainPatterns`: sorgenti a più finestre che si alternano nel tempo con quelle di altre occorrenze.
- go-aws: il nuovo metodo, con allarme presente e assente.
- Lo script: un errore AWS di DescribeAlarms ferma l'analisi.

### 4.3 Report

- Prova end-to-end: due occorrenze, una a più finestre con lo stesso pattern in due finestre, l'altra senza
  pattern. I report A, B e C contano due occorrenze, con campioni, percentuali e denominatori calcolati
  sull'occorrenza e non sulle finestre; la tabella HTML le riporta.
- L'elenco delle occorrenze: ordine, finestre e durata con una e con più finestre, con `timeWindowExtraSeconds` e
  con la finestra di ripiego; la durata non cambia con una lettura dalla cache o senza righe.
- I tre report JSON contengono lo stesso `occurrences`; un'esecuzione senza occorrenze ha l'elenco vuoto.
- `renderHtmlReport`: tabella «Occorrenze» una volta per sezione, durata totale negli indicatori, nessuna tabella
  senza occorrenze.
- Tabella «Occorrenze» del log: una riga per finestra, estremi completi senza troncamento.
- `formatDuration` (go-common): in `it` e in `en`, zero, millisecondi, secondi, minuti, ore, giorni, 7 e 365 giorni,
  combinazioni, unità a zero omesse, errore su valore negativo e non finito.

### 4.4 Verifica su dati reali

- Prima dello sviluppo: la query con il filtro su `toMillis(@timestamp)` (§3.3).
- Dopo: un'esecuzione sull'allarme della §1.2 e una su un allarme a periodo di 60 secondi, con entrambi i motori,
  confrontando con l'esecuzione di oggi finestre, byte analizzati e pattern. Con Drain i byte devono scendere; con
  CloudWatch non devono crescere.
- Lint, type check, test e build dello script, di go-aws e di go-common; gate dei package pubblicati.

## 5. Fuori da questa specifica

- **Durata massima dell'occorrenza e offset per datapoint** (v01): sostituiti dalla regola unica per scelta del
  committente.
- **Un'occorrenza per datapoint nei report**: cambierebbe il significato dei conteggi e delle percentuali dei tre
  report (D3).
- **`TreatMissingData`**: un datapoint mancante non ha un valore da confrontare con la soglia, qualunque sia il
  trattamento (D6).
- **Operatore in vigore al momento della transizione** (limite noto): si usa quello di oggi. Ricostruirlo dallo
  storico delle configurazioni, o scartare le transizioni precedenti all'ultima modifica, manderebbe al ripiego quasi
  tutte le transizioni vecchie, perché `AlarmConfigurationUpdatedTimestamp` cambia a ogni modifica dell'allarme.
- **Transizioni senza `Timestamp` e controllo a runtime di ogni campo di `HistoryData`**: AWS restituisce sempre il
  `Timestamp`; il comportamento di oggi non cambia.
- **Un nuovo formato o una nuova versione della cache, o una chiave diversa**: la chiave contiene già la finestra.
- **Apertura e chiusura dei file di Drain per singola finestra**: `mergeSources` tiene aperta la sorgente di
  un'occorrenza anche nei buchi tra le sue finestre. Non cambia il risultato, e gli inviluppi di occorrenze diverse
  raramente si sovrappongono.
- **Controllo della lunghezza della query di CloudWatch**: le finestre sono al massimo quante i periodi valutati, e il
  filtro resta di poche centinaia di caratteri.
- **Millisecondi negli estremi dell'HTML**: gli estremi delle finestre sono a secondi interi.
- **Un limite di righe per occorrenza invece che per finestra**: il limite per lettura di oggi basta.
- **Pattern di ogni occorrenza nei report** (pattern dominante, pattern presenti): l'elenco della §3.5 porta solo
  finestre e durata.
- **Cambi ai campi esistenti dei tre report JSON**: si aggiunge solo `occurrences`.
- **Gli altri tipi di `PatternTypes.ts`**: restano dove sono; escono solo quelli che questa specifica modifica.

## 6. Le scelte del committente

- **Modalità unica, finestra del periodo di ogni datapoint.** Deciso il 2 dicembre 2026.
- **D1 — Quali datapoint.** Solo quelli oltre soglia, con l'operatore letto da go-aws. Deciso il 2 dicembre 2026.
- **D2 — `timeWindowExtraSeconds`.** Resta, come margine su entrambi i lati di ogni finestra prima della fusione.
  Deciso il 2 dicembre 2026.
- **D3 — Più finestre, una sola occorrenza.** Sì. Deciso il 2 dicembre 2026.
- **D4 — Lettura con più finestre.** Con CloudWatch una sola query per occorrenza con filtro su `@timestamp`, se
  tecnicamente non è un problema; con Drain una query per finestra, con le righe unite prima dell'addestramento
  (§3.3). Deciso il 2 dicembre 2026, precisato lo stesso giorno dopo la revisione di Codex: la query unica tiene
  coerenti i pattern nativi, le query per finestra fanno risparmiare i byte dei buchi a Drain.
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

### 6.1 Rilievi della revisione di Codex della v06

Decisi dal committente uno a uno il 2 dicembre 2026, sul parere dell'autore.

| Rilievo | Tema                                          | Esito                    | Dove         |
| ------- | --------------------------------------------- | ------------------------ | ------------ |
| F1      | estremi delle finestre                        | accolto in forma ridotta | §3.1, §3.3   |
| F2      | operatore di oggi contro operatore storico    | respinto, limite noto    | §3.4, §5     |
| F3      | ripiego con `HistoryData` incompleto          | accolto in parte         | §3.1, §5     |
| F4      | risoluzione dei token con più finestre        | accolto                  | §3.3, §4.2   |
| F5      | righe senza `@timestamp`                      | accolto in forma ridotta | §3.3, §5     |
| F6      | file di Drain aperti nei buchi                | respinto                 | §5           |
| F7      | `--cache-refresh` con finestre condivise      | accolto in forma ridotta | §3.3, §4.2   |
| F8      | esempio, perimetro OK → ALARM, motivazione D6 | accolto                  | §1, §3.1, §5 |
| F9      | byte della query unica, durata, totale        | accolto, D4 precisata    | §3.3, §3.5   |
| F10     | contratto di DescribeAlarms                   | accolto in forma ridotta | §3.4, §4.2   |
| F11     | `rescale()` di luxon                          | accolto                  | §3.6, §4.3   |
| F12     | prova end-to-end dei conteggi                 | accolto in forma ridotta | §4.3         |
| F13     | estremi troncati nel log                      | accolto per il log       | §3.5, §5     |
| F14     | documenti e un tipo per file                  | accolto                  | §3.2, §3.7   |
