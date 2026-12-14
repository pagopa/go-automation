# SPEC-013 · Un accesso AWS al posto dei nomi dei profili — v01

- Stato: **bozza**, da approvare.
- Autore: Claude.
- Origine: l'11 dicembre 2026 il committente ha chiesto di non dover più scrivere il nome di un profilo AWS né
  l'ambiente da leggere. Vuole dire una volta sola **a che cosa accede**, per esempio `send/prod/readonly`, e lasciare
  che script e `gor2` ricavino da una rubrica locale i profili e l'ambiente. Il nome del parametro lo propone l'autore
  (D1).

## 1. Perché

Oggi chi lancia uno script AWS scrive i nomi dei propri profili locali, che sono arbitrari e cambiano da macchina a
macchina. Per un runbook SEND deve anche dare l'ambiente a parte. Esempio reale del 10 dicembre 2026:

```bash
pnpm go:analyze:alarm:dev --alarm-name pn-MetadataStatusUpdaterLambda-ESM-Alarm \
  --alarm-datetime 2026-11-09T19:09:00.000Z \
  --aws-profiles <profilo core prod>,<profilo confinfo prod>
# ✗ The execution has no occurrence: set the environment to read (aws.account.environment)
```

L'informazione che conta è una sola, "SEND, produzione, in sola lettura", ma va scritta in due parametri e con nomi
che solo quella macchina conosce. Gli errori nascono da qui: un profilo di un ambiente e l'ambiente di un altro, un
profilo core dove serviva confinfo, un parametro dimenticato.

I numeri:

- **22 script** dichiarano un parametro profilo: 12 `aws.profile` (un profilo) e 11 `aws.profiles` (più profili); uno,
  `go-rta-check`, li dichiara entrambi. Per prodotto: 8 generici AWS (`scripts/aws`), 8 SEND, 4 GO, 2 INTEROP.
- `go-analyze-alarm` ha in più `aws.account.environment`, obbligatorio di fatto per i runbook SEND.
- `gor2` prende i profili con `--aws-profiles` in sei comandi (`verify-aws`, `aws-query`, `aws-read`, `aws-object`,
  `rta`, `patch`).
- Il client AWS predefinito di uno script (`script.aws.clients.*`) è sempre il **primo** profilo della lista
  (`AWSMultiClientProvider`): l'ordine in cui si scrivono i profili decide su quale account lavora lo script.

## 2. Che cosa vede chi usa il repository

Una volta sola, nella configurazione locale (fuori dal repository, come la rubrica degli account), si scrive la
**rubrica degli accessi**: per ogni account, ambiente e livello di accesso, il nome del proprio profilo.

```
AWS_ACCESS_DIRECTORY=send/core/prod/readonly=mio-core-prod-ro,send/confinfo/prod/readonly=mio-confinfo-prod-ro,send/core/prod/operations=mio-core-prod-ops,send/core/uat/readonly=mio-core-uat-ro,send/confinfo/uat/readonly=mio-confinfo-uat-ro,interop/main/prod/readonly=mio-interop-prod-ro,interop/main/test/readonly=mio-interop-test-ro,interop/main/att/readonly=mio-interop-att-ro
```

(I nomi dei profili sono inventati; quelli veri stanno solo sulla macchina di chi li usa.)

Da lì in poi, in ogni script e in `gor2`:

```bash
pnpm go:analyze:alarm:dev --alarm-name pn-MetadataStatusUpdaterLambda-ESM-Alarm \
  --alarm-datetime 2026-11-09T19:09:00.000Z --aws-access send/prod/readonly
```

Lo script:

1. legge `send/prod/readonly`: prodotto `send`, ambiente `prod`, accesso `readonly`;
2. prende dalla rubrica i profili di **tutti** gli account SEND per quell'ambiente e quell'accesso: core e confinfo;
3. imposta l'ambiente `prod` dove lo script lo usa (`aws.account.environment`);
4. continua come se gli avessi passato quei profili con `--aws-profiles`.

Nessun nome di profilo, nessun ambiente da scrivere a parte. `--aws-profiles` resta per i casi a mano.

## 3. La proposta

### 3.1 Il parametro e la rubrica

- **`aws.access`** (`--aws-access`, variabile `AWS_ACCESS`): uno o più accessi, separati da virgola. Ogni accesso è
  `<prodotto>/<ambiente>/<accesso>` (tutti gli account del prodotto) oppure `<prodotto>/<account>/<ambiente>/<accesso>`
  (un account solo). Esempi: `send/prod/readonly`, `send/confinfo/prod/readonly`,
  `interop/prod/readonly,interop/test/readonly`.
- **`aws.access.directory`** (`--aws-access-directory`, variabile `AWS_ACCESS_DIRECTORY`): voci
  `<prodotto>/<account>/<ambiente>/<accesso>=<profilo>`, separate da virgola. Lo stesso formato di
  `aws.account.directory`, con l'accesso in più e il profilo al posto dell'id.
