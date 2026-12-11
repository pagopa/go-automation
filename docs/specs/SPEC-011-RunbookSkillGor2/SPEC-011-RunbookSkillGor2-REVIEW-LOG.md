# SPEC-011 · `gor2`, la skill pubblica dei runbook — registro delle revisioni

## Origine (9 dicembre 2026)

Il committente chiede una versione 2 della skill locale `go-runbook`: pubblica in questo repository, compatibile con
Claude Code, Codex e Copilot, richiamabile come `gor2`, capace di partire da un runbook su Confluence o da un runbook
YAML di go-runbooks (percorso locale o URL GitHub), con lo stesso lavoro della v1 ma meno token e più struttura.

## Scelte del committente (9 dicembre 2026)

D1 pubblicazione su Confluence di una sola revisione dopo un sì esplicito sul diff; D2 motore in `bins/gor2` con
output JSON compatto; D3 URL GitHub mappato sul checkout locale di go-runbooks, mai commit, push o `sync`; specifica
prima dello sviluppo.

## Versioni

| Versione | File                                      | SHA256                                                             |
| -------- | ----------------------------------------- | ------------------------------------------------------------------ |
| v01      | `SPEC-011-RunbookSkillGor2-CLAUDE-v01.md` | `902fe72e3af2667566994c95e1298bcd762c7cd7654c48f82e12ddc0fdbed516` |
| v02      | `SPEC-011-RunbookSkillGor2-CLAUDE-v02.md` | `db56a6fb6a5648b79c6e044e3f66305b97ae3ccc2094ac32ab9ae3f6ad0b2a1b` |
| v03      | `SPEC-011-RunbookSkillGor2-CLAUDE-v03.md` | `44b64445e605b246abe671c66961fd30f7c86f30a7fec39f10fd1c877ef4eae1` |
| v04      | `SPEC-011-RunbookSkillGor2-CLAUDE-v04.md` | `26534b3156bafc8187f3369ebdfcf95e7e0ff004b2e5c1644211b3e6fec58198` |
| v05      | `SPEC-011-RunbookSkillGor2-CLAUDE-v05.md` | `70e246a593fb5a87857cd4f53d5893534dfb37c85a20f2ff69203234a3ed143c` |

## Scelte D4–D8 (9 dicembre 2026)

D4 `bins/create-runbook` si toglie del tutto: `gor2 scaffold` copia un runbook vicino e registra nel manifest;
`pnpm known-error:code` resta un comando a sé, perché lo cita la guida di go-runbooks. D5 la v1 resta in
`artifacts/`. D6 i controlli che eseguono git restano fuori da `gor2 check`. D7 credenziali Watchtower da variabili
d'ambiente. D8 `AGENTS.md` nella root fuori dalla specifica. La v02 le recepisce.

## Primo giro di revisione Codex (9 dicembre 2026)

Revisore Codex in sola lettura (modello e sforzo dalla configurazione della CLI). Esito: **REVISE**, 17 rilievi (6
high, 10 medium, 1 low), verificati sul codice.

