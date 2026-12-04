# send-extend-ttl

Colloca una lista di spedizioni analogiche rispetto alla finestra di scadenza su
cui l'attivita' mensile seleziona, e — solo se richiesto — ne sposta avanti il
`ttl` in `pn-PaperAddress`.

Sostituisce la coppia `check_ttl_expiration` + `extend_ttl_expiration` di
`pagopa/pn-troubleshooting` e la pipeline shell che la pagina Confluence
[1769701395] mette davanti.

> **Questa attivita' si esegue in produzione, ed e' il motivo per cui prod non e'
> rifiutato.** La pagina dichiara `Accesso AWS (ambiente prod)` fra i prerequisiti
> ed entrambi i suoi comandi portano `--envName prod`. Cio' che fa da guardia non
> e' un rifiuto ma la forma: `--extend` e' spento per default, onora `--dry-run`,
> e la domanda di conferma **nomina il profilo** su cui scriverebbe.

## La procedura, e cosa cambia

| Passo della pagina                         | Qui                                                        |
| ------------------------------------------ | ---------------------------------------------------------- |
| `tail -n +2 … \| cut -d';' -f1 \| sort -u` | il CSV si passa direttamente: prima colonna, dedup inclusa |
| `check_ttl_expiration --expires <N>`       | `<N>` **calcolato da oggi**, non fatto a mente             |
| `extend_ttl_expiration --days 365`         | `--extend`, con scrittura **condizionale**                 |
| rieseguire il check per verificare         | stesso comando senza `--extend`                            |

### La finestra si calcola, non si chiede

La pagina chiede di calcolare `--expires` al momento dell'esecuzione come
_"giorni rimanenti del mese corrente + giorni totali del mese successivo + 3"_.
E' una formula, non un giudizio, quindi la calcola lo script. `--expires-days`
la sovrascrive quando serve, ma **non ha un default**: un default sarebbe un
numero che nessuno ha ricalcolato questo mese, cioe' esattamente il valore
fatto a mano che lo script esiste per sostituire.

Tutto in UTC: una TTL e' un secondo epoch e non ha fuso orario.

### La scrittura e' condizionale, perche' l'estensione si somma

Il nuovo `ttl` si ottiene **sommando** i giorni a quello gia' presente sulla
riga, come fa il riferimento. Ne segue che non e' idempotente: eseguirla due
volte da' due anni, e dopo non esiste piu' niente che distingua quel caso da una
run corretta. Oggi l'unica difesa e' il `sort -u` di una pipeline che l'operatore
deve ricordarsi di scrivere.

Qui ogni riga viene scritta con una condizione sul `ttl` con cui era stata letta
(`AWSDynamoDBService.updateItemIfUnchanged`): una modifica concorrente tra il
check e la scrittura viene **rifiutata** e riportata come `moved`.

Un secondo giro, invece, non arriva nemmeno alla scrittura: una riga gia' estesa
ha la TTL un anno avanti, fuori dalla finestra, e non viene pianificata. Vale
anche dopo una run interrotta a meta' (rete, Ctrl+C, sessione SSO scaduta):
rilanciandola si estendono solo le righe rimaste indietro.

### Una spedizione sono piu' righe, e decide la piu' vicina

