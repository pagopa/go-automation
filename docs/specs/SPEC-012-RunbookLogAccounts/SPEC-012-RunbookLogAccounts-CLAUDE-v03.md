# SPEC-012 · Ogni log group dei runbook SEND con il suo account e il suo nome per ambiente — v03

- Stato: **bozza**, da approvare.
- Autore: Claude.
- Rispetto alla v02: recepisce il primo giro di Codex (registro accanto). Cambiano §2 (tutti i nomi di prod e UAT,
  SPID Hub), §4.4 (si preparano solo gli account dell'ambiente), §4.5 (i tipi pubblici restano compatibili, i builder e
  gli output), §4.7 (gli esecutori, la verifica, lo scaffolding, il catalogo), il nuovo §4.8 (i tre runbook che
  leggono più account), §5 e §8.
- Origine: il 10 dicembre 2026, provando `gor2` sui runbook SEND di Produzione, il committente ha ribadito la regola già
  decisa per go-runbook: un runbook dichiara, per ogni log group che legge, l'account logico in cui sta
  (`send/core`, `send/confinfo`); l'id reale sta solo nella rubrica. Ha aggiunto che prod e UAT sono diversi: esistono
  uat-core e uat-confinfo, quindi ogni log group ha quattro posti possibili.

## 1. Perché

SEND ha quattro account AWS: core e confinfo in prod, core e confinfo in UAT. Un allarme di SEND scattato in prod è
un allarme di prod. Il suo runbook legge log group che stanno in core o in confinfo; lo stesso log group in UAT può
avere un altro nome, e in teoria un altro account.

Oggi i runbook SEND, tranne tre (Logsaver, SPID Hub, Downstream Monitoring), scrivono solo il nome del log group e lo
leggono nell'account dell'occorrenza. Esempio: il runbook di `pn-delivery-B2B-ApiGwAlarm` legge
`/aws/ecs/pn-delivery` (nel core) e `/aws/ecs/pn-data-vault-sep` (in confinfo). Un'occorrenza che porta l'account core
non trova i log di confinfo; una che porta confinfo non trova quelli del core. E il nome del log group di accesso
dell'API Gateway è quello di prod anche quando l'occorrenza è di UAT.

La regola è già scritta (RUNBOOKENGINE.md §7.1): uno step che legge un account dichiara gli account logici con
`accountSelections()` e li legge con `context.services.awsAccounts`; la rubrica (`aws.account.directory`, voci
`<prodotto>/<account>/<ambiente>=<id>`) dà l'id reale. Questa specifica la applica a tutti i runbook SEND, con il nome
e l'account per ambiente.

## 2. I dati, verificati su AWS

Il 10 dicembre 2026, in sola lettura, con `describe-log-groups` e `get-rest-apis` in `eu-south-1`, per ognuno dei 45
log group che i runbook SEND e il toolkit SEND nominano (`/aws/ecs/pn-some-service` è un esempio di documentazione,
non esiste):

| Dove esiste                          | Log group                                                                                                                                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| prod-confinfo, non nel core          | `/aws/ecs/pn-address-manager`, `/aws/ecs/pn-data-vault-sep`, `/aws/ecs/pn-external-channel`, `/aws/ecs/pn-safe-storage`                                                                                                                                                                                |
| prod-core e prod-confinfo            | `/aws/ecs/pn-logsaver-be`, `/aws/lambda/Lambda-DailyExport-DynamoDbTable`, `/aws/lambda/pn-downstream-monitoring-lambda` (i runbook che li leggono usano già gli account logici)                                                                                                                       |
| prod-core e uat-core, stesso nome    | gli altri 14 `/aws/ecs/…` e 13 `/aws/lambda/…` (pn-delivery, pn-delivery-push, pn-external-registries, pn-f24, pn-mandate, pn-national-registries, pn-stream, pn-user-attributes, pn-bff, pn-service-desk, pn-emd-integration, i job del delayer, gli authorizer, le Lambda di versioning e di CDC, …) |
| solo prod-confinfo, nome di prod     | `spidhub-prod-hub-login`: non esiste nel core di prod né in quello di UAT                                                                                                                                                                                                                              |
| solo prod-core, in UAT un altro nome | i 7 log group di accesso dell'API Gateway (`pn-delivery-microsvc-prod-…-PublicApiLogGroup-…` e simili) e i 3 log group di esecuzione (`API-Gateway-Execution-Logs_<id>/unique`)                                                                                                                        |

