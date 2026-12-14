# SPEC-011 · `gor2`: la skill pubblica che crea e aggiorna un runbook da Confluence o da go-runbooks — v05

- Stato: **approvata** dal committente il 9 dicembre 2026, senza approvazione di Codex (tre giri, l'ultimo REVISE
  recepito in questa versione).
- Rispetto alla v04: recepisce i 14 rilievi del terzo giro di revisione di Codex e la scelta D14. Cambiano §3.4, §3.6,
  §3.8, §3.10, §4 e §6.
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

Tool TypeScript in `bins/`, lanciato con `pnpm gor2 <comando>`. Usa go-common (http, file), go-aws (Logs Insights,
S3, profili e credenziali), go-runbook (`RUNBOOK_CATALOG`, motore), go-watchtower-client e go-watchtower-runbook. Le letture AWS che go-aws
non espone restano sulla AWS CLI con allowlist, come nella v1 (§3.3).

Collegamento al repository:

- Gli script della root `gor2` e `gor2:test`; `tsc -p bins/gor2 --noEmit` entra in `build:ts` e i test in
  `test:bins`, così la CI li copre come oggi copre `create-runbook`.
- I package del workspace che gor2 importa sono dipendenze `workspace:*` della root; `pnpm build` li prepara, quindi
  `pnpm gor2` funziona da un checkout pulito dopo install e build.

Regole di output, uguali per tutti i comandi:

- Una riga di JSON compatto su stdout, **al massimo 4 KB serializzati**: conteggi, discrepanze più importanti e i
  selettori per leggere il resto. Il dettaglio completo sta nei file della run.
- La run vive in `data/gor2/runs/<chiave>/<timestamp>/` (`data/*` è già ignorato da git), creata con permessi `0700`;
  `status` la riprende. `show` legge solo dentro la cartella della run (percorso reale verificato), sempre con un
  limite di caratteri.
