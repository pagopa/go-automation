# SPEC-012 · Ogni log group dei runbook SEND con il suo account logico — v01

- Stato: **bozza**, da approvare.
- Autore: Claude.
- Origine: il 10 dicembre 2026, provando `gor2` sui runbook SEND di Produzione, il committente ha ribadito la regola già
  decisa per go-runbook: un runbook dichiara, per ogni log group che legge, l'account logico in cui sta
  (`send/core`, `send/confinfo`); l'id reale sta solo nella rubrica.

## 1. Perché

SEND Produzione gira su più account AWS, tra cui core e confinfo. Un allarme di Produzione è di Produzione; i log che
il suo runbook legge stanno in uno o nell'altro account.

La regola è già scritta (RUNBOOKENGINE.md §7.1): uno step che legge un account diverso da quello dell'occorrenza
dichiara gli account logici con `accountSelections()` e li legge con `context.services.awsAccounts`; la rubrica
(`aws.account.directory`, voci `<prodotto>/<account>/<ambiente>=<id>`) dà l'id reale. Oggi la seguono tre runbook SEND
(Logsaver, SPID Hub, Downstream Monitoring).

Gli altri runbook SEND non la seguono: scrivono solo il nome del log group e lo leggono nell'account dell'occorrenza.
Esempio: il runbook di `pn-delivery-B2B-ApiGwAlarm` legge i log di pn-delivery (nel core) e quelli di pn-data-vault e
pn-safestorage (in confinfo). Un'occorrenza che porta l'account core non trova i log di confinfo; una che porta
confinfo non trova quelli del core. Il 10 dicembre 2026 `gor2 verify-aws` sul runbook B2B, con il solo profilo del
core, ha dato due log group assenti; con core e confinfo, tutti trovati.

## 2. Che cosa vede chi usa il repository

- Un runbook SEND scrive accanto a ogni log group l'account logico: `SEND_ACCOUNTS.core` o `SEND_ACCOUNTS.confinfo`.
- Il runbook legge ogni log group nel suo account, qualunque sia l'account dell'occorrenza: l'occorrenza serve solo a
  dire l'ambiente, attraverso la rubrica.
- Chi esegue i runbook SEND configura la rubrica: gli script lo fanno già (`aws.account.directory`), Watchtower lo farà
  con la sua specifica.

## 3. La proposta

### 3.1 Il tipo

Un tipo nuovo in `toolkits/common/accounts/`, `AccountLogGroup`: il nome del log group e il suo account logico. I
servizi e i log group delle famiglie SEND (`ApiGwService`, il log group dell'API Gateway, il log group di esecuzione,
gli authorizer, le Lambda degli hook, i log group delle famiglie `lambda`, `service` e `downstream`) passano da
stringa a `AccountLogGroup`, con l'account **obbligatorio**: un log group senza account non compila.

### 3.2 La lettura

Uno step che legge un `AccountLogGroup`:

- dichiara in `accountSelections()` una selezione con quell'account (`scope: 'every-account'`) e chiede il servizio
  `awsAccounts`; il motore prepara i lettori prima dell'esecuzione, come fa già (`assertAwsAccounts`);
- legge con il contesto dell'account, ricavato con `accountScopedContexts`, come fanno già gli step dei tre runbook.

Uno step che legge più log group di account diversi, come la discesa tra i servizi, dichiara tutti i loro account e
legge ogni log group nel contesto del suo.

Nessun ripiego: un log group si legge solo nel suo account.

### 3.3 Gli account dei log group

L'account di ogni log group si stabilisce su AWS, non a memoria: `gor2 verify-aws` con i profili del core e di
confinfo dice per ogni log group in quale account esiste. Il risultato si scrive nei runbook, famiglia per famiglia.

### 3.4 Esecuzione

- Gli script e `gor2` leggono già la rubrica e i profili: per eseguire un runbook SEND servono i profili del core e di
  confinfo e le voci della rubrica di SEND.
- In modalità `cloud` la lettura passa dal legame `oam` della porta degli account, che esiste già.
- Il catalogo dei runbook segna come oggi i runbook che chiedono `awsAccounts`: diventano tutti i runbook SEND.

