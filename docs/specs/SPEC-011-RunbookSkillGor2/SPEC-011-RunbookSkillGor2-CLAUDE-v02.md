# SPEC-011 · `gor2`: la skill pubblica che crea e aggiorna un runbook da Confluence o da go-runbooks — v02

- Stato: **bozza**, da approvare.
- Rispetto alla v01: D4–D8 decise il 9 dicembre 2026. `bins/create-runbook` si toglie; `gor2 scaffold` copia un
  runbook vicino (§3.10); il calcolo dei codici resta un comando a sé.
- Autore: Claude.
- Origine: il committente chiede (9 dicembre 2026) una versione 2 della skill locale `go-runbook`, pubblica in questo
  repository, compatibile con Claude Code, Codex e Copilot, richiamabile come `gor2`, che parta da un runbook su
  Confluence **oppure** da un runbook YAML di go-runbooks e consumi meno token.

## 1. Perché

### 1.1 Che cosa fa oggi la v1

La v1 vive in `artifacts/runbook-automation/`, ignorata da git, ed è installata a mano in `~/.claude/skills` (copia) e
`~/.agents/skills` (link). Il flusso, dato un URL Confluence:

1. `collect` legge la pagina (storage e view), interroga Watchtower (eventi, analisi, censimento del prodotto), cerca
   il runbook nel catalogo di `packages/go-runbook` e, con `--aws`, legge allarme e query salvate dagli account.
2. L'agente scrive o aggiorna i casi noti nel codice (`scaffold` per un runbook nuovo) e lancia `check`.
3. L'agente verifica log group e risorse con `aws-read`, `aws-query`, `aws-object`, `alb-errors`.
4. L'agente scrive a mano un `plan.json` di correzioni (refusi, grammatica, nomi), `patch` lo applica con garanzie
   strutturali, `validate` lo ricontrolla, `publish` fa un solo `PUT` e verifica la pagina pubblicata.
5. La riga del changelog (`Revisioni`) è aggiunta dal CLI.
6. L'agente lancia `go:rta:check` per ambiente e corregge i MISS, scrivendo a mano uno script di replay quando i log
   sono scaduti.

### 1.2 Dove spende token

| Voce                          | Misura                                                                  |
| ----------------------------- | ----------------------------------------------------------------------- |
| Istruzioni lette a ogni avvio | ~24 KB (SKILL 7,4 + AI_WORKFLOW 6,5 + README 10,6), con regole ripetute |
| `summary.json`                | 52–68 KB: un difetto fa elencare a `code.files` tutto l'inventario      |
| `inspect` senza selettore     | inventario intero, senza limite: fino a 138 KB                          |
| `watchtower.json`             | 100–200 KB, di cui il censimento del prodotto fino a 77 KB              |
| `plan.json`                   | si scrive copiando HTML esatto, testi normalizzati e hash per nodo      |
| Output dei comandi            | JSON indentato, HTML con virgolette escapate                            |
| `go:rta:check`                | una build di go-runbook per ambiente, log di ~19 KB a tabelle           |
| Replay                        | riscritto a mano ogni volta (6 copie di 2,6–3,3 KB)                     |
| Errori di `check`             | solo il percorso del log; l'agente legge log da 76–130 KB               |

### 1.3 Perché non si può pubblicare così

- Dati personali nel codice: un account id Confluence e un nome di persona, verificati anche a runtime.
- Un account id AWS reale in un test, un page id reale e l'URL del sito Confluence nella documentazione.
- La password di Watchtower letta da un file di configurazione locale.
- Esegue comandi git (`AI_WORKFLOW` lo chiede, `check` lo fa) e cita un documento di evoluzione in un commento.
- Pubblica su Confluence, mentre la regola del team vuole Confluence in sola lettura, senza un'eccezione scritta.
- Gli esempi insegnano ciò che le regole vietano (passi di verifica inventati nel `plan.json`).

### 1.4 La transizione a go-runbooks

Oggi i runbook si scrivono su Confluence e si portano in YAML in go-runbooks; a breve il YAML sarà la sorgente e la CI
di go-runbooks lo sincronizzerà su Confluence (`sync` esiste già, da YAML a Confluence). go-runbooks rende il YAML in
JSON (`npm run render -- <file> -f json`): casi noti, URL noti, servizi e nome dell'allarme arrivano già risolti, molto
più economici da leggere di una pagina Confluence. La v1 non conosce questa sorgente.

## 2. Che cosa vede chi usa

- In Claude Code `/gor2 <url>`; in Codex e Copilot la skill `gor2` (invocazione esplicita o descrizione che scatta su
  un URL di runbook).
