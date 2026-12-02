# go-report-error-patterns

> Versione: 1.0.0 | Autore: Team GO - Gestione Operativa

Script per analizzare le occorrenze di attivazione di allarmi AWS CloudWatch ed estrarre i relativi pattern di errore dominanti e ricorrenti dai CloudWatch Logs tramite pattern analysis mirata sui datapoint di violazione.

## Indice

- [Funzionalità](#funzionalità)
- [Prerequisiti](#prerequisiti)
- [Configurazione](#configurazione)
- [Utilizzo](#utilizzo)
- [Output](#output)
- [Troubleshooting](#troubleshooting)

## Funzionalità

- **Ispezione storico allarmi**: interroga lo storico delle transizioni di stato verso `ALARM` in un arco temporale configurabile (`AWSCloudWatchAlarmsService.describeAlarmStateTransitions`).
- **Finestra temporale automatica e mirata**: calcola dinamicamente l'intervallo temporale `[queryStartTime, queryEndTime]` a partire dai datapoint valutati nella transizione (`newState.stateReasonData`: `startDate`, `period` ed `evaluatedDatapoints`, ognuno dei quali copre un periodo dal proprio timestamp), minimizzando il volume di log scansionati.
- **Espansione finestra configurabile**: possibilità di configurare un margine temporale simmetrico prima e dopo la finestra calcolata tramite il parametro `timeWindowExtraSeconds`.
- **Query per tipo di allarme.** Il catalogo seleziona log group, filtri e campo da analizzare per gli allarmi Interop.
  Per gli altri allarmi si può fornire una query strutturata.
- **Due motori.** Drain scarica le righe con una query per occorrenza e calcola i pattern in locale. Il motore
  `cloudwatch` usa il comando nativo `pattern`.
- **Sistema di report modulari**:
  - **Report A — Dominant Pattern**: individua il pattern con il `ratio (%)` massimo per ciascuna occorrenza e calcola la frequenza con cui ciascun pattern è risultato la causa dominante dell'allarme.
  - **Report B — Pattern Coverage**: misura la trasversalità dei pattern contando in quante occorrenze distinte ciascun pattern è comparso nei log analizzati.
  - **Report C — Tied Pattern Combinations**: traccia le occorrenze con pareggi (pattern con ratio (%) massimo equivalente) e aggrega le combinazioni ricorrenti di pattern in pareggio.
- **Flessibilità di profiling**: lo script cerca ogni allarme su tutti i profili passati con `--aws-profiles`; la proprietà `profile` del file di configurazione limita un allarme a uno di quei profili.
- **Risoluzione dei token statici.** Drain verifica i valori sulle righe già scaricate. CloudWatch può eseguire query
  aggiuntive per la stessa verifica. [Risoluzione dei token](STATIC_TOKEN_RESOLUTION.md)
- **Output dettagliato**: rendering tabellare a console, esportazione automatica dei report in file JSON strutturati e indentati e una pagina HTML che li raccoglie tutti.

## Prerequisiti

### Software Richiesto

| Software   | Versione Minima | Note                                        |
| ---------- | --------------- | ------------------------------------------- |
| Node.js    | >= 22.14.0      | Definito in `package.json` (`engines`)      |
| pnpm       | >= 10.28.0      | Definito in `package.json` (`engines`)      |
| TypeScript | >= 6.0.0        | Incluso nel catalogo del workspace monorepo |

### Account e Permessi

- [ ] Accesso ad account AWS con permessi IAM minimi necessari:
  - `cloudwatch:DescribeAlarmHistory` (lettura cronologia transizioni e dettagli datapoint)
  - `logs:StartQuery`, `logs:GetQueryResults`, `logs:DescribeLogGroups`, `logs:StopQuery` (esecuzione e recupero risultati query CloudWatch Logs Insights)

### Credenziali AWS

Prima dell'esecuzione, autenticarsi con il profilo desiderato tramite AWS CLI:

```bash
aws sso login --profile [nome-profilo]
```

## Configurazione

### Parametri CLI

| Parametro               | Alias       | Tipo     | Obbligatorio | Default       | Descrizione                                                                                    |
| ----------------------- | ----------- | -------- | ------------ | ------------- | ---------------------------------------------------------------------------------------------- |
| `--config-file`         | `-f`, `-cf` | string   | Sì           | -             | Percorso del file JSON di configurazione dell'analisi.                                         |
| `--aws-profiles`        | `-aps`      | string[] | Sì           | -             | Elenco profili AWS SSO separati da virgola. Il `profile` di un allarme deve essere tra questi. |
| `--cache-refresh`       | `-cr`       | boolean  | No           | `false`       | Con Drain ignora le righe in cache, rilegge da CloudWatch e riscrive la cache.                 |
| `--report-html-enabled` | `-rhe`      | boolean  | No           | `true`        | Scrive il report HTML accanto ai JSON; `--report-html-enabled=false` lo disattiva.             |
| `--report-html-file`    | `-rhf`      | string   | No           | `report.html` | Nome del report HTML nella cartella di output: senza cartelle, diverso dai JSON e dal log.     |

### Variabili d'Ambiente

| Variabile     | Descrizione                         | Esempio        |
| ------------- | ----------------------------------- | -------------- |
| `AWS_PROFILE` | Profilo AWS predefinito di fallback | `prod-account` |
| `AWS_REGION`  | Regione AWS predefinita             | `eu-south-1`   |

### File di Configurazione

Passare il file JSON con `--config-file`. Un percorso relativo viene cercato in
`data/go-report-error-patterns/configs/` e poi in `configs/` dello script. Il file può contenere un allarme o un
array di allarmi. [Configurazione di esempio](configs/config.example.json)

| Proprietà                                      | Tipo                         | Descrizione                                                                                                               |
| ---------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `alarmName`                                    | string                       | Nome dell'allarme CloudWatch. Obbligatorio.                                                                               |
| `alarmHistoryStartDate`, `alarmHistoryEndDate` | string ora ISO oppure number | Estremi obbligatori dell'intervallo storico. I timestamp numerici possono essere in secondi o millisecondi.               |
| `logGroup`                                     | string                       | Obbligatorio con `query`. Indicandolo con un template si sostituisce il log group del catalogo.                           |
| `query`                                        | object                       | Query manuale con `lines` e `patternField`.                                                                               |
| `queryTemplate`                                | string                       | ID del modello da usare.                                                                                                  |
| `queryVariables`                               | object                       | Valori da interpolare nelle righe e nel log group.                                                                        |
| `patternEngine`                                | string                       | `drain` per l'analisi locale, `cloudwatch` per il comando nativo. Il valore predefinito è `drain`.                        |
| `resolveStaticTokens`                          | boolean                      | Predefinito a `true` con Drain e a `false` con CloudWatch.                                                                |
| `profile`                                      | string                       | Limita l'allarme a questo profilo, che deve essere tra quelli di `--aws-profiles`.                                        |
| `timeWindowExtraSeconds`                       | number                       | Margine in secondi su entrambi i lati della finestra. Il valore predefinito è `0`. `bufferSeconds` è il precedente alias. |

#### Selezione della query

La query manuale ha precedenza su `queryTemplate`. Se entrambi i campi sono assenti, lo script seleziona
il primo modello compatibile con il nome dell'allarme.

- `interop-k8s-frontend` e `interop-k8s-backend` ricavano `podApp` ed `env` dal nome. Il backend usa il messaggio
  estratto dal formato del logger Interop e conserva l'intera riga per formati diversi.
- `interop-apigw` ricava l'ambiente e la soglia dal nome. Passare `apigwId` in `queryVariables`. Il suffisso
  `5xx` produce la soglia `500`. Un suffisso numerico o `queryVariables.statusCode` fornisce la soglia per
  `filter status >= {{statusCode}}`.

`queryVariables` prevale sui valori ricavati dal nome. I segnaposto hanno la forma `{{nome}}`. I valori
possono contenere lettere ASCII, cifre, punti, underscore, trattini e barre. Con un template esplicito il cui
schema non riconosce il nome, fornire le variabili richieste dal modello.

Per migrare `queryAwsCloudWatch`, rimuovere la proprietà e usare il riconoscimento automatico oppure fornire
`query` e `logGroup`. In `query.lines` inserire un comando per riga con i filtri e la costruzione del campo. Lo
script aggiunge il comando finale in base al motore. Un eventuale `|` iniziale viene rimosso. Impostare
`query.patternField` sul campo da analizzare, ad esempio `@message` o un alias di `fields`.

```json
{
  "alarmName": "service-a-5xx",
  "logGroup": "/aws/ecs/service-a",
  "alarmHistoryStartDate": "2026-11-01T00:00:00Z",
  "alarmHistoryEndDate": "2026-11-03T23:59:59Z",
  "query": {
    "lines": ["filter @message like /ERROR/"],
    "patternField": "@message"
  }
}
```

Lo script valida tutte le voci prima di interrogare CloudWatch. Una proprietà legacy o un allarme senza query
risolvibile termina l'esecuzione con un messaggio diagnostico.

#### Volume di log e ripetibilità

Con Drain ogni occorrenza restituisce fino a 10.000 righe. Quando CloudWatch segnala più righe corrispondenti
o lascia pagine non lette, lo script registra il troncamento, lo salva nella cache insieme alle righe e analizza le
righe ricevute. A parità di eventi ricevuti, l'ordinamento locale
produce gli stessi pattern anche se cambia l'ordine della risposta. Il log riporta il numero di query completate
e i byte analizzati per ogni profilo.

#### Cache delle righe

Con Drain le righe di ogni occorrenza si salvano nella cartella `cache` dello script
(`data/go-report-error-patterns/cache/`, oppure `GO_CACHE_DIR`), in due file `drain-<allarme>-<hash>`: le righe in
`.jsonl` e i dati della lettura in `.json`. L'hash dipende da profilo, regione, allarme, log group, query di lettura e
finestra. Un'esecuzione successiva sulla stessa lettura usa i file e non interroga CloudWatch: il log scrive
«righe dalla cache» e le query non vengono contate. L'addestramento e la risoluzione dei token rileggono i file in
streaming, senza tenere in memoria tutte le righe.

Le voci non scadono e non vengono cancellate in automatico. Per rileggere da CloudWatch usare `--cache-refresh`
oppure cancellare i file `drain-<allarme>-*` dalla cartella.

### Priorità di Configurazione

1. Parametri CLI (`--aws-profiles`, `--config-file`)
2. Campo `profile` del singolo allarme, che sceglie uno dei profili di `--aws-profiles`
3. Variabili d'ambiente AWS (`AWS_PROFILE`, `AWS_REGION`)
4. Valori di default (es. `timeWindowExtraSeconds: 0`)

## Utilizzo

### Modalità Development (via pnpm/tsx)

```bash
# Dalla root del monorepo tramite shortcut
pnpm go:report:error:patterns:dev -- --config-file config.json --aws-profiles prod-account

# Dalla root con pnpm filter
pnpm --filter=go-report-error-patterns dev --config-file config.json --aws-profiles prod-account

# Dalla cartella dello script
pnpm dev --config-file config.json --aws-profiles prod-account

# Con specifica profili AWS via CLI
pnpm dev --config-file config.json --aws-profiles prod-account,dev-account
```

### Modalità Production (build + node)

```bash
# Dalla root del monorepo
pnpm go:report:error:patterns:build
pnpm go:report:error:patterns:prod -- --config-file config.json --aws-profiles prod-account

# Dalla cartella dello script
pnpm build
pnpm start -- --config-file config.json --aws-profiles prod-account
```

### Modalità Standalone

```bash
# Esecuzione diretta del bundle compilato
node dist/index.js --config-file config.json --aws-profiles prod-account
```

### Esempi Pratici

```bash
# Esempio 1: Allarmi con "profile" nel JSON, che deve essere tra i profili passati
pnpm dev --config-file config.json --aws-profiles prod-account,dev-account

# Esempio 2: Esecuzione indicando i profili AWS tramite CLI
pnpm dev --config-file config.json --aws-profiles prod-account

# Esempio 3: Utilizzo degli alias brevi dei parametri
pnpm dev -cf config.json -aps prod-account
```

## Output

### Formato Report

Durante l'esecuzione, lo script genera output su console e salva 3 file JSON nella cartella di output dell'esecuzione:

- **Dominant Pattern Report**: `report-dominant-pattern.json`  
  Contiene l'elenco dei pattern risultati dominanti (maggior ratio (%) in ciascuna occorrenza), il numero di volte che ciascuno è risultato dominante, la percentuale sul totale delle occorrenze e la segnalazione di eventuali pareggi (`hasTies`).
- **Pattern Coverage Report**: `report-pattern-coverage.json`  
  Contiene la misura di trasversalità dei pattern: per ogni pattern rilevato, indica il numero di occorrenze distinte in cui è comparso e la relativa percentuale sul totale delle occorrenze.
- **Tied Pattern Combinations Report**: `report-tied-pattern-combinations.json`  
  Riepiloga le combinazioni di pattern che hanno condiviso il ratio (%) massimo nelle stesse occorrenze. Qualora non si siano verificati pareggi, il report include un messaggio esplicativo.

### Report HTML

Accanto ai JSON lo script scrive `report.html` (il nome si cambia con `--report-html-file`, la pagina si disattiva
con `--report-html-enabled=false`). È una pagina unica, senza file esterni né JavaScript, che si apre nel browser e
si può allegare così com'è:

- in testa la data di generazione e il numero di allarmi, profili e occorrenze, poi un indice se le sezioni sono più
  di una;
- una sezione per ogni allarme e profilo, con l'intervallo dello storico, il motore, la query o il modello usato, il
  log group e gli indicatori (occorrenze, con e senza pattern, in pareggio);
- i tre report in tabelle con le percentuali anche come barre; la metodologia di ciascuno è in un riquadro
  richiudibile;
- i pattern interi, mai troncati, con i segnaposto `<*>`, `<UUID>` e `<HEX>` evidenziati.

La pagina segue il tema chiaro o scuro del sistema e ha uno stile di stampa, utile anche per salvarla in PDF. I JSON
non cambiano: il contesto dell'analisi compare solo nell'HTML.

### Esempio Output Console

```
╭─────────────────────────────────────────╮
│  go-report-error-patterns v1.0.0        │
│  Team GO - Gestione Operativa           │
╰─────────────────────────────────────────╯

► Starting Go Report Error Patterns
  Analisi configurazione per allarme: "service-a-5xx"
  Intervallo ricerca allarme: 2026-11-01T00:00:00.000Z -> 2026-11-03T23:59:59.000Z
  Query manuale
  Log Group: /aws/ecs/service-a

► Esecuzione su profilo AWS: prod-account
  Recupero transizioni di stato dell'allarme "service-a-5xx"...
  Trovate 10 transizioni verso ALARM.
  Motore dei pattern: drain
  [1/10] Lettura righe per allarme delle 2026-11-01T10:15:00.000Z (finestra: 2026-11-01T10:13:30.000Z -> 2026-11-01T10:15:30.000Z)...
    -> 430 righe (3.4 MB analizzati).
  ...
  Pattern estratti con Drain: 3 su 4310 righe.
  Query eseguite: 10 · byte analizzati: 34 MB

► Report Dominant Pattern - Profilo: prod-account
  Nome allarme: service-a-5xx
  Metodologia: Per ogni occorrenza dell'allarme, viene identificato il pattern con il valore di ratio più alto (percentuale di presenza nei log analizzati per quella finestra temporale)...
  Numero totale di occorrenze allarme: 10
  Occorrenze con pattern nei log: 9
  Occorrenze senza pattern nei log: 1

  ┌───┬──────────────────────────────────────────┬─────────────────┬─────────────────┬──────┐
  │ # │ Pattern                                  │ Volte dominante │ % su occorrenze │ Note │
  ├───┼──────────────────────────────────────────┼─────────────────┼─────────────────┼──────┤
  │ 1 │ Connection timeout to database           │ 7               │ 70.00%          │      │
  │ 2 │ NullPointerException in payment service  │ 2               │ 20.00%          │ *    │
  └───┴──────────────────────────────────────────┴─────────────────┴─────────────────┴──────┘
  * = selezionato in presenza di pareggio (vedi Report C per il dettaglio)

► Report Pattern Coverage - Profilo: prod-account
  Nome allarme: service-a-5xx
  Metodologia: Per ogni pattern trovato, viene contato in quante occorrenze distinte dell'allarme è comparso, indipendentemente dal suo ratio in quella specifica occorrenza...
  Numero totale di occorrenze allarme: 10
  Occorrenze con pattern nei log: 9
  Occorrenze senza pattern nei log: 1

  ┌───┬──────────────────────────────────────────┬─────────────────────────┬─────────────────┐
  │ # │ Pattern                                  │ Occorrenze con presenza │ % su occorrenze │
  ├───┼──────────────────────────────────────────┼─────────────────────────┼─────────────────┤
  │ 1 │ Connection timeout to database           │ 9                       │ 90.00%          │
  │ 2 │ Connection refused                       │ 6                       │ 60.00%          │
  │ 3 │ NullPointerException in payment service  │ 2                       │ 20.00%          │
  └───┴──────────────────────────────────────────┴─────────────────────────┴─────────────────┘

► Report Tied Pattern Combinations - Profilo: prod-account
  Nome allarme: service-a-5xx
  Metodologia: Dettaglia le occorrenze in cui più pattern hanno condiviso il ratio massimo (pareggio), rendendo ambigua la selezione del pattern dominante nel Report A...
  Numero totale di occorrenze allarme: 10

  ┌───┬────────────────────────────────────────────────────────┬────────────┬─────────────────┐
  │ # │ Pattern in pareggio                                    │ Occorrenze │ % su occorrenze │
  ├───┼────────────────────────────────────────────────────────┼────────────┼─────────────────┤
  │ 1 │ NullPointerException in payment service + Auth timeout │ 2          │ 20.00%          │
  └───┴────────────────────────────────────────────────────────┴────────────┴─────────────────┘

  Report JSON salvato in: /path/to/output/report-dominant-pattern.json
  Report JSON salvato in: /path/to/output/report-pattern-coverage.json
  Report JSON salvato in: /path/to/output/report-tied-pattern-combinations.json

✓ Analisi dei pattern completata con successo.
```

## Troubleshooting

### Problemi Comuni

#### Errore: "AWS credentials not found" o sessione SSO scaduta

**Causa**: Mancata configurazione delle credenziali o sessione SSO scaduta.

**Soluzione**:

```bash
aws sso login --profile [nome-profilo]
```

#### Errore: "Il profilo ... dell'allarme ... non è tra quelli di --aws-profiles"

**Causa**: Il campo `profile` dell'allarme nel file di configurazione indica un profilo che non è stato passato con
`--aws-profiles` (o `-aps`). I client AWS dello script conoscono solo i profili passati da riga di comando.

**Soluzione**: Aggiungere il profilo a `--aws-profiles <profilo-1>,<profilo-2>` oppure correggere `profile` nel file JSON.

#### Errore: "Invalid date format"

**Causa**: I valori `alarmHistoryStartDate` o `alarmHistoryEndDate` contengono una stringa non interpretabile come data.

**Soluzione**: Usare il formato standard ISO 8601 (es. `2026-11-01T00:00:00Z`) o un timestamp numerico in millisecondi.

#### Errore: "Module not found" o build non allineata

**Causa**: Dipendenze monorepo non collegate o codice TypeScript non compilato.

**Soluzione**:

```bash
pnpm install
pnpm build:common
pnpm --filter=go-report-error-patterns build
```

#### Un segnaposto rimane nel report con `resolveStaticTokens: true`

La risoluzione sostituisce un segnaposto solo quando il valore è confermato in tutte le occorrenze del pattern.
Con Drain servono almeno due eventi distinti, identificati da `@ptr`. [Risoluzione dei token](STATIC_TOKEN_RESOLUTION.md)

### Debug Mode

```bash
# Esecuzione con log di debug
DEBUG=* pnpm dev --config-file config.json --aws-profiles prod-account

# Type-check TypeScript senza compilare
pnpm exec tsc --noEmit
```

---

**Ultima modifica**: 2026-11-24  
**Maintainer**: Team GO - Gestione Operativa