### 3.5 Esempio: il runbook B2B

Oggi, in `inventory/send/apigw/pn-delivery-B2B-ApiGwAlarm/knownServices.ts`:

```typescript
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery',
  varPrefix: 'delivery',
  logGroup: '/aws/ecs/pn-delivery',
  executionLogGroup: DELIVERY_API_GW_EXECUTION_LOG_GROUP,
  mergeIdenticalErrors: true,
};

// in REACHABLE_SERVICES
{
  name: 'pn-data-vault',
  logGroup: '/aws/ecs/pn-data-vault-sep',
  varPrefix: 'dataVault',
  queryOverride: DATA_VAULT_QUERY,
},
```

Dopo:

```typescript
export const ENTRY_SERVICE: apigw.ApiGwService = {
  name: 'pn-delivery',
  varPrefix: 'delivery',
  logGroup: { name: '/aws/ecs/pn-delivery', account: SEND_ACCOUNTS.core },
  executionLogGroup: { name: DELIVERY_API_GW_EXECUTION_LOG_GROUP, account: SEND_ACCOUNTS.core },
  mergeIdenticalErrors: true,
};

// in REACHABLE_SERVICES
{
  name: 'pn-data-vault',
  logGroup: { name: '/aws/ecs/pn-data-vault-sep', account: SEND_ACCOUNTS.confinfo },
  varPrefix: 'dataVault',
  queryOverride: DATA_VAULT_QUERY,
},
```

Lo step che legge il log group, nel toolkit, oggi usa il servizio dell'occorrenza:

```typescript
await executeCloudWatchLogsQuery(context, [service.logGroup], query, timeRange, {});
```

Dopo dichiara l'account e legge nel suo contesto:

```typescript
override accountSelections(): ReadonlyArray<AwsAccountSelection> {
  return [{ subject: this.label, accounts: [this.service.logGroup.account], scope: 'every-account' }];
}

// nell'esecuzione
const [scoped] = accountScopedContexts(context, this.accountSelections()[0]!); // Safe: una selezione, un account
await executeCloudWatchLogsQuery(scoped.context, [service.logGroup.name], query, timeRange, {});
```

Con un'occorrenza di SEND Produzione, qualunque account porti, la rubrica dice che l'ambiente è `prod`:
`/aws/ecs/pn-delivery` si legge in `send/core/prod`, `/aws/ecs/pn-data-vault-sep` in `send/confinfo/prod`.

## 4. Test e verifica

- Test del tipo e della lettura: uno step con log group di due account legge ciascuno nel suo, con
  `InMemoryAwsAccountsPort`; un log group di confinfo con un'occorrenza del core si legge in confinfo.
- I test delle famiglie aggiornati; `check:new-class-tests` per le classi nuove.
- `gor2 verify-aws` su tutti i runbook SEND: ogni log group trovato nel suo account.
- `gor2 rta` e `replay` sul runbook B2B in Produzione: gli stessi esiti di oggi (tre HIT su tre).
- `pnpm build`, test di go-runbook, `pnpm lint`.

## 5. Fuori da questa specifica

- I ripieghi tra account (`fallbacks` di go-aws e la sintassi `profilo:riserva`): restano per gli script, ma i runbook
  SEND non ne hanno più bisogno.
- Watchtower: la rubrica ricavata dal suo catalogo è nella sua specifica, in go-watchtower-pro.
- Gli altri prodotti: INTEROP e gli altri hanno un account per ambiente e non cambiano.

## 6. Le scelte del committente

- **D1. Account obbligatorio.** Proposta: obbligatorio su ogni log group SEND, anche su quelli che stanno nell'account
  dell'occorrenza, così il runbook non dipende mai da quale account porta l'occorrenza.
- **D2. Rilascio.** Proposta: un changeset `minor` di `@pagopa/go-runbook`; il catalogo dei runbook cambia (tutti i
  SEND chiedono `awsAccounts`), e Watchtower li esegue solo dopo la sua specifica.
