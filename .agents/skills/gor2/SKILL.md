---
name: gor2
description: "Crea o aggiorna un runbook automatico di go-runbook partendo da una pagina Confluence di runbook o da un YAML di go-runbooks (percorso locale o URL GitHub blob/raw), lo verifica su AWS e Watchtower in sola lettura e corregge la sorgente con la voce di changelog. Usa per un URL Confluence di runbook, un file data/runbooks/**.yaml di go-runbooks o richieste come 'aggiorna questo runbook'."
metadata:
  version: 2.0.0
---

# gor2: runbook da Confluence o da go-runbooks

L'input è uno solo: l'URL Confluence di un runbook, oppure un YAML di go-runbooks (percorso locale o URL GitHub
`blob`/`raw`). Il risultato è lo stesso per le due sorgenti:

- runbook automatico creato o aggiornato in `packages/go-runbook`, con i test;
- sorgente corretta (refusi, grammatica, nomi verificati), con la voce di changelog;
- changeset di `@pagopa/go-runbook`;
- report finale.

Una richiesta di sola revisione, o un altro limite del committente, prevale su questo flusso.

## Come si usa il motore

- Si lavora dalla root di go-automation con `pnpm -s gor2 <comando>`. Sintassi completa: `bins/gor2/README.md`.
- Ogni comando stampa **una riga di JSON compatto** (al massimo 4 KB). Il dettaglio completo sta nei file della run
  (`data/gor2/runs/<chiave>/<timestamp>/`).
- Il dettaglio si legge con `show <vista>`, che ha un limite di caratteri. Non stampare file interi della run.
- `--run <chiave>/<timestamp>` sceglie la run, con l'id che `open` ha stampato; senza `--run` si usa l'ultima.
- `ok: false` con `error`: leggi l'estratto, correggi la causa e ripeti. Un controllo che fallisce non si aggira.
- Le credenziali arrivano solo dall'ambiente. `preflight` riporta i nomi delle variabili mancanti, mai i valori: se ne
  manca una, chiedila al committente.

## Flusso

1. **Avvio.** `preflight --online`.
2. **Apertura.** `open <url|percorso>` crea la run e scrive tre oggetti:
   - il **dossier** della sorgente;
   - il **modello del codice**: voce del catalogo e file del solo runbook trovato;
   - la **deriva**: casi solo nella sorgente, casi solo nel codice, campi divergenti.

   Casi particolari:
   - una pagina Confluence gestita da go-runbooks passa da sola al flusso YAML;
   - se la sorgente non ha codici, la deriva dà solo `casesToPair` (quanti casi nella sorgente e nel codice): abbina
     tu i casi leggendo `show dossier` e `show code`;
   - se l'URL GitHub indica un ref diverso dal checkout locale, chiedi al committente se usare il file locale (`--local`).

3. **Lettura.** `show drift`, `show dossier`, `show code`. Per Confluence anche `show headings`, `show tables`,
   `show section:<titolo>`, `show node:<id>`.
4. **Codice.** Vedi [references/known-cases-code.md](references/known-cases-code.md):
   - runbook assente: `scaffold` (prima senza `--from`, per avere i donatori proposti);
   - runbook presente: aggiorna i casi noti.

   Ogni caso nuovo ha un test con una riga di log reale.

5. **Verifiche.** Vedi [references/verification.md](references/verification.md):
   - `verify-aws --aws-profiles …`, `watchtower`, `rta --aws-profiles …`;
   - dopo una correzione, `replay`.

   Un MISS su un errore documentato è un difetto: torna al punto 4.

6. **Controllo del codice.** `check` dopo l'**ultima** modifica al codice, comprese quelle nate al punto 5. Usa
   `--full` quando tocchi toolkit, famiglie o casi condivisi.
7. **Sorgente.** Correggi refusi, grammatica e i nomi verificati al punto 5.
   - **Confluence** ([references/source-confluence.md](references/source-confluence.md)):
     1. `plan.json` nella run;
     2. `patch`, poi `diff`;
     3. mostra al committente il **diff completo**;
     4. con il suo sì esplicito, `publish --confirm <hash>`.
   - **YAML** ([references/source-yaml.md](references/source-yaml.md)):
     1. modifica il file nel checkout;
     2. `yaml-changelog --message "…"`;
     3. `yaml-check` (con `--all` se cambiano casi condivisi).
8. **Changeset.** Un file in `.changeset/` per `'@pagopa/go-runbook'`: `minor` per un runbook nuovo, `patch` per una
   correzione. Una frase in italiano sulla modifica operativa. Mai toccare versioni o `CHANGELOG.md`.
9. **Report.** Contiene:
   - le modifiche al codice;
   - link e versione della pagina, oppure il file YAML;
   - i controlli eseguiti;
   - l'esito di `rta`/`replay` per coppia ambiente–allarme, con i MISS;
   - i punti aperti.

   Le occorrenze verificate solo con `replay` vanno dichiarate come tali.

Se pagina e codice sono già corretti, non creare revisioni né modifiche vuote: verifica con `rta` e riporta l'esito.

## Regole essenziali

Le regole complete sono in [references/rules.md](references/rules.md); leggile prima di scrivere codice o testo.

- **Risoluzioni.** Vengono solo da una fonte verificabile: il runbook precedente o una fonte operativa. Altrimenti si
  tiene il testo originale o si scrive «Risoluzione non documentata.». Mai passi, verifiche o escalation inventati.
- **Casi nuovi.** Un caso nuovo richiede un log o una segnalazione reale, con lo stesso servizio e la stessa firma. Il
  codice e i test non sono prove.
- **Pagina.** Mai id dei casi, riferimenti al codice o note di sincronizzazione. La struttura resta congelata, salvo
  rimozioni dichiarate.
- **Sola lettura.** AWS e Watchtower si leggono e basta. L'unica scrittura su Confluence è `publish`: una revisione
  per sessione, dopo il sì sul diff.
- **YAML.** Si modificano i file del checkout locale di go-runbooks. Mai commit, push o `sync`.
- **Git.** L'agente non esegue mai comandi git. I comandi di go-runbooks che leggono git al loro interno sono ammessi.
- **Codice.** Account logici, mai account id, ARN con account o nomi di profilo. Niente factory per gli Step, niente
  wrapper che inoltrano soltanto.
- **Regex di evidenza.** Girano sulla riga serializzata in JSON: il tab diventa `\t`. Si provano con la riga reale.
- **Riferimenti.** Mai citare documenti di evoluzione o specifiche nel codice, nei commenti, nei test o nei changeset.
