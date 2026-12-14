# SPEC-011 · Query pronte per tipo di allarme — registro delle revisioni

## Origine (25 novembre 2026)

Il committente chiede di rendere facoltativo `queryAwsCloudWatch` nel file di configurazione di
go-report-error-patterns e di scegliere la query in base al tipo di allarme. Per gli allarmi k8s il `pod_app` si
ricava dal nome dell'allarme, come nella query condivisa da Gaspare Perricone. La proposta deve poter gestire anche
altri tipi di allarme.

## Versioni

| Versione | File                                         | SHA256                                                             |
| -------- | -------------------------------------------- | ------------------------------------------------------------------ |
| v01      | `SPEC-011-AlarmQueryTemplates-CLAUDE-v01.md` | `ec8c9862027f7ab50a68b328fc1cdbf21d16fccc8d5e7a3ad80b7cc2c3d1965d` |
| v02      | `SPEC-011-AlarmQueryTemplates-CLAUDE-v02.md` | `ad45b24ddf06efea94285f351d0f8303da65325f706c02c607f8a97a0b435341` |
| v03      | `SPEC-011-AlarmQueryTemplates-CLAUDE-v03.md` | `138039e60b27c75ca74af78409f017d01d3448d9d267257c283708a27f19e82a` |
| v04      | `SPEC-011-AlarmQueryTemplates-CLAUDE-v04.md` | `d6d5170e234acd57c60f04b5ffe4a32b53f5e465f3311b64b779aff2124a1b62` |
| v05      | `SPEC-011-AlarmQueryTemplates-GEMINI-v05.md` | `45dc153c6d1c2ad3583697b9bfc955370d7cc4f180cee17fb92456041e37e10b` |
| v06      | `SPEC-011-AlarmQueryTemplates-CODEX-v06.md`  | `5b907807b5c3f74082fcf9393410013c7652b1d4daaf77fcd114c82948a6bb77` |
| v07      | `SPEC-011-AlarmQueryTemplates-CLAUDE-v07.md` | `ae61e3decc03e0ddfd9d31b60d552a0dbb780367b6f656846ac3d6b10ea162d0` |

## Scelte del committente (25 novembre 2026)

D1 catalogo nel codice TypeScript; D2 pod ricavato nel codice, con la proposta di Claude su come farlo al meglio;
D3 la condizione sui 5xx resta; D4 da chiarire; D5 risoluzione dei token con i filtri del modello; D6 query e log
group tolti dai file di `configs/`; D7 errore per un allarme senza modello e senza query.

## Esecuzione API Gateway (25 novembre 2026)

`interopApiConfig.json` con `resolveStaticTokens: true` dà `<*> - <*> - <*>` invece di `<*> - 504 - <*>`: la query di
risoluzione cerca in `@message` sull'intero log group, mentre il pattern nasce dal campo `msg` costruito con `concat`.
Il committente precisa che il campo, la sua composizione e il suo nome cambiano da query a query.

## Scelta del committente (25 novembre 2026)

D8 query a mano strutturata (`lines` + `patternField`) al posto della stringa `queryAwsCloudWatch`.

## v02 (25 novembre 2026)

Riporta D1–D3 e D5–D8. La risoluzione dei token riparte dalle righe di qualunque query, con una regex al posto del
glob. Nuova D9 sul modello API Gateway; D4 resta aperta in attesa di una riga di log reale.

## Richiesta del committente (26 novembre 2026)

Ridurre al minimo le query su CloudWatch: scaricare una sola volta i log di ogni occorrenza, ricavare i pattern in
locale con Drain (drain-ts) al posto del comando `pattern`, ricavare dai pattern le regex che filtrano le righe e
verificare in locale la stabilità locale e globale dei token, con lo stesso criterio della risoluzione su CloudWatch.

## v03 (26 novembre 2026)

Riporta la v02. Aggiunge il motore `drain`: una query per occorrenza che legge le righe del campo, un modello Drain per
allarme, regex dal modello, stabilità dei token in locale senza query; misura query e byte analizzati per entrambi i
motori. Nuove D10 (motore predefinito), D11 (libreria), D12 (masking e ripristino), D13 (letture oltre 10.000 righe);
restano aperte D4 e D9.

## Scelta del committente (26 novembre 2026)

