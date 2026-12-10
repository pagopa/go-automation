# Go Analyze Alarm

> Versione: 1.0.0 | Autore: Team GO - Gestione Operativa

Dato un allarme CloudWatch e il momento in cui e scattato, esegue automaticamente il runbook associato: interroga i log dei microservizi coinvolti, identifica la causa tramite pattern noti e determina la risoluzione operativa corretta. Salva la traccia di esecuzione in `data/` per revisione successiva.

## Indice

- [Come funziona](#come-funziona)
- [Runbook disponibili](#runbook-disponibili)
- [Prerequisiti](#prerequisiti)
- [Configurazione](#configurazione)
- [Utilizzo](#utilizzo)
- [Output](#output)
- [Troubleshooting](#troubleshooting)

## Come funziona

1. **Lookup runbook**: lo script cerca il runbook registrato per il nome dell'allarme fornito
2. **Modalità analisi**: con `analysis.mode=single` analizza una singola occorrenza; con `analysis.mode=range` recupera da CloudWatch History tutte le transizioni `OK → ALARM` dello stesso allarme nel range indicato; con `analysis.mode=stats` non analizza nulla e produce solo statistiche offline sul catalogo runbook locale
3. **Calcolo time window**: applica la finestra dichiarata dal runbook, con padding indipendente prima e dopo l'allarme. Il default resta `-5min/+5min`; per esempio, il runbook IPA usa `-10min/+5min`. In `single`, se viene fornito anche `--alarm-datetime-end`, il padding precedente è applicato alla prima occorrenza e quello successivo all'ultima
4. **Esecuzione step-by-step**: ogni step del runbook interroga CloudWatch Logs, DynamoDB, Athena o altri servizi in base alle esigenze del runbook; le variabili estratte passano agli step successivi
5. **Match casi noti**: al termine degli step, il RunbookEngine valuta tutti i casi noti sui dati raccolti e riporta **ogni** caso trovato, in ordine di tempo della prima evidenza (o il fallback, se nessuno corrisponde). Se una lettura fallisce dopo che un'altra è riuscita, l'analisi prosegue con l'evidenza raccolta e lo segnala come copertura incompleta
6. **Salvataggio output**: salva il risultato essenziale (`result-{runbookId}.json`, `--output-result`, attivo per default) e, solo se richiesto, la traccia completa (`trace-{alarmName}.json`, `--output-trace`, spento per default), entrambi senza i nomi dei profili AWS. In `range`, ogni occorrenza aggiunge il timestamp al nome file per evitare overwrite

## Runbook disponibili

| Allarme                            | Microservizi analizzati                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `pn-address-book-io-IO-ApiGwAlarm` | pn-user-attributes, pn-data-vault, pn-external-registries, pn-ioAuthorizerLambda |

### pn-address-book-io-IO-ApiGwAlarm

Analizza gli errori HTTP sull'API Gateway del microservizio `pn-user-attributes` (rubrica AppIO).

**Analisi** (albero degli errori, vedi [RUNBOOKENGINE.md §19.12](../../../docs/guides/RUNBOOKENGINE.md#1912-famiglia-send-api-gateway)):

1. Query API GW AccessLog — filtra `status >= 400` nella time window
2. Per **ogni** richiesta in errore: estrae trace id, stato e metadati; controlla la Lambda authorizer
   `pn-ioAuthorizerLambda` (un errore dell'authorizer ferma la richiesta)
3. Scende in `pn-user-attributes` con il trace id della richiesta: una query a lotti per tutte le richieste, un nodo
   per ogni riga d'errore
4. Da ogni errore di `pn-user-attributes` scende in `pn-data-vault` o `pn-external-registries` quando la riga chiama
   un loro URL noto

**Casi noti riconosciuti** (i principali; si valutano tutti, in ordine di dichiarazione, e il risultato riporta ogni caso trovato):

| ID                              | Descrizione                                       | Risoluzione                         |
| ------------------------------- | ------------------------------------------------- | ----------------------------------- |
| `io-authorizer-lambda-timeout`  | Lambda timeout > 5000ms                           | Nessuna azione se saltuario         |
| `gateway-timeout-504`           | Gateway Timeout 504                               | Transitorio, nessuna azione         |
| `pdv-404`                       | Record mancante su Personal Data Vault            | Caso noto, vedi PN-15981            |
| `appio-activation-not-found`    | AppIO 404 - Activation not found                  | Chiusura, caso noto                 |
| `appio-cosmos-429`              | AppIO Cosmos DB rate limit (429)                  | Transitorio lato AppIO              |
| `io-activation-save-failed-pdv` | Salvataggio io-activation-service fallito         | Vedi caso PDV 404, PN-16877         |
| `io-status-activated-readding`  | Re-inserimento in addressbook dopo attivazione IO | Nessuna azione                      |
| `dynamodb-transaction-conflict` | TransactionConflict su DynamoDB                   | Caso noto, vedi PN-17228            |
| `internal-error-sqs`            | InternalError / SQS sendMessageBatch              | Caso noto al gruppo Infra, PN-16131 |

## Prerequisiti

| Software | Versione Minima | Note            |
| -------- | --------------- | --------------- |
| Node.js  | >= 24.0.0       | LTS consigliata |
| pnpm     | >= 10.0.0       | Package manager |
| AWS CLI  | >= 2.0          | Per SSO         |

**Permessi AWS richiesti**: `logs:StartQuery`, `logs:GetQueryResults`, `cloudwatch:DescribeAlarms`. I runbook che usano Athena richiedono anche `athena:StartQueryExecution`, `athena:GetQueryExecution`, `athena:GetQueryResults` e accesso in scrittura al bucket S3 configurato dal runbook.

```bash
# Login SSO prima dell'esecuzione
aws sso login --profile sso_pn-core-prod
```

## Configurazione

Lo script non include un file di configurazione dedicato: la configurazione operativa avviene tramite parametri CLI.

### Parametri CLI

| Parametro                       | Alias   | Tipo     | Obbligatorio | Descrizione                                                                                          |
| ------------------------------- | ------- | -------- | ------------ | ---------------------------------------------------------------------------------------------------- |
| `--analysis-mode`               | `-am`   | string   | No           | Modalità: `single`, `range` oppure `stats`. Default: `single`                                        |
| `--alarm-name`                  | `-an`   | string   | Si\*         | Nome esatto dell'allarme CloudWatch                                                                  |
| `--alarm-datetime`              | `-ad`   | string   | Si\*         | Timestamp allarme, o prima occorrenza per allarmi multi-occorrenza (ISO 8601)                        |
| `--alarm-datetime-end`          | `-ade`  | string   | No           | Timestamp dell'ultima occorrenza per allarmi multi-occorrenza (ISO 8601). Estende la finestra finale |
| `--aws-profiles`                | `-aps`  | string[] | Si\*         | Profili AWS SSO (virgola-separati)                                                                   |
| `--aws-region`                  | `-ar`   | string   | No           | Regione AWS per client e runbook. Default: `eu-south-1`                                              |
| `--aws-account-directory`       | `-aad`  | string[] | No           | Rubrica degli account logici (`<prodotto>/<account>/<ambiente>=<id>`), per i runbook multi-account   |
| `--aws-account-binding`         | `-aab`  | string   | No           | `profiles` (profili abbinati via STS) oppure `oam`. Default: `profiles`                              |
| `--aws-account-environment`     | `-aae`  | string   | No           | Ambiente della rubrica da leggere (lo script non ha un account d'occorrenza)                         |
| `--aws-account-permission-sets` | `-aaps` | string[] | No           | Permission set SSO preferiti quando più profili raggiungono lo stesso account                        |
| `--stats-detail`                | `-sdt`  | bool     | No           | Solo `stats`: stampa la tabella di dettaglio per runbook. Default: `true`                            |
| `--stats-product`               | `-spr`  | string   | No           | Solo `stats`: limita il report a un prodotto (`SEND`, `INTEROP`)                                     |
| `--output-trace`                | `-otr`  | bool     | No           | Salva la traccia completa `trace-{alarmName}.json` (può pesare GB). Default: `false`                 |
| `--output-result`               | `-ors`  | bool     | No           | Salva il risultato essenziale `result-{runbookId}.json`. Default: `true`                             |
| `--stats-save`                  | `-ssv`  | bool     | No           | Solo `stats`: salva il report JSON in `data/`. Default: `false`                                      |

\* Obbligatori per `--analysis-mode single` e `range`; ignorati da `--analysis-mode stats`, che gira interamente offline.

I timestamp devono essere in formato **ISO 8601**: `YYYY-MM-DDTHH:MM:SSZ`

### Account AWS logici (runbook SEND)

Ogni runbook SEND dichiara in quale account sta ogni log group che legge (`send/core` o
`send/confinfo`) e il suo nome in prod e in UAT. Il codice dichiara solo **account
logici**; gli account id e l'ambiente stanno nella configurazione locale, mai nel codice.

- `aws.account.directory`: voci `<prodotto>/<account>/<ambiente>=<id>`;
- `aws.account.environment`: l'ambiente da leggere. Lo script non ha un'occorrenza,
  quindi per SEND va dato **sempre**, uguale all'ambiente del profilo degli allarmi
  (`prod` con i profili di produzione, `uat` con quelli di UAT): da lì il runbook sceglie
  il nome di ogni log group e l'account in cui leggerlo;
- il **nome** dei profili non conta: lo script chiede a STS a quale account appartiene
  ogni profilo di `--aws-profiles`, e tra più profili dello stesso account preferisce
  i permission set di `aws.account.permission.sets`.

Un esempio con id sintetici è in `configs/aws-accounts.example.env`: copialo fuori dal
repository con gli id reali. Se manca una voce, il runbook fallisce prima di leggere
qualsiasi log, indicando la chiave da impostare.

Quando `--alarm-datetime-end` è fornito, la time window di analisi diventa
`[alarm-datetime - beforeMinutes, alarm-datetime-end + afterMinutes]` usando
la configurazione del runbook. Utile per allarmi che persistono per diversi
minuti e producono errori distribuiti nell'intero intervallo.

Con `--analysis-mode range`, `--alarm-datetime` e `--alarm-datetime-end`
non indicano una singola finestra di analisi estesa: indicano il range
CloudWatch History in cui cercare tutte le occorrenze `OK → ALARM` dello
stesso `--alarm-name`. Ogni occorrenza trovata viene poi analizzata come
singolo evento con la finestra dichiarata dal relativo runbook.

## Utilizzo

### Analisi di un allarme (caso tipico)

```bash
pnpm go:analyze:alarm:dev -- \
  --alarm-name "pn-address-book-io-IO-ApiGwAlarm" \
  --alarm-datetime "2025-02-20T14:30:00Z" \
  --aws-profiles "sso_pn-core-prod"
```

### Con alias corti

```bash
pnpm go:analyze:alarm:dev -- \
  -an "pn-address-book-io-IO-ApiGwAlarm" \
  -ad "2025-02-20T14:30:00Z" \
  -aps "sso_pn-core-prod"
```

### Allarme multi-occorrenza (range esteso)

Se l'allarme è scattato più volte in un intervallo di alcuni minuti, passa anche `--alarm-datetime-end` per analizzare l'intero range:

```bash
pnpm go:analyze:alarm:dev -- \
  -an "pn-address-book-io-IO-ApiGwAlarm" \
  -ad "2025-02-20T14:30:00Z" \
  -ade "2025-02-20T14:45:00Z" \
  -aps "sso_pn-core-prod"
```

La time window risultante è `[14:25:00Z, 14:50:00Z]`.

### Range mode: recupero occorrenze da CloudWatch History

Usa `--analysis-mode range` quando vuoi passare un intervallo temporale e
far recuperare allo script tutte le occorrenze dello stesso allarme:

```bash
pnpm go:analyze:alarm:dev -- \
  --analysis-mode range \
  -an "k8s-interop-be-backend-for-frontend-errors-prod" \
  -ad "2026-07-09T09:00:00Z" \
  -ade "2026-07-09T10:00:00Z" \
  -aps "pdnd-interop-prod"
```

In questa modalità `--alarm-name` resta obbligatorio: lo script non fa
discovery di altri allarmi. Cerca solo le transizioni `OK → ALARM` del nome
allarme indicato.

### Stats mode: statistiche offline del catalogo runbook

Usa `--analysis-mode stats` per fotografare il catalogo runbook presente nel
repository. È una modalità **completamente offline**: legge solo il registry
locale, non contatta AWS né Watchtower e non richiede alcun profilo o
credenziale.

```bash
# Report completo
pnpm --filter=go-analyze-alarm exec tsx src/index.ts --analysis-mode stats

# Solo i totali aggregati, senza la tabella di dettaglio
pnpm --filter=go-analyze-alarm exec tsx src/index.ts -am stats --stats-detail false

# Un solo prodotto, con export JSON
pnpm --filter=go-analyze-alarm exec tsx src/index.ts -am stats -spr INTEROP --stats-save
```

Il report contiene:

| Sezione                        | Contenuto                                                          |
| ------------------------------ | ------------------------------------------------------------------ |
| **Runbook Catalog Statistics** | totali: runbook, nomi allarme coperti, casi noti, step, medie      |
| **By Product**                 | runbook, allarmi, casi e step per prodotto (`SEND`, `INTEROP`)     |
| **By Kind**                    | stessi conteggi per tipologia (`APIGW`, `LAMBDA`, `SERVICE`)       |
| **Product x Kind**             | matrice incrociata prodotto/tipologia con totali di riga e colonna |
| **By Category**                | conteggi per categoria funzionale (`DELIVERY`, `INTEGRATION`, …)   |
| **Top Tags**                   | i 10 tag più diffusi, più il numero di tag distinti                |
| **Runbook Detail**             | una riga per runbook (disattivabile con `--stats-detail false`)    |

Esempio di output (valori reali del catalogo):

```text
⏵ Runbook Catalog Statistics
    ℹ Source: local registry (offline) — no AWS, no Watchtower
    ┌────────────────────────────┬────────────────┐
    │ Metric                     │          Value │
    ├────────────────────────────┼────────────────┤
    │ Runbooks                   │             28 │
    │ Alarm names covered        │             42 │
    │ Known errors                │            145 │
    │ Known errors annotated      │   145 (100.0%) │
    │ Steps                      │            169 │
    │ Runbooks w/o known errors   │              0 │
    │ Multi-alarm runbooks       │              6 │
    │ Avg cases / runbook        │            5.2 │
    │ Avg steps / runbook        │            6.0 │
    └────────────────────────────┴────────────────┘

⏵ Product x Kind
    ┌────────────────────┬──────────┬──────────┬──────────┬────────┐
    │ Product            │    APIGW │   LAMBDA │  SERVICE │  Total │
    ├────────────────────┼──────────┼──────────┼──────────┼────────┤
    │ SEND               │        5 │        7 │       10 │     22 │
    │ INTEROP            │        2 │        0 │        4 │      6 │
    │ Total              │        7 │        7 │       14 │     28 │
    └────────────────────┴──────────┴──────────┴──────────┴────────┘
```

> Categorie e tag sono multi-valore: un runbook può appartenere a più bucket,
> quindi le relative percentuali non sommano a 100%. Lo script lo segnala a
> video quando succede.

Con `--stats-save` il report viene esportato come `runbook-stats.json` (o
`runbook-stats-{prodotto}.json` con `--stats-product`) nella directory di
output dello script.

### Analisi su più profili AWS

Utile se i microservizi della catena appartengono ad account diversi:

```bash
pnpm go:analyze:alarm:dev -- \
  -an "pn-address-book-io-IO-ApiGwAlarm" \
  -ad "2025-02-20T14:30:00Z" \
  -aps "sso_pn-core-prod,sso_pn-confinfo-prod"
```

> Lo script usa il **primo profilo** della lista per i servizi single-account, come Athena e Secrets Manager. Gli step CloudWatch Logs configurati con ricerca multi-profilo provano invece i profili indicati in ordine e usano il primo che riesce a interrogare il log group.

### Modalità production (build + node)

```bash
pnpm go:analyze:alarm:build
pnpm go:analyze:alarm:prod -- \
  -an "pn-address-book-io-IO-ApiGwAlarm" \
  -ad "2025-02-20T14:30:00Z" \
  -aps "sso_pn-core-prod"
```

## Output

### Console

Lo script stampa il risultato dell'analisi nelle sue sezioni:

```
◆ Go Analyze Alarm
│  Alarm:    pn-address-book-io-IO-ApiGwAlarm
│  Datetime: 2025-02-20T14:30:00Z
│  AWS Profiles: sso_pn-core-prod
│  Time range: 2025-02-20T14:25:00.000Z → 2025-02-20T14:35:00.000Z
│
◆ Executing Runbook
│  [OK] query-api-gw-logs         — 3 results
│  [OK] evaluate-api-gw-authorizer-failure — no authorizer failure
│  [OK] parse-api-gw-errors       — errors: 3, statusCode: 500, traceId: 1-abc123
│  ...
│
│  [CASO NOTO] Record mancante su PDV (Personal Data Vault)
│  Risoluzione: Scenario di errore già noto ed in via di risoluzione sul codice applicativo
│  Task JIRA: PN-15981
│
◆ Runbook Result
│  Status          completed
│  Steps executed  10
│  Duration        4823ms
│
│  Trovati gli errori noti (2):
│  ├─ 14:27 → 14:29 · 2 volte
│  │  ├─ ? non riconosciuto
│  │  │  └─ api-gateway · 500 PUT /address-book-io/v1/digital-address/courtesy
│  │  └─ ✓ Record mancante su PDV (Personal Data Vault)
│  │     └─ pn-user-attributes · [DOWNSTREAM] Service PersonalDataVault_Tokenizer returned errors=404 Not Found
│  └─ 14:31 ✓ Gateway Timeout 504 senza log applicativi su pn-user-attributes
│     └─ api-gateway · 504 GET /address-book-io/v1/digital-address
│  ⚠ WARNING: Evidenza incompleta: 1 fonti (non disponibili 1)
│
◆ Output
│  Directory  data/go-analyze-alarm/outputs/go-analyze-alarm_<timestamp>/
│  Trace      trace-pn-address-book-io-IO-ApiGwAlarm.json
│  Result     result-<runbook-id>.json
```

Sotto `Trovati gli errori noti (N):` c'è un ramo per ogni gruppo di catene d'errore, con l'ora UTC della prima evidenza,
dal più vecchio al più recente. Nei runbook API Gateway SEND ogni richiesta in errore è una catena, dalla richiesta
fino all'ultimo servizio in cui si è trovato un errore: ogni nodo è un figlio del ramo: un nodo riconosciuto
mostra il caso (`✓`), uno non riconosciuto `? non riconosciuto`, e sotto c'è il servizio con il testo del log (il campo
`message` per un log JSON), accorciato con `…` alla larghezza del terminale (120 colonne fuori da un terminale); il
testo completo resta nel file `result-*.json`. Le catene uguali sono un ramo solo, con l'intervallo orario e il numero
di volte; un gruppo di un solo nodo mostra il nodo sul ramo stesso. Nei runbook di finestra ogni
caso trovato è una catena di un nodo. Si esegue l'azione di ogni caso trovato, una volta per riga. Le righe finali
dicono cosa il runbook non ha potuto vedere:

- `Non esaminati: K <unità>`: il runbook ha osservato più errori di quanti ne abbia seguiti (per esempio le invocazioni
  Lambda diverse da quella rappresentativa);
- `Evidenza incompleta: K fonti (…)`: letture sature (righe pari al limite della query o pagine non lette), non
  disponibili (lettura fallita), saltate o a correlazione manuale.

Se nessun caso noto e riconosciuto, lo script stampa `No known error matched` e un **fallback** con tutti i valori raccolti:

```
[CASO NON RICONOSCIUTO] Impossibile identificare univocamente la causa dell'errore.
Errori API GW: 2
Status Code: 429
User Attributes: <messaggio di errore grezzo>
...
```

### File output

Ogni esecuzione produce, nella directory output dell'esecuzione, i file JSON richiesti con `--output-result` (default `true`) e `--output-trace` (default `false`):

| File                      | Contenuto                                                                                                                                                                                           | Uso                                  |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `trace-{alarmName}.json`  | Traccia completa: pipeline, step, variabili, case matching, action trace; per un albero d'errore anche `errorTree` (i nodi, con `occurrences` degli errori uniti, e le catene con tutti i percorsi) | Audit, debug e post-mortem           |
| `result-{runbookId}.json` | Esito essenziale versionato (schema `5.0.0`): rilevazioni per caso e richiesta, catene senza l'elenco dei percorsi, copertura, contesto                                                             | Dashboard, notifiche, lettura rapida |

I nomi dei profili AWS configurati vengono tolti da entrambi i file prima di salvarli.

Esempio:

```text
trace-pn-address-book-io-IO-ApiGwAlarm.json
result-pn-address-book-io-IO-ApiGwAlarm.json
```

In `analysis.mode=range`, i file includono anche il timestamp
dell'occorrenza (i caratteri riservati dei filesystem, come `:`, vengono
sostituiti da `-`):

```text
trace-k8s-interop-be-backend-for-frontend-errors-prod-2026-07-09T09-30-00.000Z.json
result-k8s-interop-be-backend-for-frontend-errors-2026-07-09T09-30-00.000Z.json
```

Il result distingue esplicitamente:

- `known-error-matched`: individuato almeno un caso noto; `detections` ha una voce per caso e richiesta (in un albero d'errore; una per rilevazione nei runbook di finestra), in ordine di tempo, con il numero di errori (`errors`), il primo messaggio (`resolvedMessage`) e le varianti distinte (`resolvedMessages`);
- `unknown-error`: esecuzione completata con evidenza completa, ma nessun caso noto ha matchato;
- `inconclusive`: nessun caso noto, ma l'evidenza è incompleta (una lettura fallita, saltata o satura);
- `failed` / `aborted`: errore tecnico o interruzione;
- `procedure-success` / `procedure-failure`: esiti per runbook procedurali.

Ogni result contiene anche `chains` (le catene d'errore, in ordine di tempo, con conteggi, rotte e 10 campioni per gruppo: l'elenco di tutti i percorsi è nella traccia) e `coverage` (`complete`, le fonti
incomplete e, se c'è, il conteggio degli errori osservati ed esaminati).

Per i runbook API Gateway il result include anche un contesto sintetico: endpoint, status API Gateway, trace id, blocco Lambda authorizer, blocco execution log e ultimi log rilevanti per servizio. I log nel result sono campionati; il dettaglio completo resta nel trace. Nei runbook API Gateway SEND l'evidenza è raccolta per ogni nodo dell'albero degli errori, con il campo `node` (`<request-id> > e1`).

## Troubleshooting

### "No runbook found for alarm: ..."

L'allarme fornito non ha un runbook registrato in `RUNBOOK_REGISTRY`.

```bash
# Verificare il nome esatto dell'allarme (case-sensitive)
# Runbook disponibili: pn-address-book-io-IO-ApiGwAlarm
```

### "Invalid alarm datetime"

Il formato del timestamp non e ISO 8601 valido.

```bash
# Corretto
-ad "2025-02-20T14:30:00Z"

# Errato
-ad "20/02/2025 14:30"
-ad "2025-02-20"
```

### "ExpiredToken" / credenziali scadute

```bash
aws sso login --profile sso_pn-core-prod
aws sts get-caller-identity --profile sso_pn-core-prod  # verifica
```

### Nessun risultato dai log CloudWatch

- Verificare la time window dichiarata dal runbook (default `-5/+5` minuti) e la precisione di `alarm.datetime`
- I log potrebbero non essere ancora disponibili (latenza di ingestione CloudWatch ~1-2 min)
- Verificare che il profilo SSO abbia i permessi `logs:StartQuery` / `logs:GetQueryResults`

### "Cannot find module '@pagopa/go-common'"

```bash
# Dalla root del monorepo
pnpm build:common
pnpm go:analyze:alarm:build
```

### Verifica type errors

```bash
pnpm --filter=go-analyze-alarm exec tsc --noEmit
```

---

**Ultima modifica**: 2026-05-20
**Maintainer**: Team GO - Gestione Operativa