- `<url>` è una pagina Confluence, un file YAML di go-runbooks (percorso locale) o un URL GitHub `blob`/`raw` di
  go-runbooks.
- Il risultato è lo stesso per le due sorgenti: runbook automatico creato o aggiornato con i test, sorgente corretta
  (refusi, grammatica, nomi verificati) con la voce di changelog, changeset di go-runbook, report finale.
- Su Confluence la pubblicazione avviene solo dopo un sì esplicito sul diff mostrato; sul YAML gor2 modifica i file
  del checkout locale e non fa mai commit, push o `sync`.

## 3. La proposta

### 3.1 Una skill per tre agent

```
.agents/skills/gor2/                 # canonica: Codex e Copilot la leggono qui
├── SKILL.md                         # flusso e regole essenziali, al massimo ~150 righe
├── agents/openai.yaml               # metadati per Codex
└── references/                      # letti solo quando servono
    ├── source-confluence.md         # plan, diff, publish, changelog della pagina
    ├── source-yaml.md               # go-runbooks: render, validate, changelog YAML
    ├── known-cases-code.md          # catalogo, knownError, test, evidenze
    ├── verification.md              # AWS, Watchtower, rta, replay
    └── rules.md                     # regole complete
.claude/skills/gor2 -> ../../.agents/skills/gor2   # Claude Code
```

- Frontmatter: `name: gor2`, `description` che nomina gli URL di Confluence e go-runbooks, `metadata.version: 2.0.0`.
- La versione maggiore è nel nome: una v3 incompatibile è una cartella `gor3`; le correzioni alzano
  `metadata.version`.

### 3.2 Il motore: `bins/gor2`

Tool TypeScript in `bins/`, lanciato con `pnpm gor2 <comando>`. Usa go-common (http, file, exporter),
go-aws (CloudWatch, Logs, S3, al posto della AWS CLI), go-runbook (`RUNBOOK_CATALOG`, helper di esecuzione) e
go-watchtower-client.

Regole di output, uguali per tutti i comandi:

- Una riga di JSON compatto su stdout, di pochi KB.
- I dati completi in `data/gor2/runs/<chiave>/<timestamp>/` (`data/*` è già ignorato da git); `status` riprende una
  run.
