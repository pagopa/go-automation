# Verifiche: AWS, Watchtower, rta, replay

Tutto in sola lettura. I profili AWS si passano con `--aws-profiles a,b`, come agli script del repository. La regione
di default è quella della piattaforma (`--region` per cambiarla). Se il login SSO è scaduto, chiedi al committente di
rifarlo: non aggirarlo.

**SEND.** Ogni log group di un runbook SEND dichiara il suo account logico (`send/core` o `send/confinfo`) e il suo
nome per ambiente; l'occorrenza dice solo l'ambiente. Serve quindi sempre la rubrica degli account logici, con le voci
dell'ambiente letto: `--aws-account-directory send/core/prod=<id>,send/confinfo/prod=<id>,…`, oppure le variabili
`AWS_ACCOUNT_DIRECTORY`, `AWS_ACCOUNT_BINDING` e `AWS_ACCOUNT_PERMISSION_SETS`. In `--aws-profiles` va un profilo per
ogni account di quell'ambiente (core e confinfo). Senza rubrica `rta` dà `CONFIG-ERROR` prima di leggere. Gli id stanno
solo nella rubrica, mai nel codice.

Il ripiego `--aws-profiles <core>,<confinfo>:<core>` serve solo ai runbook che leggono ancora nell'account
dell'occorrenza (INTEROP).

## Nomi degli allarmi

Un runbook INTEROP copre lo stesso allarme in più ambienti, e la sorgente può chiamarlo in modi diversi. gor2 riconosce
l'ambiente (`prod`, `att`, `test`) ovunque il nome lo scriva:

| Forma                      | Esempio                               |
| -------------------------- | ------------------------------------- |
| suffisso                   | `k8s-interop-be-notifier-errors-prod` |
| in mezzo                   | `interop-api-1.0-prod-apigw-5xx`      |
| ripetuto                   | `interop-att-eservices-att-apigw-4xx` |
| generico (nessun ambiente) | `k8s-interop-be-notifier-errors`      |

- **`open`** trova il runbook per nome dell'allarme, per chiave, o per lo stesso nome senza l'ambiente, se il runbook è
  uno solo.
- **`verify-aws`, `watchtower` e `rta`** usano tutti gli allarmi del runbook, uno per ambiente. Se il runbook non è nel
  codice, `verify-aws` e `watchtower` cercano l'allarme della sorgente in tutti gli ambienti.
- **Ambienti di Watchtower:** `prod` è Produzione, `test` è Collaudo, `att` è Attestazione. Gli allarmi
  `…-public-catalog` stanno nell'ambiente Catalog. Un allarme generico vale per tutti gli ambienti.

## AWS

**`verify-aws --aws-profiles …`** controlla le risorse che la sorgente nomina: allarme (metrico o composito), log
group, Lambda e API.