- Un errore riporta le righe utili (prime N righe d'errore di tsc, eslint, test), non il percorso di un log.
- Le evidenze reali restano nella run; nei test e negli esempi tracciati vanno solo estratti ripuliti.

### 3.3 I comandi

| Comando                             | Che cosa fa                                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `preflight`                         | variabili d'ambiente, identità del checkout di go-runbooks, dipendenze; solo booleani                                            |
| `open <url\|percorso>`              | riconosce la sorgente, crea la run, produce dossier, modello del codice e deriva (§3.4)                                          |
| `show <run> <selettore>`            | sezione, nodo o file della run, come testo, con limite                                                                           |
| `watchtower <run> [--events N]`     | eventi e analisi in sintesi; il censimento solo con `--census`                                                                   |
| `verify-aws <run> --aws-profiles …` | allarme, log group, Lambda, API; per ognuno `FOUND`, `ABSENT`, `DENIED` o `ERROR` (§3.8)                                         |
| `aws-query`, `aws-object`           | Logs Insights con completezza e oggetti S3, tramite go-aws                                                                       |
| `aws-read`                          | letture in allowlist con la AWS CLI: l'allowlist della v1 più le letture di Lambda e API Gateway (§3.8)                          |
| `alb-errors`                        | come nella v1, sui log ALB scaricati                                                                                             |
| `scaffold <run> --from <chiave>`    | copia di un runbook vicino della stessa famiglia, registrata nel manifest (§3.10)                                                |
| `check <run> [--full]`              | build, test mirati, eslint, prettier del runbook; con `--full` anche i package condivisi                                         |
| `rta <run> [--env …]`               | esegue il runbook sulle occorrenze Watchtower con la libreria di go-watchtower-runbook e registra le risposte delle query (§3.8) |
| `replay <run> [--event <id>]`       | riesegue il runbook modificato sulle risposte registrate da `rta` (§3.8)                                                         |
| `patch`, `diff`, `publish`          | Confluence (§3.5); `diff` è l'unico comando che stampa il proprio contenuto per intero                                           |
| `yaml-check`, `yaml-changelog`      | go-runbooks (§3.6)                                                                                                               |

### 3.4 Dossier, modello del codice, deriva

`open` sostituisce la lettura della pagina e del codice con tre oggetti, salvati per intero nella run e riassunti su
stdout:

- **Dossier** della sorgente, con la stessa forma per Confluence e YAML: allarme (nome, prodotto, famiglia,
  ambienti), risorse (log group, Lambda, API, servizi, downstream), casi noti (codice se presente, titolo, messaggio,
  risoluzione, `automated`), ultime voci del changelog. Da Confluence si ricava dall'inventario della pagina; dal YAML
  dal render JSON di go-runbooks (le sole `sections[].data` dei blocchi che servono, senza l'albero `variables`).
- **Modello del codice**: voce del catalogo (`resolveByAlarmName`, `resolveByKey`), cartella e file del **solo**
  runbook trovato (il difetto della v1 sparisce), codici e titoli dei known error, servizi noti.
- **Deriva**: casi solo nella sorgente, casi solo nel codice, campi divergenti (per esempio authorizer o log group
  diversi), con i conteggi.

Su stdout vanno i conteggi e le discrepanze più importanti; un runbook con 22 casi noti non entra in 4 KB, quindi
l'agente apre il dettaglio con `show` solo dove serve.

**Una pagina gestita da go-runbooks non si modifica su Confluence.** Con un URL Confluence, `open` cerca nel checkout
di go-runbooks un YAML con lo stesso `metadata.confluence.page_id` (la chiave che legge il sync): se c'è, la run passa
al flusso YAML (§3.6) e la pubblicazione diretta è bloccata, perché la prossima sincronizzazione della CI riscriverebbe
la pagina dal YAML. `publish` ripete la ricerca subito prima del `PUT` e si ferma anche quando più file rivendicano la
pagina. Il controllo usa il checkout locale: il report chiede di tenerlo aggiornato su `main`. Un checkout che manca,
non è quello atteso o non si legge per intero non vale come "nessun YAML": la pubblicazione diretta richiede una
scansione completa riuscita, a `diff` e di nuovo prima del `PUT`; con esattamente un file che rivendica la pagina la
run passa al YAML, con più file si ferma.

**Il catalogo si legge dal codice sorgente.** `open`, `scaffold` e la parità dei codici caricano il catalogo dai
sorgenti di `packages/go-runbook` (come fa oggi `known-error:code`), non da `dist/`, così vedono anche le modifiche non
ancora compilate.

### 3.5 Confluence

- **Origine verificata.** L'URL deve avere l'origine HTTPS configurata (`CONFLUENCE_BASE_URL`); gor2 ne estrae solo il
  page id e costruisce ogni richiesta autenticata dalla base configurata. Vale anche quando si riprende una run. Il
  client HTTP di go-common non permette di rifiutare i redirect, quindi le chiamate autenticate a Confluence di gor2
  usano un `fetch` con `redirect: 'error'`, come la v1. Al `verify` di go-runbooks gor2 passa `CONFLUENCE_BASE_URL`
  esplicitamente.
- L'inventario espone ogni nodo modificabile come **testo** con un id stabile; il `plan` usa operazioni sul testo:
  `{node, find, replace}`, `set-cell`, `append-row`, `insert-after`, `remove-node`. Il CLI le traduce in HTML con le
  garanzie della v1: splice delle sole porzioni toccate, struttura congelata (intestazioni, tabelle, colonne,
  numerazione, macro), base fissata su versione e hash.
- **La revisione si prepara per intero prima della conferma.** `patch` produce il corpo completo da inviare, voce di
  changelog compresa: data del giorno, autore = utente autenticato (`/rest/api/user/current`), descrizione sintetica;
  se c'è già una voce dello stesso giorno e dello stesso autore, le due si uniscono. Se la pagina non ha un changelog,
  si aggiunge la sezione standard in fondo, come nella v1.
- `diff` scrive nella run il documento completo delle modifiche: testo prima e dopo, e a parte riferimenti, link, macro
  e nodi rimossi (anche quelli senza testo, come un'immagine). Lo stampa per intero, senza il limite di 4 KB, insieme a
  un hash che lega pagina, versione di base, account autenticato e corpo preparato. L'agente mostra al committente il
  diff completo prima di chiedere la conferma.
- `publish --confirm <hash>` ricalcola quell'hash, ricontrolla versione e hash della pagina viva e la proprietà della
  pagina, salva nella run l'intenzione (pagina, base, versione attesa, hash del corpo) e fa **un** `PUT`; poi verifica
  la pagina pubblicata come la v1 (testo visibile, parametri delle macro, riferimenti, menzione dell'autore). Come
  nella v1, se la risposta si perde un `publish` ripetuto confronta la pagina viva con l'intenzione salvata e riconosce
  la pubblicazione avvenuta, senza scrivere di nuovo; la ricevuta resta nella run.
- Questa è l'unica scrittura su Confluence ammessa; la regola di sola lettura vale per tutto il resto.

### 3.6 go-runbooks

- **URL GitHub.** Si accettano solo `https://github.com/<owner>/<repo>/blob/<ref>/…` e
  `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/…` con owner e repository attesi (`pagopa/go-runbooks`,
  configurabili). Il percorso dopo `data/runbooks/` si risolve sul checkout locale (`GO_RUNBOOKS_DIR`, default
  `../go-runbooks`) e il percorso reale deve restare sotto `data/runbooks/` del checkout. Il checkout deve essere
  quello del repository atteso: gor2 legge l'URL di `origin` da `.git/config` come file.
- **Ref.** gor2 legge il ref locale dai metadati del checkout: `.git/HEAD`, oppure, per un worktree collegato, segue il
  puntatore `.git`, legge `HEAD` dalla directory del worktree e `origin` dalla configurazione della directory comune. Se
  l'URL indica un ref diverso, o non verificabile (per esempio uno SHA con un checkout su branch), gor2 si ferma e
  chiede di confermare il file locale con `--local`.
- L'agente modifica il YAML direttamente: è testo piccolo e leggibile.
- **Allineamento con il catalogo.** Dopo le modifiche al codice, il YAML si allinea al catalogo finale: ogni caso
  implementato ha il suo codice e `automated` coerente, ogni codice del catalogo compare nel YAML, il testo documentato
  resta com'è. Prima di modificare una dichiarazione, gor2 indica se appartiene al file in esame o a una collezione
  condivisa.
- **La modifica si prepara per intero prima del controllo.** `yaml-changelog` aggiunge o unisce la voce nel blocco
  `common/changelog`, preservando commenti e formattazione (Document API di `yaml`), e aggiunge il blocco se manca;
  l'autore è la chiave `mention()` che in `data/configs/defaults.yaml` corrisponde all'account Confluence autenticato.
  `yaml-check` valida e rende **la versione finale** del file.
- **Parità dei codici sul catalogo locale.** Il `validate` di go-runbooks legge oggi la go-runbook installata nel suo
  `node_modules`, che può essere indietro rispetto al codice appena scritto. Si aggiunge a go-runbooks un'opzione di
  `validate` per leggere il catalogo da un percorso indicato; `yaml-check` la usa con la go-runbook locale di
  go-automation, limitata al YAML in esame; quando cambiano casi condivisi da più runbook (per esempio i casi comuni
  dell'authorizer SEND) o la dipendenza fissata, la parità si controlla su tutti i YAML. La parità resta una sola, con le
  regole di go-runbooks.
- **Ordine di consegna.** La CI di go-runbooks valida con la go-runbook fissata nel suo `package.json`. Quando la
  modifica cambia la parità (un caso nuovo o un caso che diventa automatico), il YAML si unisce a `main` solo dopo il
  rilascio della go-runbook corrispondente e l'aggiornamento della dipendenza in go-runbooks; il report finale lo
  dice quando la parità è verificata solo in locale.
- **Rilascio di D9.** La modifica a `validate` tocca `src/` di go-runbooks, e su `main` un cambiamento in `src/` fa
  partire `sync --all` di tutte le pagine. Va concordata con chi mantiene go-runbooks, controllando prima che cosa
  sincronizzerebbe.
- **Strumenti di go-runbooks con ambiente minimo.** `render` e `validate` girano senza le credenziali di Confluence,
  Watchtower e AWS nell'ambiente; `render` scrive con `-o` nella run. `verify` riceve solo le credenziali di
  Confluence.
- `npm run verify -- --runbook <id>` di go-runbooks mostra, in sola lettura, la differenza verso Confluence. La
  sincronizzazione resta alla CI di go-runbooks.
- render, validate e verify di go-runbooks lanciano git in sola lettura al loro interno, per le date del runbook:
  sono ammessi (D10).

### 3.7 Il flusso

1. `open` e lettura della deriva.
2. Codice: `scaffold` per un runbook nuovo, altrimenti aggiornamento dei casi noti; test con righe di log reali.
3. `verify-aws`, `watchtower`, `rta` o `replay`; MISS su errori documentati da correggere.
4. `check` dopo l'**ultima** modifica al codice, comprese quelle nate dal punto 3.
5. Correzioni della sorgente: refusi, grammatica, nomi verificati al punto 3.
6. Confluence: `patch` → `diff` completo → sì del committente → `publish`. YAML: modifica → allineamento con il
   catalogo → `yaml-changelog` → `yaml-check` sulla versione finale.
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
- Mai eseguire git dall'agente (i tool di go-runbooks che lo leggono al loro interno sono ammessi, D10); mai citare
  documenti di evoluzione o specifiche nel codice.
- **Verifiche con esito esplicito.** `verify-aws` distingue risorsa assente, accesso negato e controllo non riuscito:
  un elenco vuoto di discrepanze vale solo se ogni controllo è `FOUND`; `ABSENT` solo dopo una ricerca riuscita, un
  rifiuto di permessi è `DENIED`. Le letture che go-aws non espone passano dalla allowlist della AWS CLI: quella della
  v1 (ELB, Batch, CloudFormation compresi) più `cloudwatch describe-alarms`, `logs describe-log-groups`,
  `lambda get-function-configuration`, `apigateway get-rest-apis` e `apigatewayv2 get-apis`, con corrispondenza esatta
  del nome. L'allarme si cerca fra i tipi metrico e composito; un log group si confronta sulla sua identità canonica
  (nome, anche quando la sorgente lo scrive come ARN) nell'account e nella regione risolti.
- **Niente segreti dalle Lambda.** Della configurazione di una Lambda si salvano e si mostrano solo campi fissi (nome,
  runtime, timeout, memoria, handler, log group); i valori delle variabili d'ambiente non entrano mai nella run né
  nell'output.
- **rta con la libreria, non con lo script.** `gor2 rta` usa direttamente `@go-automation/go-watchtower-runbook`, la
  stessa logica di go-rta-check, che resta com'è. Così:
  - Watchtower si configura solo dall'ambiente (URL HTTPS e credenziali insieme, validati prima del login); se mancano,
    gor2 si ferma senza chiedere nulla e senza passare segreti come argomenti. Login, refresh e chiamate di gor2
    rifiutano i redirect, con un'opzione esplicita del client di go-watchtower-client che go-rta-check non usa (D14);
  - gor2 compila go-runbook **prima** di caricare la libreria e il runtime, così l'esecuzione usa il codice appena
    modificato; profili AWS e rubrica degli account logici si passano come agli altri script, così i runbook su più
    account (per esempio core e confinfo) leggono da tutti;
  - di default una finestra recente e un numero massimo di occorrenze per bersaglio, entrambi sovrascrivibili e
    riportati nell'esito;
  - il confronto con le analisi usa il matcher lessicale locale: nessuna evidenza esce dalla run;
  - nessuna cache di resume, perché la sua impronta non vede le modifiche dentro i metodi degli Step; output e report
    solo nella run;
    - i bersagli sono le coppie ambiente–alias ricavate dalle definizioni del runbook (un ambiente può avere più allarmi,
      per esempio quello normale e quello a basso traffico); ogni coppia si unisce ad allarme e ambiente di Watchtower
      tramite le sue API, come fa go-rta-check; è ambigua solo una coppia che non individua un bersaglio unico;
  - l'esito è strutturato per bersaglio: bersaglio mancante o ambiguo, nessuna occorrenza, esecuzione fallita o
    parziale, controllo completato con conteggi e MISS. Un bersaglio è completo solo se anche le evidenze lo sono:
    letture fallite, evidenze incomplete o non conclusive e analisi collegate non recuperate si riportano a parte.
- **replay: registra e riproduci.** Mentre `rta` esegue il runbook dal vivo, gor2 registra nella run la risposta di ogni
  query con la sua identità completa: occorrenza, step, account logico, regione, log group, intervallo esatto, **testo
  della query** e opzioni che cambiano il risultato, più le righe e i metadati di copertura. La registrazione copre sia
  i lettori dell'occorrenza sia quelli degli account logici. `replay` riesegue il runbook sul codice corrente (sorgenti
  o build nuova), tramite un adattatore del motore sul modello di `executeWithLogs` con un adattatore degli account
  offline, e risponde con le registrazioni che coincidono esattamente; una query cambiata non trova la sua
  registrazione. Le risposte sature passano al motore con la loro copertura, così il motore fa le stesse letture
  successive; `NO-EVIDENCE` si decide alla fine, sulle query rimaste senza risposta, distinto da un MISS e da un
  risultato vuoto completo. Così si verifica una correzione anche dopo la scadenza dei log.

### 3.9 Pubblicabilità

- URL di Confluence, credenziali Confluence e Watchtower solo da variabili d'ambiente; nessun file di configurazione
  locale.
- Nessun account id, page id, profilo o nome di persona nel codice, nei test, negli esempi o nella skill; nei test
  solo `000000000000` e `123456789012`.
- Nessun riferimento a `artifacts/` o a dati locali.

### 3.10 Via `create-runbook`, scaffold per copia

`bins/create-runbook` si toglie: i template coprono solo SEND, il template `base` non registra nel manifest, non
generano `alarmDefinition.ts` né i test, e nei fatti i runbook nuovi nascono copiando un vicino.

- **`gor2 scaffold <run> --from <chiave>`** copia la cartella del runbook indicato, della stessa famiglia; se manca
  `--from`, gor2 propone il più simile per famiglia e servizi. Poi:
  - ricava dal runbook nuovo i campi propri della famiglia: chiave, nome dell'allarme e costanti per tutte; per
    INTEROP k8s anche `podApp`, prefisso delle variabili e profilo di query, con gli alias dell'allarme per ambiente
    generati da `defineInteropK8sAlarm`; per INTEROP API Gateway gli API id per ambiente, il filtro di servizio o pod e
    il profilo di query, con gli alias di `defineInteropApiGwAlarm`; per SEND servizio, log group e Lambda o API del
    runbook nuovo. I campi propri si validano prima di scrivere; una famiglia senza regole definite si rifiuta prima di
    copiare;
  - toglie dal donatore ciò che è solo suo: link alla pagina, risorse, casi noti non comuni della famiglia e i loro
    test;
  - registra nel manifest del prodotto con **tutti** gli alias dell'allarme, non solo la chiave.
- Controlli prima di scrivere, come oggi: caratteri e unicità della chiave **e di ogni alias** fra cartelle, chiavi e
  alias del catalogo; nessun account id, ARN con account o profilo nei file generati. File e registrazione si preparano e si validano in memoria, poi si scrivono; se la registrazione nel manifest fallisce,
  gor2 toglie i file creati da quella invocazione.
- Dopo lo scaffold, `check` prova che il runbook si risolve nel catalogo con ogni alias e che le query puntano alle
  risorse del runbook nuovo, non a quelle del donatore.
- **Il calcolo dei codici resta un comando a sé**: `knownErrorCode.ts` passa in un bin dedicato e
  `pnpm known-error:code <chiave> <nome> [--common] [--product … --kind …]` resta invariato (lo cita la guida di
  go-runbooks).
- Si tolgono `bins/create-runbook/` e `bins/runbook-templates/`, gli script `create:runbook` e `create:runbook:test`,
  il loro passo in `test:bins` e il `tsc -p bins/create-runbook` di `build:ts`; al loro posto entrano gor2 e il bin dei
  codici (§3.2). Si aggiornano i riferimenti in `packages/go-runbook/README.md`, `docs/guides/AWS_LOGICAL_ACCOUNTS.md`
  e `.github/ISSUE_TEMPLATE/new_runbook.md`.
- Lo `scaffold` della v1 locale, che lancia `create-runbook`, smette di funzionare: si ritira (D11). Il resto della v1
  resta com'è.

## 4. Test e verifica

- Test `node:test` di `bins/gor2` (`pnpm gor2:test`), dentro `test:bins`:
  - mappatura degli URL: origine Confluence, owner e repository GitHub, percorso reale sotto `data/runbooks/`, ref
    diverso;
  - dossier da una pagina e da un render fittizi, deriva, stdout entro 4 KB;
  - pagina gestita da go-runbooks: la pubblicazione diretta è bloccata;
  - operazioni del plan e garanzie strutturali; unione e inserimento delle voci di changelog;
  - `publish` contro un server HTTP finto: hash legato a corpo, versione e account, base cambiata, verifica,
    pubblicazione già avvenuta, nessun redirect seguito;
  - `yaml-changelog` che preserva i commenti e aggiunge il blocco mancante;
    - `scaffold` SEND, INTEROP k8s e INTEROP API Gateway: campi ricavati, alias per ambiente, registrazione, rifiuto di
      chiavi o alias duplicati e di account id;
  - pubblicazione diretta bloccata con un checkout mancante o illeggibile; worktree collegato;
  - `verify-aws`: allarme composito, log group scritto come ARN, configurazione Lambda senza valori d'ambiente;
  - `diff` con una modifica importante oltre i 4 KB: stampata per intero;
  - `publish` con risposta persa: riconosciuta dall'intenzione salvata, nessuna seconda scrittura;
  - allineamento YAML: caso diventato automatico, codice del catalogo mancante nel YAML;
    - `rta`: ambiente senza alias, più alias nello stesso ambiente, zero occorrenze, occorrenze tutte in errore, analisi
      collegata non recuperata, finestra e limite, redirect rifiutato;
  - `replay`: query registrata, query con testo cambiato, query mancante o ambigua (`NO-EVIDENCE`), risposta satura
    con letture successive, runbook su due account, modifica fatta fra registrazione e replay, risultato vuoto
    completo.
- I test di `knownErrorCode` spostati con il comando; `pnpm known-error:code` produce gli stessi codici di oggi.
- `pnpm lint` e prettier puliti; `build:ts` comprende i due bin.
- Prova reale in sola lettura: `pnpm gor2 open` su un runbook SEND da Confluence non gestito da go-runbooks e sul
  YAML `send/alarms/apigw/pn-delivery-B2B-ApiGwAlarm.yaml`, dove la deriva attesa è l'authorizer.
- Misura: stdout di `open` entro 4 KB (contro 52–68 KB della v1), `SKILL.md` sotto ~150 righe.
- La prima pubblicazione reale su Confluence avviene con la conferma del committente.

## 5. Fuori da questa specifica

- La v1 resta com'è in `artifacts/` (D5), salvo lo `scaffold` ritirato (D11).
- La sincronizzazione YAML → Confluence: è della CI di go-runbooks.
- Un `AGENTS.md` nella root: oggi è ignorato da git e `CLAUDE.md` lo cita senza che esista (D8).
- L'aggiornamento della go-runbook installata in go-runbooks: lo risolve il rilascio dei package; l'opzione di
  `validate` (D9) rende gor2 indipendente da quel ritardo.
- Aggiornamenti concorrenti del manifest: gor2 crea un runbook alla volta.
- Il controllo della proprietà di una pagina sul ramo remoto `main` di go-runbooks: si usa il checkout locale.
- I redirect e la scrittura dell'XHTML del `verify` di go-runbooks: sono del suo strumento, che resta com'è.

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
- **D9** Parità dei codici: un'opzione di `validate` in go-runbooks per leggere il catalogo da un percorso, usata da
  gor2 con la go-runbook locale (§3.6). **Decisa** il 9 dicembre 2026.
- **D10** I comandi di go-runbooks che lanciano git in sola lettura al loro interno sono ammessi; la regola vale per
  i comandi lanciati dall'agente. D6 resta com'è. **Decisa** il 9 dicembre 2026.
- **D11** Lo `scaffold` della v1 si ritira con `create-runbook`. **Decisa** il 9 dicembre 2026.
- **D12** `gor2 rta` usa direttamente la libreria di go-watchtower-runbook; go-rta-check resta com'è. **Decisa** il 9
  dicembre 2026.
- **D13** `replay` riproduce le risposte delle query registrate da `rta`. **Decisa** il 9 dicembre 2026.
- **D14** go-watchtower-client riceve un'opzione esplicita per rifiutare i redirect, usata da gor2; go-rta-check resta
  com'è. **Decisa** il 9 dicembre 2026.
