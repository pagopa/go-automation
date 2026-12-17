# Casi noti nel codice

Il codice dei runbook sta in `packages/go-runbook/src/inventory/<prodotto>/<famiglia>/<chiave>/`.
`show code` dà chiave, cartella, file e casi noti del runbook.

## La cartella di un runbook

| File                 | Contenuto                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `runbook.ts`         | `buildRunbook()`: la pipeline della famiglia con i casi noti                             |
| `registration.ts`    | chiave, prodotto, famiglia, alias dell'allarme, builder                                  |
| `knownErrors.ts`     | `KNOWN_ERRORS`: i casi noti del runbook                                                  |
| `knownServices.ts`   | servizi, log group, downstream (SEND)                                                    |
| `alarmDefinition.ts` | INTEROP: `defineInteropK8sAlarm` o `defineInteropApiGwAlarm`, con gli alias per ambiente |
| `__tests__/`         | test dei casi e del runbook                                                              |

Le registrazioni di un prodotto si raccolgono in `src/inventory/<prodotto>/manifest.ts`.

Il catalogo (`RUNBOOK_CATALOG`) risolve un runbook per chiave o per nome dell'allarme. gor2 lo legge dai sorgenti, così
vede anche il codice non compilato.

## Runbook nuovo: `scaffold`

1. **Donatori.** `scaffold`, senza `--from`, propone i tre donatori più vicini e, per ognuno, i campi che chiede.
   - Si copiano solo runbook "semplici", che hanno solo i file standard della famiglia.
   - Scegli quello della stessa famiglia con i servizi più simili.
2. **Prova.** `scaffold --from <chiave> --key <nuova> <campi> --dry-run` scrive l'anteprima nella run
   (`scaffold-preview/`) senza toccare l'inventario.
3. **Scrittura.** Lo stesso comando senza `--dry-run` scrive e registra nel manifest. Aggiungi `--confluence-url <url>`
   per il link alla pagina nuova.

| Famiglia        | Campi                                                                                                                                                                                                                                                                               |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEND apigw      | `--service` (servizio d'ingresso), `--account`, `--api-account`, `--api-log-group prod=<nome>,uat=<nome>`; `--api-execution-log-group prod=<nome>,uat=<nome>` solo se il runbook copiato legge i log di esecuzione (allora è obbligatorio); `--var-prefix` e `--log-group` ricavati |
| SEND service    | `--service`, `--account`; `--var-prefix` e `--log-group` (`/aws/ecs/<servizio>`) ricavati                                                                                                                                                                                           |
| SEND downstream | come service                                                                                                                                                                                                                                                                        |
| SEND lambda     | `--lambda`, `--account`; `--var-prefix` e `--log-group` (`/aws/lambda/<lambda>`) ricavati                                                                                                                                                                                           |
| INTEROP k8s     | `--pod-app`; `--var-prefix` ricavato; facoltativi `--alarm-name` (con `{key}`, `{env}`) e `--environments prod,att,test`                                                                                                                                                            |
| INTEROP apigw   | `--service`, `--api-gw-profile`, `--api-gw-ids prod=<id>,att=<id>`, `--alarm-name`; facoltativo `--pod-app`                                                                                                                                                                         |

Se un allarme SEND scrive l'ambiente nel nome, `--alarm-name` dà il modello con `{env}`
(`pn-foo-lambda-{env}-LogInvocationErrors-Alarm`): la chiave resta generica e gli alias sono quelli di prod e uat.
`--log-group` accetta un nome solo oppure `prod=<nome>,uat=<nome>`.

Per SEND `--account` e `--api-account` valgono `core` o `confinfo`: l'account AWS in cui stanno i log del servizio e
dell'API. I nomi per ambiente si verificano su AWS, prima di scrivere.

**Che cosa fa `scaffold`:**

- rinomina chiave e costanti;
- tiene solo i casi noti comuni alla famiglia e toglie gli altri, con i loro test;
- azzera le liste proprie del donatore (URL, servizi raggiungibili, downstream);
- mette la versione `1.0.0`;
- prima di scrivere, rifiuta chiavi o alias già nel catalogo e account id o profili nei file.

**Dopo `scaffold`:**

- **`leftovers`.** Rivedi a mano i valori del donatore ancora presenti, come descrizione, tag e commenti. `check` ha un
  passo `donor` che fallisce finché nel codice restano servizi o log group del donatore.
- **Casi noti.** Aggiungi quelli della pagina, uno per volta, con i loro test.

## Un caso noto

```typescript
knownError({
  code: 'SEND_APIGW_PDB2BAGA_PN-F24-SAF-STO-MET-GON',
  description: 'Metadati Safe Storage rimossi',
  condition: stepEvidenceMatches('query-pn-safestorage', 'errors=410 GONE'),
  title: 'PN-F24 - metadati Safe Storage rimossi (410 Gone)',
  resolution: 'Testo della pagina, migliorato solo nella forma',
  details: [['Errore', '{{vars.safeStorageErrorMsg}}']],
  analysis: { proposedStatus: 'IN_PROGRESS', analysisType: 'ANALYZABLE', finalActions: [], links: [] },
}),
```

- **`code`.** Lo propone `pnpm known-error:code <chiave> <nome-in-kebab-case>` (`--common` per un caso della
  famiglia). Si scrive una volta e non si ricalcola. Deve essere lo stesso nella sorgente YAML e in Watchtower.
- **`title` e `resolution`.** Vengono dalla sorgente (vedi [rules.md](rules.md)).
- **`condition`.** Si compone con le funzioni del motore e del toolkit (`stepEvidenceMatches`, `varMatches`, `all`,
  `any`, `not`, …). Usa quelle che il runbook usa già per casi simili.
- **Sovrapposizioni.** Più casi possono corrispondere alla stessa occorrenza. Se un caso spiega meglio lo stesso
  errore di un altro, lo dichiara con `supersedes: [<codice>]`: il caso sostituito resta nella traccia.
- **Regex.** Girano sulla riga serializzata in JSON: niente `\s` fra i campi di un log Lambda (il tab è `\t`).
  Ancorati al testo del messaggio.
- **Casi della famiglia.** Un caso della famiglia (codice con `COMMON`) si cambia nel toolkit, non nel runbook. Vale
  per tutti i runbook della famiglia: dopo, `check --full` e, per il YAML, `yaml-check --all`.

## Test

Ogni caso nuovo o cambiato ha un test con una riga di log **reale**, presa da AWS o da Watchtower e ripulita da dati
personali e account id.

- **Condizione del caso.** Usa `createTestContext` con i risultati degli step o le variabili, come in
  `__tests__/knownErrors.test.ts` dei runbook vicini.
- **Runbook intero sui log.** Usa `executeWithLogs` (`src/__tests__/helpers/`) e `logRow`/`messageRow` per le
  righe. Per INTEROP c'è `executeAlarmWithLogs` (`src/inventory/interop/shared/__tests__/helpers/`).
- **Occorrenze reali.** Alcuni runbook le raccolgono in `__tests__/realOccurrences.test.ts`. Aggiungi lì l'occorrenza
  che ha mostrato il caso.

Non usare id dei casi o riferimenti al codice come prova nella pagina: il test serve al codice, non alla sorgente.

## Changeset

Dopo l'ultima modifica, un file in `.changeset/`:

```markdown
---
'@pagopa/go-runbook': patch
---

Nel runbook pn-delivery-B2B-ApiGwAlarm riconosce il 410 Gone di Safe Storage sui metadati F24.
```

`minor` per un runbook nuovo, `patch` per una correzione.