- **Runbook SEND registrato** (la chiave di `scaffold.json`, se c'è, poi di `code.json`): i log group vengono dal
  runbook, non dalla sorgente. Serve la rubrica (`--aws-account-directory` o `AWS_ACCOUNT_DIRECTORY`) e un profilo per
  ogni account da leggere: per tutti i runbook, prod-core, prod-confinfo, uat-core e uat-confinfo. Per prod e UAT
  ogni log group si cerca con il suo nome di quell'ambiente, solo con il profilo il cui account (da STS) è quello della
  rubrica: un log group di confinfo dichiarato nel core risulta `ABSENT`.
- **Altrimenti** (nessuna registrazione, o un runbook INTEROP) i log group sono quelli della sorgente, cercati con
  tutti i profili; l'uscita lo dice in `logGroupsFrom`.

| Esito            | Significato                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `FOUND`          | trovata con almeno un profilo (log group del runbook: con il profilo del suo account)      |
| `ABSENT`         | ogni ricerca è riuscita e nessuna l'ha trovata                                             |
| `DENIED`         | non trovata e almeno un profilo non aveva i permessi                                       |
| `ERROR`          | non trovata e almeno una ricerca è fallita per un altro motivo                             |
| `INVALID`        | il runbook si rifiuterebbe in quell'ambiente: nome mancante, account non in rubrica, alias |
| `NO_PROFILE`     | nessun profilo dato è l'account del log group: verifica incompleta (`complete: false`)     |
| `NOT_APPLICABLE` | ambiente che il runbook esclude (SPID Hub e Logsaver solo prod); non è un problema         |

- Stampa i conteggi e ogni controllo diverso da `FOUND` e `NOT_APPLICABLE`.
- Un log group della sorgente scritto con `<env>` si cerca una volta per ogni ambiente degli allarmi.
- Per INTEROP passa un profilo per ogni ambiente: senza quello di un ambiente, i suoi allarmi risultano `ABSENT`.
- Un risultato senza discrepanze vale solo con `ok: true`. `DENIED`, `ERROR` e `NO_PROFILE` lasciano la verifica
  aperta.
- Un nome sbagliato nella sorgente (`ABSENT`) si corregge al punto 7 del flusso, con il nome verificato.

**Gli altri comandi:**

- **`aws-query --log-group g [--log-group g2] --query Q --start ISO --end ISO`**: una query Logs Insights. Il
  risultato completo e la sua completezza vanno nella run.
  - Controlla `completeness`: un risultato saturo o parziale non prova un'assenza.
- **`aws-read --service s --operation o --args '["--alarm-names","x"]'`**: una lettura con la AWS CLI, solo tra le
  operazioni in allowlist:
  - `sts get-caller-identity`;
  - CloudWatch: `describe-alarms`, `describe-alarm-history`, `get-metric-data`, `list-metrics`;
  - Logs: `describe-log-groups`, `describe-log-streams`, `describe-query-definitions`, `describe-metric-filters`,
    `filter-log-events`;
  - letture di ELB, ECS, Batch, CloudFormation, S3, Lambda e API Gateway.

  - Usa un solo profilo.
  - Profilo, regione ed endpoint non si sovrascrivono negli argomenti.
  - Della configurazione di una Lambda salva solo i campi fissi, mai le variabili d'ambiente.
- **`aws-object --bucket b --key k`**: scarica un oggetto S3 nella run (per esempio un log ALB).
- **`alb-errors --file aws/object-….gz [--min-status 500]`**: riassume le richieste in errore di un log ALB scaricato.

**Come leggere i risultati:**

- Un errore nella stessa finestra non prova che abbia causato l'allarme.
- Log vuoti, una chiusura storica o il ritorno in OK non provano un recupero.
- Verifica sempre saturazione, errori di accesso e retention.

## Watchtower

**`watchtower [--events N] [--census]`** trova in Watchtower gli allarmi del runbook e stampa, per ognuno, gli ultimi
eventi (3 di default) con le analisi collegate. `--census` aggiunge il censimento del prodotto (risorse, downstream,
azioni finali).

- `notInRunbook` elenca gli allarmi con lo stesso nome in un altro ambiente, o senza ambiente, che il runbook non
  dichiara: può mancare un ambiente nel codice, oppure il nome in Watchtower è sbagliato. Riportalo.
- Il dettaglio è in `show watchtower`.
- Guarda sia l'ultima analisi sia quella dell'ultimo evento: possono essere diverse.
- Nomi e risorse del censimento sono un riscontro per correggere la sorgente; il documento può sbagliare.

## rta: il runbook sulle occorrenze reali

**`rta --aws-profiles … [--days 14] [--max-occurrences 5] [--env <nome>]`** fa queste cose:

1. compila go-runbook, così esegue il codice appena modificato;
2. esegue il runbook sulle occorrenze recenti di **ogni coppia ambiente–allarme**:
   - un allarme che scrive un ambiente nel nome vale solo per quell'ambiente;
   - un allarme generico vale per tutti gli ambienti del prodotto;
   - `--env` accetta il nome di Watchtower o quello breve (`Collaudo` o `test`);
3. confronta il risultato con le analisi collegate, con un confronto lessicale locale: nessuna evidenza esce dalla run;
4. registra ogni lettura, per `replay`.

**Esito per coppia:**

| `status`         | Significato                                                            |
| ---------------- | ---------------------------------------------------------------------- |
| `MISSING`        | l'allarme non esiste in Watchtower                                     |
| `AMBIGUOUS`      | l'allarme è in più prodotti                                            |
| `NO_OCCURRENCES` | nessuna occorrenza nella finestra: allarga `--days` o riportalo        |
| `CHECKED`        | eseguito; `counts` per esito, `misses` con codici e note delle analisi |

- **`complete`** è falso se ci sono esecuzioni fallite, letture incomplete (`incompleteEvidence`) o analisi non
  recuperate (`analysesUnavailable`): quel controllo non è riuscito per intero.
- **Esiti del runbook (`v1`):** `HIT`, `MISS`, `INCONCLUSIVE`, `NO-DATA`, `CONFIG-ERROR`, `EXECUTION-ERROR`.
- **Confronto con l'analisi (`v2`):** `MATCH_EXACT`, `MATCH_STRONG`, `MATCH_WEAK`, `NO_EVIDENCE`, `CONFLICT`,
  `NOT_LINKED`, `IGNORED`, `NOT_ANALYZED`.
- **`misses`:** le occorrenze con esito `MISS` o `INCONCLUSIVE`, o in `CONFLICT` con l'analisi. Un `HIT` con
  `NO_EVIDENCE` non è un miss: l'analisi non nomina i casi, ma il runbook li ha riconosciuti.
- **Righe complete:** `show file:rta/report-<allarme>-<ambiente>.json`.

**Che cosa fare dei MISS:**

- **Su un errore documentato nella sorgente, o su una firma reale già nel codice:** è un difetto (regex, condizione,
  evidenza). Correggi, poi `replay`, poi `check`.
- **Su occorrenze che Watchtower classifica `IGNORABLE`, o su firme non documentate:** si riportano. Non si inventano
  casi.

**Esiti che non sono verifiche:**

- `NO-DATA` per retention scaduta e `CONFIG-ERROR` per un profilo mancante non sono verifiche riuscite.
- Un 429 o un errore transitorio di Watchtower non è un esito: ripeti.

## replay: la correzione senza AWS

**`replay [--event <id>]`** ricompila go-runbook e riesegue il runbook **corrente** sulle letture registrate da `rta`,
senza AWS: funziona anche dopo la scadenza dei log.

- **Corrispondenza delle letture.** Ogni lettura riceve la registrazione con la stessa identità: occorrenza, step,
  account, log group, intervallo, testo della query.
  - Una query cambiata non trova la sua registrazione: l'occorrenza diventa `NO-EVIDENCE`, distinta da un MISS.
  - Se la correzione cambia una query, serve un nuovo `rta`.
- **Uscita.** Per ogni occorrenza: `before` e `after` (`v1`, `v2`, codici) e `changed`. Il dettaglio è in
  `show file:rta/replay.json`.
- **Riuscita.** Il replay riesce (`ok: true`, uscita zero) solo se ogni occorrenza scelta dà un verdetto su evidenze
  complete: `NO-EVIDENCE`, `EXECUTION-ERROR`, `CONFIG-ERROR` o una lettura registrata come fallita
  (`incompleteSources`) lo fanno fallire, con uscita diversa da zero.
- **Non riproducibili** (`notReplayable`, con il motivo), che fanno fallire il replay: le occorrenze fallite dal vivo
  prima della prima lettura, e quelle SEND registrate senza la rubrica degli account. Per tutte serve un nuovo `rta`,
  con i profili giusti e `--aws-account-directory`.
- **Nel report:** le occorrenze verificate solo con `replay` si dichiarano come tali.