- **INTEROP** ha un account per ambiente: il suo account logico si chiama `main` (`interop/main/prod/readonly`).
- Prodotti, account, ambienti e accessi sono nomi liberi: il codice non conosce "readonly" o "operations", li confronta
  e basta. Un accesso che la rubrica non ha è un errore (§3.4).
- Entrambi seguono le regole di tutti gli altri parametri: riga di comando, variabile d'ambiente, `configs/.env`, con
  la stessa precedenza e la stessa colonna "Source" nel riepilogo della configurazione.
- Nella Lambda e negli altri ambienti gestiti da AWS si ignorano, come oggi i profili: le credenziali sono quelle del
  ruolo.

### 3.2 Dove sta il codice

- **`@pagopa/go-aws/profiles`** (pubblicato): la lettura della rubrica e del valore di `aws.access` e la scelta dei
  profili, funzioni pure come `parseAwsAccountDirectory`. Non contiene nomi di profilo: li riceve a runtime.
- **`@go-automation/go-script`** (`GOScript`): ogni script che dichiara `aws.profile` o `aws.profiles` riceve da solo
  anche `aws.access` e `aws.access.directory` (D3). Quando `aws.access` è impostato, `GOScript` sostituisce la lista
  dei profili con quella della rubrica, prima del login SSO e della costruzione dei client: il resto dello script non
  cambia.
- **`gor2`**: `--aws-access` in tutti i comandi che oggi accettano `--aws-profiles`, la rubrica da
  `AWS_ACCESS_DIRECTORY`, con le stesse funzioni di `go-aws`. La skill `gor2` e i suoi riferimenti usano `--aws-access`
  negli esempi.

### 3.3 Quale account usa uno script (il client predefinito)

Uno script che lavora su **un** account dichiara quale, con l'account logico. Esempio:
`send-download-safestorage-attachments` scarica dal bucket di Safe Storage, che sta nell'account **confinfo**. Dichiara
`awsAccounts: ['send/confinfo']` nelle opzioni di `GOScript`.

| Comando                              | Profili scelti                    | Client predefinito |
| ------------------------------------ | --------------------------------- | ------------------ |
| `--aws-access send/prod/readonly`    | solo `mio-confinfo-prod-ro`       | confinfo prod      |
| `--aws-access send/uat/readonly`     | solo `mio-confinfo-uat-ro`        | confinfo UAT       |
| `--aws-access interop/prod/readonly` | nessuno: errore, lo script è SEND | —                  |

Uno script che non dichiara account:

- se usa **più profili** (`aws.profiles`, per esempio `go-analyze-alarm`) li riceve tutti, nell'ordine della rubrica.
  I runbook scelgono già il profilo giusto per ogni log group (account logici e STS), quindi l'ordine non conta;
- se usa **un profilo** (`aws.profile`, per esempio gli 8 script generici `aws-dump-sqs`, `aws-put-sqs`, …) e
  l'accesso comprende più account, si ferma e chiede di nominare l'account: `--aws-access send/core/prod/readonly`.

Senza questa dichiarazione, con `send/prod/readonly` uno script a un account riceverebbe core e confinfo, userebbe il
primo e cercherebbe il bucket di Safe Storage nell'account sbagliato.

### 3.4 Gli errori

Ogni errore si ferma prima di qualsiasi login o lettura e dice che cosa manca, dove l'ha letto e come si corregge. I
messaggi seguono la lingua degli altri messaggi degli script (inglese). Esempi:

- **`--aws-profiles` e `--aws-access` insieme**, da qualunque fonte:
  `Both aws.profiles (Environment configs/.env) and aws.access (CommandLine) are set: use only one. aws.access picks the profiles from the access directory (aws.access.directory); aws.profiles names them directly.`
  Lo stesso per `aws.profile`.
- **Voce mancante**:
  `The access directory (aws.access.directory) has no entry for send/confinfo/prod/operations: add send/confinfo/prod/operations=<profile> or use another access. Entries for send/prod: send/core/prod/readonly, send/confinfo/prod/readonly, send/core/prod/operations.`
- **Script a un profilo, più account**:
  `aws-dump-sqs uses one AWS account, but send/prod/readonly covers 2 (send/core, send/confinfo): name the account, e.g. --aws-access send/core/prod/readonly.`
- **Prodotto o account diverso da quello dichiarato dallo script**:
  `send-download-safestorage-attachments reads send/confinfo, but the access interop/prod/readonly does not cover it.`
- **Ambiente in conflitto**: `aws.account.environment` diverso dall'ambiente di `aws.access`, oppure più ambienti in
  `aws.access` per uno script che ne legge uno solo:
  `aws.access covers prod and uat, but go-analyze-alarm reads one environment: pass one environment, or set aws.account.environment.`
