# @pagopa/go-runbook

## 1.0.0-next.16

### Minor Changes

- [#344](https://github.com/pagopa/go-automation/pull/344) [`1f590af`](https://github.com/pagopa/go-automation/commit/1f590aff88abbe497e324d35b428e6e6c61f8e84) - Nuovo runbook pn-b2bAuthorizerLambda-LogInvocationErrors-Alarm: riconosce il TypeError di JSON.stringify() su un oggetto con riferimento circolare, nelle varianti ClientRequest e Socket.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`dc44670`](https://github.com/pagopa/go-automation/commit/dc44670b09b443d524ccee4de642e0d061fe62d7) - Nuovo runbook pn-bff-WEB-noextension-UserConsents-comp-5xx-ApiGwAlarm: riconosce nei log di pn-bff l'errore di connessione verso un microservizio interno, i retry esauriti per read timeout e il timeout sulla GET dei consensi TOS, oltre ai casi comuni dell'authorizer.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`82ab1c9`](https://github.com/pagopa/go-automation/commit/82ab1c9d584dcc99a40c447ba9869a313c95406f) - Nuovo runbook per l'allarme pn-delivery-versioning-v1v21-sendnewnotification-lambda-LogInvocationErrors-Alarm: legge solo ciò che l'allarme conta (righe FATAL e invocazioni fallite) e riconosce il timeout sporadico della Lambda nella chiamata a pn-delivery. Il toolkit SEND esporta CloudWatchLogsQueryStep, per i runbook che usano una query degli errori propria.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`96a97f6`](https://github.com/pagopa/go-automation/commit/96a97f6893408905be46861e9153aa31d4081bb6) - Nuovo runbook per l'allarme pn-legalConservationStarter-LogInvocationErrors-Alarm: riconosce l'host di CSost non risolto che manda la Lambda in timeout e il timeout di connessione verso CSost di Konecta, con o senza il timeout della Lambda, e legge l'ora che precede l'allarme. Nelle Lambda con log JSON le righe di piattaforma del runtime restano nell'invocazione a cui si riferiscono, non prendono il posto del messaggio d'errore e il loro `platform.report` dà durata e memoria dell'invocazione; i runbook Lambda possono dichiarare una finestra di analisi propria.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`05fbf7c`](https://github.com/pagopa/go-automation/commit/05fbf7c092bffb747fcc78ab3742462bcd854b8d) - Nuovo runbook per l'allarme pn-legalConservationStarter-CSost-downstream-detection-Alarm: riconosce l'errore del servizio CSost di Konecta, il timeout E_GEN_9999 e il 503 con pagina HTML. Le Lambda che scrivono log in JSON ora si ricostruiscono per requestId, e il timeout della Lambda si riconosce solo dai segnali del runtime, non più dalla parola «timeout» in un messaggio applicativo.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`95a4129`](https://github.com/pagopa/go-automation/commit/95a4129979c26fb8c1e683d25b2c9b8dbf3a4b46) - Nuovo runbook pn-oidc-api-ErrorAlarm: riconosce il parametro Origin mancante, lo stato OIDC non trovato e l'origin non consentito, leggendo i log di pn-oidcLambda per integrationRequestId. Il toolkit API Gateway accetta ora una Lambda di integrazione (`integrationLambda`) al posto del microservizio di ingresso, e la lettura dei log Lambda per richiesta (`QueryApiGwLambdaLogsStep`) è condivisa.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`5571c27`](https://github.com/pagopa/go-automation/commit/5571c279a3fba5893444b9e674031be2095a4a71) - Nuovo runbook k8s-interop-be-tenant-process-errors: riconosce l'evento duplicato su events_stream_id_version_key, l'errore nel recupero della chiave pubblica, la connessione chiusa durante l'invio dei messaggi, la connessione terminata da un comando amministrativo, il timeout del lock Kafka, il membro non riconosciuto dal coordinator Kafka (prod) e i JSON non validi nelle richieste (test e prod).

### Patch Changes

- [#344](https://github.com/pagopa/go-automation/pull/344) [`e386a17`](https://github.com/pagopa/go-automation/commit/e386a17702ea8d21d6239782275bd2f8f800bf33) - Aggiorna i client AWS SDK alla 3.1195.0 in go-aws e go-runbook.

- [#344](https://github.com/pagopa/go-automation/pull/344) [`87e16a5`](https://github.com/pagopa/go-automation/commit/87e16a5cbd6d306e1ef753e5bfd2b5d56913facc) - Nel runbook k8s-interop-be-one-trust-notices-errors-prod l'analisi dell'errore SSL riporta che il legame con l'allarme resta da approfondire, l'errore SSL non si confonde più con un TypeError e la card PIN-6760 è tra i riferimenti.
- Updated dependencies [[`e386a17`](https://github.com/pagopa/go-automation/commit/e386a17702ea8d21d6239782275bd2f8f800bf33)]:
  - @pagopa/go-aws@1.0.0-next.14

## 1.0.0-next.15

### Patch Changes

- Updated dependencies [[`aa89d43`](https://github.com/pagopa/go-automation/commit/aa89d43b17f478d71883896fb9febe48a65b4501), [`9eda180`](https://github.com/pagopa/go-automation/commit/9eda18084507e659f4003f1462dc609b8e4d0c0c)]:
  - @pagopa/go-aws@1.0.0-next.13

## 1.0.0-next.14

### Minor Changes

- [#339](https://github.com/pagopa/go-automation/pull/339) [`f762280`](https://github.com/pagopa/go-automation/commit/f762280085b137b37091ffe9f686df1736d0e55b) - Aggiunge il runbook pn-mandate-acceptance-failure-f04-Alarm, che riconosce la validazione fallita dei dati CIE (KO_EXC_GENERATE_CMSSIGNEDDATA) durante l'accettazione delle deleghe.

### Patch Changes

- [#339](https://github.com/pagopa/go-automation/pull/339) [`f762280`](https://github.com/pagopa/go-automation/commit/f762280085b137b37091ffe9f686df1736d0e55b) - Nei runbook di servizio l'errore che ha fatto partire l'analisi non viene più contato una seconda volta fra gli errori della sua traccia quando CloudWatch restituisce lo stesso log con un identificativo diverso.
- Updated dependencies [[`cd8727c`](https://github.com/pagopa/go-automation/commit/cd8727c0084855cee26b9760edfbb22e30860a2a)]:
  - @pagopa/go-aws@1.0.0-next.12

## 1.0.0-next.13

### Minor Changes

- [#337](https://github.com/pagopa/go-automation/pull/337) [`df3438c`](https://github.com/pagopa/go-automation/commit/df3438ca6beb7231be9b9ec43fb6323af657d084) - Aggiunge il runbook pn-kafka-bridge-ErrorFatalLogs-Alarm, per Produzione e UAT: riconosce i messaggi ignorabili della SDK di Kafka, gli eventi di pagamento con la data in formato errato e quelli privi di un campo obbligatorio.

- [#337](https://github.com/pagopa/go-automation/pull/337) [`220942a`](https://github.com/pagopa/go-automation/commit/220942a870d7871049e89a11289f3d9c66bea320) - Aggiunge il runbook pn-Warning-Notification-Dispatcher-lambda-LogInvocationErrors-Alarm, per Produzione e UAT: riconosce la rotta mancante, il parametro delle rotte non leggibile dalla cache e il canale Slack non trovato.

### Patch Changes

- [#337](https://github.com/pagopa/go-automation/pull/337) [`be998bd`](https://github.com/pagopa/go-automation/commit/be998bdd3f2d8e8361437b760222ff6b847c0516) - Aggiorna i client AWS SDK alla 3.1191.0 in go-aws e go-runbook.

- [#337](https://github.com/pagopa/go-automation/pull/337) [`220942a`](https://github.com/pagopa/go-automation/commit/220942a870d7871049e89a11289f3d9c66bea320) - Il runbook `pn-delivery-B2B-ApiGwAlarm` riconosce sette nuovi errori (risposta HTML al posto del JSON, transazione DynamoDB in conflitto su pn-data-vault, memoria direct buffer esaurita su pn-delivery e Safe Storage, 502 di SelfcarePG e SelfcarePA, invocazione della Lambda fallita con 500), legge anche i log di pn-delivery-push e riconosce il timeout verso pn-data-vault anche alla lettura dei destinatari. L’authorizer dell’API è ora quello reale, `pn-ApiKeyAuthorizerV2Lambda`: i suoi timeout a 10 secondi non sono più classificati come errori.

- [#337](https://github.com/pagopa/go-automation/pull/337) [`220942a`](https://github.com/pagopa/go-automation/commit/220942a870d7871049e89a11289f3d9c66bea320) - Il runbook `pn-delivery-push-B2B-ApiGwAlarm` riconosce sette nuovi errori (documento rimosso da Safe Storage, conflitto S3 409 sul restore, fileKey malformata, memoria direct buffer esaurita su Safe Storage, 503 di pn-delivery, pn-data-vault non disponibile o in timeout) e legge anche i log di pn-delivery. L’authorizer dell’API è ora quello reale, `pn-ApiKeyAuthorizerV2Lambda`: i suoi timeout a 10 secondi non sono più classificati come errori. Rimosso il caso 403 per header Authorization malformato: l’allarme scatta solo sui 5xx e quel caso poteva nascondere un errore non riconosciuto.

- [#337](https://github.com/pagopa/go-automation/pull/337) [`d80e65c`](https://github.com/pagopa/go-automation/commit/d80e65c53c9f9632f4e9c15038544c3be1f52c61) - Nel runbook interop-api-1.0-apigw-5xx aggiunge quattro casi: connessione rifiutata o scaduta verso un altro microservizio, 503 del backend, connessione interrotta fra API Gateway e il backend e 500 del microservizio chiamato. Un token scaduto non viene più segnalato anche come errore nel recupero della chiave pubblica.

- [#337](https://github.com/pagopa/go-automation/pull/337) [`5bf045d`](https://github.com/pagopa/go-automation/commit/5bf045df384fcdd81378a2329fdd55481c265f22) - Nel runbook k8s-interop-be-notification-user-lifecycle-consumer-errors riconosce il 409 sulla rimozione di qualsiasi ruolo dalla configurazione delle notifiche, estende gli ambienti dei casi Kafka già documentati e aggiunge quattro casi: consumer non riconosciuto dal coordinator, timeout di Heartbeat e Fetch, uscita dal gruppo non riuscita e connessione rifiutata dal servizio di configurazione delle notifiche.
- Updated dependencies [[`be998bd`](https://github.com/pagopa/go-automation/commit/be998bdd3f2d8e8361437b760222ff6b847c0516)]:
  - @pagopa/go-aws@1.0.0-next.11

## 1.0.0-next.12

### Patch Changes

- Updated dependencies [[`196cc94`](https://github.com/pagopa/go-automation/commit/196cc943947065a65ce34b5416d8d91c8e5e4052)]:
  - @pagopa/go-aws@1.0.0-next.10

## 1.0.0-next.11

### Major Changes

- [#329](https://github.com/pagopa/go-automation/pull/329) [`1a91762`](https://github.com/pagopa/go-automation/commit/1a9176218f5dfdf04dae66c1734187662489d1e9) - Ogni log group dei runbook SEND dichiara il suo account AWS logico (`send/core` o `send/confinfo`) e il suo nome per
  ambiente, con il nuovo tipo `AccountLogGroup`. L'occorrenza dà solo l'ambiente: un runbook legge ogni log group
  nell'account che dichiara, anche quando l'allarme è scattato nell'altro account dello stesso ambiente.

  - Nuovo modo di selezione `environment` in `AwsAccountSelection`, con i log group che la giustificano; un'occorrenza di
    un altro prodotto si rifiuta prima di leggere (`AWS_OCCURRENCE_ACCOUNT_MISMATCH`).
  - `AwsAccountsPort` ha il metodo nuovo `isOccurrenceOf(product)`: chi implementa la porta deve aggiungerlo.
  - Gli step e i lettori dichiarano i log group che leggono con `logTargets()`; quelli con un `AccountLogGroup` chiedono
    il servizio `awsAccounts`.
  - Il motore aggiunge il parametro `awsAccountEnvironment`; output, variabili e riepilogo riportano il nome del log
    group dell'ambiente dell'esecuzione.
  - I log di esecuzione del runbook `pn-delivery-B2B-ApiGwAlarm` sono quelli della sua API.
  - `Lambda-DailyExport-DynamoDbTable-LogInvocationErrors-Alarm` legge `send/core` e `send/confinfo` dell'ambiente
    dell'esecuzione, non più tutti i profili configurati.

### Minor Changes

- [#329](https://github.com/pagopa/go-automation/pull/329) [`09b5547`](https://github.com/pagopa/go-automation/commit/09b554757490a64d64848b635a8ea5558498fab5) - Nuovo runbook interop-api-1.0-apigw-5xx per gli allarmi 5xx dell'API Gateway M2M 1.0 INTEROP: riconosce i casi documentati, il socket hang up di interop-be-api-gateway e il 504 restituito dal backend.

- [#329](https://github.com/pagopa/go-automation/pull/329) [`7dc729b`](https://github.com/pagopa/go-automation/commit/7dc729b4e06920c255451430725ebaa4fd7ee74b) - Nuovo runbook `pn-oidcLambda-LogInvocationErrors-Alarm`: legge i log della Lambda pn-oidcLambda nell'account core e riconosce le richieste con un origin non consentito (`Origin: <origin> is not allowed`).

### Patch Changes

- [#329](https://github.com/pagopa/go-automation/pull/329) [`737120a`](https://github.com/pagopa/go-automation/commit/737120af92f6290533600028e3d20d5c46f4ee28) - Aggiorna i client AWS SDK alla 3.1189.0 in go-aws e go-runbook.

- [#329](https://github.com/pagopa/go-automation/pull/329) [`1a91762`](https://github.com/pagopa/go-automation/commit/1a9176218f5dfdf04dae66c1734187662489d1e9) - Aggiorna il README e il commento di testa dei manifest SEND e INTEROP: un runbook nuovo si crea copiandone uno della stessa famiglia con `pnpm gor2 scaffold`, che lo registra anche nel manifest, e il codice di un errore noto si calcola con `pnpm known-error:code`. Nessun cambiamento al codice.

- [#329](https://github.com/pagopa/go-automation/pull/329) [`7dc729b`](https://github.com/pagopa/go-automation/commit/7dc729b4e06920c255451430725ebaa4fd7ee74b) - Nel runbook interop-selfcare-1.0-apigw-5xx riconosce il contratto non disponibile per l'agreement in Produzione e il 504 restituito dal backend ad API Gateway senza errore di integrazione; allinea alcune risoluzioni al runbook originale.
- Updated dependencies [[`737120a`](https://github.com/pagopa/go-automation/commit/737120af92f6290533600028e3d20d5c46f4ee28)]:
  - @pagopa/go-aws@1.0.0-next.9

## 1.0.0-next.10

### Patch Changes

- [`ccc4657`](https://github.com/pagopa/go-automation/commit/ccc465730e8281efb23dd6017f4531d3cf8febbe) - Aggiorna le dipendenze: `undici` alla 8.14.1 in go-common, i client AWS SDK alla 3.1187.0 in go-aws e go-runbook.
- Updated dependencies [[`ccc4657`](https://github.com/pagopa/go-automation/commit/ccc465730e8281efb23dd6017f4531d3cf8febbe)]:
  - @pagopa/go-common@1.0.0-next.7
  - @pagopa/go-aws@1.0.0-next.8

## 1.0.0-next.9

### Patch Changes

- Updated dependencies [[`4aff30a`](https://github.com/pagopa/go-automation/commit/4aff30ae780e5a792cbd4cdff1712243f37af80e)]:
  - @pagopa/go-aws@1.0.0-next.7

## 1.0.0-next.8

### Patch Changes

- Updated dependencies [[`dbc4fb3`](https://github.com/pagopa/go-automation/commit/dbc4fb3d285d042435fec6159e2e07332ede1314)]:
  - @pagopa/go-common@1.0.0-next.6
  - @pagopa/go-aws@1.0.0-next.6

## 1.0.0-next.7

### Patch Changes

- [#321](https://github.com/pagopa/go-automation/pull/321) [`dd4ec70`](https://github.com/pagopa/go-automation/commit/dd4ec70a7b6a02108187dddaebfd186af1bcc964) - Aggiorna le dipendenze: `undici` alla 8.14 in go-common, i client AWS SDK alla 3.1184.0 in go-aws e go-runbook.
- Updated dependencies [[`dd4ec70`](https://github.com/pagopa/go-automation/commit/dd4ec70a7b6a02108187dddaebfd186af1bcc964)]:
  - @pagopa/go-common@1.0.0-next.5
  - @pagopa/go-aws@1.0.0-next.5

## 1.0.0-next.6

### Patch Changes

- [#318](https://github.com/pagopa/go-automation/pull/318) [`b9725f1`](https://github.com/pagopa/go-automation/commit/b9725f16780fe8394c54571e8f7a04cb4e513f98) - Corregge i link alle guide nel README, spostate in `docs/guides/`.
- Updated dependencies [[`b9725f1`](https://github.com/pagopa/go-automation/commit/b9725f16780fe8394c54571e8f7a04cb4e513f98)]:
  - @pagopa/go-aws@1.0.0-next.4
  - @pagopa/go-common@1.0.0-next.4

## 1.0.0-next.5

### Patch Changes

- Updated dependencies [[`c14fc63`](https://github.com/pagopa/go-automation/commit/c14fc6355c8ea6053f2d85d2633f46f4ece55f2d), [`1f43b6c`](https://github.com/pagopa/go-automation/commit/1f43b6ce4623a04ba88b65e6519aea0ebc7e586a), [`801ab79`](https://github.com/pagopa/go-automation/commit/801ab7987e5356973a4d89e703552877d9a6abc9)]:
  - @pagopa/go-aws@1.0.0-next.3
  - @pagopa/go-common@1.0.0-next.3

## 1.0.0-next.4

### Major Changes

- [#309](https://github.com/pagopa/go-automation/pull/309) [`ff7bad7`](https://github.com/pagopa/go-automation/commit/ff7bad75bb16b6cfdf636da47b86752f609eac18) - Il caso noto diventa l'errore noto, con un codice unico che go-runbook, go-runbooks e Watchtower condividono.

  - `KnownCase` diventa `KnownError`, e con lui ogni nome che conteneva `KnownCase`, `knownCase` o `UnknownCase`: `KnownErrorAnalysis`, `KnownErrorDetection`, `knownError()`, `Runbook.knownErrors`, `LAMBDA_RUNTIME_KNOWN_ERRORS`, `UNKNOWN_ERROR_TITLE` e gli altri. Gli esiti `known-case-matched` e `unknown-case` diventano `known-error-matched` e `unknown-error`. La bozza dell'analisi per Watchtower v1 tiene i valori del suo contratto, `KNOWN_CASE` e `UNKNOWN_CASE_CONTEXT`.
  - L'`id` di un errore noto diventa `code`, nella forma `<PRODOTTO>_<FAMIGLIA>_<ACRONIMO DEL RUNBOOK>_<ABBREVIAZIONE>`: per esempio `INTEROP_K8S_K8IBARRWSE_ATT-REG-TEM-NET-ERR`. Gli errori noti che una famiglia aggiunge a più runbook hanno l'acronimo `COMMON` (`SEND_LAMBDA_COMMON_LAM-TIM`). `knownErrorCodeOf` compone il codice, e `pnpm known-error:code` lo propone per un errore noto nuovo.
  - `RunbookCatalog.validateForCloud` e `listDescriptors` rifiutano un codice fuori forma, più lungo di 100 caratteri o dato a due errori noti diversi.
  - `RunbookOutput` passa allo schema `5.0.0`: ogni rilevamento porta `code` al posto di `caseId` e il tipo di analisi del suo errore noto (`analysisType`). Nei passi interni `caseId` diventa `knownErrorCode`, e la traccia dell'esecuzione passa allo schema `4.0.0`.
  - `RunbookDescriptor` porta il prodotto e gli errori noti del runbook (`KnownErrorDescriptor`: codice, titolo, descrizione, risoluzione e tipo di analisi). Un titolo che interpola l'occorrenza lascia il posto alla descrizione.
  - I file `knownErrors.ts` con i modelli degli errori dei downstream si chiamano `downstreamErrorPatterns.ts`; i file `knownCases.ts` diventano `knownErrors.ts`.

## 1.0.0-next.3

### Minor Changes

- [#307](https://github.com/pagopa/go-automation/pull/307) [`a5aecf2`](https://github.com/pagopa/go-automation/commit/a5aecf24841f7141db3ff4a11777a36ab917825c) - Il catalogo riconosce più allarmi e più casi noti, verificati sulle occorrenze reali.

  - Nuovi runbook: `k8s-interop-be-m2m-audit-signer-errors`, `k8s-interop-be-ipa-certified-attributes-importer-errors`, `k8s-interop-be-notifier-seeder-errors`, `pn-delayer-residual-capacity-ErrorFatalLogs-Alarm`, `pn-MetadataStatusUpdaterLambda-ESM-Alarm` e `oncall-pn-external-channel-ErrorFatalLogs-Alarm`.
  - Nuovi casi noti: il 403 nel download del dataset ISTAT (importer ISTAT), l'heartbeat Kafka di un membro sconosciuto (tenant readmodel writer SQL), il 500 di InfoCamere su `/rest/sede`, il 500 di Selfcare sugli utenti del tenant e il documento dell'e-service assente nel bucket (Selfcare 1.0 API Gateway e BFF k8s), il 504 `Endpoint request timed out` e `Document key not present in DB` (delivery-push B2B), il 409 sulla verifica della configurazione delle notifiche (notification user lifecycle consumer).
  - Il runbook del notification user lifecycle consumer riconosce il conflitto sulla rimozione del ruolo api, il coordinator Kafka non disponibile ed ECONNRESET/timeout dei metadati anche negli ambienti in cui sono stati osservati, oltre a quello documentato in origine.
  - La query degli errori dei job pn-delayer è condivisa tra i runbook del sender limit e della residual capacity.

## 1.0.0-next.2

### Major Changes

- [#298](https://github.com/pagopa/go-automation/pull/298) [`ba931b0`](https://github.com/pagopa/go-automation/commit/ba931b0280b50516af23bbd5b38487c3638c7a30) - Lo stato delle letture si decide in un solo punto, il read ledger dell'esecuzione, con un solo vocabolario.

  - `ReadState` (`queried` < `saturated` < `unavailable` < `skipped` < `cycle`) sostituisce `StepLookupState`, `TreeReadState` e `TreeDescentState`. Una lacuna `manual` o senza motivo vale `unavailable`, una `skipped` vale `skipped` anche nei livelli dell'albero: `<prefisso>LookupState` cambia valore solo in questi casi.
  - `RunbookContext.coverage` lascia il posto a `RunbookContext.reads` (`RunbookReads`), obbligatoria e in sola lettura: `stateOf`, `isComplete`, `hasGapFor`. Escono `readStepLookupState` e `isStepEvidenceComplete`; un contesto costruito a mano usa `EMPTY_RUNBOOK_READS`.
  - `StepCoverage.scoped` diventa `StepCoverage.identifiers` (`ReadIdentifier`, già `TreeReadIdentifier`): una lacuna con identificatori riguarda solo quelli. Escono `ErrorNodeSpec.incompleteEvidence` e la variabile `apiGwExecutionLogIncompleteRequestIds`: un nodo è incompleto quando una lacuna nomina un identificatore della sua correlazione.
  - `RunbookExecutionResult.windowIncomplete` dice se la finestra ha una lacuna di tutta la lettura. Senza albero una catena è incompleta solo se lo è la finestra, se una lacuna nomina un identificatore che la rilevazione ha osservato o se la rilevazione non ne ha osservati di utilizzabili.
  - Le voci di copertura sono uniche per step e oggetto: due letture con lo stesso errore danno due voci, una lettura condivisa da più nodi una sola. Una discesa ha lo stato peggiore dei suoi tentativi e ogni stato diverso da `queried` rende incompleti i suoi figli.
  - `RunbookOutput` e `RunbookExecutionTrace` passano alla versione `3.0.0`.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`811f211`](https://github.com/pagopa/go-automation/commit/811f211d37f8c9b7e9d79ac856b6ec1bca2789fc) - I runbook riportano tutti gli errori noti trovati, in ordine di tempo, invece del solo caso a priorità più alta.

  - `KnownCase.priority` e la direttiva `next: 'resolve'` non esistono più. Quando due casi descrivono lo stesso errore, il più specifico dichiara `supersedes` con gli id dei casi che sostituisce; il builder rifiuta id inesistenti e cicli (`UNKNOWN_SUPERSEDED_CASE`, `SUPERSEDES_CYCLE`).
  - `RunbookExecutionResult.matchedCases` diventa `detections`: ogni rilevazione ha il caso, il primo e l'ultimo istante della sua evidenza e il numero di righe che la provano. Il tempo si legge con `RunbookEngineOptions.evidenceTime` (`readEvidenceTime` per le righe Logs Insights); le rilevazioni senza tempo vanno in fondo, nell'ordine di dichiarazione.
  - Si esegue l'azione di ogni caso rilevato. Uno step che fallisce dopo aver letto evidenza non fa più fallire l'esecuzione: le rilevazioni restano e la lettura compare come copertura `unavailable`.
  - Gli step dichiarano la copertura (`StepResult.coverage`: `saturated`, `unavailable`, `skipped`, `manual`) e gli errori osservati e non esaminati (`StepResult.observedErrors`). Le letture Logs Insights del toolkit dichiarano da sole la saturazione e le letture fallite, conservando le righe già lette.
  - `RunbookOutput` passa alla versione `2.0.0` (`RUNBOOK_OUTPUT_SCHEMA_VERSION`): `chains`, `coverage`, l'esito `inconclusive` e `detections` al posto di `primaryCaseId`, `primaryCaseDescription`, `matchedCases`, `earlyResolution` e `resolvedAtStep`. `RunbookCheck` ha lo stato `INCONCLUSIVE` e `incompleteSources`.
  - La bozza d'analisi elenca i casi in ordine di tempo con le righe di copertura, propone `COMPLETED` se almeno un caso è chiudibile ed è `IGNORABLE` solo se lo sono tutti con lo stesso motivo; `fitAnalysisDraft` la adatta ai limiti. Una sola rilevazione senza note di copertura dà la bozza di prima.
  - Nuove funzioni: `buildErrorChains`, `renderErrorChainLines`, `buildCoverageLines` (`@pagopa/go-runbook/output`) e `scrubAwsProfileNamesDeep` (`@pagopa/go-runbook/runtime`).
  - Albero degli errori: `RunbookBuilder.errorTree` dichiara un livello radice e i livelli in cui scendere. Ogni errore è un nodo con un contesto isolato; le discese si leggono a lotti per livello e tipo d'identificatore e si dividono fra i padri, che ricevono `<prefisso>LookupState`, `<prefisso>LogCount` e le esclusioni dichiarate sul livello (`<prefisso>Exclusion.<nome>`); `branchOutcome` dice come è finito il ramo sotto un nodo. Un caso legge le righe del suo nodo (`steps.<id>`), le righe correlate (`steps.<id>.context`) e gli altri errori dello stesso identificatore (`steps.<id>.siblings`); il builder rifiuta un `all(...)` con due predicati sulle righe della stessa lettura di livello senza righe sorelle o di contesto (`UNANCHORED_ROW_PREDICATES`). `RunbookExecutionResult` ha `tree`, `nodeContexts` e `chains`; `ErrorChainGroup` ha `routes`, `samples` e `members`.
  - SEND API Gateway indaga ogni richiesta in errore e ogni errore dei servizi attraversati: l'execution log si legge per ogni richiesta con request id, a lotti; nuova ancora `after-entry-read`. Ritirati `AnalyzeTraversedServiceLogsStep`, `DecideNextStep` e `renderApiGwFinalSummary`.
  - Lambda indaga ogni invocazione in errore: la ricostruzione legge tutti i request id a lotti (`{{REQUEST_ID_FILTER}}` nel modello della query d'invocazione) e i downstream sono livelli letti a lotti. Nella variante multi-account i limiti di righe e il budget delle divisioni diventano copertura `saturated`. Ritirati `QueryDownstreamLogsStep` e `renderLambdaFinalSummary`.
  - I runbook service e downstream indagano ogni riga d'errore e il suo trace, letto a lotti; nuova ancora `after-service-scan` per gli step di finestra. Ritirati `AnalyzeApplicationLogsStep` e `QueryServiceTraceLogsStep`. Output e bozza leggono le variabili dal nodo che riconosce il caso.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Esce dall'API pubblica il codice che nessun runbook usa.

  - **Engine (`@pagopa/go-runbook`).** Escono gli step di base `AssertStep`, `CompareStep`, `ExistsStep`, `PatternMatchStep`, `IfStep`, `SwitchStep`, `IfBranchStep`, `SwitchBranchStep`, `LogStep`, `ExtractFieldStep`, `MapStep`, `RegexExtractStep`, `TemplateStep` con le loro configurazioni (`AssertStepConfig`, `CompareStepConfig`, `ExistsStepConfig`, `PatternMatchStepConfig`, `IfStepConfig`, `SwitchStepConfig`, `LogStepConfig`, `LogLevel`, `ExtractFieldConfig`, `MapArrayConfig`, `RegexExtractConfig`, `TemplateConfig`, `IfBranchConfig`, `SwitchBranchConfig`), `executeSubPipeline`, `RunbookBuilder.ifBranch` e `RunbookBuilder.switchBranch`, e le factory `notifyAction`, `escalateAction`, `compositeAction` (i tipi delle azioni restano). Resta `SetVarStep`.
  - **Niente più `goTo`.** `FlowDirective` è `'continue' | 'stop'`; escono `GoToGraphAnalyzer`, `GoToReference` e i codici di validazione `INVALID_GOTO_REF` e `LOOP_DETECTED`. La pipeline è lineare: uno step si esegue una volta per pipeline, e le righe delle visite ripetute non si concatenano più. `Step.nestedSteps()` esce, perché non ci sono più sotto-pipeline.
  - **Contesto e traccia.** Escono `RunbookContext.logs`, `LogEntry`, `addLogEntry`, `mergeChildContext`, `ErrorRecoveryInfo.skipped`, `StepTrace.parentStepId`, lo stato `'skipped'` di `StepTrace.status` e il valore `'goTo'` di `StepTrace.reachedVia`; `StepTrace.flowDirective` è una `FlowDirective`. Esce la variabile `<prefisso>LogCountAllVisits` dei livelli dell'albero, con `logCountAllVisitsVar`: vale quanto `<prefisso>LogCount`. `createTestWorkflowServices` esce dall'entrypoint.
  - **`./toolkits/common`.** Escono gli step `HttpRequestStep`, `HttpPostStep`, `DynamoDBGetStep`, `DynamoDBQueryStep`, `DynamoDBPutStep`, `DynamoDBUpdateStep`, `AthenaQueryStep`, `CloudWatchMetricsStep` con le loro configurazioni; i servizi del `ServiceRegistry` restano. `assertCloudExecutableRunbook` rifiuta gli step che richiedono `dynamodb`, `athena` o `cloudWatchMetrics`, letti da `requiredServices()`. Dal namespace `lambda` escono `extractLambdaRequestId`, `matchDownstreamErrorPattern`, `LambdaTermination` e `LambdaReporter.stopSummary`; da `apigw` esce `ApiGwReporter.apiGwExecutionLogSkipped`. Il contesto d'output apigw non ha più il campo `servicesVisited`.
  - **`./toolkits/send`.** `apigw.QueryServiceLogsStep` legge per fallback UUID o trace id con la stessa query della lettura di servizio dell'albero; la configurazione perde `serviceName`, `entryService`, `spec`, `queryProfileId` e `accessLogSchemaTraceIdContextVar`, e lo step non scrive più le variabili delle visite. Escono `apigw.ApiGwServiceChainReporter`, `API_GW_QUERY_COUNTER_VAR`, `API_GW_VISIT_COUNTER_VAR`, `API_GW_LAST_SERVICE_VAR`, `apiGwServiceVisitVars`, `planApiGwServiceVisit`, `updateApiGwServicesVisitedChain`, `ApiGwCurrentQueryIdentifier`, `ApiGwQueryIdentifierMode`, `ApiGwServiceVisitPlan`, e `service.buildDownstreamDetectionQuery` con `DownstreamDetectionQueryOptions`. Le copie al primo livello di `SEND_API_GW_PROFILE`, `ApiGwQueryProfile` e `SEND_SERVICE_PROFILE` escono (restano in `apigw` e `service`), come `extractLambdaRequestId` e `assertAnalysisAnnotations` (resta in `./toolkits/common`).
  - **`./toolkits/interop`.** Le copie al primo livello di `INTEROP_API_GW_STATUS_AGGREGATE_QUERY_LIMIT`, `INTEROP_API_GW_APPLICATION_QUERY_LIMIT`, `InteropApiGwAlarmContext` e `buildInteropK8sCidTrackerQuery` escono (restano in `interop.apigw` e `interop.k8s`), come `assertAnalysisAnnotations`.
  - **`./runtime` e `./inventory`.** `computeTimeRange` accetta solo `{ beforeMinutes, afterMinutes }`, non più un numero. `validateCloudRunbookRegistry()` non riceve più un registro: valida il catalogo.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Le regole che il motore ripeteva in più punti passano da un helper solo; il comportamento dei runbook non cambia.

  - **Identificativi.** Esce `ReadIdentifier`: `EvidenceIdentifier` (`kind`, `value`) è l'unico tipo dell'identificativo, che sia osservato nell'evidenza, cercato da una lettura o nominato da una lacuna. Lo usano `TreeLevelReader.read`, `TreeRowAttributionFn`, `TreeSecondAttemptFn`, `TreeEnumeration`, `RunbookReads`, `StepCoverage.identifiers` e, in `./toolkits/common`, `CloudWatchLogsLevelReader`, `CloudWatchLogsBatchedRead` e `CloudWatchLogsRead`.
  - **Discese.** `DescendRequest.identifier` è un `EvidenceIdentifier` ed esce `DescendRequest.kind`; cambiano allo stesso modo le discese dei nodi dell'albero (`TreeDescent`, in `ErrorTreeNode.descents`). Uno step di nodo scrive `{ target, identifier: { kind: 'traceId', value: traceId } }` al posto di `{ target, identifier: traceId, kind: 'traceId' }`.
  - **Errori.** Un valore lanciato da una lettura di un livello dell'albero che non sia un `Error` ha ora il messaggio di `getErrorMessage` di `@pagopa/go-common/errors`, come quelli lanciati dagli step e dalle azioni.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74) - Il risultato di un'esecuzione è ridotto all'essenziale e gli errori identici di una richiesta si uniscono.

  - **Errori identici uniti.** Un servizio SEND con `mergeIdenticalErrors` (B2B per pn-delivery) fa un solo nodo delle righe d'errore della stessa richiesta con lo stesso messaggio interno del log, la stessa chiamata successiva, fallback e trace e la stessa correlazione: il nodo tiene tutte le righe, scende una volta e dichiara le righe unite (`ErrorNodeSpec.occurrences`, `ErrorTreeNode.occurrences`).
  - **Rilevazioni per occorrenza.** In un albero d'errore `outcome.detections` ha una voce per caso e richiesta (identificatori tipizzati, trace id in forma canonica), non per nodo, con `errors`, gli orari estremi, le righe di evidenza (il massimo, non la somma), `resolvedMessage` e le varianti distinte `resolvedMessages`; una rilevazione di finestra resta una voce. `outcome.message` nomina ogni caso una volta con il numero di errori.
  - **Catene senza percorsi.** `RunbookOutput.chains` è `ErrorChainSummary[]`, il gruppo senza `members`; i renderer delle catene accettano `ErrorChainSummary`.
  - `RUNBOOK_OUTPUT_SCHEMA_VERSION` passa a `4.0.0`.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Le letture rifatte o ripetute dei runbook si fanno una volta sola, e i confini fra motore, toolkit e runtime diventano espliciti.

  - **CID tracker INTEROP a lotti.** `QueryInteropCidTrackerStep` legge i CID con una query per lotto di 50 invece che con una query per CID, e attribuisce ogni riga al CID del campo `cid` che la query estrae. Esce il tetto di 100 CID: esce l'opzione `maxCids`, la voce di copertura `saturated` dei CID non interrogati e la variabile `<prefix>SkippedCidCount`. Un lotto fallito è `unavailable` per i suoi CID, un lotto al limite di righe è `saturated` per i suoi CID; annullamento ed errori di configurazione del target fermano lo step. `BuildInteropK8sCidTrackerQueryFn` riceve i CID del lotto (`(cids: ReadonlyArray<string>) => string`) e `buildInteropK8sCidTrackerQuery` filtra con `filter cid in [...]`. Il risultato per CID resta `{ cid, rows }`.
  - **Attribuzione delle righe dell'albero.** `TreeRowAttributionFn` diventa `(identifier) => TreeRowPredicate`: il motore costruisce il test una volta per identificativo del lotto invece che per riga. Nuovo tipo `TreeRowPredicate`.
  - **Politica di lettura.** Il runbook dichiara `readPolicy` (`'partial' | 'strict'`, tipo `ReadPolicy`), impostata con `RunbookBuilder.readPolicy(...)`; `AlarmRunbookBuilder` imposta `partial`. Il motore non deduce più la politica da `metadata.type`: un runbook costruito a mano senza `readPolicy` legge in modo `strict`. I runbook dell'inventario si comportano come prima.
  - **Output.** `buildRunbookOutput` usa per default il contesto della famiglia del runbook (API Gateway, Lambda, servizio); esce `buildCatalogOutputContext` da `./runtime`. Il contesto API Gateway legge nome ed etichetta del trace id da `traceIdVar` e `traceIdLabel` di `ApiGwRunbookContext`, che il builder SEND imposta dal profilo.
  - **Runtime.** Nuovo `buildOccurrenceParams` (con `OccurrenceParamsInput`): i parametri di un'esecuzione per un'occorrenza, usati da `executeRunbookForOccurrence` e dalla CLI.
  - **Motore.** Nuove costanti `COVERAGE_REASONS` ed `ERROR_CHAIN_INTERRUPTION_REASONS`, da cui derivano `CoverageReason` ed `ErrorChainInterruptionReason`; `LogActionRow` è esportato.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Le letture dei runbook seguono una regola sola: gli errori di configurazione AWS e gli annullamenti fermano l'esecuzione, gli altri errori diventano letture `unavailable`.

  - **Errori di configurazione del target.** `OAM_REGION_MISMATCH` e `INVALID_OAM_TARGET` fanno fallire lo step invece di diventare una lettura `unavailable`: ora anche in `apigw.QueryApiGwExecutionLogsStep` e `lambda.QueryLambdaInvocationStep`, come già in `lambda.QueryLambdaAcrossAccountsStep`, e negli step dell'inventario che leggono con `tryCloudWatchLogsRead`.
  - **Lettura a lotti.** Nuovi in `./toolkits/common` (e in `./toolkits/send`) `readCloudWatchLogsBatches`, `tryCloudWatchLogsRead`, `endsCloudWatchLogsRead` e `SEARCH_CONFIGURED_PROFILES_QUERY_OPTIONS`, con i tipi `CloudWatchLogsRead`, `CloudWatchLogsReadAttempt`, `CloudWatchLogsBatchedRead`, `CloudWatchLogsBatchedReadResult`. Un lotto fallito è `unavailable` per gli identificatori dei suoi elementi; le lacune di un lotto che ha risposto (righe al limite, pagine non lette) li nominano anch'esse. Cambia la ricostruzione delle invocazioni Lambda (anche su più account): le sue lacune riguardano solo i request id del lotto, non più tutta la lettura.
  - **Annullamento.** `executeStep(context, label, fn)` riceve il contesto come primo argomento e rilancia l'errore quando l'esecuzione è annullata: l'annullamento termina il run `aborted` e non lascia più nel ledger una lettura `unavailable`. `executeCloudWatchLogsQuery` passa da sé il segnale del contesto e le sue opzioni non hanno più `signal`. `QueryVersioningLambdaErrorsStep`, `QueryStreamLambdaLogsStep` e gli step diagnostici di logsaver e SPID Hub rilanciano l'annullamento invece di registrarlo come lettura fallita.
  - **`continueOnFailure`.** Uno step con `continueOnFailure` è recuperato sia quando lancia un'eccezione sia quando restituisce `success: false` (come gli step che passano da `executeStep`): finisce in `recoveredErrors` e la traccia lo segna `recovered`. Esce `StepResult.errorRecovery`, che nessuno leggeva.
  - **Righe d'errore.** Le discese ai downstream dei runbook Lambda e i livelli trace dei runbook di servizio usano la stessa regola: una riga è un errore se il livello dice error o warn, oppure, in una riga senza livello, se il messaggio contiene una parola chiave d'errore. Nei downstream Lambda una riga con un altro livello (per esempio `INFO`) non diventa più un nodo d'errore per una parola del messaggio.
  - **Firme Kafka INTEROP.** `INTEROP_KAFKA_SIGNATURES` (con il tipo `InteropKafkaSignatures`) e `interopErrorLine` in `./toolkits/interop` danno ai runbook k8s una definizione per forma (heartbeat, rejoin, coordinator non corretto, connessione rifiutata, TLS, timeout), ciascuna nella variante più larga: qualsiasi versione del protocollo, qualsiasi spaziatura, le richieste `Heartbeat`, `JoinGroup` e `LeaveGroup`. I runbook che riconoscevano solo `version: 3` riconoscono ora ogni versione; quelli che leggevano un solo tipo di richiesta per il coordinator non corretto riconoscono anche le altre.
  - **Inventario.** `pn-address-book-io-IO-ApiGwAlarm` legge pn-data-vault da `/aws/ecs/pn-data-vault-sep`, come gli altri runbook API Gateway SEND. `pn-stream-delivery-progress-B2B-ApiGwAlarm` legge oltre 100 invocazioni a lotti invece di fermarsi con `too-many-request-ids`. Il backend-for-frontend INTEROP conta una volta le righe che il CID tracker rilegge. Il contesto del delegation outbound writer si chiama «Delegation outbound writer context».
  - **Builder.** I builder Lambda e API Gateway SEND controllano i riferimenti dei casi noti agli step solo sulla pipeline assemblata; nel builder Lambda la lettura di un downstream senza log group non occupa più un id di step.
  - **Azioni.** Un errore nella resa del messaggio di un'azione dà il risultato `failed` invece di uscire dall'esecuzione delle azioni.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Le parti che toolkit e inventario ripetevano diventano helper condivisi; il comportamento dei runbook non cambia.

  - **Letture dei livelli.** `TreeLevelReader` non estende più `Step`: dichiara `id`, `label`, `kind`, `read` e, facoltativi, `getTraceInfo` e `requiredServices`; le letture non hanno più l'`execute` che falliva sempre. `collectRunbookSteps` restituisce step e letture. Nuova base `CloudWatchLogsLevelReader` (con `CloudWatchLogsLevelReaderConfig`) in `./toolkits/common`: esegue la query del lotto nei profili configurati e passa copertura e diagnostica; `LambdaDownstreamLevelReader`, `ServiceTraceLevelReader` e `ServiceLogsLevelReader` la estendono.
  - **Query.** Il filtro dei request id Lambda e la query trace dei servizi sostituiscono i loro placeholder con `renderQueryTemplate`: un template di invocazione senza `{{REQUEST_ID_FILTER}}` fa fallire la lettura invece di leggere tutta la finestra.
  - **Access log API Gateway.** Un solo `readAccessLogField` legge un campo senza il valore assente del profilo (`-`); lo usano parsing, authorizer, execution log e l'enumerazione delle richieste. `ApiGwReporter` scarta i valori vuoti e `-` con la stessa regola dell'output.
  - **Output delle famiglie.** `LogSampleOptions` sostituisce `BuildApiGwOutputContextOptions`, `BuildLambdaOutputContextOptions` e `BuildServiceOutputContextOptions`.
  - **Diagnostica per account.** Nuovi in `./toolkits/common` e `./toolkits/send` `QueryAccountLogDiagnosticsStep` (con `AccountLogDiagnostics`, `AccountLogQuery`, `AccountLogRead`), base degli step che leggono un log group negli account di una selezione, e `accountScopedContexts` (con `AccountScopedContext`). Gli step di logsaver e SPID Hub la estendono.
  - **SEND.** Nuovo `downstreamMarkerPattern` (con `DownstreamMarkerParts`) in `./toolkits/send`: la regex del marker `[DOWNSTREAM] Service … returned errors=` con stato, metodo ed endpoint, che esegue l'escape di servizio ed endpoint; i casi noti dell'inventario lo usano.
  - **INTEROP, builder.** `interop.k8s.createInteropK8sAlarmRunbook` e `interop.apigw.createInteropApiGwAlarmRunbook` ricevono l'allarme dichiarato con `defineInteropK8sAlarm`/`defineInteropApiGwAlarm` in `alarm`: escono `id`, `service` e `resolveAlarmContext` dalla config k8s, `id`, `resolveAlarmContext`, `apiGw` e i campi `serviceName`, `logGroupTemplate`, `varPrefix`, `podAppFilter` di `application` (ora facoltativo) dalla config API Gateway, ed esce il tipo `InteropApiGwAccessLogConfig`. La config k8s accetta `podContext` (tipo `InteropK8sPodContext`: lo step del contesto del pod con la sua evidenza) e `primaryResource` (nome e tipo della risorsa primaria). `ResolveInteropAlarmContextFn<TContext>` sostituisce `ResolveInteropApiGwAlarmContextFn` e `ResolveInteropK8sAlarmContextFn`; nuova base `ResolveInteropAlarmContextStep` dei due step di risoluzione del contesto. La validazione dell'identità del servizio è la stessa dei runbook di servizio, con un messaggio senza esempio di prodotto.
  - **INTEROP, casi noti.** `interopK8sKnownCase` e `createInteropApiGwKnownCaseFactory` costruiscono i casi con `knownCase`. `interopK8sKnownCase` accetta `condition` al posto di `regex`, `evidence` (`'ANY'` o `'APPLICATION_LOGS'`), `environments`, `title`, `level`, `supersedes`, `details` ed `extraDetails`; la factory API Gateway accetta anche `evidence: 'APPLICATION_LOGS'`. Nuovi in `./toolkits/interop` `readCidTrackerResults` e `readInteropLogRow` (con `InteropLogRow`), con una sola regex del CID.
  - **Tempo.** Nuova costante `ALARM_TIME_RANGE` (`startTime`/`endTime`) in `./toolkits/common`, `./toolkits/send` e `./toolkits/interop`.
  - **Inventario.** I casi noti dei runbook k8s INTEROP e di `interop-auth-server-apigw-5xx` passano dalle factory, i runbook INTEROP non ricablano più l'allarme nei builder. Cambia il digest di definizione di `interop-auth-server-apigw-5xx` e di `k8s-interop-be-delegation-readmodel-writer-sql-errors`: la condizione sull'ambiente diventa una lista, con lo stesso risultato.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Il codice del package segue lo standard del repository; il comportamento dei runbook e i loro digest di definizione non cambiano.

  - **Traccia.** `TraceBuilder.traceStep` riceve un oggetto, `StepTraceEntry` (la `StepTrace` senza `executionOrder`), al posto di quindici parametri posizionali: `builder.traceStep({ stepId, label, kind, reachedVia, startedAt, completedAt, durationMs, status, recovered, input, output, varsWritten, flowDirective })`, con `diagnostics` ed `error` facoltativi.
  - **Unioni con nome.** Nuovi tipi esportati per le unioni letterali che il codice ricopiava: `LogActionLevel`, `EscalationSeverity`, `ObservedErrorUnit` e `TraceStatus` dal motore; `ProposedAnalysisStatus` e `AnalysisType` da `./output` e `./toolkits/send`. `ActionType` è `CaseActionType | 'fallback'`.
  - **Righe dei log.** `CloudWatchLogsRow` e `CloudWatchLogsRows` (da `./toolkits/common`, `./toolkits/send` e `./toolkits/interop`) danno un nome alle righe di Logs Insights che step, lettori e helper scrivevano per esteso.
  - **Altri tipi con nome.** `KnownCaseDetectionOutput` (da `./output`) è la rilevazione di `KnownCaseMatchedOutcome.detections`; `ApiGwAuthorizerReporterInput` (dalla famiglia `apigw`) è l'argomento di `ApiGwReporter.apiGwAuthorizerEvaluation`.
  - **Un tipo per file.** I tipi e le interfacce che stavano in più di uno per file hanno ora un file ciascuno; nomi ed entrypoint degli export non cambiano.
  - **Errori.** I messaggi d'errore di `assertAnalysisAnnotations`, della scelta del profilo degli account e della query dei log di servizio SEND passano da `getErrorMessage` di `@pagopa/go-common/errors`: per un valore lanciato che non sia un `Error` il testo può essere diverso.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`65e6e7c`](https://github.com/pagopa/go-automation/commit/65e6e7c083755ea3eabfc93d830d6c603a3b53d7) - Un trace id ha una sola forma canonica e una sola regola di appartenenza delle righe.

  - Esce `apigw.transformRawTraceId` da `toolkits/common`, `toolkits/send` e `toolkits/interop`; entra `canonicalTraceId` in `toolkits/common`: la forma X-Ray in minuscolo di un id X-Ray o compatto, in qualunque maiuscolo, o del `Root=` di un header X-Ray.
  - `matchTraceIdCandidate` dà sempre il `canonical` in minuscolo, anche per un id trovato nel messaggio: `<prefisso>TraceId`, la correlazione dei nodi e la rilettura per trace dopo un fallback UUID sono in minuscolo. `…TraceIdRaw` resta il valore del log.
  - Le letture per lotti di trace (`ServiceTraceLevelReader` con il predicato `@message like '{{TRACE_ID}}'`, `ServiceLogsLevelReader`) tengono le righe con la regola dell'attribuzione: una riga senza campo trace appartiene al trace solo se il messaggio lo nomina come token intero, anche in un lotto di un solo trace.
  - Il profilo API Gateway SEND estrae il solo id dall'header X-Ray (`Root=([^;\s]+)`): `xRayTraceId` non contiene più `;Parent=…;Sampled=…`. Una richiesta con un valore che non è un trace id non ha correlazione `traceId`.
  - `QueryServiceLogsStep` cerca un trace id nella forma data, X-Ray e compatta, e scarta le righe il cui campo trace nomina un altro trace.

### Minor Changes

- [#298](https://github.com/pagopa/go-automation/pull/298) [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74) - `renderErrorChainTree(groups, options?)` (da `./output`) rende le catene d'errore come albero per `GOLogger.tree`, al posto della riga unica di `renderErrorChainLines`, che non cambia.

  - Ogni gruppo è un ramo con l'intervallo orario e il numero di volte; ogni nodo della catena è un figlio con il caso (`✓ descrizione`) o `? non riconosciuto`, e sotto il servizio con il testo del log. Un gruppo di un solo nodo mostra il nodo sul ramo stesso; il servizio `window` dei runbook di finestra non compare.
  - Il testo di un log JSON è il suo campo `message`, anche quando la riga è tagliata prima della fine.
  - `ErrorChainTreeOptions.maxDetailLength` accorcia con `…` le righe di dettaglio più lunghe; il testo completo resta nell'output.
  - Le vie e le interruzioni del gruppo sono figli dopo i nodi.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74) - Gli errori dell'albero si contano una volta sola, qualunque sia il numero di percorsi che li raggiungono. Quando più nodi fratelli scendono allo stesso livello con lo stesso identificatore, ognuno ha i suoi figli (contesto, rotte, letture ed esclusioni restano del suo ramo), ma i figli enumerati dalle stesse righe riportano lo stesso errore:

  - `ErrorTreeNode.errorKey`: l'identità dell'errore del nodo, cioè il livello e le righe quando il livello dichiara `rowIdentity`, altrimenti il nodo stesso;
  - `ErrorChainGroup.errors`: gli errori distinti in cui finiscono i percorsi del gruppo; `count` resta il numero dei percorsi;
  - le righe e l'albero delle catene mostrano gli errori e, quando sono meno dei percorsi, anche i percorsi (`45 volte, 4575 percorsi`);
  - «Errori senza caso noto», la riga di fine esecuzione (`cases: … ×N`) e quella dei casi riconosciuti contano gli errori distinti.

  `RUNBOOK_OUTPUT_SCHEMA_VERSION` passa a `3.1.0`.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`0848bb5`](https://github.com/pagopa/go-automation/commit/0848bb580a30e5b17c08c9208aa657dd2a04f51e) - `INTEROP_KAFKA_SIGNATURES.offsetCommitTimeout`: la firma KafkaJS del commit dell'offset andato in timeout (`Response OffsetCommit(key: 8, version: N) - The request timed out`), per i runbook INTEROP k8s che la documentano.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74) - Le letture CloudWatch Logs scansionano meno e non perdono righe.

  - **Lotti sulla lunghezza della query.** Ogni query scansiona tutto il log group della finestra: un lotto prende quanti identificativi stanno in 10.000 caratteri invece di 50 fissi (`TreeLevelReader.batches`, `CloudWatchLogsLevelReader`, `readCloudWatchLogsBatches` con `batchSize` facoltativo e tetto). Spariscono i 50 interni dei trace di `createServiceAlarmRunbook` e il `maxRequestIds` del profilo SEND (`ExecutionLogSpec.maxRequestIds` è facoltativo; l'override di un runbook resta).
  - **Una regex per i trace di un lotto.** `traceIdsInsightsPattern` e `escapeInsightsRegex`: tutte le forme di ogni trace come letterali in `@message like /…/`, le stesse righe di un `like` per forma; il profilo SEND la usa con `ServiceLogSpec.tracePatternTemplate` (facoltativo; senza, un predicato per forma come prima), e così `ServiceTraceLevelReader`.
  - **`limit 10000`** sulle query per identificatore (log dei servizi SEND, execution log, trace dei servizi, invocazioni Lambda, override dell'inventario); le scansioni della finestra tengono il loro limite.
  - **Divisione dei lotti saturi.** `readSplittingSaturated` divide in due e rilegge un lotto saturo entro un budget di 10 riletture per esecuzione (`RunbookContext.readSplits`, `ReadSplitBudget`); le metà incomplete tengono le righe del lotto saturo, senza doppioni (`logRowIdentity`). I lettori dei livelli dichiarano l'identità delle righe; il livello del downstream Lambda dichiara `rowIdentity`. `rowsOf` di `readCloudWatchLogsBatches` si chiama una volta per lotto finale. La Lambda multi-account tiene la sua divisione e il suo budget di 100, con la soglia al limite effettivo della query per le invocazioni.
  - **Letture fallite contate.** `executeCloudWatchLogsQuery` conta ogni lettura fallita (`RunbookContext.readFailures`, `RunbookExecutionTrace.readFailures`); la telemetria la riporta in `failedQueryCount`, e `buildRunbookTelemetry` riceve la traccia. `mergeCloudWatchLogsDiagnostics` somma le statistiche disponibili invece di scartarle quando ne manca una.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74) - `buildRunbookTelemetry` (`@pagopa/go-runbook/output`) restituisce la telemetria di un'esecuzione, cioè le query CloudWatch Logs di ogni step e di ogni lettura dell'albero con il totale delle statistiche, senza costruire l'intero output: è il `telemetry` di `buildRunbookOutput`.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - Il toolkit riconosce più formati di trace id, elencati in `TRACE_ID_FORMATS` (un formato nuovo è una voce in più): l'X-Ray Trace ID con la sua forma compatta, che è anche il Trace ID di W3C (anche dall'header `traceparent`); il Fallback UUID di SEND (`FALLBACK-UUID:<uuid>`) e il `traceId:<uuid>` dei log applicativi.

  - Un valore di questi formati nel campo trace diventa `<prefisso>TraceId`, correlazione e identificatore della discesa al trace: per esempio i log di `pn-national-registries` con `trace_id` `traceId:<uuid>` riempiono ora la riga «Trace ID» dei casi noti e l'albero rilegge il servizio per quel trace.
  - La riga di fine esecuzione del motore nomina ogni caso una volta, con il numero di rilevazioni, e conta gli step eseguiti.

### Patch Changes

- [#298](https://github.com/pagopa/go-automation/pull/298) [`dd279e4`](https://github.com/pagopa/go-automation/commit/dd279e43818f7974d2dc2f709968200310e81ce8) - L'output e la bozza d'analisi leggono l'albero d'errore da una sola vista, costruita una volta per output.

  - La riga di copertura delle catene interrotte usa gli stessi testi della riga della catena: un'interruzione `skipped` si legge «non interrogato, identificatore mancante». La copertura strutturata (`coverage.interruptions`, `coverage.levels`) non cambia.
  - Le osservazioni di una detection (`outcome.detections[].observations`) hanno, per ogni valore, l'osservazione più vecchia fra quelle della detection e la correlazione del suo nodo e dei suoi antenati, in ordine di tempo.

- [#298](https://github.com/pagopa/go-automation/pull/298) [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74) - Nel resoconto della console ogni richiesta API Gateway apre la sua sezione («Richiesta API Gateway») e ogni lettura di un livello dell'albero apre la sua prima della query: le righe di una richiesta e le statistiche di una query non compaiono più sotto la sezione precedente. Il titolo della sezione di una lettura è l'etichetta del lettore (per i downstream Lambda «Query log <nome>»); `LambdaReporter.downstream` riceve solo log group e numero di log.
- Updated dependencies [[`811f211`](https://github.com/pagopa/go-automation/commit/811f211d37f8c9b7e9d79ac856b6ec1bca2789fc), [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74), [`57bfaf8`](https://github.com/pagopa/go-automation/commit/57bfaf84f77fc80b05f4e2ef533dcf804a37ef74)]:
  - @pagopa/go-aws@1.0.0-next.2
  - @pagopa/go-common@1.0.0-next.2

## 1.0.0-next.1

### Patch Changes

- Updated dependencies [[`879bba9`](https://github.com/pagopa/go-automation/commit/879bba9bd33cbf10e513d4cc37ba04d5f34b8543), [`95d3639`](https://github.com/pagopa/go-automation/commit/95d3639b92e919dbc0b7729f5d4668c1f46fcf43)]:
  - @pagopa/go-common@1.0.0-next.1
  - @pagopa/go-aws@1.0.0-next.1

## 1.0.0-next.0

### Major Changes

- [#281](https://github.com/pagopa/go-automation/pull/281) [`1d670e4`](https://github.com/pagopa/go-automation/commit/1d670e42e86757f418d9839f920473b4e9d30501) Thanks [@maxoly-pagopa](https://github.com/maxoly-pagopa)! - Prima pubblicazione su GitHub Packages (EVO-PKGPUB-OPUS-01): go-common diviso per area in sottopercorsi, go-aws con un sottopercorso per servizio AWS e gli SDK come peer facoltativi, go-runbook con engine, toolkit, inventory e runtime separati.

### Patch Changes

- [#283](https://github.com/pagopa/go-automation/pull/283) [`e3425f4`](https://github.com/pagopa/go-automation/commit/e3425f4eecc5e197aa232f8d9f51f76b0bf83883) Thanks [@maxoly-pagopa](https://github.com/maxoly-pagopa)! - Runbook INTEROP Selfcare: il caso noto `selfcare-kafka-broker-communication-errors`, presente in due runbook con regole diverse, è diviso in `selfcare-users-updater-kafka-broker-errors` (users-updater) e `selfcare-onboarding-kafka-broker-errors` (onboarding-consumer). Le regole e l'esito delle analisi non cambiano.
- Updated dependencies [[`1d670e4`](https://github.com/pagopa/go-automation/commit/1d670e42e86757f418d9839f920473b4e9d30501)]:
  - @pagopa/go-common@1.0.0-next.0
  - @pagopa/go-aws@1.0.0-next.0
