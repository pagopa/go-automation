---
'@pagopa/go-common': minor
---

**`formatDuration`** (`@pagopa/go-common/dates`). Formatta una durata in millisecondi come testo localizzato, dai giorni ai millisecondi, senza le unità a zero e senza settimane, mesi o anni: `formatDuration(3_900_000)` dà `1 hr, 5 min`, `formatDuration(150_000, 'it')` dà `2 min e 30 s`. Zero diventa zero secondi nella lingua richiesta; un valore negativo o non finito lancia un errore. Usa luxon, come il resto del modulo `dates`.
