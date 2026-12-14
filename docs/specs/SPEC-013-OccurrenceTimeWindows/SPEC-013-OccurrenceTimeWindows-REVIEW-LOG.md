# SPEC-013 · Finestre temporali delle occorrenze in go-report-error-patterns — registro delle revisioni

## Origine (2 dicembre 2026)

Il committente chiede una nuova modalità di calcolo delle finestre temporali delle occorrenze di
go-report-error-patterns: con `maxOccurrenceTimeWindow` (predefinito 15 minuti) l'occorrenza si analizza dal primo
all'ultimo datapoint che ha attivato l'allarme se la loro distanza non supera il massimo, altrimenti su una finestra
centrata su ogni datapoint con un offset configurabile (predefinito 3 minuti). Chiede di verificare se la prima
modalità sia quella in uso oggi e di passare prima da una specifica.

## Versioni

| Versione | File                                           | SHA256                                                             |
| -------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| v01      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v01.md` | `0eac19afe817572a4c7a3351d046b8002d7a4f211aa912cc67bbc6a515ba8200` |
| v02      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v02.md` | `7261e7ab511a7785d02c51d6f0483e7f8eeee2f5a7e8325092ff3915a58a76b4` |
| v03      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v03.md` | `3cfc8039d6afc38e96c81d65685b20730fd776b073f97c273bd2118cfc48a200` |
| v04      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v04.md` | `5c671f2824ce8f61a7e56ee6f4130668cefbe28d33b2a0545780935d9695ab3c` |
| v05      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v05.md` | `2dcf5efc3c534871365c4908e5c892f863dde129d29eff168e55dd21ca8ed9d1` |
| v06      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v06.md` | `08b7af97b2999c062e976ac809709bb342ecfb176725eb217657cfe1fe661665` |
| v07      | `SPEC-013-OccurrenceTimeWindows-CLAUDE-v07.md` | `09d16ee6d3fe7fe43f01e88ecc64b41b165ddfc062af332617acc58a1393bbd7` |

## v01 (2 dicembre 2026)

Prima bozza. Analisi del calcolo attuale: la finestra unica di oggi va dal primo all'ultimo datapoint, ma usa tutti i
datapoint valutati (non solo quelli oltre soglia), include il periodo dell'ultimo datapoint e applica
`timeWindowExtraSeconds`. Propone la regola a due modalità, più finestre per occorrenza senza cambiare i report, una
lettura per finestra con Drain e una query con filtro su `@timestamp` con CloudWatch, due parametri da riga di comando
e per allarme. Decisioni aperte: D1–D7.

## Scelta del committente (2 dicembre 2026)

Cambio di programma: una sola modalità. Ogni occorrenza si analizza su ogni singolo datapoint, con una finestra pari
al `period` del datapoint. Cadono `maxOccurrenceTimeWindow`, l'offset per datapoint e il confronto tra due modalità.

## v02 (2 dicembre 2026)

Riscrive la proposta sulla regola unica: una finestra `[timestamp, timestamp + period]` per ogni datapoint selezionato,
`timeWindowExtraSeconds` come margine di ogni finestra, fusione delle finestre che si toccano o si sovrappongono.
Nessun parametro nuovo. Osserva che con tutti i datapoint valutati, contigui per costruzione, le finestre si fondono
nella finestra unica di oggi: la scelta dei datapoint oltre soglia (D1) decide se il cambio ha effetto. Restano la
lettura per finestra con Drain e la query con filtro su `@timestamp` con CloudWatch. Decisioni aperte: D1–D5.

## Scelte del committente (2 dicembre 2026)

D1 solo i datapoint oltre soglia; D2 sì; D3 sì; D4 una sola query, se tecnicamente non è un problema. Su D5 il
committente chiede una spiegazione. Chiede inoltre se il timestamp dei datapoint nel testo di `stateReason` indichi
l'inizio, il centro o la fine del periodo.

## Spiegazioni al committente (2 dicembre 2026)

- Il timestamp dei datapoint, in `evaluatedDatapoints` come nel testo di `stateReason`, è l'inizio del periodo. Il
  ramo principale di oggi e la v02 lo trattano già così. Si conferma sull'`HistoryData` reale: `queryDate` cade dopo
  la fine dell'ultimo periodo.