Tutti i nomi diversi tra prod e UAT, tutti nel core:

| Log group                                          | prod                                                                                                               | uat                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| accesso pn-delivery PublicAPI (B2B)                | `pn-delivery-microsvc-prod-DeliveryMicroservicePublicAPI-1LXSVUHQG11JS-PublicApiLogGroup-Q9vhNTsSTzh7`             | `pn-delivery-microsvc-uat-DeliveryMicroservicePublicAPI-16C2ZGU1K1LNQ-PublicApiLogGroup-zeTTCW0Do2dI`             |
| accesso pn-delivery PublicIoAPI                    | `pn-delivery-microsvc-prod-DeliveryMicroservicePublicIoAPI-VKXCJ0RGO2A9-PublicApiLogGroup-7pB9Jdze4wiI`            | `pn-delivery-microsvc-uat-DeliveryMicroservicePublicIoAPI-1TAZTSG9V3PDS-PublicApiLogGroup-9OMF1xSY6i0z`           |
| accesso pn-delivery-push PublicAPI                 | `pn-delivery-push-microsvc-prod-DeliveryPushMicroservicePublicAPI-1RDV2OUR6YHIN-PublicApiLogGroup-DJFkmNW2FvW0`    | `pn-delivery-push-microsvc-uat-DeliveryPushMicroservicePublicAPI-19VZUUUSDVCDV-PublicApiLogGroup-ZmaJfFhxv7Sk`    |
| accesso pn-bff PublicWebAPI                        | `pn-bff-microsvc-prod-BffMicroservicePublicWebAPI-8Y6ZXNO6NRW5-PublicApiLogGroup-WgESVfe1onxD`                     | `pn-bff-microsvc-uat-BffMicroservicePublicWebAPI-1N9XOYC9J00B8-PublicApiLogGroup-VDqU8OOEj7e6`                    |
| accesso pn-national-registries                     | `pn-national-registries-microsvc-prod-NationalRegistryApiGateway-RO4SZA9UVEZ2-PublicApiLogGroup-RiRBuxKlpAEa`      | `pn-national-registries-microsvc-uat-NationalRegistryApiGateway-DXJ3H1N4O3EH-PublicApiLogGroup-i5N6759czNkj`      |
| accesso pn-stream                                  | `pn-stream-microsvc-prod-DeliveryProgressStreamMicroservicePublicAPI-7C4QX60DSSJ-PublicApiLogGroup-7hNXXQfsXQUN`   | `pn-stream-microsvc-uat-DeliveryProgressStreamMicroservicePublicAPI-14UKP5GPQWMLU-PublicApiLogGroup-VtInQKEMVpiR` |
| accesso pn-user-attributes PublicIoAPI             | `pn-user-attributes-microsvc-prod-AddressBookMicroservicePublicIoAPI-1C6CG6ZRGH1WD-PublicApiLogGroup-bYfVwP3QLlF0` | `pn-user-attributes-microsvc-uat-AddressBookMicroservicePublicIoAPI-15DLQGIHNDIZN-PublicApiLogGroup-WxZkY5Wu3OQ1` |
| esecuzione `pn-delivery-public-api-B2B-openapi`    | `API-Gateway-Execution-Logs_0moee7vwh8/unique`                                                                     | `API-Gateway-Execution-Logs_ybm6x73l0l/unique`                                                                    |
| esecuzione `pn-delivery-public-api-IO_EXP-openapi` | `API-Gateway-Execution-Logs_64pohg7bg0/unique`                                                                     | `API-Gateway-Execution-Logs_k6tj47klpa/unique`                                                                    |
| esecuzione `pn-stream-…-B2B-openapi`               | `API-Gateway-Execution-Logs_896uiabb64/unique`                                                                     | `API-Gateway-Execution-Logs_camlb9b1x1/unique`                                                                    |
| esecuzione `pn-bff-public-api-WEB-openapi`         | `API-Gateway-Execution-Logs_m93sy9txx7/unique`                                                                     | `API-Gateway-Execution-Logs_img1w6sk7b/unique`                                                                    |

