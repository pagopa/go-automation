# GO Report Known Errors

> Versione: 1.0.0 | Autore: Team GO - Gestione Operativa

Confronta gli errori noti delle tre fonti che devono restare allineate una a una, con lo stesso codice:

- il catalogo di go-runbook (`@pagopa/go-runbook`, dal workspace);
- i runbook YAML di go-runbooks, da una cartella;
- gli errori noti di Watchtower, letti dalla sua API.

Scrive un resoconto in Markdown e in JSON. Lo script legge e basta: non scrive in nessuna fonte.

## Indice

- [Che cosa dice il resoconto](#che-cosa-dice-il-resoconto)
- [Prerequisiti](#prerequisiti)
- [Configurazione](#configurazione)
- [Utilizzo](#utilizzo)
- [Output](#output)

## Che cosa dice il resoconto

Per ogni prodotto (`SEND`, `INTEROP`…):

- **i totali**: quanti errori noti in go-runbook, nei YAML e in Watchtower, e quanti in tutte e tre;
- **che cosa manca**: i codici di go-runbook che mancano nel YAML del loro runbook, tra i runbook che hanno un YAML;
  quelli che mancano in Watchtower; i runbook di go-runbook senza YAML;
- **che cosa c'è in più**: i codici dei YAML che go-runbook non ha, cioè gli errori noti solo documentati; i YAML senza
  un runbook in go-runbook; i codici di Watchtower nella forma di go-runbook che go-runbook non ha, cioè i probabili
  codici riscritti, anche quando un YAML li ha ancora; quanti errori noti di Watchtower hanno un codice `V1-` e quanti
  contenitori «Da classificare» ci sono;
- **che cosa differisce**: per lo stesso codice, il titolo, la descrizione e la risoluzione diversi tra le fonti. In
  Watchtower il titolo è il nome dell'errore noto, la descrizione la sua causa e la risoluzione le istruzioni della
  risoluzione con lo stesso titolo;
- **i legami**: gli errori noti di Watchtower non legati agli allarmi o al runbook (con lo stesso nome della chiave) del
  loro runbook di go-runbook, e quelli legati ad allarmi che il runbook non ha; un errore noto archiviato non conta;
- **gli errori di forma**: i codici fuori forma, più lunghi di 100 caratteri o ripetuti, nei YAML e in Watchtower.

Un YAML si accoppia al runbook di go-runbook con la stessa chiave, oppure con uno dei suoi nomi di allarme. Il resoconto
legge gli errori noti scritti nel runbook, nel blocco o nelle sue variabili; quelli elencati con i riferimenti comuni
(`known_errors_refs`, `known_errors_groups`) non li legge, e lo segnala tra gli errori di forma.

## Prerequisiti

| Software | Versione Minima |
| -------- | --------------- |
| Node.js  | >= 24.0.0       |
| pnpm     | >= 10.0.0       |

- Una copia locale di go-runbooks.
- Una chiave personale di Watchtower, creata dal proprio profilo, con il permesso di leggere i prodotti, gli allarmi, i
  runbook e gli errori noti.

Non usa servizi AWS.

## Configurazione

| Parametro          | Alias | Tipo   | Obbligatorio | Descrizione                                                    |
| ------------------ | ----- | ------ | ------------ | -------------------------------------------------------------- |
| `--runbooks-dir`   | `rd`  | string | sì           | Cartella dei runbook YAML di go-runbooks, letta ricorsivamente |
| `--watchtower-url` | `wu`  | string | sì           | Indirizzo di Watchtower                                        |

La chiave di Watchtower si legge solo dalla variabile d'ambiente `GO_WATCHTOWER_API_KEY`, mai da un argomento, e non
entra nel resoconto. Gli errori dell'API si registrano con il percorso e lo stato, senza il corpo della risposta.

## Utilizzo

```bash
export GO_WATCHTOWER_API_KEY='…'
pnpm go:report:known:errors:dev --runbooks-dir ../go-runbooks/data/runbooks --watchtower-url https://watchtower.example.com
```

Un percorso relativo si legge dalla cartella da cui si lancia il comando `pnpm`. Con la CLI centrale (`pnpm go`), che
lancia lo script da un'altra cartella, si passa un percorso assoluto.

Con `pnpm go:report:known:errors:prod` lo script si compila e si lancia dal compilato; `pnpm go:report:known:errors:build`
lo compila soltanto.

## Output

Nella cartella delle uscite dell'esecuzione:

- `known-errors-report.md`, il resoconto da leggere;
- `known-errors-report.json`, lo stesso resoconto per altri strumenti (`schemaVersion: 1`).
