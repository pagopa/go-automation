# Sorgente YAML di go-runbooks

Vale per una run aperta da un YAML di go-runbooks, oppure da una pagina Confluence che un YAML rivendica.

## Il checkout

- gor2 lavora sul checkout locale di go-runbooks: `GO_RUNBOOKS_DIR`, di default `../go-runbooks`. Il checkout deve
  avere come `origin` il repository atteso (`GO_RUNBOOKS_REPO`, di default `pagopa/go-runbooks`).
- Un URL GitHub (`…/blob/<ref>/data/runbooks/…` o `raw.githubusercontent.com/…/<ref>/data/runbooks/…`) si risolve sul
  file locale con lo stesso percorso sotto `data/runbooks/`.
  - Se il ref dell'URL è diverso da quello del checkout, `open` si ferma.
  - Chiedi al committente se allineare il checkout o usare il file locale: in quel caso `open <url> --local`.
- Il checkout dovrebbe essere aggiornato su `main`: se non lo è, scrivilo nel report.
- gor2 e l'agente non fanno mai commit, push o `sync`: la sincronizzazione su Confluence è della CI di go-runbooks.

## Leggere

- `open` lancia il `render` di go-runbooks in formato JSON e ne ricava il dossier: allarme, risorse, casi noti con
  `code` e `automated`, ultime voci del changelog.
- `show dossier`, `show drift` e `show code` bastano quasi sempre. Il file YAML si legge direttamente: è piccolo e
  leggibile.

## Modificare

L'agente modifica il YAML a mano: refusi, grammatica, nomi verificati, casi noti allineati al codice.

I casi noti stanno nel blocco `common/known-errors`:

```yaml
- block: common/known-errors
  vars:
    known_errors:
      - code: SEND_LAMBDA_PJCRLLIEA_JWK-RAD-ECO
        description: 'Errore di rete - ECONNRESET'
        resolution: '{{download_error_reso}}'
      - code: SEND_LAMBDA_PJCRLLIEA_JWK-RAD-CON-REF
        automated: false
        description: 'Errore di rete - ECONNREFUSED'
        resolution: '{{download_error_reso}}'
```

- **`code`** è lo stesso del codice di go-runbook e di Watchtower.
- **`automated: false`** indica un caso che il runbook documenta ma go-runbook non riconosce ancora. Un runbook che
  go-runbook non ha dichiara così tutti i suoi casi.
- **Parità.** I casi automatici del YAML e quelli del runbook in go-runbook devono coincidere: né uno in più né uno in
  meno.
- **Variabili.** Le variabili come `{{download_error_reso}}` vengono da `variables` del file o dai `defaults.yaml`:
  non duplicarle.

## Changelog

`yaml-changelog --message "…"` aggiunge la voce di oggi nel blocco `common/changelog`, preservando commenti e
formattazione.

- L'autore è `{{ mention("<alias>") }}`. L'alias è quello che in `data/configs/defaults.yaml` (`variables.users`) ha
  l'account id dell'utente Confluence autenticato.
- Se c'è già una voce dello stesso giorno e dello stesso autore, le due si uniscono.
- Se il blocco manca, viene aggiunto.
- Errore «not in data/configs/defaults.yaml users»: l'utente va aggiunto a quel file. Chiedi al committente.

Il messaggio descrive le modifiche operative in una riga, come su Confluence.

## Controllare

`yaml-check` lavora sulla **versione finale** del file, quindi va lanciato dopo `yaml-changelog`:

- rende il file con `render`;
- lo valida con il `validate` di go-runbooks, confrontando i casi noti con i **sorgenti locali** di go-runbook
  (`validate --catalog`);
- confronta i casi del YAML con il catalogo:
  - `missingInYaml`: casi del codice assenti nel YAML;
  - `shouldBeAutomated`: casi del codice marcati `automated: false` nel YAML;
  - `automatedNotInCatalog`: casi automatici del YAML che il codice non ha.
- Con **`--all`** valida tutti i YAML di go-runbooks. Serve quando cambi casi condivisi da più runbook (per esempio i
  casi comuni dell'authorizer SEND) o la dipendenza di go-runbook.
- **`parity.note`**: la CI di go-runbooks valida con la go-runbook installata là (`goRunbooksCi`). Se è più vecchia di
  quella locale (`catalog`), il YAML si unisce a `main` solo dopo il rilascio di go-runbook e l'aggiornamento della
  dipendenza in go-runbooks. Scrivilo nel report.
- Errore «unknown option '--catalog'»: il checkout di go-runbooks non ha ancora l'opzione. Avvisa il committente.

Per vedere, in sola lettura, che cosa cambierebbe su Confluence, dalla cartella di go-runbooks:

```bash
npm run verify -- --runbook <metadata.id>
```

Serve solo con le credenziali di Confluence.