Il runbook di SPID Hub (`spidhub-prod-ExternalELBAlarm`) è solo di prod: dichiara il suo log group con l'ambiente
`prod` soltanto, e in UAT si rifiuta prima di leggere (`AWS_ACCOUNT_ENVIRONMENT_NOT_ALLOWED`), come oggi.

**Non verificato: uat-confinfo.** Sul PC non c'è un profilo SSO per l'account confinfo di UAT (ci sono solo
`sso_pn-core-prod`, `sso_pn-confinfo-prod` e due profili dello stesso account core di UAT). Finché non c'è, i log group
di confinfo in UAT si dichiarano come in prod e si verificano nella fase 3 (D4).

**Anomalia trovata.** Il runbook di `pn-delivery-B2B-ApiGwAlarm` usa come log group di esecuzione
`API-Gateway-Execution-Logs_64pohg7bg0/unique` (`DELIVERY_API_GW_EXECUTION_LOG_GROUP`, in
`inventory/send/shared/`), che è quello dell'API `pn-delivery-public-api-IO_EXP-openapi`. L'API B2B
(`pn-delivery-public-api-B2B-openapi`, id `0moee7vwh8`) ha il suo: `API-Gateway-Execution-Logs_0moee7vwh8/unique`. La
stessa costante serve anche al runbook IO_EXP, per cui è giusta (D3).

## 3. Che cosa vede chi usa il repository

- Un runbook SEND scrive, accanto a ogni log group, l'account logico (`SEND_ACCOUNTS.core` o
  `SEND_ACCOUNTS.confinfo`) e, quando cambiano tra gli ambienti, il nome o l'account di ogni ambiente.
- Il runbook legge ogni log group nel suo account e con il suo nome, nell'ambiente dell'occorrenza, qualunque sia
  l'account che l'occorrenza porta.
- Chi esegue un runbook SEND dà la rubrica con le voci di SEND: `gor2`, `go-analyze-alarm` e `go-rta-check` la
  accettano già (`--aws-account-directory`, `AWS_ACCOUNT_DIRECTORY`, `aws.account.directory`). Il ripiego
  `profilo:riserva` non serve più per SEND.
- I runbook degli altri prodotti non cambiano.

## 4. La proposta

### 4.1 Il tipo

In `toolkits/common/accounts/`, un tipo per file:

```typescript
/** A log group and the logical account it lives in, with what changes in some environments. */
export interface AccountLogGroup {
  readonly account: AwsLogicalAccount;
  readonly name: string;
  readonly environments?: Readonly<Record<string, AccountLogGroupVariant>>;
}

/** What a log group changes in one environment: its name, its account, or both. */
export interface AccountLogGroupVariant {
  readonly account?: AwsLogicalAccount;
  readonly name?: string;
}
```

`account` e `name` valgono in ogni ambiente; `environments` cambia uno dei due, o tutti e due, in un ambiente.

Una funzione pura, `resolveAccountLogGroup(logGroup, environment)`, dà `{ account, name }` dell'ambiente.

### 4.2 Il modo di leggere: l'occorrenza dice solo l'ambiente

Oggi `selectAwsAccounts` rifiuta una selezione che non contiene l'account dell'occorrenza
(`AWS_OCCURRENCE_ACCOUNT_MISMATCH`): con un'occorrenza che porta confinfo, uno step che legge solo `send/core` fallisce.
È giusto per i tre runbook di oggi, che leggono tutti gli account dell'allarme; non per un log group che sta in un
account preciso.

