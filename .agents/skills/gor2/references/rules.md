# Regole

Valgono per il codice del runbook, per la pagina Confluence e per il YAML. Prevalgono su ogni comodità.

## Fonti e risoluzioni

- **Da dove vengono.** Una risoluzione viene dal runbook precedente o da una fonte operativa verificabile: un ticket,
  un thread, un'analisi Watchtower.
  - Si può correggere l'italiano e chiarire quanto è già scritto.
  - Non si aggiungono passi operativi, verifiche obbligatorie, escalation, modifiche infrastrutturali o criteri di
    chiusura.
- **Se la fonte riporta solo un ticket**, si conserva il riferimento senza ricavarne una procedura.
- **Se manca una risoluzione**, si tiene il campo originale oppure si scrive «Risoluzione non documentata.».
- **Un caso nuovo** richiede un riscontro reale (log o segnalazione) sullo stesso servizio e con la stessa firma. Un
  esempio inventato, un pattern nel codice o un test non sono fonti.
- **Cosa non prova niente:**
  - una raccolta completata, il ritorno dell'allarme in OK, la presenza di righe REPORT o log vuoti non provano un
    recupero;
  - una co-occorrenza nella stessa finestra non prova una causa.

  Non si inventano cause, responsabilità dei downstream o azioni di ripristino.

- **Anche nel codice.** Gli stessi vincoli valgono per `resolution`, azioni finali, fallback e proposte di stato.
- **Codice e sorgente coincidono.** Si cambia una risoluzione nel codice? Si cambia anche nella sorgente, e viceversa.

## Pagina Confluence

- **Mai nella pagina:**
  - id o codici interni dei casi;
  - riferimenti al codice del runbook, frasi come «Firma censita nel codice», note sulla sincronizzazione;
  - profili SSO, percorsi o configurazioni locali, credenziali;
  - dettagli delle metriche o della configurazione dell'allarme;
  - account id, ARN con account.

  `patch` rifiuta quello che riesce a riconoscere. Sul resto decide l'agente.

- **Si corregge tutto, in una revisione:** refusi, doppi spazi, grammatica, nomi verificati anche dentro le query dei
  blocchi di codice, e i link copiati da un'altra pagina (`ri:page` di un altro runbook verso una sezione che esiste
  anche qui), che con `link-to-section` puntano alla sezione di questa pagina. Mai lasciare una correzione a mano al
  committente: se gor2 non la sa fare, si estende gor2 con il suo test.
- **Struttura congelata:** titoli (salvo refusi), tabelle, colonne standard dei casi noti, larghezze, numerazione,
  macro. Un nodo si toglie solo con `remove-node` (una rimozione dichiarata), e solo se è senza fonte.
- **Contenuti senza fonte.** Casi senza riscontro e aggiunte operative senza fonte si tolgono. Restano le informazioni
  originali e le correzioni successive degli operatori.
- **Una sola revisione per runbook e per sessione.** Tutte le modifiche vanno in un `publish`, con una riga di
  changelog sintetica.
  - La riga descrive solo le modifiche operative. Mai frasi come «mantenuta la struttura».
  - Se servono correzioni nello stesso giorno, `patch` unisce la riga a quella dello stesso giorno e dello stesso
    autore.
- **Pagina gestita da go-runbooks.** Non si modifica su Confluence: la CI la riscriverebbe dal YAML.

## AWS e Watchtower

- Sempre in sola lettura: niente analisi, runbook o messaggi scritti su Watchtower, niente modifiche alle risorse AWS.
- Una discrepanza fra Watchtower e AWS si documenta nelle evidenze. Non si compensa con override o allowlist scritti
  nel runbook.
- `DENIED` (accesso negato) ed `ERROR` (controllo non riuscito) non sono `ABSENT`: la verifica resta aperta.
- Un login SSO scaduto o una credenziale mancante sono prerequisiti. Non si inventano risultati e non si aggirano le
  autorizzazioni.
- Della configurazione di una Lambda si guardano solo i campi fissi. I valori delle variabili d'ambiente non entrano
  mai nella run né nel report.

## Codice

- **Account.** Mai account id, ARN con account, regioni o nomi di profilo nel codice, nella JSDoc o nei test. Si usano
  gli account logici (`<prodotto>/<account>`) e i servizi iniettati. Nei test solo `000000000000` e `123456789012`.
- **Step.**
  - Niente funzioni factory per gli Step: si esporta la classe e si usa `new XxxStep()`.
  - Niente wrapper che chiamano un builder per sovrascriverne i campi, niente funzioni che inoltrano soltanto.
  - Si usa il builder esistente con condizioni esplicite.
- **Inserimenti nella pipeline.** Non si inserisce per indice vicino a step che possono terminare la pipeline: si usa
  l'id dello step o gli hook supportati.
- **Casi condivisi.** Quando cambi la risoluzione di un caso condiviso, titoli ed evidenze restano quelli.
- **Regex di evidenza.** Girano sulla riga di log **serializzata in JSON**:
  - il tab diventa `\t`, e `\s` non attraversa i campi dei log Lambda;
  - ci si ancora al testo del messaggio;
  - si prova con la riga reale.
- **Stile del repository:** un tipo per file, `readonly`, niente `forEach`, JSDoc sulle funzioni pubbliche, niente
  commenti sulle proprietà, ogni classe nuova con il suo test.
- **Riferimenti.** Mai citare documenti di evoluzione o specifiche (id, sezioni, link) nel codice, nei commenti, nei
  test, nei changeset o nei messaggi.
- **Cosa non si tocca.** Mai modificare go-common, go-script o il client HTTP condiviso per l'esigenza di un runbook:
  se serve, chiedi.

## Repository e consegna

- **Git.** L'agente non esegue mai comandi git, né commit, né push, né PR. I comandi di go-runbooks che leggono git al
  loro interno (`render`, `validate`, `verify`) sono ammessi.
- **Modifiche del committente.** Si conservano: non si sovrascrivono file che non riguardano il runbook.
- **Changeset.** Ogni modifica a `packages/go-runbook` ha la sua changeset, senza toccare versioni o changelog.
- **Report.** Un'occorrenza verificata solo con `replay`, un log scaduto o un controllo non eseguito si dichiarano
  come tali. Non si stimano risparmi o esiti senza misurarli.