- Il dettaglio si legge con `show` e selettori, sempre con un limite di caratteri.
- Un errore riporta le righe utili (prime N righe d'errore di tsc, eslint, test), non il percorso di un log.

### 3.3 I comandi

| Comando                               | Che cosa fa                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `preflight`                           | variabili d'ambiente, checkout di go-runbooks, dipendenze; solo booleani                        |
| `open <url\|percorso>`                | riconosce la sorgente, crea la run, produce dossier, modello del codice e deriva (§3.4)         |
| `show <run> <selettore>`              | sezione, nodo o file della run, come testo, con limite                                          |
| `watchtower <run> [--events N]`       | eventi e analisi in sintesi; il censimento solo con `--census`                                  |
| `verify-aws <run> --aws-profiles …`   | allarme, log group, Lambda, API: esistono? stampa solo le discrepanze                           |
| `aws-query`, `aws-read`, `aws-object` | come nella v1 (Logs Insights con completezza, letture in allowlist, oggetti S3)                 |
| `alb-errors`                          | come nella v1, sui log ALB scaricati                                                            |
| `scaffold <run> --from <chiave>`      | copia di un runbook vicino della stessa famiglia, registrata nel manifest (§3.10)               |
| `check <run> [--full]`                | build, test mirati, eslint, prettier del runbook; con `--full` anche i package condivisi        |
| `rta <run> [--env …]`                 | `go:rta:check` non interattivo, una build sola; conteggi e elenco dei MISS                      |
| `replay <run> --event <id>`           | righe di log di un evento Watchtower dentro `executeAlarmWithLogs`; casi riconosciuti e mancati |
| `patch`, `diff`, `publish`            | Confluence (§3.5)                                                                               |
| `yaml-check`, `yaml-changelog`        | go-runbooks (§3.6)                                                                              |

### 3.4 Dossier, modello del codice, deriva

`open` sostituisce la lettura della pagina e del codice con tre oggetti piccoli:

- **Dossier** della sorgente, con la stessa forma per Confluence e YAML: allarme (nome, prodotto, famiglia,
  ambienti), risorse (log group, Lambda, API, servizi, downstream), casi noti (codice se presente, titolo, messaggio,
  risoluzione, `automated`), ultime voci del changelog. Da Confluence si ricava dall'inventario della pagina; dal YAML
  dal render JSON di go-runbooks (le sole `sections[].data` dei blocchi che servono, senza l'albero `variables`).
- **Modello del codice**: voce del catalogo (`resolveByAlarmName`, `resolveByKey`), cartella e file del **solo**
  runbook trovato (il difetto della v1 sparisce), codici e titoli dei known error, servizi noti.
- **Deriva**: casi solo nella sorgente, casi solo nel codice, campi divergenti (per esempio authorizer o log group
  diversi), con i conteggi.

L'agente ragiona sulla deriva e apre il dettaglio con `show` solo dove serve.

### 3.5 Confluence

- L'inventario espone ogni nodo modificabile come **testo** con un id stabile; il `plan` usa operazioni sul testo:
  `{node, find, replace}`, `set-cell`, `append-row`, `insert-after`, `remove-node`. Il CLI le traduce in HTML con le
  garanzie della v1: splice delle sole porzioni toccate, struttura congelata (intestazioni, tabelle, colonne,
  numerazione, macro), base fissata su versione e hash.
- `diff` mostra il testo prima e dopo e il suo hash.
- `publish --confirm <hash-del-diff>` pubblica **una** revisione: l'hash garantisce che si pubblica proprio il diff
  approvato. Verifica la pagina dopo la pubblicazione e riconosce una pubblicazione già avvenuta.
- La voce di changelog si aggiunge da sola: data del giorno, autore = utente autenticato
  (`/rest/api/user/current`), descrizione sintetica. Se c'è già una voce dello stesso giorno e dello stesso autore, le
  due si uniscono in una.
- Questa è l'unica scrittura su Confluence ammessa; la regola di sola lettura vale per tutto il resto.

### 3.6 go-runbooks

- Un URL GitHub (`blob/<ref>/…` o `raw.githubusercontent.com/…/<ref>/…`) si taglia al segmento `data/runbooks/` e si
  mappa sul checkout locale, indicato da `GO_RUNBOOKS_DIR` (default `../go-runbooks`). Se `<ref>` è diverso dal ref del
  checkout, gor2 lo segnala leggendo `.git/HEAD` come file.
- L'agente modifica il YAML direttamente: è testo piccolo e leggibile.
- `yaml-changelog` aggiunge o unisce la voce nel blocco `common/changelog`, preservando commenti e formattazione
  (Document API di `yaml`); l'autore è la chiave `mention()` che in `data/configs/defaults.yaml` corrisponde all'account
  Confluence autenticato.
- `yaml-check` esegue `npm run validate` di go-runbooks e una parità dei codici sul catalogo **locale**: il validate
  di go-runbooks legge la go-runbook installata nel suo `node_modules`, che può essere indietro rispetto al codice
  appena scritto.
- `npm run verify -- --runbook <id>` di go-runbooks mostra, in sola lettura, la differenza verso Confluence. La
  sincronizzazione resta alla CI di go-runbooks.

### 3.7 Il flusso

1. `open` e lettura della deriva.
2. Codice: `scaffold` per un runbook nuovo, altrimenti aggiornamento dei casi noti; test con righe di log reali.
3. `check`.
4. `verify-aws`, `watchtower`, `rta` o `replay`; MISS su errori documentati da correggere.
5. Correzioni della sorgente: refusi, grammatica, nomi verificati al punto 4.
6. Confluence: `patch` → `diff` → sì del committente → `publish`. YAML: modifica → `yaml-check` → `yaml-changelog`.
7. Changeset di `@pagopa/go-runbook`: `minor` per un runbook nuovo, `patch` per una correzione.
8. Report: modifiche, link e versione della pagina o file YAML, controlli, esito rta, punti aperti.

### 3.8 Le regole incorporate (`rules.md`)

- Risoluzioni solo da una fonte verificabile (runbook precedente, fonte operativa); altrimenti il testo originale o
  "Risoluzione non documentata". Mai passi, verifiche o escalation inventati.
- Un caso nuovo richiede un log o un report reale con lo stesso servizio e la stessa firma; il codice non è una prova.
- Nella pagina mai id di caso, riferimenti al codice o note di sincronizzazione.
- Struttura della pagina congelata, salvo rimozioni dichiarate.
- AWS e Watchtower in sola lettura.
- Una sola revisione Confluence per runbook e per sessione.
- Le regex di evidenza girano sulla riga serializzata in JSON: il tab diventa `\t`, `\s` non attraversa i campi dei
  log Lambda; ancorarsi al testo del messaggio e provare con la riga reale.
- Account logici, mai account id, ARN con account o profili nel codice.
- Niente funzioni factory per gli Step, niente wrapper che inoltrano soltanto.
- Mai eseguire git; mai citare documenti di evoluzione o specifiche nel codice.

### 3.9 Pubblicabilità

- URL di Confluence, credenziali Confluence e Watchtower solo da variabili d'ambiente; nessun file di configurazione
  locale.
- Nessun account id, page id, profilo o nome di persona nel codice, nei test, negli esempi o nella skill; nei test
  solo `000000000000` e `123456789012`.
- Nessun riferimento a `artifacts/` o a dati locali.

### 3.10 Via `create-runbook`, scaffold per copia

`bins/create-runbook` si toglie: i template coprono solo SEND, il template `base` non registra nel manifest, non
generano `alarmDefinition.ts` né i test, e nei fatti i runbook nuovi nascono copiando un vicino.

- **`gor2 scaffold <run> --from <chiave>`**: copia la cartella del runbook indicato (della stessa famiglia; se manca
  `--from`, gor2 propone il più simile per famiglia e servizi), rinomina chiave, allarme e costanti, svuota i casi noti
  lasciando quelli comuni della famiglia, toglie i test dei casi rimossi e registra il runbook nel manifest del
  prodotto. Vale per tutte le famiglie, INTEROP k8s compreso.
- Gli stessi controlli di oggi: caratteri e unicità della chiave fra cartelle, chiavi e alias del catalogo; nessun
  account id, ARN con account o profilo nei file generati. La registrazione idempotente nel manifest
  (`registerInCatalog.ts`) passa in gor2.
- **Il calcolo dei codici resta un comando a sé**: `knownErrorCode.ts` passa in un bin dedicato e
  `pnpm known-error:code <chiave> <nome> [--common] [--product … --kind …]` resta invariato (lo cita la guida di
  go-runbooks).
- Si tolgono `bins/create-runbook/` e `bins/runbook-templates/`, gli script `create:runbook` e `create:runbook:test`,
  il loro passo in `test:bins` e il `tsc -p bins/create-runbook` di `build:ts`. Si aggiornano i riferimenti in
  `packages/go-runbook/README.md` e `docs/guides/AWS_LOGICAL_ACCOUNTS.md`.

## 4. Test e verifica

- Test `node:test` di `bins/gor2` (`pnpm gor2:test`): mappatura degli URL, dossier da una pagina e da un render
  fittizi, deriva, operazioni del plan e garanzie strutturali, unione delle voci di changelog, `publish` contro un
  server HTTP finto (conferma, verifica, pubblicazione già avvenuta), `yaml-changelog` che preserva i commenti,
  `scaffold` (rinomina, casi svuotati, registrazione idempotente, rifiuto di chiavi duplicate e di account id).
- I test di `knownErrorCode` spostati con il comando; `pnpm known-error:code` produce gli stessi codici di oggi.
- `pnpm lint` e prettier puliti.
- Prova reale in sola lettura: `pnpm gor2 open` su un runbook SEND da Confluence e sul YAML
  `send/alarms/apigw/pn-delivery-B2B-ApiGwAlarm.yaml`, dove la deriva attesa è l'authorizer.
- Misura: output di `open` sotto i 4 KB (contro 52–68 KB della v1), `SKILL.md` sotto ~150 righe.
- La prima pubblicazione reale su Confluence avviene con la conferma del committente.

## 5. Fuori da questa specifica

- La v1 resta com'è in `artifacts/` (D5).
- La sincronizzazione YAML → Confluence: è della CI di go-runbooks.
- Un `AGENTS.md` nella root: oggi è ignorato da git e `CLAUDE.md` lo cita senza che esista (D8).
- L'aggiornamento della go-runbook installata in go-runbooks: lo risolve il rilascio dei package.

## 6. Le scelte del committente

- **D1** Confluence: pubblicazione di una revisione solo dopo un sì esplicito sul diff. **Decisa** il 9 dicembre 2026.
- **D2** Motore in `bins/gor2`, TypeScript, output JSON compatto. **Decisa** il 9 dicembre 2026.
- **D3** URL GitHub mappato sul checkout locale di go-runbooks, mai commit, push o `sync`. **Decisa** il 9 dicembre 2026.
- **D4** `bins/create-runbook` si toglie del tutto; `gor2 scaffold` copia un runbook vicino e registra nel manifest;
  `pnpm known-error:code` resta un comando a sé (§3.10). **Decisa** il 9 dicembre 2026.
- **D5** La v1 resta com'è in `artifacts/`; gor2 è indipendente. **Decisa** il 9 dicembre 2026.
- **D6** `check:new-class-tests` e `git diff --check` fuori da `gor2 check`; li coprono la CI e il committente.
  **Decisa** il 9 dicembre 2026.
- **D7** Credenziali Watchtower da variabili d'ambiente. **Decisa** il 9 dicembre 2026.
- **D8** `AGENTS.md` nella root fuori da questa specifica. **Decisa** il 9 dicembre 2026.