- **Profilo nell'account sbagliato** (D4): quando la rubrica degli account c'è, il profilo scelto per
  `send/core/prod` deve stare, secondo STS, nell'account di `send/core/prod`:
  `The profile for send/core/prod/readonly is in account 000000000102, which the account directory assigns to send/confinfo/prod: fix the access directory.`
  Il messaggio stampato non contiene il nome del profilo, come gli altri errori sugli account; il nome va solo nella
  diagnostica locale.

### 3.5 Più ambienti

`gor2 rta` e `go-rta-check` leggono occorrenze di più ambienti nella stessa esecuzione. Si passano più accessi:
`--aws-access interop/prod/readonly,interop/test/readonly,interop/att/readonly`. Uno script che legge un solo ambiente
(`go-analyze-alarm`) con più ambienti si ferma (§3.4).

## 4. Test e verifica

- **Unità, `go-aws/profiles`**: lettura della rubrica (voci valide, malformate, doppie) e del valore (tre e quattro
  parti, più valori); scelta dei profili con e senza account dichiarati; ogni errore del §3.4 con il suo messaggio.
- **`GOScript`**: `aws.access` sostituisce i profili prima del login; conflitto con `aws.profile`/`aws.profiles` da
  ogni fonte; parametri aggiunti agli script con un parametro profilo e non agli altri; ignorati negli ambienti
  gestiti da AWS; `aws.account.environment` impostato da `aws.access` e conflitto tra i due.
- **`gor2`**: `--aws-access` in ogni comando che accetta `--aws-profiles`, conflitto tra i due, più ambienti in `rta`.
- **Prova reale**, in sola lettura, sulla macchina del committente:
  - `go-analyze-alarm` sull'allarme del §1 con `--aws-access send/prod/readonly` dà lo stesso esito della stessa
    esecuzione con `--aws-profiles` e `--aws-account-environment prod`;
  - `send-download-safestorage-attachments` con `--aws-access send/prod/readonly` trova il bucket di Safe Storage in
    confinfo;
  - `gor2 rta` su un runbook INTEROP con i tre ambienti dà gli stessi esiti di una run con `--aws-profiles`;
  - ogni errore del §3.4 provocato una volta, con il messaggio atteso.
- `pnpm check` lo decide il committente; durante lo sviluppo build, test, lint e format dei package toccati.

## 5. Fuori da questa specifica

- **Ricavare i profili da `~/.aws/config`** (`sso_account_id` più la rubrica degli account): niente lista da
  mantenere, ma funziona solo con i profili SSO che dichiarano l'account e deve comunque scegliere tra più profili
  dello stesso account. La rubrica esplicita è più semplice da leggere e da controllare.
- **Un carattere jolly** (`send/*/readonly`): rimandato; più accessi separati da virgola coprono gli stessi casi.
- **Togliere `aws.profile`, `aws.profiles` o `aws.account.permission.sets`**: restano tutti. Con `aws.access` ogni
  account ha un profilo per accesso, quindi i permission set non servono; senza, valgono come oggi.
- **La Lambda di Watchtower**: non ha profili, non cambia.

## 6. Le scelte del committente

Già decise l'11 dicembre 2026:

- `gor2` è compreso.
- INTEROP ha l'account logico `main`.
- Il livello di accesso è un nome libero della rubrica; il codice non lo interpreta.
- `--aws-profiles` e il nuovo parametro insieme: errore chiaro.
- Il nuovo parametro segue lo standard di tutti gli altri (riga di comando, ambiente, `configs/.env`).

Aperte:

- **D1 · Il nome.** Proposta: **`--aws-access`** (`aws.access`) con la rubrica `aws.access.directory`. Il valore dice
  a che cosa accedi: `--aws-access send/prod/readonly` si legge "accesso AWS: SEND, produzione, sola lettura", e da lì
  lo script ricava profili e ambiente. Alternative valutate: `--aws-target` (dice dove, non con quali permessi),
  `--aws-identity` (dice chi, non dove), `--aws-environment` (dice solo l'ambiente). Alias proposto: `-aa`, oggi libero.
- **D2 · Più ambienti.** Proposta: più accessi separati da virgola (§3.5), senza carattere jolly.
- **D3 · Parametri aggiunti da `GOScript`.** Proposta: `GOScript` aggiunge `aws.access` e `aws.access.directory` a
  ogni script con un parametro profilo, invece di toccare i 22 `config.ts`. Si dichiara a mano solo `awsAccounts`,
  negli script a un account che lo richiedono.
- **D4 · Controllo con STS.** Proposta: quando c'è la rubrica degli account, il profilo scelto deve stare nell'account
  che la rubrica assegna a quella voce; altrimenti errore. Senza rubrica degli account il controllo si salta.
