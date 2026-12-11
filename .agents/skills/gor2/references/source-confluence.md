# Sorgente Confluence

Vale per una run aperta da un URL Confluence (`source.kind: confluence`).

Se `open` trova la pagina in un YAML di go-runbooks (`metadata.confluence.page_id`), la run diventa YAML: segui
[source-yaml.md](source-yaml.md). Una pagina gestita così non si modifica mai su Confluence.

## Leggere la pagina

`open` salva la pagina e il suo inventario. Si legge con:

| Vista                   | Contenuto                                                    |
| ----------------------- | ------------------------------------------------------------ |
| `show headings`         | i titoli, con il livello                                     |
| `show tables`           | le tabelle: indice, id, sezione, intestazioni, righe         |
| `show table:<n>`        | una tabella come testo, una riga per riga di tabella         |
| `show section:<titolo>` | i nodi modificabili di una sezione, `[id] tag: testo`        |
| `show node:<id>`        | un nodo per intero                                           |
| `show claims`           | i YAML di go-runbooks che rivendicano la pagina (di norma 0) |

Gli id dei nodi (per esempio `p12`, `td40`) sono stabili per la versione letta. Se la pagina cambia, si ripete `open`.

## Il plan

Le modifiche si scrivono in `plan.json`, **dentro la cartella della run**, come operazioni sul testo:

```json
{
  "revision": "Corretti refusi nei casi noti; aggiunto il caso Safe Storage 410",
  "operations": [
    { "op": "replace", "node": "p12", "find": "erorre", "replace": "errore" },
    {
      "op": "set-cell",
      "table": "Casi noti",
      "row": 3,
      "column": "Risoluzione",
      "expect": "testo attuale",
      "text": "testo nuovo"
    },
    { "op": "append-row", "table": "Casi noti", "cells": ["Titolo", "Messaggio", "Risoluzione"] },
    {
      "op": "insert-after",
      "node": "p20",
      "expect": "testo attuale del nodo",
      "text": "Nuovo paragrafo\n- punto\n- punto"
    },
    { "op": "remove-node", "node": "p31", "expect": "testo attuale del nodo" }
  ]
}
```

| Operazione        | Che cosa fa                                                                                                                                                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `replace`         | sostituisce l'unica occorrenza di `find` nel nodo, anche nel testo di un blocco di codice (la query di una macro); il testo non deve attraversare un tag di formato. Se `find` compare più volte, allungalo                                                            |
| `set-cell`        | riscrive una cella. `table` è l'id della tabella o il titolo della sua sezione; `row` parte da 1, dalla prima riga dopo l'intestazione (in `show table:<n>` l'intestazione è la prima riga stampata); `column` è il nome o il numero da 1; `expect` è il testo attuale |
| `append-row`      | aggiunge una riga in fondo, una cella per colonna                                                                                                                                                                                                                      |
| `insert-after`    | aggiunge blocchi di testo dopo un paragrafo, un titolo, una lista, una tabella o una macro                                                                                                                                                                             |
| `remove-node`     | toglie un nodo: è una rimozione dichiarata. Solo per contenuti senza fonte                                                                                                                                                                                             |
| `link-to-section` | `{ "node", "link", "section", "text"? }`: il link del nodo con testo `link` punta alla sezione `section` della stessa pagina (per i link copiati da un'altra pagina); `text` cambia il testo del link                                                                  |

**Formato del testo.**

- Ogni riga è un paragrafo; le righe `- ` formano un elenco puntato, le righe `1. ` un elenco numerato.
- In linea valgono solo `` `codice` `` e `**grassetto**`.
- Il resto si converte in testo: non scrivere HTML.

**`revision`** è una riga sola, al massimo 300 caratteri, con le sole modifiche operative. Diventa la riga di changelog.

## patch → diff → publish

1. **`patch [--aws-profiles a,b]`** applica il plan alla pagina letta e cambia solo le parti toccate.
   - Aggiunge la riga di changelog con la data di oggi e la menzione dell'utente autenticato (`added`). Se c'è già una
     riga dello stesso giorno e dello stesso autore, la unisce (`merged`). Se la pagina non ha la sezione Revisioni,
     la crea in fondo (`section-added`).
   - Controlla la struttura: titoli, tabelle, colonne, numerazione e macro restano uguali.
   - Controlla il contenuto aggiunto. Rifiuta percorsi locali, profili, credenziali, configurazione della metrica,
     account id, i profili passati con `--aws-profiles` e i codici dei casi noti.
   - Un errore indica l'operazione (`operations[n] op: …`): correggi il plan e ripeti.
2. **`diff`** stampa per intero il documento della revisione:
   - testo prima e dopo;
   - riferimenti, link e macro rimossi;
   - nodi senza testo rimossi.

   Stampa anche l'hash da confermare. Mostra **tutto** il diff al committente e chiedi un sì esplicito. Il diff resta
   anche in `diff.txt` della run.

3. **`publish --confirm <hash>`**, solo dopo il sì, fa queste cose in ordine:
   1. ricontrolla l'hash, l'account, la versione e l'hash della pagina viva;
   2. verifica che nessun YAML rivendichi la pagina;
   3. fa **un** `PUT`;
   4. verifica la pagina pubblicata.

   Esiti:
   - `published`: fatto.
   - `recovered` o `already-published`: la pubblicazione era già avvenuta; nessuna seconda scrittura.
   - «The page changed after open»: qualcuno ha modificato la pagina. Ripeti `open`, rifai il plan e il diff, chiedi di
     nuovo il sì.
   - «Published, but the check failed»: **non** ripubblicare. Leggi `published.json` della run e riporta il problema.

Una run pubblica una sola revisione. Per un'altra modifica nello stesso giorno: `open` di nuovo e nuovo plan (la riga
di changelog si unisce a quella di oggi).
