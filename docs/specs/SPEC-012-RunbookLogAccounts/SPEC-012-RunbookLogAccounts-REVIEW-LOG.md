# SPEC-012 · Registro delle revisioni

- Ruoli: Claude scrive la specifica e decide sui rilievi; Codex la rivede, in sola lettura.
- Modello: quello della configurazione della CLI di Codex.
- Ambito: solo i problemi reali e significativi; nessun caso limite raro. INTEROP e gli altri prodotti sono fuori.
- Al più tre giri.

## Prima della revisione

- La v01 (10 dicembre 2026) non è stata rivista: il committente ha chiesto di prevedere le differenze tra prod e UAT
  (uat-core e uat-confinfo) e un'analisi completa. La v02 le aggiunge, con i dati verificati su AWS.
- SHA256 della v02: `06bf1d5e015a8d35ee22959784412b8dbf4bfd0a685f28aa8a4941f9c1add3ac`.

## Giro 1 · v02

- Esito: **REVISE**, 14 rilievi (5 alti, 9 medi), in 7 minuti e mezzo. Risultato del runner nella cartella temporanea
  della sessione (`codex-spec012-v02-r1`), fuori dal repository.
- Decisioni di Claude: 10 accolti, 2 accolti in parte (03, 11), 2 scartati (06, 09). Le modifiche stanno nella v03.
- SHA256 della v03: `21c90b1100577085838fb6ce2ff6e03e13c4bd03e04c0dfb86cd4602ae3d381e`.

```text
Dispositions of round 1 (review of v02). The revised spec is v03, same folder; review v03.

- SPEC012-01 accepted: new §4.8. Logsaver and Downstream Monitoring keep their selections; DailyExport moves from configured-sources to an explicit send/core + send/confinfo selection in the execution environment.
- SPEC012-02 accepted: §4.4 resolves selections in the execution environment before checking and preparing; only effective accounts are prepared; same resolution for the go-rta-check cache fingerprint.
- SPEC012-03 partly accepted: no code change; §4.2 states that on the PC (profiles mode) the operator has the core and confinfo profiles of the environment, and the guide says so. Watchtower (OAM) is unaffected.
- SPEC012-04 accepted: builder validation (executionLogEnablement, validateServiceIdentity) and ServiceTraceLevelReader in §4.5.
- SPEC012-05 accepted: §4.7, verify-aws for SEND runs from the built runbook, per environment, exact name, profile whose STS account matches the directory entry; missing variants make verification incomplete.
- SPEC012-06 rejected: a misrouted occurrence from another product is a rare configuration error; the directory is per host and alarm routing happens before. Not worth new machinery.
- SPEC012-07 accepted: §4.5, family output guards and builders; published fields stay strings with the name resolved in the environment.
- SPEC012-08 accepted: §2 now has every prod/UAT name, including the B2B execution group in UAT, and SPID Hub (prod-confinfo only, prod-only runbook rejected in UAT as today). UAT confinfo stays unverified (D4).
- SPEC012-09 rejected: an AccountLogGroup has one account per environment; no SEND read mixes the same name from two accounts (Logsaver and Downstream keep their own per-account reads). Coverage by name stays unambiguous.
- SPEC012-10 accepted: §4.7, gor2 scaffold collects accounts and per-environment names and requires the execution group of the new API or removes it.
- SPEC012-11 partly accepted: guide only — for SEND range mode the environment must be given and match the alarm profile.
- SPEC012-12 accepted: §4.7, replay reports pre-migration SEND recordings as needing re-recording and fails on failed executions.
- SPEC012-13 accepted: §4.7 corrected; Watchtower derives executability from the built steps (requiredServices), no catalog field.
- SPEC012-14 accepted: §4.5, public types become string | AccountLogGroup (compatible, minor); SEND obligation by test; API reports refreshed and check:published.
```

## Giro 2 · v03

- Il runner non riprende una sessione su un file di piano diverso: il giro è partito da capo sulla v03, con il
  registro del giro 1 accanto alla specifica.
- Esito: **REVISE**, 13 rilievi (2 alti, 11 medi), in 8 minuti e mezzo (`codex-spec012-v03-r2`).
- Decisioni di Claude: 5 accolti (02, 04, 05, 06, 09), 4 accolti in parte o con una correzione più semplice (07, 10,
  11, 12), 4 scartati (01, 03, 08, 13). Le modifiche stanno nella v04.
