# SPEC-012 · Report HTML in go-report-error-patterns — registro delle revisioni

## Origine (1 dicembre 2026)

Il committente chiede un report HTML in output che renda bene i tre report generati da go-report-error-patterns
(pattern dominante, copertura dei pattern, combinazioni in pareggio). Chiede di passare prima da una specifica.

## Scelta del committente (1 dicembre 2026)

D3 la funzione di escape dell'HTML è pubblica in go-common e `GOHTMLListExporter` la riusa al posto del metodo
privato.

## Versioni

| Versione | File                                             | SHA256                                                             |
| -------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| v01      | `SPEC-012-ErrorPatternsHtmlReport-CLAUDE-v01.md` | `6b68711fa8cacc55029c5a9d610fb162717569618613d1fdfab6d6c87e94b4b9` |
| v02      | `SPEC-012-ErrorPatternsHtmlReport-CLAUDE-v02.md` | `fb4215b85756928192588732802504ba15b0b91f509c53774cdf2ba88a014e3c` |
| v03      | `SPEC-012-ErrorPatternsHtmlReport-CLAUDE-v03.md` | `913c5e858ff7125f54ffeaef50259b0e37c52a9f26e47ff539aab75c6d032889` |

## v01 (1 dicembre 2026)

Prima bozza. Pagina unica `report.html` accanto ai JSON, una sezione per coppia allarme–profilo con i tre report,
indice, segnaposto evidenziati, tema chiaro e scuro, nessun JavaScript. Decisioni aperte: D1, D2, D4–D8.

## Scelte del committente (1 dicembre 2026)

D1 pagina sempre generata, con nome modificabile e generazione disattivabile; D2 `report.html`; D3 confermata; D4
lasciata all'autore tra `GOFileListExporter`, scrittura diretta o un exporter HTML in go-common che possa nascondere
librerie per l'HTML; D5 tutto in italiano; D6 nessun JavaScript per ora, con la porta aperta a grafici interattivi;
D7 sì; D8 sì.

## v02 (1 dicembre 2026)

Riporta D1–D8. Due parametri nuovi, `report.html.enabled` e `report.html.file`. Per D4 propone `GOHTMLFileExporter`
in go-common, gemello di `GOJSONFileExporter` con scrittura atomica condivisa. Per D6 la pagina porta i valori negli
attributi `data-*` e id stabili, così un futuro script di grafici legge i dati dalla pagina. Nessuna decisione
aperta.

## Valutazione delle librerie (1 dicembre 2026)

Su richiesta del committente: motori di template, JSX lato server, template literal di terze parti, validatori e
parser per i test, librerie di grafici. Nessuna porta un vantaggio che valga una dipendenza in go-common per una
pagina statica; l'unico vantaggio concreto, l'escape automatico, si ottiene con un template literal interno.

## v03 (1 dicembre 2026)

Aggiunge a go-common `html`, `rawHtml` e `GOHTMLFragment` accanto a `escapeHtml`, e riporta la valutazione nella §5.
Corregge il formato delle percentuali (due decimali con il punto, come nel log).

## Approvazione (1 dicembre 2026)

Il committente approva la v03 e chiede di procedere con lo sviluppo.

## Sviluppo (1 dicembre 2026)

- go-common: `escapeHtml`, `html`, `rawHtml`, `GOHTMLFragment` e `GOHTMLValue` in `utils`; `GOHTMLFileExporter` in
  `exporters`; la scrittura atomica di `GOJSONFileExporter` passa in una funzione interna condivisa; changeset
  `minor`; report delle API aggiornati.
- Script: parametri `report.html.enabled` e `report.html.file`, `renderHtmlReport` in `src/libs/reports/htmlReport.ts`,
  `exportAllReports` riceve i `GeneratedReports` con il contesto dell'analisi e scrive la pagina; la descrizione della
  query è condivisa tra log e pagina; README aggiornato.
- La regola `reports/` di `.gitignore` escludeva anche `src/libs/reports/` dello script: il file nuovo era invisibile a
  git, a knip e a Prettier. Aggiunta un'eccezione per quella cartella.
- Prettier formatta il markup dei template literal `html`: nei test con confronti esatti i template stanno su una riga
  con `// prettier-ignore`.

## Verifica (1 dicembre 2026)

Type check, ESLint, test (go-common 326, script 63), build, Prettier, knip, dependency-cruiser, jscpd e gate dei
package pubblicati passano. Rendering provato sui JSON reali di un'esecuzione su un allarme Interop. Restano da fare
la verifica nel browser della §4.4 della v02 e il controllo `new-classes`.

## Ispezione Codex del codice (2 dicembre 2026)

Ispezione di Codex (lettura statica del diff in stage su `e366fa79`), verdetto REVISE con 14 finding. Il
committente approva le correzioni e le proposte dell'autore.

- Corretti: il nome di `report.html.file` deve essere un nome di file senza cartelle e diverso dai tre JSON e da
  `execution.log` (confronto senza maiuscole), controllato prima dell'analisi; go-cli passa `--flag=false` quando in
  modalità interattiva si risponde "No" a un booleano; la pagina mostra righe e campo del pattern di una query
  manuale; l'indice mostra il pattern dominante intero con i segnaposto evidenziati; l'intervallo storico ha i
  secondi; lo stato vuoto parla di transizioni da OK ad ALARM; `GOHTMLValue` comprende `undefined`;
  `renderHtmlReport` restituisce una stringa, come nella v02 §3.2.
- Solo JSDoc: il costruttore di `GOHTMLFragment` non va usato direttamente; `html` è sicuro nel contenuto e negli
  attributi tra virgolette doppie.
- Non corretti: cartella d'esecuzione condivisa da due avvii nello stesso secondo (comportamento esistente di
  `GOPaths`, fuori ambito), palette di stampa (estetica), nome del file temporaneo oltre 255 byte (caso limite).

## Seconda ispezione Codex (2 dicembre 2026)

Ispezione nuova sul codice corretto: le correzioni della prima sono confermate, verdetto REVISE con 6 finding nuovi.

- Corretti: la JSDoc di `html` limita la garanzia al contenuto e agli attributi tra virgolette con testo semplice
  e nomina `srcdoc`, gestori di eventi, `style` e URL; nell'indice il profilo sta dentro il link, così due link
  allo stesso allarme su profili diversi hanno nomi distinti.
- Non corretti: oscurare i letterali della query manuale (la query viene dal file di configurazione dell'operatore e
  la v02 chiede di mostrarla); `--report-html-file` senza valore e nomi con NUL (casi limite, il primo è del
  parser di go-script per ogni stringa); campo privato in `GOHTMLFragment` (già deciso: solo JSDoc).
- Budget di due ispezioni esaurito: le due ultime correzioni non sono state ispezionate da Codex.
