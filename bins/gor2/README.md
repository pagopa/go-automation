# gor2

Motore della skill `gor2` (`.agents/skills/gor2/`): crea o aggiorna un runbook automatico di `@pagopa/go-runbook`
partendo da una pagina Confluence o da un YAML di go-runbooks. Lo verifica su AWS e Watchtower in sola lettura e
prepara la correzione della sorgente.

Ogni comando stampa **una riga di JSON compatto**, al massimo 4 KB. Fa eccezione `diff`, che stampa per intero anche il
documento della revisione. I dati completi restano nella cartella della run.

```bash
pnpm install && pnpm build   # una volta: gor2 usa i package del workspace
pnpm -s gor2 preflight --online
pnpm -s gor2 open 'https://<confluence>/wiki/spaces/<spazio>/pages/<id>/<titolo>'
pnpm -s gor2 show drift
```

## Configurazione

Solo da variabili d'ambiente. `preflight` riporta i nomi di quelle che mancano, mai i valori.

| Variabile                                                                     | Serve a                                                                                           |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `CONFLUENCE_BASE_URL`, `CONFLUENCE_USER`, `CONFLUENCE_API_TOKEN`              | lettura delle pagine, `patch`, `publish`, autore del changelog                                    |
| `WATCHTOWER_BASE_URL` (o `WATCHTOWER_API_URL`)                                | `watchtower`, `rta`: HTTPS, oppure HTTP verso questo computer                                     |
| `WATCHTOWER_EMAIL`, `WATCHTOWER_PASSWORD`                                     | credenziali di Watchtower; se mancano, la chiave `WATCHTOWER_API_KEY` (o `GO_WATCHTOWER_API_KEY`) |
| `WATCHTOWER_TIMEOUT_MS`                                                       | timeout delle chiamate a Watchtower (facoltativo)                                                 |
| `GO_RUNBOOKS_DIR`                                                             | checkout di go-runbooks; di default `../go-runbooks`                                              |
| `GO_RUNBOOKS_REPO`                                                            | repository atteso del checkout; di default `pagopa/go-runbooks`                                   |
| `AWS_ACCOUNT_DIRECTORY`, `AWS_ACCOUNT_BINDING`, `AWS_ACCOUNT_PERMISSION_SETS` | rubrica degli account logici per `rta`, come negli script                                         |

I profili AWS si passano con `--aws-profiles a,b`. La regione è quella della piattaforma, salvo `--region`.

## La run

`open` crea `data/gor2/runs/<chiave>/<timestamp>/`, con permessi `0700`. `data/` è ignorata da git.

- Gli altri comandi lavorano sull'ultima run, oppure su quella indicata da `--run <chiave>/<timestamp>`.
- `show` legge solo dentro la run, sempre con un limite di caratteri.

| File                                                                             | Contenuto                                                                      |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `dossier.json`, `code.json`, `drift.json`                                        | sorgente normalizzata, runbook del catalogo, differenze fra i due              |
| `page.storage.html`, `inventory.json`, `claims.json`                             | Confluence: la pagina letta, i suoi nodi come testo, i YAML che la rivendicano |
| `plan.json`, `patch.json`, `proposed.storage.html`, `diff.txt`, `published.json` | Confluence: la revisione dal piano alla pubblicazione                          |
| `verify-aws.json`, `aws/…`                                                       | verifiche e letture AWS                                                        |
| `watchtower.json`, `rta/…`                                                       | eventi e analisi; report, registrazioni e replay di `rta`                      |
| `scaffold.json`, `scaffold-preview/`, `checks/…`                                 | runbook creato, anteprima, log dei controlli                                   |

## Comandi

| Comando                                                                       | Che cosa fa                                                                                                                                                            |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preflight [--online]`                                                        | variabili, checkout di go-runbooks; con `--online` prova le credenziali di Confluence e Watchtower                                                                     |
| `open <url\|percorso> [--local]`                                              | riconosce la sorgente, crea la run, scrive dossier, modello del codice e deriva                                                                                        |
| `show <vista> [--max N]`                                                      | `dossier`, `code`, `drift`, `claims`, `verify-aws`, `watchtower`, `file:<percorso>`; per Confluence `headings`, `tables`, `table:<n>`, `section:<titolo>`, `node:<id>` |
| `watchtower [--events N] [--census]`                                          | ultimi eventi e analisi di ogni allarme; censimento del prodotto con `--census`                                                                                        |
| `verify-aws --aws-profiles … [--aws-account-directory …]`                     | allarme, log group, Lambda e API; per un runbook SEND i log group del runbook, per ambiente, nel loro account                                                          |
| `aws-query --log-group g --query Q --start ISO --end ISO --aws-profiles p`    | query Logs Insights, con la completezza                                                                                                                                |
| `aws-read --service s --operation o [--args JSON] --aws-profiles p`           | una lettura in allowlist con la AWS CLI                                                                                                                                |
| `aws-object --bucket b --key k --aws-profiles p`                              | un oggetto S3 nella run                                                                                                                                                |
| `alb-errors --file aws/object-….gz [--min-status 500] [--max-rows 20]`        | richieste in errore di un log ALB                                                                                                                                      |
| `rta --aws-profiles … [--days 14] [--max-occurrences 5] [--env nome]`         | il runbook sulle occorrenze Watchtower, per coppia ambiente–allarme, con le letture registrate                                                                         |
| `replay [--event id]`                                                         | il runbook corrente sulle letture registrate da `rta`, senza AWS; uscita diversa da zero se un'occorrenza non riesce                                                   |
| `patch [--plan plan.json] [--aws-profiles …]`                                 | applica il plan della run e prepara la revisione con la riga di changelog; non invia nulla                                                                             |
| `diff`                                                                        | il documento completo della revisione e l'hash da confermare                                                                                                           |
| `publish --confirm <hash>`                                                    | l'unica scrittura su Confluence: una revisione, verificata dopo il `PUT`                                                                                               |
| `yaml-changelog --message "…"`                                                | aggiunge o unisce la voce di oggi nel changelog del YAML                                                                                                               |
| `yaml-check [--all]`                                                          | render e `validate` di go-runbooks sul catalogo locale, allineamento dei casi noti                                                                                     |
| `scaffold [--from <chiave> --key <nuova> <campi della famiglia>] [--dry-run]` | senza `--from` propone i donatori; con `--from` copia il runbook e lo registra nel manifest                                                                            |
| `check [--full]`                                                              | build, test del runbook (tutti con `--full`), eslint, prettier, catalogo; dopo `scaffold` anche i residui del donatore                                                 |

Il codice di un errore noto nuovo si calcola con `pnpm known-error:code` (`bins/known-error-code`).

## Garanzie

- **Confluence.** Le richieste partono solo da `CONFLUENCE_BASE_URL` e rifiutano i redirect. `publish` controlla tre
  cose: l'hash del `diff`, la pagina viva rispetto alla base letta, e che nessun YAML di go-runbooks rivendichi la
  pagina.
- **go-runbooks.** gor2 legge il ref del checkout dai file di `.git`, senza comandi git. Non fa mai commit, push o
  `sync`.
- **AWS e Watchtower.** Solo letture. Della configurazione di una Lambda si salvano solo i campi fissi.
- **Dati sensibili.** Nessun account id, page id, profilo o credenziale nel codice o nei test: nei test solo
  `000000000000` e `123456789012`.

## Test

```bash
pnpm gor2:test
```

I test usano client finti e dati sintetici; nessun test chiama Confluence, Watchtower o AWS.