`AwsAccountSelection.scope` riceve un terzo valore, `'environment'`: l'occorrenza serve solo a ricavare l'ambiente
(`port.environment()`, dalla rubrica), e la selezione legge i suoi account in quell'ambiente senza chiedere che
l'occorrenza ne faccia parte. Gli altri due valori non cambiano.

Sul PC, in modalità `profiles`, `go-rta-check` e `gor2 rta` costruiscono oggi i servizi dell'occorrenza con il profilo
del suo account (`servicesFor`) prima di legare la porta degli account. Resta così: chi analizza un allarme SEND sul
PC ha i profili di core e confinfo dell'ambiente, e la guida lo dice. Watchtower, che legge con OAM, non ne è toccato.

### 4.3 La lettura

`executeCloudWatchLogsQuery`, il punto da cui passano tutte le letture (direttamente o con `tryCloudWatchLogsRead` e
`readCloudWatchLogsBatches`), accetta log group `string | AccountLogGroup`:

- una stringa si legge come oggi, con `context.services.cloudWatchLogs`: i runbook degli altri prodotti non cambiano;
- un `AccountLogGroup` si risolve nell'ambiente dell'esecuzione (`awsAccounts.environment()`) e si legge con
  `awsAccounts.cloudWatchLogsFor(account)`, con il nome dell'ambiente;
- una lettura con log group di account diversi si divide in una query per account, e le righe si uniscono in ordine di
  tempo; la saturazione e gli errori restano per account, come la copertura li riporta oggi.

Nessun ripiego: un log group si legge solo nel suo account.

Esempio, occorrenza di prod che porta l'account confinfo:

```text
port.environment()            → prod (dalla rubrica: l'id dell'occorrenza è send/confinfo/prod)
/aws/ecs/pn-delivery          → send/core     → send/core/prod     → letto nel core di prod
/aws/ecs/pn-data-vault-sep    → send/confinfo → send/confinfo/prod → letto in confinfo di prod
log di accesso B2B            → send/core, nome di prod
```

La stessa occorrenza in UAT legge `send/core/uat` e `send/confinfo/uat`, con il nome UAT del log di accesso.

### 4.4 La dichiarazione

Il motore prepara i lettori prima dell'esecuzione (`assertAwsAccounts`) con le selezioni che gli step e i lettori
dell'albero dichiarano (`collectRunbookSteps` raccoglie già gli uni e gli altri). Ogni step o lettore che legge un
`AccountLogGroup` dichiara, con una funzione comune `accountSelectionOf(subject, logGroups)`, una selezione
`scope: 'environment'` con i suoi log group. Il motore la risolve nell'ambiente dell'esecuzione **prima** di
controllare e preparare: si preparano solo gli account che i log group usano in quell'ambiente, senza doppioni. Un log
group che in UAT sta in confinfo non chiede la voce del core di UAT. La stessa risoluzione serve alla cache di
`go-rta-check` (`checkOccurrence.ts`), perché l'impronta resti quella degli account letti davvero. Un account che
manca nella rubrica dà `AWS_ACCOUNT_NOT_CONFIGURED` prima di leggere, come oggi: è un errore di configurazione, non
dei log.

I punti che leggono i log e cambiano:

| Dove                                                                                                        | Che cosa legge                         |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `toolkits/send/families/apigw/steps/QueryServiceLogsStep.ts`                                                | i log dei servizi                      |
| `toolkits/send/families/apigw/tree/ServiceLogsLevelReader.ts`                                               | la discesa tra i servizi               |
| `toolkits/common/families/apigw/steps/QueryApiGwExecutionLogsStep.ts`                                       | i log di esecuzione dell'API Gateway   |
| `toolkits/common/steps/aws/cloudwatch-logs/CloudWatchLogsQueryStep.ts`                                      | il log di accesso e le query generiche |
| `toolkits/common/tree/CloudWatchLogsLevelReader.ts`                                                         | i livelli dell'albero degli errori     |
| `toolkits/common/families/lambda/steps/QueryLambdaInvocationStep.ts`                                        | le Lambda e gli authorizer             |
| `inventory/send/apigw/pn-delivery-B2B-ApiGwAlarm/QueryVersioningLambdaErrorsStep.ts`                        | la Lambda di versioning                |
| `inventory/send/apigw/pn-stream-delivery-progress-B2B-ApiGwAlarm/QueryStreamLambdaLogsStep.ts`              | la Lambda dello stream                 |
| `inventory/send/downstream/pn-address-manager-POSTEL-downstream-detection-Alarm/VerifyPostelBatchesStep.ts` | i lotti Postel                         |