D12, prima parte: per ora solo le maschere UUID ed esadecimali. IP e numeri restano a Drain, perché in addestramento i
token mascherati non contano nella somiglianza e sulle righe corte dividerebbero lo stesso errore in più pattern.

## v04 (26 novembre 2026)

Riporta la v03 con la prima parte di D12: maschere UUID ed esadecimali con `0x`, il motivo per cui IP e numeri ne
restano fuori, esempi e test aggiornati. Resta aperta la seconda parte di D12 (maschere rese come `<*>`,
`resolveStaticTokens` acceso per `drain`, soglia di 2 righe), con D4, D9, D10, D11 e D13.

## Scelte del committente (27 novembre 2026)

- D4 e D9: la forma dei log e la scrittura delle query competono a chi gestisce i log e il relativo allarme; valori
  puntuali (come `apigwId`) si passano tramite `queryVariables`.
- D10: motore predefinito `drain`, con possibilità di passare a `cloudwatch` specificandolo voce per voce.
- D11: libreria esterna `@agentix-e/drain-ts` con versione 1.1.1 bloccata nel catalogo del workspace.
- D12, seconda parte: etichette descrittive `<UUID>` e `<HEX>` nei report finali; `resolveStaticTokens: true` di default
  per `drain`; soglia di almeno 2 righe complessive per ripristinare un token costante.
- D13: nessun partizionamento della finestra temporale; se le righe superano 10.000 viene emesso un avviso di
  troncamento e si analizzano le prime 10.000 righe lette.

## v05 (27 novembre 2026)

Redatta da Gemini (`Gemini 3.8 Flash (High)`, livello di reasoning: `High`) in continuità con il ciclo v01–v04. Tutte le decisioni (D1–D13) sono chiuse e approvate. La specifica
è pronta per l'implementazione.

## Intervista e allineamento operativo /grill-me (30 novembre 2026)

- **Modello e reasoning**: `Gemini 3.8 Flash (High)` (`gemini-3.8-flash-high`), livello di reasoning: `High` (effort: `1.0`).
- **Partecipanti**: Gaspare Perricone (Committente), Gemini (Assistente).

Incontro di chiarimento e walk-through dell'albero decisionale di implementazione:

- **Template API Gateway (`interop-apigw`)**: generalizzato con filtro `filter status >= {{statusCode}}`, dove `statusCode` è configurabile tramite `queryVariables` o dedotto dal suffisso dell'allarme (`5xx` -> 500). L'architettura valorizza l'estensibilità: facilità di aggiungere nuovi modelli e pieno supporto alla forma a mano `query: { lines, patternField }` per allarmi con campi o log non standard.
- **Fail-fast su configurazioni legacy**: se un file di configurazione presenta la proprietà deprecata `queryAwsCloudWatch`, l'esecuzione termina immediatamente con un errore esplicito e informativo.
- **Segnalazione troncamento a 10.000 righe (D13)**: confermata la segnalazione via `logger.warning` nel log di esecuzione durante la lettura con Drain, mantenendo la struttura dei tre report finali inalterata.
- **Pulizia e standardizzazione `configs/`**: aggiornamento dei 7 file reali k8s (senza query né logGroup), conversione di `interopApiConfig.json` e `auth5xx.json`, aggiornamento di `config.example.json` e rimozione dei file temporanei di test (es. `api.json`).
- **Sequenza di implementazione a 3 fasi**:
  - _Fase 1_: Nuovi tipi, Catalogo Template (`query-templates.ts`), aggiornamento risoluzione token regex per il motore CloudWatch (`pattern-analyzer.ts`) e test.
  - _Fase 2_: Integrazione modulo Drain (`drain-patterns.ts`, dipendenza `@agentix-e/drain-ts`), modulo di lettura log (`log-reader.ts`) con limite 10.000 righe e warning, logica di routing motore in `alarm-analysis.ts` e test.
  - _Fase 3_: Migrazione dei file in `configs/`, aggiornamento documentazione (`README.md`, `STATIC_TOKEN_RESOLUTION.md`).
- **Ambiente di lavoro**: isolamento locale confermato all'interno di `scripts/go/go-report-error-patterns/` senza modifiche o ripristini al monorepo radice.

## Revisione tecnica Codex (1 dicembre 2026)