| Rilievo                                                                   | Severità | Esito nella v03                                                                                                                                                                                     |
| ------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GOR2-01 conferma che non copre tutta la scrittura                         | high     | accolto: revisione preparata per intero (changelog compreso), diff con riferimenti e rimozioni, hash legato a pagina, base, account e corpo, ricontrollo prima del `PUT`, ricevuta nella run (§3.5) |
| GOR2-02 credenziali verso un'origine qualsiasi                            | high     | accolto: origine HTTPS configurata, page id estratto, richieste dalla base, nessun redirect (§3.5)                                                                                                  |
| GOR2-03 pagina gestita da go-runbooks riscritta dal sync                  | high     | accolto: `open` cerca il `page_id` in go-runbooks e passa al flusso YAML (§3.4)                                                                                                                     |
| GOR2-04 validate di go-runbooks rosso col catalogo installato             | high     | accolto con D9: opzione di `validate` per leggere il catalogo da un percorso (§3.6)                                                                                                                 |
| GOR2-05 la rimozione di create-runbook rompe lo scaffold della v1         | high     | accolto con D11: lo scaffold della v1 si ritira; aggiornato anche il template di issue (§3.10)                                                                                                      |
| GOR2-06 copia k8s con pod, link e alias del donatore                      | high     | accolto: campi propri per famiglia, alias per ambiente, verifica delle query (§3.10)                                                                                                                |
| GOR2-07 manifest concorrente e scaffold a metà                            | medium   | in parte: preparazione e validazione in memoria prima di scrivere; la concorrenza è respinta, gor2 crea un runbook alla volta (§3.10, §5)                                                           |
| GOR2-08 replay senza righe di log                                         | medium   | accolto: evidenze salvate nella run e righe dell'analisi, esito `NO-EVIDENCE` (§3.8)                                                                                                                |
| GOR2-09 URL GitHub e percorsi                                             | medium   | accolto: owner e repository attesi, percorso reale sotto `data/runbooks/`, ref diverso → `--local` (§3.6)                                                                                           |
| GOR2-10 git dentro i tool di go-runbooks                                  | medium   | accolto con D10: ammessi (§3.6, §3.8)                                                                                                                                                               |
| GOR2-11 rta con configurazione stantia                                    | medium   | accolto: priorità all'ambiente, `preflight` segnala le fonti che lo sovrascrivono (§3.8)                                                                                                            |
| GOR2-12 cache di rta e zero occorrenze                                    | medium   | accolto: rta senza cache di resume, esiti distinti (§3.8)                                                                                                                                           |
| GOR2-13 copertura AWS di go-aws                                           | medium   | accolto: go-aws per Logs Insights e S3, allowlist della AWS CLI per il resto, esiti `FOUND/ABSENT/DENIED/ERROR` (§3.2, §3.3, §3.8)                                                                  |
| GOR2-14 validazione prima del changelog, check prima dell'ultima modifica | medium   | accolto: versione finale validata, blocco di changelog aggiunto se manca, `check` dopo l'ultima modifica (§3.6, §3.7)                                                                               |
| GOR2-15 bin fuori da build e test                                         | medium   | accolto: `build:ts`, `test:bins`, dipendenze `workspace:*` della root (§3.2)                                                                                                                        |
| GOR2-16 permessi della run                                                | medium   | accolto: cartella `0700`, `show` limitato alla run (§3.2)                                                                                                                                           |
| GOR2-17 stdout sopra 4 KB                                                 | low      | accolto: riassunto entro 4 KB serializzati, dettaglio nei file (§3.2, §3.4)                                                                                                                         |

## Scelte D9–D11 (9 dicembre 2026)

D9 opzione di `validate` in go-runbooks per leggere il catalogo da un percorso. D10 ammessi i comandi di go-runbooks
che lanciano git in sola lettura al loro interno; D6 resta com'è. D11 lo `scaffold` della v1 si ritira con
`create-runbook`. La v03 le recepisce.

## Secondo giro di revisione Codex (9 dicembre 2026)

Sessione nuova sulla v03 (file nuovo), con le decisioni del primo giro. Esito: **REVISE**, 17 rilievi (8 high, 9
medium), verificati sul codice.

| Rilievo                                                  | Severità | Esito nella v04                                                                                                                                                                 |
| -------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GOR2-18 proprietà della pagina controllata solo a `open` | high     | in parte: chiave `metadata.confluence.page_id`, ricontrollo prima del `PUT`, blocco con più file; respinto il controllo sul `main` remoto, si usa il checkout locale (§3.4, §5) |
| GOR2-19 diff oltre i 4 KB                                | high     | accolto: `diff` stampa e salva il documento completo, mostrato per intero prima della conferma (§3.5)                                                                           |
| GOR2-20 redirect e origine                               | high     | in parte: `fetch` con `redirect: 'error'` per le chiamate di gor2, `CONFLUENCE_BASE_URL` passato al `verify`; il client del `verify` di go-runbooks resta com'è (§3.5, §5)      |
| GOR2-21 CI di go-runbooks con il catalogo fissato        | high     | accolto: ordine di consegna e avviso nel report (§3.6)                                                                                                                          |
| GOR2-22 la modifica di D9 fa partire `sync --all`        | high     | accolto: rilascio concordato con chi mantiene go-runbooks (§3.6)                                                                                                                |
| GOR2-23 configurazione Watchtower di go-rta-check        | high     | accolto con D12: libreria diretta, Watchtower solo dall'ambiente, nessun prompt (§3.8)                                                                                          |
| GOR2-24 replay instradato per log group                  | high     | accolto con D13: registra e riproduci con l'identità della query, `NO-EVIDENCE` (§3.8)                                                                                          |
| GOR2-25 risposta persa dopo il `PUT`                     | medium   | accolto: intenzione salvata prima del `PUT`, come la v1 (§3.5)                                                                                                                  |
| GOR2-26 identità del checkout e ambiente degli strumenti | medium   | accolto: `origin` da `.git/config`, ambiente minimo per `render` e `validate` (§3.6)                                                                                            |
| GOR2-27 `automated` e codici nel YAML                    | medium   | accolto: allineamento con il catalogo prima di changelog e validazione (§3.6, §3.7)                                                                                             |
| GOR2-28 Lambda e API Gateway fuori dall'allowlist        | medium   | accolto: operazioni elencate, esiti `ABSENT` e `DENIED` precisi (§3.8)                                                                                                          |
| GOR2-29 un solo alias per rta                            | medium   | accolto con D12: alias e id per ambiente (§3.8)                                                                                                                                 |
| GOR2-30 esiti di rta indistinguibili                     | medium   | accolto con D12: esito strutturato per bersaglio (§3.8)                                                                                                                         |
| GOR2-31 scritture delegate fuori dalla run               | medium   | in parte: rta senza cache e con output nella run, `render -o` nella run; l'XHTML del `verify` di go-runbooks resta del suo strumento (§3.6, §3.8, §5)                           |
| GOR2-32 matcher su Bedrock                               | medium   | accolto con D12: matcher lessicale locale (§3.8)                                                                                                                                |
| GOR2-33 catalogo da `dist/`                              | medium   | accolto: catalogo dai sorgenti (§3.4)                                                                                                                                           |
| GOR2-34 scaffold interrotto                              | medium   | in parte: se la registrazione fallisce gor2 toglie i file creati da quella invocazione; nessun altro recupero (§3.10)                                                           |