Gli step comuni servono anche a INTEROP: accettano `string | AccountLogGroup` e con una stringa si comportano come oggi.

### 4.5 I tipi di SEND

I campi dei log group delle famiglie SEND passano da `string` a `AccountLogGroup`: `ApiGwService.logGroup` ed
`executionLogGroup`, il log group dell'API Gateway (`apiGwLogGroup`), le voci di `API_GW_AUTHORIZER_LAMBDAS`, i log
group degli hook, `LambdaFunction.logGroup` nei runbook SEND della famiglia `lambda`, e quelli delle famiglie `service`
e `downstream`. Dove il tipo è comune con INTEROP (`LambdaFunction`), il campo diventa `string | AccountLogGroup`.

I tipi pubblici restano compatibili: ogni campo diventa `string | AccountLogGroup`, così chi costruisce oggi un
`apigw.ApiGwService` con una stringa continua a compilare, e il rilascio resta `minor`. I report dell'API
(`packages/go-runbook/api/*.api.md`) si aggiornano e passano `pnpm check:published`.

L'obbligo per SEND lo garantisce un test: costruisce ogni runbook SEND del catalogo e fallisce se uno step o un lettore
legge un log group senza account.

Cambiano con i tipi, perché oggi trattano i log group come stringhe:

- la validazione dei builder: `getEffectiveExecutionLogGroup` (`executionLogEnablement.ts`) e
  `validateServiceIdentity.ts` fanno `.trim()` sul nome. Controllano il nome di base e quelli delle varianti, senza
  scegliere l'ambiente, che alla costruzione non c'è; una stringa vuota resta «assente» come oggi;
- il lettore della traccia dei servizi (`ServiceTraceLevelReader.ts`) e la sua configurazione;
- l'output delle famiglie: le guardie di `ApiGwRunbookContext`, `LambdaRunbookContext` e `ServiceRunbookContext`
  chiedono stringhe, e `buildFamilyOutputContext` le usa. I campi pubblicati restano stringhe, con il **nome risolto
  nell'ambiente**: un'esecuzione di UAT riporta il nome di UAT.

### 4.6 Esempio: il runbook B2B

Oggi, in `inventory/send/apigw/pn-delivery-B2B-ApiGwAlarm/knownServices.ts`:

```typescript
export const API_GW_LOG_GROUP =
  'pn-delivery-microsvc-prod-DeliveryMicroservicePublicAPI-1LXSVUHQG11JS-PublicApiLogGroup-Q9vhNTsSTzh7';

export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery',
  varPrefix: 'delivery',
  logGroup: '/aws/ecs/pn-delivery',
  executionLogGroup: DELIVERY_API_GW_EXECUTION_LOG_GROUP,
  mergeIdenticalErrors: true,
};

// in REACHABLE_SERVICES
{ name: 'pn-data-vault', logGroup: '/aws/ecs/pn-data-vault-sep', varPrefix: 'dataVault', queryOverride: DATA_VAULT_QUERY },
```

Dopo:

```typescript
export const API_GW_LOG_GROUP: AccountLogGroup = {
  account: SEND_ACCOUNTS.core,
  name: 'pn-delivery-microsvc-prod-DeliveryMicroservicePublicAPI-1LXSVUHQG11JS-PublicApiLogGroup-Q9vhNTsSTzh7',
  environments: {
    uat: { name: 'pn-delivery-microsvc-uat-DeliveryMicroservicePublicAPI-16C2ZGU1K1LNQ-PublicApiLogGroup-zeTTCW0Do2dI' },
  },
};

export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery',
  varPrefix: 'delivery',
  logGroup: { account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-delivery' },
  executionLogGroup: B2B_API_GW_EXECUTION_LOG_GROUP, // D3
  mergeIdenticalErrors: true,
};

// in REACHABLE_SERVICES
{
  name: 'pn-data-vault',
  logGroup: { account: SEND_ACCOUNTS.confinfo, name: '/aws/ecs/pn-data-vault-sep' },
  varPrefix: 'dataVault',
  queryOverride: DATA_VAULT_QUERY,
},
```