La chiave di `pn-PaperAddress` e' `requestId` + `addressType`, quindi un
`requestId` sono tipicamente tre righe (`AR_ADDRESS`, `RECEIVER_ADDRESS`,
`SENDER_ADDRES` — il refuso e' nei dati veri). A decidere e' la TTL **piu'
vicina**. Di una spedizione da estendere si scrivono le righe la cui TTL cade
nella finestra: di norma tutte, tranne quelle gia' estese da una run precedente.

### Si legge solo quel che serve

La query proietta `requestId`, `addressType` e `ttl`. Il resto della riga e'
l'indirizzo del destinatario cifrato con KMS, che questo lavoro non usa: il
riferimento lo porta tutto in memoria e poi lo scrive in un `backup.json` che
non rilegge mai.

### Quattro difetti del riferimento non portati

- **`Math.abs` sui giorni rimanenti.** Una TTL gia' scaduta viene riportata come
  giorni _rimanenti_, su una riga che stampa anche una data nel passato. Qui i
  giorni sono **con segno** e una TTL passata esce `expired`.
- **Il minimo fra le righe non viene mai preso.** Il riferimento confronta
  `e.ttl` — l'item **marshallato**, cioe' `{"N": "..."}` — con un numero: mai
  vero, quindi tiene qualunque riga sia tornata per prima. Latente solo perche'
  oggi le tre righe concordano.
- **Una riga senza `ttl` diventa `NaN`.** `undefined * 1000` finisce
  nell'update. Qui una riga senza TTL leggibile viene scartata e detta.
- **`backup.json` si accumula fra le run**, non e' riletto da niente e contiene
  dati di indirizzo cifrati.

## Configurazione

### Parametri CLI

| Parametro               | Alias    | Obbl. | Default           | Descrizione                                                                                                                                                                                |
| ----------------------- | -------- | :---: | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--input-file`          | `--if`   |  si   | —                 | File dei requestId, uno per riga o prima colonna di un CSV                                                                                                                                 |
| `--aws-profiles`        | `--aps`  |  si   | —                 | Profilo SSO dell'account **core**: esattamente uno                                                                                                                                         |
| `--aws-region`          | `--ar`   |  no   | `eu-south-1`      | Regione della tabella                                                                                                                                                                      |
| `--expires-days`        | `--exd`  |  no   | calcolato         | Finestra di selezione in giorni                                                                                                                                                            |
| `--extend`              | `--ext`  |  no   | `false`           | Scrive le nuove TTL. **L'unica azione che cambia qualcosa**                                                                                                                                |
| `--extension-days`      | `--exnd` |  no   | `365`             | Giorni che ogni estensione somma alla TTL presente                                                                                                                                         |
| `--strict-not-found`    | `--snf`  |  no   | `false`           | Fa fallire la run su un requestId che la tabella non ha. Spento di default: il CSV della procedura porta un header, che risponde `not-found` a ogni run                                    |
| `--include-expired`     | `--ie`   |  no   | `false`           | Estende anche le spedizioni la cui TTL e' gia' scaduta. Spento di default: estendere una spedizione che nessuno segue e' una decisione che la procedura non prende al posto dell'operatore |
| `--force-unconditional` | `--fu`   |  no   | `false`           | Scrive la nuova TTL senza condizionarla su quella letta, purche' la riga esista ancora. Una TTL cambiata da altri dopo il check viene sovrascritta                                         |
| `--dry-run`             | `--dr`   |  no   | `false`           | Chiede la conferma e mostra cosa verrebbe scritto, ma non invia nessun `UpdateItem`                                                                                                        |
| `--yes`                 | —        |  no   | `false`           | Salta la conferma che copre tutte le scritture                                                                                                                                             |
| `--output-file`         | `--of`   |  no   | `send-extend-ttl` | Prefisso dei cinque file del report (`<prefisso>-<status>.json`)                                                                                                                           |

### Parametri del gruppo `Resources`

Nessun nome di risorsa e' cablato nel codice: stanno in `configs/config.json` e
sono sovrascrivibili da riga di comando.

| Parametro               | Descrizione                                                |
| ----------------------- | ---------------------------------------------------------- |
| `--table-name`          | Tabella che tiene gli indirizzi di spedizione              |
| `--table-partition-key` | Attributo di partition key di quella tabella               |
| `--table-sort-key`      | Attributo di sort key di quella tabella                    |
| `--table-ttl-attribute` | Attributo su cui DynamoDB fa scadere l'item                |
| `--accounts-core`       | Frammento di nome profilo che marca l'account proprietario |

## Report

A ogni run vengono scritti **sempre** cinque file JSON nella cartella della run, `data/send-extend-ttl/outputs/send-extend-ttl_<timestamp>/`, uno per esito: `<prefisso>-to-extend.json`, `-not-due`, `-not-found`, `-expired`, `-failed`. Ogni requestId sta in uno solo; un esito senza richieste produce `[]`. Il prefisso di default è `send-extend-ttl`, sovrascrivibile con `--output-file`.

## Prerequisiti

- Login SSO sull'account **core** dell'ambiente. La tabella vive solo li', e un
  profilo che non lo e' viene rifiutato prima di costruire qualunque client:
  puntata su confinfo, la run riporterebbe come inesistenti tutte le spedizioni del file.
- Il file dei `requestId` fornito dal gruppo di lavoro richiedente.

## Utilizzo

### Esempi d'uso

Ogni caso e' dato nelle **due forme equivalenti**: `pnpm go` dalla root del monorepo, e il wrapper `go-cli` dove e' installato (vedi [ONBOARDING.md](../../../docs/ONBOARDING.md#pnpm-go-e-go-cli)).

**1. Il check, con la finestra calcolata da oggi**

Sola lettura, ed e' il primo passo della pagina. La finestra — giorni rimanenti del mese corrente + giorni del mese successivo + 3 — la calcola lo script, invece di farla ribattere a mano a ogni esecuzione.

```bash
pnpm go send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --of ttl-check
go-cli  send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --of ttl-check
```

**2. Il CSV del gruppo di lavoro, passato cosi' com'e'**

Nessuna pipeline di shell: header e prima colonna sono gestiti, e i duplicati vengono scartati **e contati**. L'header noto `attemptid,iun` viene scartato; qualunque altro header risponde `not-found`, che non e' un fallimento.

```bash
pnpm go send-extend-ttl --if PN-13740.csv --aps send-core-prod
go-cli  send-extend-ttl --if PN-13740.csv --aps send-core-prod
```

**3. Una finestra diversa da quella del mese**

`--expires-days` sostituisce il calcolo quando serve guardare piu' avanti o piu' indietro. Il bordo e' inclusivo.

```bash
pnpm go send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --exd 5
go-cli  send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --exd 5
```

**4. Cosa scriverebbe un'estensione, senza scrivere niente**

Mostra ogni TTL `da → a`, riga per riga. La domanda di conferma nomina tabella, numero di righe **e profilo**.

```bash
pnpm go send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --extend --dry-run
go-cli  send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --extend --dry-run
```

**5. L'estensione vera, e poi la verifica**

Una seconda run non somma un secondo anno: le righe gia' estese escono dalla finestra e non vengono pianificate, e la scrittura resta **condizionale** sulla TTL letta. La verifica finale e' lo stesso check, che ora deve dare 0 `to-extend`.

```bash
pnpm go send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --extend
go-cli  send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --extend
```

```bash
# Il check: cosa scade dentro la finestra calcolata da oggi
go-cli send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --of ttl-check

# Cosa scriverebbe un'estensione, senza scrivere niente
go-cli send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --extend --dry-run

# L'estensione vera
go-cli send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod --extend

# Verifica finale: lo stesso check, che ora deve dare 0 to-extend
go-cli send-extend-ttl --if requestIds_ToManage.csv --aps send-core-prod
```

La conferma viene chiesta **anche** sotto `--dry-run`, con un testo diverso: se
il dry run saltasse la domanda diventerebbe il modo per aggirarla. Sotto `--dry-run` la
seconda domanda, quella digitata, non viene chiesta: non si scrive niente.

Su un account di **produzione** (profilo con token `prod`/`prd`/`production`, oppure account id di produzione) alla conferma segue una seconda domanda: va **digitato il nome del profilo**. `--yes` non risponde a questa, e nemmeno una variabile d'ambiente, un preset o `configs/config.json`: `--yes` stesso e' accettato solo da riga di comando. Senza terminale lo script si rifiuta, quindi una scrittura in produzione non gira mai non presidiata. Un rifiuto, a una qualunque delle due domande, chiude il run con **exit 1**.

## Codici di uscita

**Una spedizione non in scadenza non e' un fallimento**: e' la risposta che si
era chiesta, quindi esce `0`. Esce `1` quando la run non ha potuto rispondere —
una query fallita (`failed`), un `requestId` che la tabella non ha
(`not-found`) — e, con `--extend`, quando una riga non e' stata scritta
(`moved` o `failed`).

Una spedizione gia' scaduta esce `expired` ed e' **lasciata stare**: sommare un
anno a una TTL gia' passata e' una decisione su una spedizione che nessuno sta
piu' tracciando, e non spetta a questa procedura.