- SHA256 della v04: `6f2155874590887504789a366267df58baba7bb29debed17382f696d473ecd0f`.

```text
Dispositions of round 2 (review of v03). The revised spec is v04, same folder.

- V03-01 rejected: pre-existing go-analyze-alarm range-mode behaviour, not introduced here; the guide states the explicit environment (round 1, SPEC012-11).
- V03-02 accepted: the public type change is declared incompatible; prerelease mode, changeset major (next prerelease), the only consumer (go-watchtower-pro) does not read these fields.
- V03-03 rejected: same as round 1 SPEC012-06; rare misrouting, no new machinery.
- V03-04 accepted: the go-rta-check fingerprint carries whole selections and the cache uses the engine resolver on the occurrence-bound port; Logsaver case covered.
- V03-05 accepted: no implicit inheritance; per-environment values enumerate supported environments, an unlisted environment is unsupported; verify-aws reports unlisted environments as not applicable.
- V03-06 accepted: logTargets() on every log reader, including QueryAccountLogDiagnosticsStep and QueryLambdaAcrossAccountsStep, used by the catalog test and verify-aws.
- V03-07 accepted with a simpler fix: one read, one account; mixing accounts or strings with AccountLogGroup in a read is rejected at build time. No SEND read mixes today (each read covers one service, Lambda or access log).
- V03-08 rejected as moot: with one account per read there is no per-account partial merge.
- V03-09 accepted: names resolved at execution in preparation-step vars (PrepareLambdaSectionStep), section titles, service fallback and the go-analyze-alarm summary.
- V03-10 accepted with a simpler fix: scaffold never removes the execution log group; it requires the new API's one.
- V03-11 accepted in part: replay succeeds only if every selected occurrence succeeds, including notReplayable and re-recording cases. The NO-DATA vs failed-read classification is out of scope.
- V03-12 accepted in part: account-qualified readers declare awsAccounts in requiredServices. Watchtower readiness (directory, OAM links) belongs to the go-watchtower-pro spec.
- V03-13 rejected: pre-existing gor2 run-folder behaviour after scaffolding, unrelated to accounts.
```

## Giro 3 · v04

- Un primo tentativo si è fermato al limite di 10 minuti senza esito; il giro è ripartito con 20 minuti
  (`codex-spec012-v04-r3b`).
