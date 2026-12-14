# SPEC-012 · Report HTML in go-report-error-patterns — v01

- **Stato** — bozza.
- **Autore** — Claude.
- Origine: richiesta del committente del 1 dicembre 2026: «un bel report HTML in output che renda bene i tre report
  generati dallo script». Il committente ha chiesto una specifica prima dello sviluppo e ha già scelto che la
  funzione di escape dell'HTML sia pubblica in go-common (D3).

## 1. Perché

go-report-error-patterns scrive tre file JSON per esecuzione (`report-dominant-pattern.json`,
`report-pattern-coverage.json`, `report-tied-pattern-combinations.json`) e stampa le stesse tabelle nel log. Per
leggere il risultato di un'analisi bisogna quindi aprire tre JSON e incrociarli a mano per allarme e profilo, oppure
scorrere `execution.log`, dove le tabelle sono larghe 120 colonne, i pattern lunghi vengono troncati e le descrizioni
dei report si ripetono intere a ogni allarme.

Un'esecuzione su più allarmi produce un blocco per ogni coppia allarme–profilo in ciascuno dei tre file: con 5
allarmi e 2 profili sono 30 blocchi sparsi in tre file. Il risultato non si può nemmeno girare a chi non usa lo
script (un collega di turno, un ticket) senza rielaborarlo.

## 2. Che cosa vede chi usa lo script

Nella cartella di output dell'esecuzione, accanto ai tre JSON, compare `report.html`: una pagina unica, senza file
esterni, che si apre con un doppio clic e si può allegare così com'è. Il log a fine esecuzione ne stampa il percorso,
come già fa per i JSON.

La pagina contiene:

1. **Intestazione**: titolo, data e ora di generazione, numero di allarmi e profili analizzati, totale delle
   occorrenze.
2. **Indice**, solo se le sezioni sono più di una: un collegamento per ogni coppia allarme–profilo, con il numero di
   occorrenze e il pattern dominante principale.
3. **Una sezione per ogni coppia allarme–profilo**, nell'ordine dell'esecuzione:
   - nome dell'allarme e profilo; il contesto dell'analisi se il committente lo sceglie (D7): intervallo dello
     storico, motore dei pattern, modello di query o query manuale, log group;
   - una riga di indicatori: occorrenze totali, con pattern, senza pattern, in pareggio;
   - **Report A — Pattern dominante**: tabella con posizione, pattern, volte dominante e percentuale sulle
     occorrenze, resa anche come barra orizzontale; le righe con pareggi portano il segno già usato nel log (`*`) e
     un rimando al report C;
   - **Report B — Copertura dei pattern**: tabella con pattern, occorrenze con presenza e percentuale con barra;
   - **Report C — Combinazioni in pareggio**: per ogni combinazione l'elenco dei pattern coinvolti, il numero di volte
     e la percentuale; se non ci sono pareggi, il messaggio del report;
   - la metodologia di ogni report (il campo `description`) in un riquadro richiudibile, chiuso per impostazione,
     invece di ripeterla per esteso.
4. **Piè di pagina** con nome e versione dello script.

Resa dei pattern:

- testo in carattere a spaziatura fissa, a capo dove serve, mai troncato;
- i segnaposto (`<*>`, `<UUID>`, `<HEX>`) evidenziati, così si distingue a colpo d'occhio la parte fissa da quella
  variabile;
- tutto il testo che viene dai log passa per l'escape: un pattern che contiene `<script>` o `"` resta testo.

Aspetto: tema chiaro e scuro secondo le preferenze del sistema, larghezza leggibile, tabelle che scorrono in
orizzontale su schermi stretti, stile di stampa senza colori di sfondo. Etichette in italiano, come il resto dei
report.

Una sezione senza occorrenze mostra un messaggio («Nessuna transizione verso ALARM nell'intervallo») al posto delle
tabelle vuote.

## 3. La proposta

### 3.1 go-common: `escapeHtml` pubblica

`@pagopa/go-common/utils` esporta `escapeHtml(text: string): string`, che sostituisce `& < > " '` con le entità
corrispondenti. È il codice già presente come metodo privato in `GOHTMLListExporter`, che passa a usare la funzione
pubblica: nessun cambio di comportamento per l'exporter.

La funzione va in `GOStringUtils.ts` con JSDoc ed esempio. `@pagopa/go-common` è pubblicato: serve una changeset
`minor` (API nuova, nessuna rimozione).

### 3.2 Rendering della pagina

Un modulo nuovo dello script, `src/libs/reports/htmlReport.ts`, con una funzione pura:

```ts
renderHtmlReport(sections: ReadonlyArray<GeneratedReports>, context: HtmlReportContext): string
```

- `sections` sono i report già costruiti, una voce per coppia allarme–profilo, nell'ordine dell'esecuzione.
- `context` porta data di generazione e metadati dello script (nome, versione) e, se D7 è sì, il contesto di
  ciascuna analisi.
- Nessun accesso a file, logger o AWS: la funzione si prova con i soli dati.

La pagina è HTML5 con CSS in un blocco `<style>` e nessuno script (D6). Le percentuali usano il formato italiano con
due decimali, come nel log. Le barre sono elementi con larghezza in percentuale, senza librerie.

Gli id dei collegamenti dell'indice derivano dalla posizione della sezione (`sezione-1`, `sezione-2`, …), non dal
nome dell'allarme, così non serve normalizzarlo.

### 3.3 Dati in ingresso

Oggi `main` scompone i `GeneratedReports` nei tre array di `AllReportsContainer` per i JSON. L'HTML invece ha
bisogno delle tre parti di ogni sezione insieme, quindi `exportAllReports` riceve l'elenco dei `GeneratedReports`
così come lo produce l'analisi e costruisce da sé sia i tre array per i JSON sia la pagina. `main.ts` cambia solo
nella chiamata; `index.ts` non cambia.

Con D7 sì, `analyzeAlarm` aggiunge a ogni `GeneratedReports` il contesto dell'analisi (intervallo, motore, modello o
query manuale, log group), già disponibile in `AlarmAnalysisConfig`. I tre JSON restano identici a oggi: il contesto
finisce solo nell'HTML.

