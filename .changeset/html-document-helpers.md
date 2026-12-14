---
'@pagopa/go-common': minor
---

Strumenti per scrivere documenti HTML.

- **`escapeHtml`, `html`, `rawHtml`** (`@pagopa/go-common/utils`). `escapeHtml` sostituisce `& < > " '` con le entità. `html` è un template literal che applica l'escape a ogni valore interpolato e restituisce un `GOHTMLFragment`: i frammenti si inseriscono così come sono, gli array si concatenano, `false` e `undefined` non producono nulla. `rawHtml` marca come fidato un testo già HTML. `GOHTMLListExporter` usa `escapeHtml` al posto del metodo privato, senza cambi di comportamento.
- **`GOHTMLFileExporter`** (`@pagopa/go-common/exporters`). Scrive un documento HTML intero, frammento o stringa, senza trasformarlo; come `GOJSONFileExporter` scrive in un file temporaneo nella stessa cartella e lo rinomina solo quando è completo.