Un log group che cambiasse account in UAT si scriverebbe così:

```typescript
{ account: SEND_ACCOUNTS.core, name: '/aws/ecs/pn-x', environments: { uat: { account: SEND_ACCOUNTS.confinfo } } }
```

### 4.7 Gli esecutori e gli strumenti

- **`gor2 verify-aws`** oggi controlla i nomi del dossier e dà `FOUND` al primo profilo che trova il log group: un
  `pn-data-vault-sep` dichiarato per sbaglio nel core passerebbe, perché lo trova il profilo di confinfo. Per i runbook
  SEND la verifica parte dal runbook costruito: per ogni ambiente risolve ogni log group dichiarato e controlla il nome
  esatto con il profilo dell'account che la rubrica indica (l'id del profilo, da STS, deve essere quello della voce).
  Una variante che manca, o un account senza profilo, rende la verifica incompleta, non riuscita.
- **`gor2 rta` e `replay`**: registrano già le letture per account (`account:<nome>` in `RecordingAccountsPort`). Una
  registrazione SEND fatta prima di questa specifica, senza account, non si può riprodurre: `replay` lo dice e chiede
  di registrare di nuovo. Oggi un replay che fallisce prima di leggere, o con `EXECUTION-ERROR`, dà comunque `ok: true`
  (conta solo `NO-EVIDENCE`): da ora un'esecuzione non riuscita fa fallire il replay.
- **`gor2 scaffold`** scrive oggi i log group SEND come stringhe (`familyRules.ts`) e lascia il log group di esecuzione
  del runbook da cui copia. Da ora chiede l'account di ogni log group SEND e i nomi per ambiente, e per l'API Gateway il
  log group di esecuzione della nuova API, oppure lo toglie. Le dichiarazioni generate si controllano prima di
  registrare il runbook nel manifest.
- **`go-analyze-alarm`** senza occorrenza (modalità per intervallo) legge l'ambiente da `aws.account.environment`: la
  guida dice che per SEND va dato sempre, e uguale all'ambiente del profilo degli allarmi.
- **Il catalogo pubblicato** non dice quali servizi un runbook chiede (`descriptorFrom` porta identità, errori noti e
  impronta). Watchtower lo ricava già dagli step del runbook costruito (`isExecutable`, con `requiredServices`): non
  serve un campo nuovo nel catalogo, e i runbook SEND risultano non eseguibili da Watchtower finché non ha la rubrica.

### 4.8 I tre runbook che leggono più account

