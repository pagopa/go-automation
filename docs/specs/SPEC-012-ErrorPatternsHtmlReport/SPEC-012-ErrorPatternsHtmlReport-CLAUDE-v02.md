# SPEC-012 · Report HTML in go-report-error-patterns — v02

- **Stato** — bozza.
- **Autore** — Claude.
- Origine: richiesta del committente del 1 dicembre 2026: «un bel report HTML in output che renda bene i tre report
  generati dallo script».
- Questa versione sostituisce la v01 e riporta le risposte del committente del 1 dicembre 2026 a D1–D8 (§6). Cambiano
  rispetto alla v01:
  - §2 e §3.5: la pagina si può rinominare e spegnere con due parametri nuovi (D1);
  - §3.4 nuova: un exporter HTML in go-common al posto di `GOFileListExporter` (D4);
  - §3.2 e §5: la pagina resta senza JavaScript ma è pensata per accoglierlo (D6).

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

Due parametri nuovi, entrambi facoltativi:

| Parametro               | Alias | Tipo    | Default       | Descrizione                                                |
| ----------------------- | ----- | ------- | ------------- | ---------------------------------------------------------- |
| `--report-html-enabled` | `rhe` | boolean | `true`        | Con `--report-html-enabled=false` la pagina non si scrive. |
| `--report-html-file`    | `rhf` | string  | `report.html` | Nome del file nella cartella di output.                    |

La pagina contiene:

1. **Intestazione**: titolo, data e ora di generazione, numero di allarmi e profili analizzati, totale delle
   occorrenze.
2. **Indice**, solo se le sezioni sono più di una: un collegamento per ogni coppia allarme–profilo, con il numero di
   occorrenze e il pattern dominante principale.
3. **Una sezione per ogni coppia allarme–profilo**, nell'ordine dell'esecuzione:
   - nome dell'allarme e profilo, e il contesto dell'analisi (D7): intervallo dello storico, motore dei pattern,
     modello di query o query manuale, log group;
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
orizzontale su schermi stretti, stile di stampa senza colori di sfondo. Tutte le etichette in italiano (D5).

Una sezione senza occorrenze mostra un messaggio («Nessuna transizione verso ALARM nell'intervallo») al posto delle
tabelle vuote.

## 3. La proposta

### 3.1 go-common: `escapeHtml` pubblica

`@pagopa/go-common/utils` esporta `escapeHtml(text: string): string`, che sostituisce `& < > " '` con le entità
corrispondenti. È il codice già presente come metodo privato in `GOHTMLListExporter`, che passa a usare la funzione
pubblica: nessun cambio di comportamento per l'exporter. La funzione va in `GOStringUtils.ts` con JSDoc ed esempio.

### 3.2 Rendering della pagina

Un modulo nuovo dello script, `src/libs/reports/htmlReport.ts`, con una funzione pura:

```ts
renderHtmlReport(sections: ReadonlyArray<GeneratedReports>, context: HtmlReportContext): string
```

- `sections` sono i report già costruiti, una voce per coppia allarme–profilo, nell'ordine dell'esecuzione, ciascuna
  con il proprio contesto di analisi (§3.3).
- `context` porta data di generazione e metadati dello script (nome, versione).
- Nessun accesso a file, logger o AWS: la funzione si prova con i soli dati.

La pagina è HTML5 con il CSS in un blocco `<style>` e nessuno script (D6). Le percentuali usano il formato italiano
con due decimali, come nel log. Le barre sono elementi con larghezza in percentuale, senza librerie.

Gli id dei collegamenti dell'indice derivano dalla posizione della sezione (`sezione-1`, `sezione-2`, …), non dal
nome dell'allarme, così non serve normalizzarlo.

Per lasciare aperta la porta ai grafici interattivi (D6), ogni barra e ogni tabella portano negli attributi `data-*`
i valori numerici che mostrano (conteggio, percentuale), e ogni sezione ha un id stabile. Uno script aggiunto in
futuro potrà leggere i dati dalla pagina stessa, senza cambiare il rendering né il formato dei JSON.

### 3.3 Dati in ingresso

Oggi `main` scompone i `GeneratedReports` nei tre array di `AllReportsContainer` per i JSON. L'HTML invece ha
bisogno delle tre parti di ogni sezione insieme, quindi `exportAllReports` riceve l'elenco dei `GeneratedReports`
così come lo produce l'analisi e costruisce da sé sia i tre array per i JSON sia la pagina. `main.ts` cambia solo
nella chiamata; `index.ts` non cambia.

`analyzeAlarm` aggiunge a ogni `GeneratedReports` il contesto dell'analisi (intervallo, motore, modello o query
manuale, log group), già disponibile in `AlarmAnalysisConfig` (D7). I tre JSON restano identici a oggi: il contesto
finisce solo nell'HTML.

### 3.4 go-common: `GOHTMLFileExporter`

Per scrivere la pagina serve un exporter che salvi un documento HTML intero. Quelli esistenti non sono adatti:
`GOHTMLListExporter` produce una sola tabella piatta da una lista di oggetti, e `GOFileListExporter` scrive righe
di testo una per voce, senza scrittura atomica. Scrivere il file direttamente con `node:fs` nello script porterebbe
l'I/O fuori da go-common, a differenza di tutti gli altri file dello script.

`@pagopa/go-common/exporters` aggiunge quindi `GOHTMLFileExporter`, gemello di `GOJSONFileExporter`:

```ts
new GOHTMLFileExporter({ outputPath, encoding? }).export(document: string): Promise<void>
```

- crea la cartella se manca, scrive su un file temporaneo e lo rinomina, come `GOJSONFileExporter`: una pagina a metà
  non sostituisce mai quella precedente;