- D5: il ramo `trigger.evaluatingDatapoints` legge un formato che nessuna sorgente AWS produce, presente solo in un
  test sintetico, e tratta il timestamp come fine del periodo.

## Scelta del committente (2 dicembre 2026)

D5: il ramo `trigger.evaluatingDatapoints` si elimina.

## v03 (2 dicembre 2026)

Riporta D1–D5. Selezione dei soli datapoint oltre soglia, con l'operatore letto da un nuovo metodo DescribeAlarms in
go-aws; eliminazione del ramo `trigger.evaluatingDatapoints`; `startDate` non serve più. Aggiunge l'allarme reale
indicato dal committente come esempio e come caso di test (finestra di 15 minuti invece di 60). Prova della query con
filtro su `@timestamp` come primo passo dello sviluppo, con ritorno al committente se non funziona. Decisione aperta:
D6, datapoint senza valore mai selezionati, che toglie `TreatMissingData` dal metodo di go-aws.

## Scelte e richieste del committente (2 dicembre 2026)

D6 confermata: i datapoint senza valore non si selezionano mai. Il committente chiede di aggiungere, per ogni
occorrenza, la durata della finestra temporale di analisi nei report, anche in quello HTML.

## v04 (2 dicembre 2026)

Chiude D6. Aggiunge l'elenco delle occorrenze con ora della transizione, finestre lette e durata (somma delle
finestre fuse, margine compreso): campo `occurrences` nei tre report JSON, tabella «Occorrenze» e durata totale nella
pagina HTML, tabella nel log e durata nella riga di lettura. Decisioni aperte: D7 (elenco in tutti e tre i JSON, una
sola volta nell'HTML e nel log), D8 (`formatDuration` in go-common accanto a `parseDuration`).

## Scelte del committente (2 dicembre 2026)

D7 confermata: elenco delle occorrenze in tutti e tre i JSON, una sola volta nell'HTML e nel log. D8 confermata:
`formatDuration` in go-common.

## v05 (2 dicembre 2026)

Riporta D7 e D8. Descrive `formatDuration` in `@pagopa/go-common/dates` (file `GODurationFormat.ts` accanto a
`GODurationParse.ts`, unità `d`, `h`, `min`, `s`, millisecondi sotto il secondo, changeset `minor`) e ne aggiunge i
test e la verifica di go-common. Nessuna decisione aperta: pronta per l'approvazione.

## Revisione di D8 (2 dicembre 2026)

Il committente chiede se esista già un package o una funzione nativa di Node per formattare le durate. Valutati e
provati su Node 26: `Intl.DurationFormat`, nativo ma assente su Node 22, che il repository supporta ancora; luxon, già
dipendenza di go-common e racchiuso nel modulo `dates`, che con `rescale()` e `toHuman()` dà durate localizzate senza
unità a zero. Il committente accetta la proposta dell'autore: `formatDuration` in go-common come wrapper di luxon.

## v06 (2 dicembre 2026)

Riscrive §3.6: `formatDuration(ms, locale = 'en')` sopra luxon, zero come `0 s`, errore su valori negativi o non
finiti; lo script la usa in italiano («1 h e 5 min»). Riporta le alternative scartate. Nessuna decisione aperta:
pronta per l'approvazione.

## Revisione Codex della v06 (2 dicembre 2026)

Revisione di Codex in sola lettura della v06 e del codice che tocca, verdetto REVISE con 14 rilievi. Su richiesta
del committente nessun rilievo è accolto dall'autore: ognuno va al committente con il parere dell'autore, e il
committente li approva uno a uno.

- F1 (alta) estremi delle finestre: periodo semiaperto `[t, t + period)` contro `StartQuery` con estremi inclusivi e
  arrotondati al secondo.
- F2 (alta) `DescribeAlarms` restituisce l'operatore di oggi, non quello in vigore alla transizione.
- F3 (alta) ripiego con `HistoryData` incompleto: `startDate` serve ancora al ripiego; datapoint tutti senza valore;
  `Timestamp` assente.
- F4 (alta) risoluzione dei token bloccata da una sottofinestra senza righe del pattern.
- F5 (alta) righe senza `@timestamp` marcate con l'ora della transizione: fuori ordine nella concatenazione e salvate
  nella cache.
- F6 (media) `mergeSources` tiene aperti i file anche nei buchi tra le finestre.
- F7 (media) `--cache-refresh` rilegge e sovrascrive una finestra condivisa da due occorrenze nella stessa analisi.
- F8 (media) esempio della §1.2 non dimostrato; solo transizioni OK → ALARM; motivazione di D6.
- F9 (media) la query unica scandisce l'inviluppo; definizione della durata e del totale; lunghezza della query.
- F10 (media) contratto del lookup `DescribeAlarms`: nome, client, errori, zero transizioni.
- F11 (media) `rescale()` di luxon produce settimane, mesi e anni.
- F12 (media) manca una prova end-to-end dei conteggi dei report con più finestre.
- F13 (media) estremi delle finestre troncati nella tabella del log; millisecondi persi nell'HTML.
- F14 (bassa) README e `STATIC_TOKEN_RESOLUTION.md` da aggiornare; un tipo per file in `PatternTypes.ts`.

## Scelte del committente sui rilievi di Codex (2 dicembre 2026)

L'autore ha presentato ogni rilievo con il proprio parere; il committente li ha decisi uno a uno.

- F1 accolto in forma ridotta: finestre semiaperte; con CloudWatch il filtro su `toMillis(@timestamp)` c'è sempre,
  con Drain le righe fuori finestra si scartano in lettura; un solo test sul confine.
- F2 respinto: l'operatore di oggi resta, come limite noto.
- F3 accolto in parte: `startDate` resta per il ripiego; datapoint tutti senza valore vanno al ripiego di oggi.
  Respinti il controllo a runtime di ogni campo e la gestione di `Timestamp` assente.
- F4 accolto: la risoluzione dei token fa una query per occorrenza sull'inviluppo con il filtro delle finestre.
- F5 accolto in forma ridotta: le righe senza `@timestamp` prendono l'inizio della finestra; chiave di cache
  invariata.
- F6 respinto.
- F7 accolto in forma ridotta: con `--cache-refresh` ogni chiave si rilegge una volta per esecuzione.
- F8 accolto: perimetro OK → ALARM, intervallo di valutazione che può allargarsi, D6 motivata dall'assenza di un
  valore. Il committente non ha fornito l'`HistoryData` reale: l'esempio vale come caso tipico e il test usa un
  `HistoryData` sintetico.
- F9: il committente chiede, invece della query unica per entrambi i motori, la query unica con CloudWatch, per non
  spezzare i pattern nativi, e una query per finestra con Drain, per leggere solo i byte delle finestre. L'autore
  concorda: è già la lettura per finestra della v06, ora motivata. D4 è precisata. Accolti la definizione della
  durata e del totale; respinto il controllo della lunghezza della query.
- F10 accolto in forma ridotta: stesso client e nome, chiamata solo con transizioni, errore AWS che ferma l'analisi.
- F11 accolto: `shiftTo` al posto di `rescale()`.
- F12 accolto in forma ridotta: una prova end-to-end con due occorrenze.
- F13 accolto per il log (una riga per finestra, larghezza sufficiente); respinto per l'HTML.
- F14 accolto: aggiornati anche gli altri passaggi del README e `STATIC_TOKEN_RESOLUTION.md`; escono in file propri
  solo i tipi modificati.

## v07 (2 dicembre 2026)

Riporta le scelte sui rilievi di Codex: finestre semiaperte e taglio esatto per motore, ripiego con `startDate`,
risoluzione dei token per occorrenza, righe senza `@timestamp` all'inizio della finestra, rilettura unica con
`--cache-refresh`, contratto di DescribeAlarms, `formatDuration` con `shiftTo`, tabella del log con una riga per
finestra, prova end-to-end, aggiornamento dei documenti e dei tipi. D4 precisata: query unica con CloudWatch, query
per finestra con Drain. Aggiunge in §6.1 la tabella degli esiti dei rilievi e in §5 i rilievi respinti. Nessuna
decisione aperta: pronta per l'approvazione.

## Approvazione e sviluppo (2 dicembre 2026)

Il committente chiede di procedere con l'implementazione della v07, che vale come approvazione. Prima dello sviluppo
la tabella della §6.1 è stata riallineata da Prettier (solo spazi, nessun cambio di testo): lo SHA256 della v07 nella
tabella delle versioni è quello del file riallineato.

Resta da fare la prova su una query reale del filtro su `toMillis(@timestamp)` (§3.3, §4.4): l'autore non ha
eseguito query su AWS.