- **Logsaver** (`QueryLogsaverDiagnosticsStep`) e **Downstream Monitoring** (`lambdaLogReader.ts`) leggono lo stesso
  nome di log group in core e in confinfo: restano con le selezioni di oggi (tutti e due gli account, o quello
  dell'occorrenza), che questa specifica non cambia.
- **DailyExport** (`Lambda-DailyExport-DynamoDbTable-LogInvocationErrors-Alarm`) usa `sources: 'configured-sources'`:
  legge in **tutti** i profili configurati, quindi sul PC con i profili di prod e di UAT legge tutti e due gli ambienti.
  Passa a una selezione esplicita di `send/core` e `send/confinfo` nell'ambiente dell'esecuzione, come Downstream
  Monitoring, con le righe che portano l'account da cui vengono.

## 5. Test e verifica

- `resolveAccountLogGroup`: nome e account di base, variante di nome, variante di account, ambiente senza variante.
- `selectAwsAccounts` con `scope: 'environment'`: un'occorrenza di confinfo legge `send/core` dello stesso ambiente;
  le selezioni degli altri due valori si comportano come oggi.
- `executeCloudWatchLogsQuery` con `InMemoryAwsAccountsPort`: un log group di confinfo con un'occorrenza del core si
  legge in confinfo; due log group di account diversi fanno due query; una stringa si legge come oggi.
- Il test dell'obbligo del §4.5 sul catalogo SEND.
- La preparazione del §4.4: un log group con l'account cambiato in UAT, senza la voce del core di UAT nella rubrica,
  si legge.
- I builder accettano `AccountLogGroup` e stringhe; una stringa vuota resta «assente».
- L'output delle famiglie con una variante UAT riporta il nome di UAT; con una stringa, come oggi.
- `gor2 verify-aws`: un log group di confinfo dichiarato nel core risulta sbagliato; una variante mancante rende la
  verifica incompleta.
- `gor2 replay`: una registrazione SEND senza account chiede di registrare di nuovo; un'esecuzione non riuscita fa
  fallire il replay.
- `gor2 scaffold` di un runbook SEND scrive gli account e i nomi per ambiente.
- DailyExport legge `send/core` e `send/confinfo` dell'ambiente dell'esecuzione, non tutti i profili configurati.
- `pnpm check:published` con i report dell'API aggiornati.
- I test delle famiglie e degli step aggiornati; `check:new-class-tests` per le classi nuove.
- `gor2 verify-aws` su ogni runbook SEND, con i profili di prod-core, prod-confinfo, uat-core e uat-confinfo: ogni log
  group trovato nel suo account e con il suo nome, in prod e in UAT.
- `gor2 rta` e `replay` sul runbook B2B in prod, con la rubrica di SEND e senza ripieghi: tre HIT su tre, come il 10
  dicembre 2026 con il ripiego.
- `pnpm build`, i test di go-runbook, `pnpm lint`.

## 6. Fuori da questa specifica

- INTEROP e gli altri prodotti: le loro stringhe si leggono come oggi.
- Watchtower: la rubrica che dà a go-runbook è nella sua specifica, in go-watchtower-pro.
- I ripieghi di go-aws (`fallbacks`, `profilo:riserva`): restano, per chi li usa fuori da SEND.

## 7. Le scelte del committente

- **D1. Account obbligatorio per SEND.** Proposta: obbligatorio su ogni log group SEND, anche su quelli nel core, con
  il test del §4.5, così il runbook non dipende mai dall'account che l'occorrenza porta.
- **D2. Il modo `'environment'`.** Proposta: un terzo valore di `scope` (§4.2), invece di togliere il controllo
  sull'account dell'occorrenza, che resta per i tre runbook di oggi.
- **D3. Il log di esecuzione del B2B.** Proposta: correggere in questa specifica il runbook B2B perché legga
  `API-Gateway-Execution-Logs_0moee7vwh8/unique` (la sua API) invece di quello di IO_EXP, verificandolo con `rta` e
  `replay`.
- **D4. uat-confinfo.** Serve un profilo SSO dell'account confinfo di UAT per verificare i log group di confinfo in
  UAT; fino ad allora si dichiarano come in prod.

## 8. Il piano

1. **Il motore.** `AccountLogGroup`, `resolveAccountLogGroup`, lo `scope: 'environment'`, la lettura del §4.3,
   `accountSelectionOf`, la preparazione per ambiente del §4.4 (anche nella cache di `go-rta-check`), con i test.
2. **Gli step e i tipi.** I punti del §4.4, i tipi, i builder e gli output del §4.5, i report dell'API, con i test.
3. **Gli strumenti.** `gor2 verify-aws`, `replay` e `scaffold` del §4.7; la guida di `go-analyze-alarm`.
4. **I runbook SEND.** L'account e i nomi per ambiente di ogni log group, dai dati del §2 e da `gor2 verify-aws` sui
   quattro account; la correzione di D3; il test dell'obbligo; DailyExport del §4.8.
5. **La verifica.** `rta` e `replay` sul B2B, `verify-aws` su tutti; `pnpm build`, test, `pnpm lint`; changeset
   `minor` di `@pagopa/go-runbook`.