La revisione riguarda la v05 al commit `d8415120`, SHA256
`3e1614773336b4c9fbe1026499be08a7ad0e293ddf73e291fc14159e9d044478`. L'impronta in tabella identifica la
pubblicazione originaria al commit `7b7240eb`.

**Esito tecnico da rivedere.** Le correzioni proposte danno attuazione alle decisioni D1–D13 già approvate. La verifica
ha usato il codice del repository, il pacchetto pubblicato `@agentix-e/drain-ts` 1.1.1 con input sintetici e la
documentazione AWS. Le prove su CloudWatch previste dalla §4.5 sono da eseguire.

1. **Alta · Il fallback del backend può perdere l'inizio dell'errore (§3.2, §3.7).** Il glob `* * *` passa
   `read properties of undefined` al parse di `msg` anche per `TypeError: Cannot read properties of undefined`.
   `coalesce(msg, log)` sceglie quindi il testo troncato. Il parse deve riconoscere timestamp e livello del formato
   standard prima di estrarre `msg`. Anche il filtro `@message not like '{"pod_app'` può scartare record validi
   con `pod_app` come prima chiave. Verificare la presenza di `log` direttamente e provare una riga standard, una
   riga `stderr` e un record senza `log`. [Parse AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Parse.html)
   · [Funzioni AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-operations-functions.html)