- Esito: **REVISE**, 12 rilievi (3 alti, 8 medi, 1 basso), in 10 minuti.
- Decisioni di Claude, nella v05, senza un altro giro (limite di tre):
  - accolti: 01 (l'occorrenza deve essere del prodotto del runbook, controllo semplice sulla rubrica), 03 (i lettori
    su più account tengono il nome come stringa con la selezione esplicita), 04 (go-watchtower-pro adotta la nuova
    versione solo con la sua specifica), 05 (la verifica applica le regole del motore e gli ambienti attesi), 06 (il
    runbook da verificare si trova da `scaffold.json`, poi `code.json`), 08 (`gor2 rta` ricompila anche
    `go-watchtower-runbook`), 09 (il replay guarda la copertura e esce con errore), 10 (ogni lettore SEND dichiara un
    `logTargets()` non vuoto), 11 (test esatto del log di esecuzione del B2B), 12 (`pnpm api:report`);
  - accolto con una correzione più semplice: 07 (lo scaffold segue il runbook copiato: sostituisce il log di
    esecuzione se c'è, non lo aggiunge se non c'è);
  - accolto in parte: 02 (solo la guida: senza occorrenza l'ambiente va dato; il legame tra il profilo degli allarmi e
    l'ambiente in modalità per intervallo è un comportamento di oggi, fuori da questa specifica).
- SHA256 della v05: `6188206d8b0b8fd64fd63d6917e1aede5a8ca1038fcc8f4acf98ee5f88e0e9d5`.
- Codex non ha approvato: la v05 non è stata rivista. Decide il committente.

## Dopo la revisione

- 10 dicembre 2026: il committente dà il profilo di confinfo di UAT. La v06 riporta i dati verificati e chiude D4.
- SHA256 della v06: `4f9d5e29df84ab579390e72a8c4040b4a40272d57e04ec000eff15f87b5b150c`.
- 10 dicembre 2026: il committente approva la v06, con D1, D2 e D3 come proposte, e chiede lo sviluppo.

## Review del codice (10 dicembre 2026)

Builder: Claude (host). Ispettore: Codex, sola lettura, una sessione nuova per giro. Il diff intero dal commit base
superava il limite d'ingresso di Codex: la review ha ricevuto l'elenco dei file toccati dopo l'approvazione della v06 e
li ha letti con il diff per percorso. Prima della review: `pnpm check` completo (rosso solo `scaffold`, per una cartella
locale `scripts/go/go-report-error-patterns` con solo `node_modules`; `format` corretto).

### Giro 1: REVISE, 13 rilievi

Accolti: flag di `scaffold` non accettati dal CLI (opzioni in `cliOptions.ts`, flag derivati dalle regole, test);
costante usata nel proprio file rimossa da `scaffold`; `rta` ignorava `scaffold.json`; `apiGwLogGroup` di SEND ancora
`string` (ora `AccountLogGroup`); nomi di prod e UAT insieme in riepilogo, traccia e copertura (ora il nome
dell'ambiente, test in UAT); file `send-accounts.env` con id e profili reali nella radice (cancellato dal disco, resta da
togliere dall'indice git a cura del committente); guide di `gor2` e `go-rta-check`; nome di un test; in parte, account
di altri prodotti in un runbook SEND (controllo nel test del catalogo SEND).
Respinti: alias fisici tra account logici diversi (configurazione rara); controllo del prodotto nel motore (coperto dal
test del catalogo); `verify-aws` che non confronta le dichiarazioni (coperto da test e helper); registrazioni vecchie in
`replay` (falliscono, formato mai rilasciato); nome vuoto in un solo ambiente (raro).

### Giro 2: REVISE, 9 rilievi (ultimo giro previsto)

Accolti: altre tracce con entrambi i nomi (`getTraceInfo` di 9 step e lettori ora usa il nome dell'ambiente; test sul
log di esecuzione in UAT); `scaffold` dal donatore Lambda senza `DOWNSTREAMS` falliva (reset solo delle costanti
presenti, nessun file vuoto creato; test).
Respinti: porta degli account non legata all'occorrenza in `executeRunbookForOccurrence` (i chiamanti reali la legano
con `bindServicesToOccurrence`/`checkOccurrence`); `replay` che accetta NO-DATA (è l'esito riprodotto, non un errore
degli account); errore di build in `replay` che interrompe il lotto (fallisce in modo esplicito); `scaffold` che non
compila il runbook generato (lo fa `gor2 check`); nomi e account per ambiente nei flag di servizio e Lambda (casi rari,
si modifica a mano); scritture concorrenti del manifest (un solo operatore); letture AWS di `verify-aws` con rubrica
incompleta (sola lettura, l'esito resta INVALID).

Verifiche finali: build; test go-runbook 1379, gor2 122, go-analyze-alarm 21, go-watchtower-runbook 63; lint, format,
types, new-classes; report API aggiornati; nessun dato sensibile nei package pubblicati. Le correzioni del giro 2 non
hanno avuto una terza ispezione.

### Giro 3: REVISE, 2 rilievi (sulle sole correzioni del giro 2)

Accolto: un'anteprima di `scaffold` lasciava i file del donatore precedente nella stessa cartella (ora l'anteprima si
sostituisce per intero; test con due donatori Lambda in fila).
Respinto: la traccia delle letture raggruppate dell'albero non riporta il log group, perché `recordTreeRead` non chiama
`getTraceInfo` dei lettori. È il comportamento del motore da prima di questa specifica (`RunbookEngine.ts` non è
cambiato) e non scrive alcun nome sbagliato; la copertura di una lettura fallita nomina già il log group dell'ambiente.

Codex ha notato che lo SHA256 della v06 registrato sopra non è quello del file. Il file non è cambiato dalle 16:18 del
10 dicembre, prima dell'approvazione e dello sviluppo; l'impronta corretta è
`d020688daee6db19f0eedf2843a3b58704a56e00fd9b0a6820fa3964c5d3dbf4`.

Verifiche: test gor2 122, tipi, lint, format. La correzione del giro 3 non ha avuto un'altra ispezione.