## Scelte D12–D13 e numero di giri (9 dicembre 2026)

D12 `gor2 rta` usa direttamente la libreria di go-watchtower-runbook. D13 `replay` riproduce le risposte registrate da
`rta`. Il committente chiede un ultimo giro di Codex sulla v04; poi decide se approvare anche con rilievi residui.

## Terzo giro di revisione Codex (9 dicembre 2026)

Ultimo giro richiesto dal committente, sessione nuova sulla v04. Esito: **REVISE**, 14 rilievi (5 high, 9 medium).
Nessuno cambia la direzione della specifica; sono dettagli di progetto da recepire. Posizione dell'autore:

| Rilievo                                              | Severità | Posizione                                                                                                       |
| ---------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| GOR2-35 identità della query senza il testo          | high     | da accogliere: la chiave comprende il testo della query e le opzioni che cambiano il risultato                  |
| GOR2-36 più alias per ambiente (INTEROP 4xx)         | high     | da accogliere: ogni coppia ambiente–alias è un bersaglio, risolto con le API di Watchtower come fa go-rta-check |
| GOR2-37 redirect nel client Watchtower               | high     | da accogliere, ma tocca go-watchtower-client: opzione esplicita di rifiuto dei redirect, go-rta-check invariato |
| GOR2-38 checkout inutilizzabile come assenza di YAML | high     | da accogliere: pubblicazione diretta solo dopo una scansione completa riuscita del checkout                     |
| GOR2-39 variabili d'ambiente delle Lambda nella run  | high     | da accogliere: campi ammessi fissi, niente valori d'ambiente salvati o mostrati                                 |
| GOR2-40 runtime caricato prima della build           | medium   | da accogliere: build prima di caricare la libreria; `replay` sul codice corrente                                |
| GOR2-41 lettori degli account logici non registrati  | medium   | da accogliere: profili e rubrica passati a rta, registrazione su entrambi i lettori                             |
| GOR2-42 risposte sature e letture successive         | medium   | da accogliere: `NO-EVIDENCE` deciso dopo che il motore ha fatto le sue letture successive                       |
| GOR2-43 completezza oltre esecuzione e MISS          | medium   | da accogliere: letture fallite, evidenze incomplete e analisi non recuperate nell'esito                         |
| GOR2-44 rta senza finestra né limite                 | medium   | da accogliere: finestra recente e limite per bersaglio di default, sovrascrivibili e riportati                  |
| GOR2-45 casi condivisi fra più YAML                  | medium   | da accogliere: parità su tutto il catalogo quando cambiano casi condivisi o la dipendenza                       |
| GOR2-46 allarmi compositi e log group come ARN       | medium   | da accogliere: tipi di allarme espliciti, confronto sull'identità canonica del log group                        |
| GOR2-47 scaffold INTEROP API Gateway                 | medium   | da accogliere: campi propri della famiglia (API id per ambiente, filtro, profilo)                               |
| GOR2-48 worktree collegato                           | medium   | da accogliere: si segue il puntatore `.git` e si legge `origin` dalla directory comune                          |

## Scelta D14 e approvazione (9 dicembre 2026)

D14: go-watchtower-client riceve un'opzione esplicita per rifiutare i redirect, usata da gor2; go-rta-check resta
com'è. La v05 recepisce tutti i 14 rilievi del terzo giro (GOR2-35…48) come indicato nella tabella precedente.

Il committente approva la v05 senza un quarto giro: è **approvata dal committente, non da Codex**, che ha chiuso
l'ultimo giro con REVISE sulla v04. Lo sviluppo parte dalla fase F1.