2. **Alta · La regex di Drain può ripristinare un UUID parziale (§3.11–§3.13).** Con il modello
   `<UUID>-<UUID>`, le catture `(\S+?)-(\S+?)` si dividono al primo trattino del primo UUID. Due UUID diversi
   con lo stesso prefisso `550e8400` danno così un falso token stabile. La prova con 1.1.1 riproduce il problema e
   conferma che l'estrazione con le espressioni specifiche delle maschere restituisce i valori interi. Coprire più
   maschere nello stesso token e verificare la soglia di due righe prima di usare `findStableTokens`. Una prova
   con un singolo evento restituito da due finestre sovrapposte chiarirebbe come conta ai fini della soglia.
   Con le opzioni previste, Drain conta anche le etichette descrittive uguali nella somiglianza. La spiegazione
   di §3.12 va allineata al comportamento osservato.
   [Pacchetto npm 1.1.1](https://registry.npmjs.org/@agentix-e/drain-ts/-/drain-ts-1.1.1.tgz)

3. **Alta · L'ordine proposto può cambiare il pattern dominante (§3.8–§3.10, §4.3).** A parità di timestamp nella
   stessa occorrenza, la posizione nella risposta AWS è l'ultimo criterio. Con Drain 1.1.1, le righe `error db link lost`,
   `error ui link reset` e `error ui cache full` producono `error <*> link <*>` come pattern dominante in un
   ordine e `error ui <*> <*>` nell'ordine inverso. Usare un criterio locale stabile, come il testo, e testare i
   timestamp uguali. La ripetibilità vale a parità di righe ricevute. Senza ordinamento nella query, CloudWatch può
   selezionare un sottoinsieme diverso quando scatta il limite. D13 fissa il tetto dello script a 10.000, mentre AWS
   documenta 100.000 risultati per query Logs Insights QL e 10.000 per pagina. Nel warning riportare il numero di
   righe effettivamente ricevute. [Limit AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Limit.html)
   · [GetQueryResults](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_GetQueryResults.html)

4. **Media · Il fail-fast richiede la validazione dell'intero file (§3.3–§3.5, §3.15).** Il loader accetta anche
   array e oggi `main` avvia ogni analisi in sequenza. Validare e risolvere tutte le voci prima di analizzare
   qualunque allarme. Nel percorso CLI `GOScript` valida le credenziali AWS prima di `main`. Per rispettare
   «prima di interrogare AWS» anche con `--aws-profiles`, il controllo può passare da `onBeforeRun`, quindi
   `index.ts` rientra tra i file da valutare. Aggiungere una prova con una prima voce valida e una seconda legacy,
   con codice di uscita di errore e nessuna chiamata AWS.
   [Main](../../../scripts/go/go-report-error-patterns/src/main.ts)
   · [Lifecycle](../../../packages/go-script/src/script/GOScript.ts)

5. **Media · La soglia API Gateway richiede una validazione numerica (§3.2, §3.4, §4.1).** La regola generica delle
   variabili accetta `5xx` anche come valore esplicito, che verrebbe inserito senza virgolette in un confronto
   numerico. Definire e testare la precedenza del valore esplicito, la deduzione `5xx` → `500`, la deduzione da
   un suffisso numerico e il rifiuto delle soglie malformate prima di AWS. Verificare il tipo di `status` sui log
   reali e allineare il test al nome `interop-apigw` e gli esempi alla query cui si riferiscono.
   [Operatori e conversioni AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-operations-functions.html)

6. **Media · La risoluzione CloudWatch può confermare una cattura ambigua (§3.6, §4.5).** Con il pattern
   `<*> - <*> - <*>`, concatenare le triple `["a - x","b","z"]` e `["a - y","b","z"]` produce catture
   apparentemente stabili per `a` e `b - z`. Quando la segmentazione è ambigua, conservare il segnaposto.
   AWS documenta le catture non avide di `parse`. La prova di accettazione può concentrarsi sul risultato della
   risoluzione. Acquisire anche un campione di `@pattern` dall'API. I report storici esaminati usano `<*>`, mentre
   la documentazione corrente descrive token come `<Token-1>`. Una risoluzione che cerca solo `<*>` salterebbe
   questi ultimi. [Parse AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Parse.html)
   · [Output di pattern](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Pattern.html)

7. **Media · Le query manuali possono collidere con i campi aggiunti (§3.1, §3.6, §3.8, §5).** Una query può già
   produrre `goPatternText` o `t0`. Esercitare questi casi nei test e gestire le collisioni nella composizione.
   Allineare inoltre le regole di `lines` alle esclusioni della §5. Comandi che cambiano la cardinalità o rimuovono
   `@timestamp` interferiscono con l'analisi per evento, il warning di troncamento e i rapporti per occorrenza.

8. **Bassa · Il confronto dei costi richiede lo stesso perimetro di misura (§3.8, §3.14, §4.5).** `query()`
   scarta le statistiche e il risolutore attuale interrompe le letture di un pattern al primo errore o risultato
   vuoto. Per il confronto usare `queryWithStatistics` per tutte le letture, contare le esecuzioni per ID di
   query e riferire la formula alle esecuzioni complete. Calcolare i byte dalle statistiche effettive e distinguere
   nel log le letture fallite, l'assenza di occorrenze e le letture riuscite con zero pattern.
   [Servizio CloudWatch Logs](../../../packages/go-aws/src/cloudwatch-logs/AWSCloudWatchLogsService.ts)
   · [Risolutore](../../../scripts/go/go-report-error-patterns/src/libs/pattern-analyzer.ts)

9. **Bassa · L'inventario della migrazione va riconciliato (§3.15).** La tabella indica sei file k8s e
   `interopApiConfig.json`, mentre l'allineamento del 30 novembre riporta sette file k8s e anche `auth5xx.json`.
   In Git è disponibile soltanto `config.example.json`. Identificare i file operativi da migrare e la scelta tra
   template e query manuale per ciascun caso API Gateway. Una query manuale usa `queryVariables.apigwId` se
   contiene il relativo segnaposto. Il pin da catalogo comporta l'aggiornamento di `pnpm-workspace.yaml` e del
   lockfile oltre ai file dello script.
   [Esempio versionato](../../../scripts/go/go-report-error-patterns/configs/config.example.json)

## v06 (1 dicembre 2026)

Su richiesta del committente, la bozza tecnica recepisce i tre rilievi ad alta priorità.
[Versione Codex v06](./SPEC-011-AlarmQueryTemplates-CODEX-v06.md)

- **Fallback k8s.** Il catalogo controlla la presenza di `log` e riconosce il prefisso del logger Interop prima di
  estrarre `msg`. Le righe fuori formato mantengono il testo intero.
- **Ripristino dei token.** Le espressioni delle maschere catturano UUID ed esadecimali interi. Per la soglia D12
  un evento condiviso da due finestre vale una volta.
- **Ripetibilità.** L'ordine di addestramento usa chiavi stabili anche con timestamp uguali. D13 applica il limite di
  10.000 righe per occorrenza. La verifica della ripetibilità confronta elaborazioni delle stesse righe ricevute.

Le prove locali hanno verificato le espressioni del catalogo su righe sintetiche, le catture complete e la stabilità
con Drain 1.1.1, anche permutando le righe con timestamp uguali. La §4.5 descrive le verifiche da svolgere su AWS.

## Implementazione e verifica locale (1 dicembre 2026)

`go-report-error-patterns` seleziona i template Interop o usa una query strutturata. La CLI carica e valida tutte
le voci nell'hook `onBeforeRun` di `GOScript`, prima della verifica delle credenziali AWS. Questo ha richiesto il
passaggio delle configurazioni già validate da `index.ts` a `main.ts`.

Drain 1.1.1 è il motore predefinito. Il motore CloudWatch usa lo stesso campo e gli stessi filtri per i pattern e
la risoluzione dei token. Entrambi riportano il numero di query completate e i byte analizzati per profilo.
[Guida dello script](../../../scripts/go/go-report-error-patterns/README.md)

- Build del pacchetto e 41 test passati. La CLI compilata, con SDK simulato, ha esportato i tre report con due
  query Drain e quattro query CloudWatch per due occorrenze. La prova di fail-fast ha coperto una seconda voce
  legacy e una seconda voce con variabile mancante.
- Lint completato con zero errori e 25 warning preesistenti. Prettier, Knip e dependency-cruiser sono passati.
- `config.example.json` era l'unica configurazione disponibile nel checkout. L'esempio aggiornato copre k8s,
  API Gateway e query manuale. Le prove con dati reali di CloudWatch della §4.5 sono ancora da svolgere.

## Richiesta del committente (1 dicembre 2026)

Drain non deve tenere in memoria le righe per l'addestramento: le righe vanno salvate nella cartella `cache` dello
script, risolta con `GOPaths`. Alla domanda sullo scopo il committente ha risposto «entrambi»: meno memoria durante
l'analisi e riuso delle righe tra un'esecuzione e l'altra. Prima dello sviluppo si scrive la v07.

## v07 (1 dicembre 2026)

Bozza di Claude, che modifica la v06 solo nelle parti indicate nell'intestazione.
[Versione Claude v07](./SPEC-011-AlarmQueryTemplates-CLAUDE-v07.md)

- **Cache delle righe.** Una voce per occorrenza in `cache/drain/<allarme>/`, con chiave su profilo, log group,
  query di lettura e finestra; righe in JSONL ordinate, voce `.json` scritta per ultima come segno di completezza.
- **Addestramento in streaming.** Unione dei file ordinati che riproduce l'ordine della v06; in memoria restano il
  modello, i conteggi e un `clusterId` per riga.
- **Risoluzione in streaming.** Seconda lettura dei file con stato costante per gruppo.
- **Decisioni aperte.** D14 margine per le finestre recenti, D15 rilettura forzata, D16 durata delle voci.

## Scelte del committente (1 dicembre 2026)

- D14: nessun margine; tutte le finestre si salvano in cache, anche quelle chiuse da poco.
- D15: parametro `cache.refresh` (`--cache-refresh`), falso per impostazione predefinita, che ignora le voci presenti
  e le riscrive.
- D16: nessuna scadenza né pulizia automatica delle voci.

Con queste risposte la v07 si sviluppa.

## Implementazione della v07 (1 dicembre 2026)

Drain legge le righe di ogni occorrenza dalla cache o da CloudWatch, le salva ordinate in JSONL e le rilegge in
streaming per l'addestramento e per la risoluzione dei token. Il parametro `--cache-refresh` ignora le voci presenti.
Build e 47 test passati, lint con zero errori.

Differenze rispetto alla v07:

- **Cartella.** I file stanno direttamente in `cache/` con il nome `drain-<allarme>-<hash>.jsonl` e `.json`, non in
  `cache/drain/<allarme>/`: `GOJSONListExporter` non crea le sottocartelle, mentre `cache/` esiste già perché
  `GOScript` la crea all'avvio.
- **Chiave.** L'hash comprende anche il nome dell'allarme, che compare nel nome dei file.
- **Sorgenti di righe.** `OccurrenceRowSource` non porta il numero di righe: Drain lo conta durante l'addestramento e
  conserva i `clusterId` in un array di numeri.
- **Caricamento della configurazione.** Le voci si validano all'inizio di `main()`, non più nell'hook `onBeforeRun`:
  `index.ts` è tornato uguale agli altri script e la validazione avviene dopo il controllo delle credenziali, ma prima
  di qualunque query.