### 3.4 Scrittura del file

`exportAllReports` scrive `report.html` nella cartella di output dell'esecuzione
(`script.paths.getExecutionOutputFilePath`) con `GOFileListExporter` di go-common (D4), dopo i tre JSON, e registra
il percorso nel log. Il valore restituito aggiunge `htmlReportPath` ai tre percorsi attuali.

### 3.5 README

Il README dello script descrive `report.html` nella sezione «Output», con un'immagine o un esempio dell'aspetto se
il committente lo vuole.

## 4. Test e verifica

### 4.1 go-common

- `escapeHtml`: i cinque caratteri, un testo già senza caratteri speciali, la stringa vuota, un testo con entità
  già presenti (`&amp;` diventa `&amp;amp;`: l'escape non è idempotente e non deve esserlo).
- I test esistenti di `GOHTMLListExporter` passano senza modifiche.

### 4.2 Rendering

Test su `renderHtmlReport` con dati sintetici:

- un pattern con `<script>alert(1)</script>` e virgolette compare solo come testo con entità;
- i segnaposto `<*>`, `<UUID>`, `<HEX>` sono racchiusi nell'elemento evidenziato, e nient'altro lo è;
- una sola sezione: niente indice; due sezioni: indice con due collegamenti agli id giusti;
- una sezione senza occorrenze mostra il messaggio e nessuna tabella;
- pareggi: la riga del report A porta il segno e il report C elenca le combinazioni; senza pareggi compare il
  messaggio del report C;
- le percentuali sono formattate come nel log.

### 4.3 Scrittura

Il test di `exportAllReports` verifica anche `report.html`: esiste nella cartella di output, il percorso è nel
valore restituito, il contenuto inizia con `<!DOCTYPE html>`.

### 4.4 Verifica su dati reali

Un'esecuzione su una configurazione con più allarmi (per esempio `interopApiConfig.json` e `tenant-process.json`
uniti), apertura della pagina nel browser in tema chiaro e scuro e anteprima di stampa. Lint, type check e test dello
script e di go-common.

## 5. Fuori da questa specifica

- **Dettaglio per occorrenza** (orario di ogni transizione, finestra letta, pattern di quella finestra): i tre
  report non lo contengono; servirebbe portare `OccurrenceQueryResult` fino all'export. Utile per una linea temporale,
  ma è un report nuovo, non la resa dei tre esistenti.
- **Grafici interattivi, ordinamento o filtro delle tabelle**: richiedono JavaScript; le tabelle sono già ordinate
  per frequenza e le barre bastano a leggerle.
- **PDF**: la stampa del browser in PDF copre il bisogno con lo stile di stampa della §2.
- **Un report HTML per allarme**: una pagina sola con indice si gira e si archivia più facilmente.
- **Exporter generico di file di testo con scrittura atomica in go-common**: `GOFileListExporter` basta per un file
  scritto una volta a fine esecuzione (D4).
- **Riuso di `GOHTMLListExporter`**: produce una sola tabella piatta da una lista di oggetti; la pagina ha sezioni,
  indicatori e tre tabelle per sezione.

## 6. Le scelte del committente

- **D1 — Quando si genera la pagina.** Proposta: sempre, a ogni esecuzione, senza parametri nuovi; costa
  millisecondi e un file di pochi kB.
- **D2 — Nome del file.** Proposta: `report.html`.
- **D3 — Escape dell'HTML.** Deciso dal committente il 1 dicembre 2026: funzione pubblica in go-common (§3.1).
- **D4 — Scrittura.** Proposta: `GOFileListExporter` di go-common, senza aggiungere un exporter nuovo.
- **D5 — Lingua delle etichette.** Proposta: italiano, come i report e il log.
- **D6 — JavaScript.** Proposta: nessuno; la pagina è solo HTML e CSS.
- **D7 — Contesto dell'analisi nella pagina.** Proposta: sì; intervallo dello storico, motore, modello di query o
  query manuale e log group in testa a ogni sezione, perché la pagina si legga da sola. I JSON non cambiano.
- **D8 — README.** Proposta: descrizione testuale nella sezione «Output», senza immagini da mantenere.
