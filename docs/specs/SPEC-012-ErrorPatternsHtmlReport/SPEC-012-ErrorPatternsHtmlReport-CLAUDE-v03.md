# SPEC-012 · Report HTML in go-report-error-patterns — v03

- **Stato** — approvata dal committente il 1 dicembre 2026.
- **Autore** — Claude.
- Origine: dopo la v02 il committente chiede di valutare le librerie per comporre l'HTML, se migliorano la funzione o
  la complicano soltanto, e approva la proposta che ne esce.
- Questa versione modifica la v02 solo nelle parti indicate qui sotto; tutto il resto vale come scritto nella
  [v02](./SPEC-012-ErrorPatternsHtmlReport-CLAUDE-v02.md).
  - §3.1 sostituita: oltre a `escapeHtml`, go-common offre un template literal con escape automatico.
  - §3.2: il rendering usa il template literal; le percentuali hanno due decimali con il punto, come nel log.
  - §4.1: test del template literal.
  - §5: la valutazione delle librerie.

## 3. La proposta

### 3.1 go-common: escape e template literal per l'HTML

`@pagopa/go-common/utils` aggiunge, in un file `GOHTMLTemplate.ts`:

- `escapeHtml(text: string): string`, che sostituisce `& < > " '` con le entità corrispondenti. È il codice già
  presente come metodo privato in `GOHTMLListExporter`, che passa a usare la funzione pubblica senza cambi di
  comportamento.
- `html` come template literal: `` html`<td>${pattern}</td>` `` restituisce un `GOHTMLFragment` e applica
  `escapeHtml` a ogni valore interpolato. Sono ammessi:
  - stringhe e numeri, con l'escape;
  - `GOHTMLFragment`, inseriti così come sono, perché già composti da `html` o marcati come fidati;
  - array dei valori precedenti, concatenati senza separatore (per le righe prodotte con `map`);
  - `false` e `undefined`, che non producono nulla (per le parti condizionali).
- `rawHtml(text: string): GOHTMLFragment`, che marca come fidato un testo già HTML, per esempio il blocco CSS
  costante della pagina. È l'unico modo di inserire HTML senza escape, e il nome lo dichiara.

`GOHTMLFragment` è una classe con il testo HTML in una proprietà in sola lettura e `toString()`; `GOHTMLValue` è il
tipo dei valori ammessi. Ciascuno sta nel proprio file.

Con `escapeHtml` da sola, dimenticare una chiamata su un valore preso dai log basta a rompere la pagina; con `html`
l'escape è la regola e l'eccezione si scrive esplicitamente con `rawHtml`.

### 3.2 Rendering della pagina

Come nella v02, con due precisazioni:

- `htmlReport.ts` compone la pagina solo con `html` e `rawHtml`: nessuna concatenazione di stringhe con testo che
  arriva dai report.
- Le percentuali hanno due decimali con il punto, come nel log (`toFixed(2)`); la v02 diceva per errore «formato
  italiano».

## 4. Test e verifica

### 4.1 go-common

In aggiunta a quanto previsto dalla v02:

- `html`: escape di stringhe e numeri interpolati, frammenti inseriti senza nuovo escape, array concatenati, `false`
  e `undefined` ignorati, frammenti annidati su più livelli;
- `rawHtml`: il testo passa invariato.

## 5. Fuori da questa specifica

In aggiunta a quanto previsto dalla v02, valutazione delle librerie per comporre l'HTML (1 dicembre 2026). Nel
monorepo non ce n'è nessuna; `@pagopa/go-common` è pubblicato con sei dipendenze a runtime e ogni dipendenza nuova
arriva a chi lo installa.

- **Motori di template** (Handlebars, EJS, Eta, Nunjucks): portano l'escape automatico e separano il markup dal
  codice, ma i template sono file da copiare in `dist` e da leggere da disco, i dati passati al template non sono
  tipizzati e si aggiunge una sintassi. Scartati: la pagina è una sola e la scrive chi scrive il codice.
- **JSX lato server** (`preact-render-to-string`): escape automatico e componenti tipizzati, al prezzo di cambiare
  la configurazione di TypeScript e aggiungere due dipendenze per una pagina statica. Scartato.
- **Template literal di terze parti** (`html-template-tag` e simili): stesso risultato della §3.1 con una dipendenza
  per poche decine di righe. Scartati a favore della §3.1.
- **Validatori e parser HTML nei test** (`html-validate`, `node-html-parser`, `linkedom`): danno asserzioni sulla
  struttura, ma i test della §4.2 della v02 si scrivono sulle stringhe e gli errori di markup si vedono aprendo la
  pagina. Scartati per ora.
- **Librerie di grafici** (Chart.js, ECharts): restano fuori con D6; quando serviranno, la scelta della libreria e del
  modo di incorporarla nella pagina sarà una decisione a parte.