- non trasforma il documento: HTML, CSS e, in futuro, JavaScript arrivano già composti dal chiamante;
- è il punto in cui, se servirà, si potrà introdurre una libreria per comporre o validare l'HTML (per esempio un
  motore di template) senza che gli script la usino direttamente. Questa specifica non ne aggiunge nessuna (§5).

Il codice comune con `GOJSONFileExporter` (cartella, file temporaneo, rinomina, pulizia in caso di errore) si estrae
in una funzione interna di go-common usata da entrambi, così la scrittura atomica sta in un punto solo.

### 3.5 Parametri e scrittura del file

`config.ts` dichiara `report.html.enabled` (`BOOL`, default `true`, alias `rhe`) e `report.html.file` (`STRING`,
default `report.html`, alias `rhf`); `GoReportErrorPatternsConfig` li riceve come `reportHtmlEnabled` e
`reportHtmlFile`.

Se la pagina è abilitata, `exportAllReports` la scrive dopo i tre JSON in
`script.paths.getExecutionOutputFilePath(reportHtmlFile)` con `GOHTMLFileExporter`, e registra il percorso nel log.
Il valore restituito aggiunge `htmlReportPath`, assente quando la pagina è spenta.

### 3.6 go-common: versione

`@pagopa/go-common` è pubblicato: `escapeHtml` e `GOHTMLFileExporter` sono API nuove senza rimozioni, quindi una
changeset `minor`.

### 3.7 README

Il README dello script descrive `report.html` nella sezione «Output» e i due parametri nella tabella dei parametri
CLI, senza immagini (D8).

## 4. Test e verifica

### 4.1 go-common

- `escapeHtml`: i cinque caratteri, un testo senza caratteri speciali, la stringa vuota, un testo con entità già
  presenti (`&amp;` diventa `&amp;amp;`: l'escape non è idempotente e non deve esserlo).
- I test esistenti di `GOHTMLListExporter` e `GOJSONFileExporter` passano senza modifiche.
- `GOHTMLFileExporter`: scrive il documento così com'è, crea la cartella mancante, sostituisce un file esistente, non
  lascia file temporanei né dopo il successo né dopo un errore di scrittura.

### 4.2 Rendering

Test su `renderHtmlReport` con dati sintetici:

- un pattern con `<script>alert(1)</script>` e virgolette compare solo come testo con entità;
- i segnaposto `<*>`, `<UUID>`, `<HEX>` sono racchiusi nell'elemento evidenziato, e nient'altro lo è;
- una sola sezione: niente indice; due sezioni: indice con due collegamenti agli id giusti;
- una sezione senza occorrenze mostra il messaggio e nessuna tabella;
- pareggi: la riga del report A porta il segno e il report C elenca le combinazioni; senza pareggi compare il
  messaggio del report C;
- il contesto dell'analisi compare in testa alla sezione, sia con un modello di query sia con una query manuale;
- le percentuali sono formattate come nel log e riportate anche negli attributi `data-*`;
- la pagina non contiene elementi `<script>`.

### 4.3 Scrittura

Il test di `exportAllReports` verifica che:

- con i valori predefiniti `report.html` esiste nella cartella di output, il percorso è nel valore restituito e il
  contenuto inizia con `<!DOCTYPE html>`;
- con un nome diverso il file ha quel nome;
- con la pagina spenta non si scrive nessun HTML e `htmlReportPath` è assente, mentre i tre JSON ci sono.

### 4.4 Verifica su dati reali

Un'esecuzione su una configurazione con più allarmi (per esempio `interopApiConfig.json` e `tenant-process.json`
uniti), apertura della pagina nel browser in tema chiaro e scuro e anteprima di stampa. Lint, type check e test dello
script e di go-common.

## 5. Fuori da questa specifica

- **Dettaglio per occorrenza** (orario di ogni transizione, finestra letta, pattern di quella finestra): i tre
  report non lo contengono; servirebbe portare `OccurrenceQueryResult` fino all'export. Utile per una linea temporale,
  ma è un report nuovo, non la resa dei tre esistenti.
- **Grafici interattivi, ordinamento o filtro delle tabelle**: rimandati (D6). La pagina li prepara con gli attributi
  `data-*` e gli id stabili della §3.2.
- **Librerie per comporre l'HTML** (motori di template, builder con escape automatico): nessuna per ora; se serviranno
  entreranno dietro `GOHTMLFileExporter` o accanto a esso in go-common (§3.4).
- **PDF**: la stampa del browser in PDF copre il bisogno con lo stile di stampa della §2.
- **Un report HTML per allarme**: una pagina sola con indice si gira e si archivia più facilmente.

## 6. Le scelte del committente

Risposte del committente del 1 dicembre 2026.

- **D1 — Quando si genera la pagina.** Sempre, ma il nome si può cambiare e la generazione si può spegnere: due
  parametri nuovi (§2, §3.5).
- **D2 — Nome del file.** `report.html` come valore predefinito.
- **D3 — Escape dell'HTML.** Funzione pubblica in go-common (§3.1).
- **D4 — Scrittura.** Lasciata all'autore: `GOFileListExporter` se basta, altrimenti scrittura diretta o un exporter
  HTML in go-common che possa in futuro nascondere librerie per l'HTML. Proposta: `GOHTMLFileExporter` in go-common
  (§3.4), perché `GOFileListExporter` scrive righe senza scrittura atomica e la scrittura diretta porterebbe l'I/O
  fuori da go-common.
- **D5 — Lingua delle etichette.** Tutto in italiano.
- **D6 — JavaScript.** Nessuno per ora, con la porta aperta a grafici interattivi in futuro (§3.2, §5).
- **D7 — Contesto dell'analisi nella pagina.** Sì (§2, §3.3).
- **D8 — README.** Sì, descrizione testuale senza immagini (§3.7).
