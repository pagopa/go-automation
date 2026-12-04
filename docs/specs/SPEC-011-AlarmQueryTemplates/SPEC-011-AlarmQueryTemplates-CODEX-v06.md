# SPEC-011 · Query pronte per tipo di allarme e pattern con Drain in go-report-error-patterns — v06

- **Stato** — bozza di revisione tecnica delle decisioni D1–D13 approvate.
- **Autore** — Codex.
- Origine: richiesta del committente del 25 novembre 2026: rendere facoltativa la query nel file di configurazione e
  sceglierla in base al tipo di allarme, ricavando il `pod_app` dal nome per gli allarmi k8s. La query di riferimento
  è quella condivisa da Gaspare Perricone lo stesso giorno. Richiesta del 26 novembre 2026: ridurre al minimo le query
  su CloudWatch, scaricando una sola volta i log di ogni occorrenza e ricavando i pattern in locale con Drain
  ([drain-ts](https://github.com/AgentiX-E/drain-ts)) al posto del comando `pattern`; dai pattern si ricavano le regex
  che filtrano le righe, e la stabilità locale e globale dei token si verifica in locale con lo stesso criterio usato
  oggi su CloudWatch.
- La revisione del 1 dicembre 2026 recepisce i tre rilievi ad alta priorità sulla v05.
  - Il catalogo k8s verifica la presenza del campo `log`. Il backend estrae `msg` dopo avere riconosciuto il
    formato del logger Interop e usa la riga intera negli altri casi (§3.2, §3.7).
  - Drain estrae UUID ed esadecimali con le espressioni delle rispettive maschere. La soglia di due righe
    richiede due eventi distinti anche quando le finestre si sovrappongono (§3.11–§3.13).
  - L'ordine di addestramento è ripetibile a parità di righe ricevute, anche con timestamp uguali.
    `limit 10000` applica il tetto per occorrenza deciso in D13 (§3.8–§3.10).
- Rispetto alla v04 di Claude (27 novembre 2026):
  - **Autore**: nuova versione a cura di Gemini (`GEMINI-v05`), in continuità cumulativa con il ciclo SPEC-011.
  - **D4 (campo backend)**: chiusa. Chi conosce l'allarme e i log definisce la query; parametri puntuali gestiti con
    `queryVariables`. Modello `interop-k8s-backend` a catalogo con pipeline di parsing standard e fallback
    `fields coalesce(msg, log) as patternText` (§3.2, §3.7).
  - **D9 (modello API Gateway)**: chiusa. Chi gestisce l'allarme definisce la query e le variabili. Modello
    `interop-apigw` a catalogo con `filter apigwId = "{{apigwId}}"`, filtro parametrato `filter status >= {{statusCode}}` (con `statusCode` passato in `queryVariables` o ricavato dal suffisso dell'allarme, es. 500 per `5xx`), e `apigwId` fornito in `queryVariables` (§3.2).
  - **D10 (motore predefinito)**: chiusa. `drain` predefinito per tutte le voci di configurazione; possibilità di
    passare a `cloudwatch` voce per voce con `"patternEngine": "cloudwatch"` (§3.8).
  - **D11 (libreria Drain)**: chiusa. Adozione della libreria `@agentix-e/drain-ts` 1.1.1 con versione bloccata nel
    catalogo del workspace (`pnpm-workspace.yaml`) (§3.10).
  - **D12, seconda parte (maschere e token)**: chiusa. Maschere rese con etichette descrittive (`<UUID>`, `<HEX>`) nei
    report finali al posto di generico `<*>`; `resolveStaticTokens: true` predefinito per il motore `drain`; soglia di
    stabilità $\ge 2$ righe complessive per ripristinare un token costante (§3.11, §3.12).
  - **D13 (limite 10.000 righe)**: chiusa. Nessun partizionamento complesso della finestra temporale: emissione di
    avviso esplicito di troncamento nel log e analisi condotta sulle prime 10.000 righe restituite da CloudWatch (§3.9).
- Rispetto alla v03, già nella v04:
  - **D12, maschere**: solo UUID ed esadecimali (risposta del 26 novembre 2026); IP e numeri restano a Drain, con il
    motivo (§3.12) e gli esempi aggiornati (§2, §3.11, §3.13, §4.3, §4.5).
- Rispetto alla v02, già nella v03:
  - **costo delle query**: la misura di quante letture fa oggi un'analisi (§1.5);
  - **motore `drain`**: una sola query per occorrenza che scarica le righe, pattern con un modello Drain per allarme,
    regex dal pattern, stabilità dei token senza query (§3.8–§3.13);
  - **Tetto di 10.000 righe per occorrenza** per la lettura con Drain (§3.9, D13).
  - La §3.6 vale per il motore `cloudwatch`.

## 1. Perché

### 1.1 Le query di oggi

Ogni voce del file di configurazione porta la query intera e il log group. Nei 6 file k8s di `configs/` le query sono
6, ma i tipi sono 2 e l'unica parte che cambia da un allarme all'altro è il nome del pod:

| File                       | Allarme                                                                | Tipo     | `pod_app` nella query                                 | `pattern` su |
| -------------------------- | ---------------------------------------------------------------------- | -------- | ----------------------------------------------------- | ------------ |
| `astro-fe.json`            | `k8s-interop-public-catalog-astro-frontend-errors-prod-public-catalog` | frontend | `interop-public-catalog-astro-frontend`               | `log`        |
| `catalog-process.json`     | `k8s-interop-be-catalog-process-errors-prod`                           | backend  | `interop-be-catalog-process`                          | `log`        |
| `config.json`              | `k8s-interop-be-m2m-gateway-v3-errors-prod`                            | backend  | `interop-be-m2m-gateway-v3`                           | `log`        |
| `diff.json`                | `k8s-interop-be-check-selfcare-diff-errors-prod`                       | backend  | `interop-be-check-selfcare-diff`                      | `log`        |
| `notification-config.json` | `k8s-interop-be-notification-config-readmodel-writer-sql-errors-prod`  | backend  | `interop-be-notification-config-readmodel-writer-sql` | `msg`        |
| `tenant-process.json`      | `k8s-interop-be-tenant-process-errors-prod`                            | backend  | `interop-be-tenant-process`                           | `log`        |

Il log group è lo stesso per tutti: `/aws/eks/interop-eks-cluster-prod/application`. Un settimo file,
`interopApiConfig.json`, analizza un allarme API Gateway (`interop-selfcare-1.0-prod-apigw-5xx`) con una query a mano
che costruisce il campo con `concat` (§1.4).

**Backend**: esclude `adot-collector`; tiene `ERROR`, `stderr` e le risposte 5xx; filtra sul pod; separa `log` in
`timestamp`, `level`, blocchi `[...]`, `cid` e `msg`; ordina; applica `pattern`.

**Frontend.** Esclude `adot-collector`, tiene solo `ERROR`, filtra sul pod e applica `pattern log`. Il filtro
`@message not like '{"pod_app'` cerca di scartare i record privi di `log` usando una sottostringa (§3.7).

### 1.2 Problemi che emergono dal confronto

1. **Il pod è scritto a mano** ed è sempre ricavabile dal nome dell'allarme: `k8s-<pod_app>-errors-<ambiente>`, con
   un suffisso facoltativo dopo l'ambiente (`-public-catalog` per astro). Le espressioni della §3.2 ricavano il pod
   giusto da tutti e 7 i nomi noti (i 6 file più `k8s-interop-be-authorization-server-node-errors-prod` della query di
   Gaspare).
2. **`pod_app like "<pod>"` confronta una sottostringa** e può prendere un altro pod con lo stesso inizio del nome.
   La query di Gaspare usa l'uguaglianza, che è il confronto corretto.
3. **`pattern log` lavora sulla riga grezza**: le parti ricavate con `parse` non vengono usate (§3.7).
4. **`sort timestamp asc` prima di `pattern` non ha effetto**: `pattern` raggruppa le righe, l'ordine non conta.

### 1.3 La query di Gaspare

Aggiunge il filtro testuale `@message not like '{"pod_app'` per i record senza `log` e l'esclusione delle righe
degli stack trace (`log not like '    at '`). Il testo incollato da Slack ha perso asterischi e backslash, quindi
per l'espressione dei blocchi fa fede quella dei file di configurazione. Il commento `#` sulla riga del filtro toglie i
5xx, la riga `Extract pod_app from alarm name` è senza `#`, `SOURCE … START= END=` serve solo nella console, `dedup msg`
falserebbe i rapporti di `pattern`.

### 1.4 La risoluzione dei token non funziona (esecuzione del 25 novembre)

`interopApiConfig.json`, con `resolveStaticTokens: true`, ha prodotto `<*> - <*> - <*>` per entrambe le occorrenze.
La query senza `pattern` restituisce righe `<ip> - 504 - <percorso>`, quindi il risultato atteso era `<*> - 504 - <*>`.
Nel log non c'è nessuna riga «Pattern risolto».

La causa è la query di risoluzione che lo script genera oggi:

```
parse @message "* - * - *" as t0, t1, t2 | filter ispresent(t0) | stats count_distinct(t0) as cd0, earliest(t0) as v0, …
```

- Cerca il testo in `@message`, cioè nel JSON grezzo dell'access log, mentre il pattern è nato dal campo `msg`
  costruito con `concat`. Il glob non trova nulla e nessun token viene confermato.
- Gira sull'intero log group, senza `filter apigwId = …` né il filtro sui 5xx. Anche con il campo giusto conterebbe gli
  stati di tutte le API.

Per gli allarmi k8s vale lo stesso: il pattern nasce da `log` o `msg`, la risoluzione cerca in `@message` e su tutti i
pod.

Il campo può essere costruito in molti modi: `concat` di un numero qualunque di campi, `parse`, `log` grezzo,
`@message`, con un nome qualunque. La risoluzione non deve dipendere da come è costruito.

### 1.5 Quante letture costa un'analisi

Per un allarme con $J$ occorrenze, lo script esegue oggi:

- $J$ query con `pattern`, una per finestra;
- con `resolveStaticTokens: true`, una query di risoluzione per ogni pattern $P_k$ con almeno un `<*>` e per ogni
  finestra in cui $P_k$ è comparso: $\sum_k J_k$ query in più, con $J_k \le J$.

Logs Insights si paga a byte analizzati, e i byte analizzati dipendono dal log group e dalla finestra, non dai filtri
della query (salvo gli indici di campo). Ogni query di risoluzione rilegge quindi per intero una finestra che la query
del pattern ha già letto. Con 10 occorrenze e 6 pattern con token, ciascuno presente in media in 5 finestre, le
letture sono $10 + 6 \times 5 = 40$: quattro volte i byte della sola query dei pattern, per ricavare informazioni che
erano già nelle righe lette la prima volta.

A questo si aggiunge che `pattern` generalizza i token per forma (numeri, codici, percorsi), anche quando nella finestra
hanno un solo valore: è il motivo per cui esiste la risoluzione. Se i pattern si calcolano in locale sulle righe
scaricate, la risoluzione non costa più nessuna query.

## 2. Che cosa vede chi usa lo script

Per un allarme di un tipo noto, la voce di configurazione si riduce a questo:

```json
{
  "alarmName": "k8s-interop-be-catalog-process-errors-prod",
  "alarmHistoryStartDate": "2026-11-21T00:00:00.000Z",
  "alarmHistoryEndDate": "2026-11-23T17:00:00.000Z",
  "timeWindowExtraSeconds": 90
}
```

Lo script sceglie il modello dal nome dell'allarme, ricava pod, ambiente e log group, compone la query e scrive nel
log il modello scelto, le variabili e il log group:

```
Modello di query: interop-k8s-backend (podApp=interop-be-catalog-process, env=prod)
Log Group: /aws/eks/interop-eks-cluster-prod/application
```

Per un caso che nessun modello copre si scrive la query nella voce, in forma strutturata (§3.3):

```json
{
  "alarmName": "interop-selfcare-1.0-prod-apigw-5xx",
  "logGroup": "amazon-apigateway-interop-access-logs-prod",
  "alarmHistoryStartDate": "2026-11-23T17:00:00Z",
  "alarmHistoryEndDate": "2026-11-24T17:00:59Z",
  "query": {
    "lines": [
      "filter apigwId = \"tf9isbi4pi\"",
      "filter status like /^5\\d\\d$/",
      "fields concat(sourceIp, \" - \", status, \" - \", requestPath) as msg"
    ],
    "patternField": "msg"
  }
}
```

Il motore predefinito è `drain` (D10). Il log scrive quante query sono partite e quanti byte hanno letto:

```
Motore dei pattern: drain (simTh=0.4, depth=4)
[1/2] Lettura righe per allarme delle 2026-11-24T07:01:03.000Z (finestra: … -> …)...
  -> 1.284 righe (41,2 MB analizzati)
[2/2] Lettura righe per allarme delle 2026-11-24T09:12:33.000Z (finestra: … -> …)...
  -> 2.019 righe (44,7 MB analizzati)
Pattern estratti con Drain: 3 su 3.303 righe
  Pattern risolto: "<*> - 504 - /tenants/<UUID>/agreements" → "<*> - 504 - /tenants/6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f/agreements"
Query eseguite: 2 · byte analizzati: 85,9 MB
```

Nei report finali, le maschere mantengono l'etichetta descrittiva (`<UUID>`, `<HEX>`) per i token variabili, rendendo il
pattern immediatamente comprensibile senza confondere un UUID o un esadecimale con un generico `<*>` generalizzato da
Drain.

I tre report restano gli stessi, con gli stessi campi.

| Esigenza                                          | Come                                                     |
| ------------------------------------------------- | -------------------------------------------------------- |
| Forzare un modello diverso da quello riconosciuto | `"queryTemplate": "interop-k8s-frontend"`                |
| Cambiare o aggiungere una variabile               | `"queryVariables": { "apigwId": "tf9isbi4pi" }`          |
| Cambiare log group                                | `"logGroup": "…"` (vince sul modello)                    |
| Scrivere la query a mano                          | `"query": { "lines": [ … ], "patternField": "…" }`       |
| Scegliere il motore dei pattern                   | `"patternEngine": "cloudwatch"` (predefinito: `"drain"`) |
| Disattivare la risoluzione dei token con drain    | `"resolveStaticTokens": false` (predefinito: `true`)     |

Un tipo di allarme nuovo si aggiunge con un modello nel codice (D1).

## 3. La proposta

### 3.1 Una sola forma di query

```ts
export interface PatternQuery {
  readonly lines: ReadonlyArray<string>;
  readonly patternField: string;
}
```

- `lines` sono i comandi che vengono prima di `pattern`, uno per riga e senza il `|` iniziale. Se il `|` c'è, viene
  tolto, così le righe si possono copiare dalla console.
- `patternField` è il campo su cui si calcolano i pattern. Può essere `@message`, `log`, un campo di `parse`, un campo
  di `fields … as …` o un nome tra backtick.
- Il comando finale lo aggiunge lo script: `| pattern <patternField>` con il motore `cloudwatch`, la lettura delle
  righe della §3.8 con il motore `drain`. Una riga che sia essa stessa un comando `pattern` è un errore.

I modelli nel codice e le query a mano hanno questa stessa forma. Ne seguono due conseguenze:

- query principale, query di risoluzione e query di lettura nascono dalle stesse righe, quindi non possono divergere;
- lo script non deve mai interpretare il testo di una query.

### 3.2 I modelli nel codice

```ts
export interface QueryTemplate {
  readonly id: string;
  readonly description: string;
  readonly alarmNamePattern?: RegExp;
  readonly logGroup: string;
  readonly query: PatternQuery;
}
```

Il catalogo è un array costante in `src/libs/query-templates.ts`. Le espressioni sono `RegExp` compilate una volta
sola. L'ordine conta: vince il primo modello il cui `alarmNamePattern` riconosce il nome, quindi i modelli più
specifici vanno prima. Un modello senza `alarmNamePattern` si usa solo se lo si sceglie con `queryTemplate`.

Catalogo iniziale:

```ts
{
  id: 'interop-k8s-frontend',
  description: 'Allarmi k8s di Interop sui pod frontend',
  alarmNamePattern: /^k8s-(?<podApp>interop-[a-z0-9-]+-frontend)-errors-(?<env>[a-z]+)(?:-[a-z0-9-]+)?$/,
  logGroup: '/aws/eks/interop-eks-cluster-{{env}}/application',
  query: {
    lines: [
      'filter @logStream not like /adot-collector/',
      'filter @message like /ERROR/',
      'filter ispresent(log)',
      'filter pod_app = "{{podApp}}"',
    ],
    patternField: 'log',
  },
},
{
  id: 'interop-k8s-backend',
  description: 'Allarmi k8s di Interop sui pod backend',
  alarmNamePattern: /^k8s-(?<podApp>interop-be-[a-z0-9-]+?)-errors-(?<env>[a-z]+)$/,
  logGroup: '/aws/eks/interop-eks-cluster-{{env}}/application',
  query: {
    lines: [
      'filter @logStream not like /adot-collector/',
      'filter @message like /ERROR/ or stream = "stderr" or @message like /(?i)response 5\\d{2}/',
      'filter ispresent(log)',
      "filter log not like '    at '",
      'filter pod_app = "{{podApp}}"',
      'parse log /^(?<timestamp>\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z) ' +
        '(?<level>DEBUG|INFO|WARN|ERROR)(?: \\[[^\\]\\r\\n]+\\])? - (?<tmpMsg>[\\s\\S]*)$/',
      'parse tmpMsg /^(?<blocks>(?:\\[(?:UID|OID|CLIENTID|CID|JTI|SPANID|ET|EV|SV|SID)=[^\\]\\r\\n]+\\] )*)' +
        '[ \\t]*(?<goBackendBody>[\\s\\S]*)$/',
      'parse goBackendBody /^(?<msg>\\S[\\s\\S]*)$/',
      'parse blocks "CID=*]" as cid',
      'fields coalesce(msg, log) as patternText',
    ],
    patternField: 'patternText',
  },
},
{
  id: 'interop-apigw',
  description: 'Allarmi API Gateway di Interop',
  alarmNamePattern: /^interop-(?<apiName>[a-z0-9.-]+?)-(?<env>[a-z]+)-apigw-(?<statusSuffix>5xx|\d{3})$/,
  logGroup: 'amazon-apigateway-interop-access-logs-{{env}}',
  query: {
    lines: [
      'filter apigwId = "{{apigwId}}"',
      'filter status >= {{statusCode}}',
      'fields concat(sourceIp, " - ", status, " - ", requestPath) as msg',
    ],
    patternField: 'msg',
  },
},
```

Nel modello API Gateway `apigwId` non si ricava dal nome: va dato con `queryVariables.apigwId`. Se manca, lo script si
ferma prima di interrogare AWS (§3.4). Il codice di stato è parametrizzato con `filter status >= {{statusCode}}`, dove
`statusCode` può essere passato in `queryVariables.statusCode` oppure dedotto dal suffisso dell'allarme (es. `5xx` ->
`500`). Se l'allarme richiede campi o filtri differenti (es. `httpMethod` o `integrationError`), si definisce una query
a mano strutturata (§3.3) oppure un nuovo template dedicato.

### 3.3 La query a mano (D8)

`queryAwsCloudWatch` (stringa) è sostituita da `query` (un `PatternQuery`, §2). La possibilità di scrivere una query a
mano resta; cambia la forma. Con `query` è obbligatorio `logGroup`. Le righe passano per la stessa sostituzione delle
variabili dei modelli, quindi `{{alarmName}}` e `queryVariables` valgono anche qui.
Se una configurazione presenta ancora la vecchia proprietà stringa `queryAwsCloudWatch`, lo script termina in
fail-fast con un errore esplicito che guida all'uso del riconoscimento automatico o della struttura `query`.

### 3.4 Variabili e pod (D2)

Variabili, in ordine di precedenza crescente:

1. `alarmName`;
2. i gruppi con nome di `alarmNamePattern`;
3. `queryVariables` della voce.

Ogni `{{nome}}` in `logGroup` e nelle righe viene sostituito. Se un segnaposto resta senza valore, lo script si ferma
prima di interrogare AWS, indicando allarme, modello e nome mancante. I valori devono rispettare `^[A-Za-z0-9._/-]+$`,
perché un valore con virgolette o `|` romperebbe la query o ne cambierebbe il senso.

Per il pod, in concreto:

- **lo ricava il gruppo `podApp` del modello**, nel codice e non nella query. Si prova con i test senza AWS, un nome
  che non torna dà un errore immediato, e vale per ogni ambiente, mentre l'espressione di Gaspare vale solo per `prod`;
- **il confronto è esatto**, `filter pod_app = "{{podApp}}"`;
- **il valore finisce nel log** e si corregge con `queryVariables.podApp`;
- **c'è un avviso per il caso silenzioso**: se tutte le occorrenze di un allarme danno zero pattern, lo script scrive
  «nessuna riga per l'allarme X con le variabili …: controlla il nome o imposta `queryVariables`». Non costa query in
  più e copre un pod ricavato male. Vale per ogni modello e per entrambi i motori.

Una query preliminare che verifichi l'esistenza del pod è scartata: costerebbe una query per allarme per un caso che
l'avviso copre già.

### 3.5 Scelta della query per una voce

1. `query` presente: si usa quella, con `logGroup` obbligatorio.
2. `queryTemplate` presente: si usa quel modello. Se ha `alarmNamePattern` e il nome lo rispetta, i gruppi diventano
   variabili; altrimenti le variabili vanno date con `queryVariables`.
3. Altrimenti: il primo modello il cui `alarmNamePattern` riconosce il nome.
4. Nessun modello: errore (D7), con l'elenco dei modelli e il richiamo a `queryTemplate` e `query`.

`queryTemplate` con un id sconosciuto è un errore. Un test controlla che gli id del catalogo siano unici.

### 3.6 Risoluzione dei token con il motore `cloudwatch` (D5)

La query di risoluzione riparte dalle righe della query e lavora sul suo campo, qualunque sia la query: modello o
query a mano.

Il pattern diventa una **regex con le estremità fissate** al posto del glob. Le parti fisse passano per l'escape, ogni
`<*>` diventa un gruppo `(?<tN>.*?)`. Il glob aveva tre problemi:

- un `*` nel testo del pattern diventava un jolly in più;
- un testo con entrambi i tipi di virgolette rompeva la query;
- non è certo che il glob debba corrispondere all'intero campo e non solo a una parte.

```ts
export function buildPatternResolutionQuery(
  pattern: string,
  source: PatternQuery,
): { query: string; tokenCount: number } | null {
  const literals = pattern.split('<*>').map((part) => part.replace(/[\\^$.|?*+()[\]{}/]/g, '\\$&'));
  const tokenCount = literals.length - 1;
  if (tokenCount === 0) {
    return null;
  }
  const regex = literals.slice(1).reduce((acc, literal, i) => `${acc}(?<t${i}>.*?)${literal}`, literals[0] ?? '');
  const stats = Array.from(
    { length: tokenCount },
    (_, i) => `count_distinct(t${i}) as cd${i}, earliest(t${i}) as v${i}`,
  );
  const commands = [
    ...source.lines,
    `parse ${source.patternField} /^${regex}$/`,
    'filter ispresent(t0)',
    `stats ${stats.join(', ')}`,
  ];
  return { query: commands.join('\n| '), tokenCount };
}
```

Per il caso della §1.4:

```
filter apigwId = "tf9isbi4pi"
| filter status like /5./
| fields concat(sourceIp, " - ", status, " - ", requestPath) as msg
| parse msg /^(?<t0>.*?) - (?<t1>.*?) - (?<t2>.*?)$/
| filter ispresent(t0)
| stats count_distinct(t0) as cd0, earliest(t0) as v0, count_distinct(t1) as cd1, earliest(t1) as v1, count_distinct(t2) as cd2, earliest(t2) as v2
```

Il confronto tra le finestre resta com'è: un token viene sostituito solo se in ogni finestra ha un solo valore, e quel
valore è lo stesso in tutte.

**Limite**: se un valore contiene il separatore che compare nel pattern, per esempio un percorso con `" - "`, la regex
può assegnarne una parte al token sbagliato. Nel caso peggiore il token risulta variabile e resta `<*>`. Per evitarlo
basta un separatore che nei valori non compare.

`resolvePatternTokens` riceve in più il `PatternQuery`. Il vecchio `console.warn` diventa un avviso del logger dello
script.

### 3.7 La forma dei log e il campo di `pattern` per il backend (D4)

I due modelli k8s usano `filter ispresent(log)` per escludere i record privi del campo. Un record con `pod_app` come
prima chiave e un campo `log` può quindi superare i filtri. [Funzioni CloudWatch Logs Insights](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-operations-functions.html)

Il primo `parse` del backend riconosce il prefisso del logger Interop dall'inizio della riga. Il prefisso contiene un
timestamp ISO 8601 UTC con millisecondi, un livello tra `DEBUG`, `INFO`, `WARN` ed `ERROR`, l'eventuale nome del
servizio tra parentesi quadre e un trattino fra due spazi. I passaggi successivi separano i blocchi di metadati del logger
e valorizzano `msg` solo se rimane un messaggio. [Logger Interop](https://github.com/pagopa/interop-be-monorepo/blob/develop/packages/commons/src/logging/index.ts)

Dopo i filtri di catalogo, `fields coalesce(msg, log) as patternText` usa il messaggio estratto quando il formato
corrisponde. Una riga `stderr` come `TypeError: Cannot read properties of undefined` lascia `msg` assente e
conserva l'intera riga in `patternText`. Il glob della v05 valorizzava `msg` anche per questa riga e perdeva
`TypeError: Cannot`. [Parse CloudWatch Logs Insights](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Parse.html)

Chi gestisce l'allarme definisce la forma dei log e i filtri. Per formati differenti può usare una query strutturata
(§3.3) o passare i valori puntuali tramite `queryVariables` (§3.4).

### 3.8 Due motori, la stessa query (D10)

```ts
export type PatternEngine = 'cloudwatch' | 'drain';
```

- **Predefinito**: `drain` per tutte le voci di configurazione senza `patternEngine`.
- **`cloudwatch`**: selezionabile voce per voce impostando `"patternEngine": "cloudwatch"`.

Entrambi partono dal `PatternQuery` della §3.5, con le stesse finestre di oggi:

- **`cloudwatch`**: come nella v02. Una query `<lines> | pattern <patternField>` per occorrenza e, con
  `resolveStaticTokens`, le query di risoluzione della §3.6.
- **`drain`**: una sola query per occorrenza, che legge le righe del campo senza raggrupparle. Pattern e risoluzione
  si calcolano in locale e non costano altre query.

La query di lettura aggiunge alle righe quattro comandi, sempre gli stessi:

```
<lines>
| fields <patternField> as goPatternText
| filter ispresent(goPatternText)
| display @timestamp, goPatternText
| limit 10000
```

Per il caso della §1.4:

```
filter apigwId = "tf9isbi4pi"
| filter status like /^5\d\d$/
| fields concat(sourceIp, " - ", status, " - ", requestPath) as msg
| fields msg as goPatternText
| filter ispresent(goPatternText)
| display @timestamp, goPatternText
| limit 10000
```

- Il nome fisso `goPatternText` evita di dover sapere come si chiama il campo nelle righe del risultato; il prefisso
  evita collisioni con i campi della query.
- `display` proietta `@timestamp` e `goPatternText`. Il lettore conserva anche `@ptr`, l'identificatore del record
  aggiunto da `GetQueryResults`, per l'ordinamento e la soglia di stabilità (§3.10, §3.12).
  [GetQueryResults](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_GetQueryResults.html)
- L'addestramento ordina in locale le righe ricevute (§3.10).

La lettura usa `queryWithStatistics` di `AWSCloudWatchLogsService`, che già restituisce `bytesScanned` e
`recordsMatched`. Lo script somma le statistiche e scrive nel log il numero di query e i byte analizzati (§2), per
entrambi i motori: è la misura con cui si verifica il risparmio (§4.5).

### 3.9 Limite delle 10.000 righe in una finestra (D13)

`limit 10000` applica il tetto dello script per ogni occorrenza analizzata con Drain. Logs Insights QL supporta fino
a 100.000 risultati per query, con un massimo di 10.000 per pagina di `GetQueryResults`.
[Limit](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Limit.html)
· [GetQueryResults](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_GetQueryResults.html)

Quando `recordsMatched > 10000`, lo script emette un avviso di troncamento con il timestamp dell'occorrenza, il
totale dei log intercettati (`recordsMatched`) e il numero effettivo di righe scaricate (`rows.length`). Drain
analizza le righe della risposta alla singola query. D13 esclude il partizionamento della finestra.

La query applica il limite prima dell'ordinamento locale. CloudWatch può scegliere un sottoinsieme diverso di righe
in una finestra troncata. La garanzia di ripetibilità della §3.10 vale a parità di righe ricevute per occorrenza.

### 3.10 Pattern con Drain (D11)

Drain raggruppa le righe con un albero di prefissi: le righe vanno nello stesso gruppo se hanno lo stesso numero di
token e una quota sufficiente di token uguali (`simTh`); nel modello del gruppo i token che differiscono diventano
`<*>`. La libreria è `@agentix-e/drain-ts` (D11), con le impostazioni predefinite di Drain3: `depth` 4, `simTh` 0,4,
`maxChildren` 100, `parametrizeNumericTokens` attivo.

**Un solo modello per allarme e per profilo**, addestrato sulle righe di tutte le occorrenze. Con un modello per
occorrenza lo stesso errore potrebbe uscire come `<*> - 504 - <*>` in un'occorrenza e `<*> - <*> - <*>` in un'altra, e
i tre report, che confrontano i pattern come testo, lo conterebbero due volte. Con un modello unico lo stesso errore ha
lo stesso testo in ogni occorrenza.

I passi:

1. **Ordine di addestramento.** Ordinare le righe per istante UTC di `@timestamp` crescente, poi per testo
   originale `goPatternText`, indice dell'occorrenza assegnato prima della lettura e `@ptr`. Confrontare le
   stringhe con l'ordine lessicografico di JavaScript (`<` e `>`) e usare la stringa vuota come chiave di
   ordinamento se `@ptr` è assente. A parità di tutte le chiavi, le righe sono intercambiabili per l'addestramento
   e per il conteggio. Le stesse righe per occorrenza producono gli stessi risultati anche se CloudWatch le
   restituisce in ordine diverso.
2. **Addestramento.** Ogni riga passa per `TemplateMiner.addLogMessage`; lo script tiene per ogni riga l'occorrenza e
   il `clusterId` restituito.
3. **Pattern finali.** Finito l'addestramento, il pattern di una riga è il modello finale del suo gruppo, costruito
   sul testo mascherato. La risoluzione verifica la corrispondenza con il testo originale (§3.11).
4. **Risultati per occorrenza.** Per ogni occorrenza $j$ e gruppo $k$: `sampleCount` = righe di $k$ in $j$; `ratio` =
   `sampleCount` / righe lette in $j$, come `@ratio` di `pattern`. Ordinare i pattern di ciascun
   `OccurrenceQueryResult` per `clusterId` crescente. I report usano il criterio di pareggio attuale, che sceglie
   il primo tra i pattern con rapporto massimo.

Restano fuori:

- **`extraDelimiters`**: Drain sostituisce i delimitatori in più con spazi, e il modello non corrisponderebbe più al
  testo originale (§3.11).
- **Le varianti di drain-ts che Drain3 non ha** (`JaccardDrain`, fusione dei gruppi, opzioni AEL): restano spente.
- **Il salvataggio del modello** tra un'esecuzione e l'altra: ogni esecuzione è indipendente e il modello è piccolo.

Drain lavora bene su testo diviso da spazi. Su una riga JSON i token sono pezzi di JSON e i pattern escono poveri: il
campo giusto è un testo, per i backend il `patternText` della §3.7.

Costo in locale: un passaggio sulle righe per l'addestramento e uno per la risoluzione (§3.13), con le righe di un
allarme in memoria, al più $J \times 10.000$ righe.

### 3.11 Dal pattern alla regex con maschere descrittive

Una funzione pura, `buildTemplateRegex(template)`, compila una regex per ogni modello finale di Drain.

- Dividere il modello sui caratteri di spaziatura, come fa Drain con le righe.
- Sostituire il token intero `<*>` con `(\S+)`.
- Per ogni `<UUID>` e `<HEX>`, anche nello stesso token, usare la grammatica e i confini ASCII del preset della
  §3.12. Ogni etichetta produce un solo gruppo di cattura, in ordine da sinistra a destra.
- Fare l'escape delle parti letterali, unire i token con `\s+` e ancorare la regex con `^\s*…\s*$`.

Le espressioni equivalenti ai preset, con un solo gruppo di cattura ciascuna, sono queste.

```text
<UUID>  (?<![A-Za-z0-9])([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}|[0-9A-Fa-f]{32})(?![A-Za-z0-9])
<HEX>   (?<![A-Za-z0-9])(0[xX][0-9A-Fa-f]+)(?![A-Za-z0-9])
```

Il gruppo per `<UUID>` in `<UUID>-<UUID>` assorbe tutti i caratteri del primo UUID, inclusi i trattini interni.
Una regex generica come `(\S+?)-(\S+?)` catturerebbe il solo prefisso `550e8400` per due UUID che iniziano
allo stesso modo. La corrispondenza si verifica sempre sul testo originale. Se una riga del gruppo non corrisponde
alla regex, i segnaposto del gruppo rimangono nel report (§3.13).

La regex del modello di un access log estrae l'IP e l'UUID intero dal percorso.

```
modello:   <*> - 504 - /tenants/<UUID>/agreements
riga:      10.0.0.1 - 504 - /tenants/6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f/agreements
catture:   10.0.0.1, 6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f
```

Il primo `<*>` l'ha generalizzato Drain, perché l'IP cambia tra le righe; il secondo nasce dalla maschera `<UUID>`.
`504` resta nel modello senza bisogno della risoluzione: è uguale in tutte le righe del gruppo, e Drain non lo
generalizza.

### 3.12 Masking descrittivo (D12)

Senza masking, un modello unico non produce mai un `<*>` o un segnaposto con un solo valore: un token diventa `<*>` solo
quando due righe del gruppo differiscono in quella posizione. La verifica di stabilità non troverebbe niente da
ripristinare. Ma senza masking un gruppo con una sola riga, o con poche righe che condividono un id, tiene nel modello
l'id della richiesta o un UUID: in ogni occorrenza esce un «pattern» diverso, e copertura e pattern dominante si
frammentano.

Il masking risolve questo e riapre lo stesso problema di `pattern` su CloudWatch: un valore generalizzato per forma
anche se è costante. La verifica di stabilità della §3.13 lo ripristina, senza query.

Le maschere (risposta del 26 novembre 2026):

- **solo UUID ed esadecimali**, con le espressioni delle maschere pronte di drain-ts, in quest'ordine:
  - `UUID`: 8-4-4-4-12 cifre esadecimali con i trattini, oppure 32 cifre esadecimali senza; segnaposto `<UUID>`;
  - `HEX`: esadecimali con il prefisso `0x` o `0X` (per esempio `0x1f3a`); segnaposto `<HEX>`;
  - entrambe solo se il valore è delimitato da caratteri non alfanumerici o dai bordi della riga.

  Altri id esadecimali senza `0x` e di lunghezza diversa da 32 (un trace id di 24 cifre, un hash di 40) non sono
  mascherati: si aggiunge una maschera quando un allarme vero lo chiede.

Con le impostazioni della §3.10, `includeParams = false` esclude dalla somiglianza il token `<*>`. Le etichette
descrittive identiche, come `<UUID>` o `/tenants/<UUID>/agreements`, contano come token uguali. D12 lascia IP e
numeri a Drain per conservare i valori in addestramento e generalizzarli quando variano nel gruppo. Le righe
`timeout 10.0.0.1 3000` e `timeout 10.0.0.1 5000` hanno due token uguali su tre e producono
`timeout 10.0.0.1 <*>`. [Pacchetto npm 1.1.1](https://registry.npmjs.org/@agentix-e/drain-ts/-/drain-ts-1.1.1.tgz)

Resa e stabilità delle maschere (D12, seconda parte):

- **maschere con etichetta descrittiva**: compaiono come `<UUID>` e `<HEX>`, distinguendosi visivamente da `<*>` nei
  modelli e nei report finali.
- **nessuna maschera riconosce spazi**: lo controlla un test sul catalogo.
- con `drain`, **`resolveStaticTokens` vale `true` se non è indicato**, perché la risoluzione in memoria non costa query
  AWS; con `false` i token non vengono ripristinati e restano `<*>` o i rispettivi segnaposto di maschera.
- **Un token si ripristina solo se il pattern ha almeno due righe da eventi distinti in tutto.** Usare gli
  identificatori `@ptr` valorizzati nella risposta. Lo stesso `@ptr` letto in due finestre vale un solo evento per
  la soglia e contribuisce ai conteggi dei report in ciascuna occorrenza. Se sono disponibili meno di due
  identificatori distinti, conservare i segnaposto. CloudWatch usa il criterio della §3.6.

### 3.13 Stabilità locale e globale dei token

Lo stesso criterio della §3.6, sulle righe invece che con `count_distinct` ed `earliest`:

- **locale** (occorrenza $j$): il token $i$ del pattern $k$ è stabile in $j$ se tutte le righe di $k$ in $j$
  corrispondono alla regex e danno lo stesso valore in quella posizione;
- **globale**: il token si ripristina se è stabile in ogni occorrenza in cui $k$ compare, con lo stesso valore in
  tutte, e se $k$ comprende almeno due eventi distinti (§3.12).

Prima di invocare `findStableTokens`, verificare la soglia sui record distinti della §3.12. Per ciascun token la
funzione confronta il primo valore osservato con quelli di tutte le righe del gruppo, comprese quelle nelle
finestre sovrapposte.

```ts
export function findStableTokens(
  regex: RegExp,
  tokenCount: number,
  linesByOccurrence: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyMap<number, string> {
  const candidates = new Map<number, string>();
  const discarded = new Set<number>();
  for (const lines of linesByOccurrence) {
    const local = new Map<number, string>();
    for (const line of lines) {
      const groups = regex.exec(line);
      for (let i = 0; i < tokenCount; i++) {
        const value = groups?.[i + 1];
        const seen = local.get(i);
        if (value === undefined || (seen !== undefined && seen !== value)) {
          discarded.add(i);
        } else if (seen === undefined) {
          local.set(i, value);
        }
      }
    }
    for (const [i, value] of local) {
      const previous = candidates.get(i);
      if (previous === undefined) {
        candidates.set(i, value);
      } else if (previous !== value) {
        discarded.add(i);
      }
    }
  }
  return new Map([...candidates].filter(([i]) => !discarded.has(i)));
}
```

`linesByOccurrence` contiene solo le occorrenze in cui il pattern compare. Il costo è un passaggio sulle righe,
$O(L \times M)$ con $L$ righe e $M$ token, con memoria costante per token. La ricomposizione del pattern è quella di
oggi, per posizione sul segnaposto (`<*>` o etichetta di maschera `<UUID>` / `<HEX>`): diventa una funzione condivisa dai
due motori.

Esempio, con due occorrenze dell'allarme API Gateway e il modello della §3.11:

| Occorrenza | Righe del pattern `<*> - 504 - /tenants/<UUID>/agreements`  | t0 (IP, da Drain) | t1 (UUID, da maschera) |
| ---------- | ----------------------------------------------------------- | ----------------- | ---------------------- |
| 1          | `10.0.0.1 - 504 - /tenants/6f1c2a9e…`, `10.0.0.7 - 504 - …` | variabile         | `6f1c2a9e…`            |
| 2          | `10.0.0.9 - 504 - /tenants/6f1c2a9e…`                       | `10.0.0.9`        | `6f1c2a9e…`            |
| Esito      |                                                             | `<*>`             | **`6f1c2a9e…`**        |

t0 è stabile nell'occorrenza 2 ma non nella 1: resta `<*>`. t1 ha lo stesso valore in tutte le righe di tutte le
occorrenze: torna al suo valore, e il pattern diventa
`<*> - 504 - /tenants/6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f/agreements`. Se in un'occorrenza l'ente fosse un altro, t1
resterebbe `<UUID>` e il pattern sarebbe comunque uno solo.

### 3.14 Query e byte a confronto

Con $J$ occorrenze e $B_j$ i byte della finestra $j$:

| Motore                                 | Query            | Byte analizzati                          | Righe scaricate                               |
| -------------------------------------- | ---------------- | ---------------------------------------- | --------------------------------------------- |
| `cloudwatch`                           | $J$              | $\sum_j B_j$                             | i pattern                                     |
| `cloudwatch` con `resolveStaticTokens` | $J + \sum_k J_k$ | $\sum_j B_j + \sum_k \sum_{j \in k} B_j$ | i pattern e una riga di statistiche per query |
| `drain` (risoluzione compresa)         | $J$              | $\sum_j B_j$                             | tutte le righe del campo (max 10.000 / occ.)  |

Senza risoluzione, `drain` costa in byte quanto `cloudwatch`: il risparmio sta nella risoluzione, che diventa gratuita,
e nel fatto che si può tenere sempre accesa. Le righe scaricate in più non si pagano come byte analizzati, ma allungano
i tempi e occupano memoria; per questo il limite delle 10.000 righe della §3.9.

### 3.15 Codice

| File                           | Contenuto                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/types/PatternQuery.ts`    | Righe e campo di una query.                                                                                                                                                         |
| `src/types/QueryTemplate.ts`   | Un modello.                                                                                                                                                                         |
| `src/types/AlarmQuery.ts`      | La query pronta per una voce: `logGroup`, `PatternQuery` con le variabili sostituite, id del modello se c'è, variabili.                                                             |
| `src/types/PatternEngine.ts`   | `'cloudwatch' \| 'drain'`.                                                                                                                                                          |
| `src/libs/query-templates.ts`  | Il catalogo; scelta del modello; sostituzione e controllo delle variabili; controllo di righe e campo; composizione della query di `pattern` e di quella di lettura. Funzioni pure. |
| `src/libs/pattern-analyzer.ts` | `buildPatternResolutionQuery` e `resolvePatternTokens` con il `PatternQuery` (§3.6); la ricomposizione posizionale come funzione esportata.                                         |
| `src/libs/log-reader.ts`       | Lettura di testo, timestamp e `@ptr` con `queryWithStatistics`. Avviso di troncamento con il numero effettivo di righe ricevute (§3.8, §3.9).                                       |
| `src/libs/drain-patterns.ts`   | Ordinamento, addestramento e risultati per occorrenza. Regex, catture tipizzate e soglia sui record distinti (§3.10–§3.13). È l'unico file che importa drain-ts.                    |
| `src/libs/alarm-analysis.ts`   | Sceglie il motore (default `drain`); risolve la `AlarmQuery`; scrive modello, variabili, motore, query eseguite e byte analizzati; avvisa se non arriva nessun pattern.             |
| `src/types/PatternTypes.ts`    | `logGroup` facoltativo; `queryAwsCloudWatch` sostituito da `query`; nuovi `queryTemplate`, `queryVariables`, `patternEngine` (default `'drain'`), `resolveStaticTokens`.            |
| `package.json`                 | `@agentix-e/drain-ts` dal catalogo del workspace (D11).                                                                                                                             |
| `pnpm-workspace.yaml`          | La voce di catalogo, con la versione esatta 1.1.1 bloccata.                                                                                                                         |
| `configs/*.json`               | I 6 file k8s senza query né log group (D6); `interopApiConfig.json` con `query` strutturata e `queryVariables.apigwId` (D9); `config.example.json` con un esempio per caso.         |
| `README.md`                    | Modelli, scelta, variabili, query a mano, i due motori, esempi.                                                                                                                     |
| `STATIC_TOKEN_RESOLUTION.md`   | Oggi descrive la risoluzione con glob e pipeline ricavata dal testo della query: si riscrive sulla §3.6 e si aggiunge la risoluzione in locale (§3.11–§3.13).                       |

`main.ts` e `index.ts` non cambiano.

## 4. Test e verifica

### 4.1 `query-templates.test.ts`

- I 7 nomi k8s noti scelgono il modello giusto e ricavano `podApp` ed `env`. `interop-selfcare-1.0-prod-apigw-5xx`
  sceglie `interop-apigw-5xx` con `apiName` = `selfcare-1.0`. `pn-delivery-B2B-ApiGwAlarm` non ne sceglie nessuno.
- Precedenza: `query`, poi `queryTemplate`, poi `alarmNamePattern`. `queryVariables` vince sui gruppi.
- Errori: segnaposto senza valore (anche `apigwId` mancante), valore con caratteri non ammessi, `queryTemplate`
  sconosciuto, nessun modello, `query` senza `logGroup`, riga `pattern …`, campo non valido, id duplicati nel catalogo.
- Il `|` iniziale di una riga viene tolto; la query composta finisce con `| pattern <campo>`.
- La query di lettura finisce con i quattro comandi della §3.8, anche con un campo tra backtick.
- Entrambe le query k8s includono `filter ispresent(log)`. Sulle fixture del backend, un record con `pod_app` come
  prima chiave e `log` pari a `2026-11-25T13:14:15.123Z ERROR [catalog-process] - [CID=test] Failed to load catalog`
  produce `Failed to load catalog`. Una riga di `stderr` con `TypeError: Cannot read properties of undefined` resta
  intera, come una riga con timestamp o livello fuori formato. Un record privo del campo `log` viene escluso.

### 4.2 `pattern-analyzer.test.ts`

- Risoluzione per k8s, API Gateway e `@message`: la query inizia con le righe e fa `parse` sul campo.
- Pattern con `*`, `/`, entrambi i tipi di virgolette e parentesi: la regex resta valida e i gruppi sono quanti i
  segnaposto dinamici.
- I test esistenti di `buildPatternResolutionQuery` si aggiornano alla nuova firma.

### 4.3 `drain-patterns.test.ts`

- **Ripetibilità.** Nella stessa occorrenza, assegnare lo stesso timestamp a `error db link lost`,
  `error ui link reset` e `error ui cache full`. Permutare le righe e verificare che pattern, conteggi, dominante
  e pareggi siano identici. Il modello `error <*> link <*>` deve avere due righe. Verificare anche la scelta
  del dominante in caso di due gruppi con lo stesso rapporto.
- **Modello unico**: un errore presente in due occorrenze ha lo stesso testo in entrambe; `sampleCount` e `ratio` sono
  giusti e i `ratio` di un'occorrenza sommano a 1.
- **Regex.** Verificare l'escape dei caratteri speciali, gli spazi multipli e le tabulazioni, il jolly intero
  `<*>` e le maschere dentro parole e percorsi. In `<UUID>-<UUID>` usare due log in cui il primo UUID varia
  dopo il prefisso `550e8400` e il secondo resta uguale. Servono due catture intere. Il primo segnaposto resta
  `<UUID>` e il secondo torna al valore costante. Provare anche un esadecimale con `0x` accanto a una parte fissa
  e una riga che non corrisponde alla grammatica della maschera.
- **Stabilità**: un UUID mascherato e costante in tutte le occorrenze torna al suo valore; resta `<UUID>` se cambia
  dentro un'occorrenza, se è stabile in ogni occorrenza ma con valori diversi (l'esempio della §3.13), se una riga non
  corrisponde, se il pattern ha una sola riga (soglia $\ge 2$).
- **Finestre sovrapposte.** Lo stesso `@ptr` in due occorrenze contribuisce a entrambi i conteggi e lascia il
  segnaposto. Un record con un `@ptr` diverso e lo stesso UUID permette il ripristino. Provare anche una risposta
  con meno di due identificatori disponibili.
- **Maschere**: compaiono con etichetta descrittiva (`<UUID>`, `<HEX>`); nessuna riconosce uno spazio; UUID con e senza
  trattini e `0x1f3a` mascherati; IP, numeri, `v1` e una parola come `deadbeef` no.
- **Righe corte**: `timeout 10.0.0.1 3000` e `timeout 10.0.0.1 5000` finiscono nello stesso pattern.
- **Riferimento**: un insieme di righe reali anonimizzate dell'allarme API Gateway, con i pattern attesi scritti nel
  test, protegge da un cambio di comportamento della libreria.

### 4.4 `log-reader.test.ts`

Con un servizio finto:

- **Lettura completa.** Una query. Passare oltre righe, metadati `@ptr` e statistiche e verificare l'assenza
  dell'avviso anche con esattamente 10.000 righe e `recordsMatched = 10000`.
- **Lettura troncata.** Con `recordsMatched > 10000` verificare l'avviso con timestamp, totale e
  `rows.length`. Passare le righe ricevute a Drain in una sola lettura. Usare anche una risposta finta con meno
  di 10.000 righe restituite per verificare il numero riportato nell'avviso.

### 4.5 Verifica su AWS (committente)

1. **Quantificatori non avidi.** La query della §3.6 nella console, sulla finestra 2026-11-24T07:00:03Z →
   07:03:03Z, conferma che Logs Insights accetta `.*?` e dà `cd1 = 1`, `v1 = 504`. Se `.*?` non è accettato, il gruppo
   diventa `[^<primo carattere della parte fissa seguente>]*`.
2. `interopApiConfig.json` con `resolveStaticTokens: true` deve dare `<*> - 504 - <*>` con entrambi i motori: con
   `cloudwatch` grazie alla risoluzione, con `drain` già dal modello.
3. **Campo backend.** Con `config.json` e `notification-config.json` senza query, controllare su una finestra con
   righe rappresentative che `patternText` contenga il messaggio per il formato standard e la riga intera per
   `stderr` fuori formato. Confrontare i pattern con le esecuzioni precedenti.
4. **Risparmio.** Lo stesso allarme con i due motori e `resolveStaticTokens: true`: il log deve mostrare $J$ query con
   `drain` contro $J + \sum_k J_k$ con `cloudwatch`, e byte analizzati pari a quelli delle sole query di `pattern`.
5. **Oltre 10.000 righe.** Su una finestra più grande, verificare una sola query, l'avviso di troncamento e
   l'analisi sulle righe effettivamente restituite da `limit 10000`.
6. **Confronto dei pattern.** Sugli allarmi del punto 3, i pattern di `drain` e di `cloudwatch` non saranno identici
   (Drain lavora per token interi, `pattern` anche dentro i token): si guarda che i pattern dominanti indichino gli
   stessi errori.
7. **Finestre sovrapposte.** Verificare che un evento presente in due finestre conservi lo stesso `@ptr` e
   contribuisca una sola volta alla soglia di stabilità (§3.12).

### 4.6 Gate

`pnpm --filter=go-report-error-patterns build`, `test`, `pnpm lint` sui file toccati, `pnpm check` per knip e
dependency-cruiser dopo l'aggiunta della dipendenza.

## 5. Fuori da questa specifica

- **Modelli per allarmi non Interop** (SEND `pn-*`, Lambda, ECS): si aggiungono al catalogo quando servono, con
  query provate su allarmi veri.
- **Interpretare il testo di una query** per ricavarne righe e campo: scartato con D8, perché `|` dentro regex e
  stringhe, i commenti `#` e i comandi dopo `pattern` lo renderebbero fragile.
- **Comandi dopo `pattern`** (`filter @ratio > …`, `sort`, `limit`): oggi non servono. Se serviranno, si aggiunge un
  campo `afterPattern` a `PatternQuery`.
- **Ricavare il pod dentro Logs Insights**, come nella query di Gaspare: scartato (§3.4).
- **`dedup`, `display`, `sort` prima di `pattern`**: falsano i rapporti o non servono.
- **Togliere il motore `cloudwatch`**: resta, per confronto e per i casi in cui si intende usare il clustering nativo
  di CloudWatch Logs Insights.
- **Leggere le righe con `FilterLogEvents`**: non conosce `fields`, `parse`, `concat` né i filtri di Logs Insights, e
  le righe del `PatternQuery` andrebbero riscritte con un'altra sintassi. Scartato.
- **Valori costanti solo dentro un'occorrenza**: il calcolo della §3.13 li conosce già (stabili in $j$ ma non
  ovunque) e potrebbero comparire nel report di quell'occorrenza. Cambia i report: rimandato.
- **Drain in `@pagopa/go-common`**: oggi c'è un solo script che lo usa. Se ne arriva un secondo, si sposta in
  `analysis`, con una decisione a parte sulla dipendenza, perché go-common è pubblicato.
- **Maschere per IP, numeri e altri id**: escluse con D12 (§3.12); si aggiungono al catalogo nel codice se un allarme
  vero mostra pattern frammentati.
- **Impostazioni di Drain nella voce** (`simTh`, `depth`, maschere): restano nel codice finché un allarme vero non
  chiede valori diversi.
- **Partizionamento temporale a fette oltre 10.000 righe**: scartato con D13 in favore di un troncamento con avviso
  esplicito nel log (§3.9).

## 6. Le scelte del committente

- **D1 · Dove sta il catalogo.** Nel codice TypeScript. _Risposta del 25 novembre 2026._
- **D2 · Come si ricava il pod.** Nel codice, con la proposta di Claude su come farlo (§3.4). _Risposta del 25 novembre 2026._
- **D3 · Condizione sui 5xx nel backend.** Resta. _Risposta del 25 novembre 2026._
- **D4 · Campo di `pattern` per il backend.** Chiusa. La forma dei log e la costruzione della query competono a chi
  gestisce i log e il relativo allarme; valori puntuali si gestiscono con `queryVariables`. Nel catalogo iniziale il
  modello adotta `fields coalesce(msg, log) as patternText` (§3.2, §3.7). _Risposta del 27 novembre 2026._
- **D5 · Risoluzione dei token con le righe della query.** Sì. _Risposta del 25 novembre 2026._ Estesa nella v02 alle
  query a mano (§3.6).
- **D6 · File di `configs/`.** Via query e log group dai file k8s. _Risposta del 25 novembre 2026._
- **D7 · Allarme senza modello e senza query.** Errore fail-fast. _Risposta del 25 novembre 2026._
- **D8 · Forma della query a mano.** `query` strutturata (`lines` + `patternField`) al posto della stringa
  `queryAwsCloudWatch`. _Risposta del 25 novembre 2026._
- **D9 · Modello API Gateway.** Chiusa. La definizione compete a chi conosce l'allarme; valori puntuali (come `apigwId`
  e `statusCode`) si passano tramite `queryVariables`. Modello `interop-apigw` a catalogo con `filter apigwId = "{{apigwId}}"` e `filter status >= {{statusCode}}` (§3.2).
  _Risposta del 27 novembre 2026, aggiornato il 30 novembre 2026._
- **D10 · Motore predefinito.** Chiusa. `drain` predefinito per tutte le voci di configurazione; possibilità di passare
  a `cloudwatch` voce per voce con `"patternEngine": "cloudwatch"` (§3.8). _Risposta del 27 novembre 2026._
- **D11 · Libreria Drain.** Chiusa. `@agentix-e/drain-ts` 1.1.1, a versione esatta nel catalogo del workspace, usata
  solo da `drain-patterns.ts` (§3.10). _Risposta del 27 novembre 2026._
- **D12 · Masking e ripristino dei token.** Chiusa. Maschere: solo UUID ed esadecimali con `0x`; IP e numeri restano a
  Drain (§3.12). _Risposta del 26 novembre 2026._ Resa con etichette descrittive `<UUID>` e `<HEX>` nei report finali;
  `resolveStaticTokens: true` predefinito per `drain`; ripristino dei token costanti solo per pattern con almeno 2 righe
  (§3.11, §3.12). _Risposta del 27 novembre 2026._
- **D13 · Letture oltre 10.000 righe.** Chiusa. Nessun partizionamento a fette: emissione di avviso esplicito di
  troncamento nel log e analisi condotta sulle prime 10.000 righe scaricate (§3.9). _Risposta del 27 novembre 2026._
