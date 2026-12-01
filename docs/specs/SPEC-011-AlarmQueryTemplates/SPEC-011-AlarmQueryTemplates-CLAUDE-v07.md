# SPEC-011 · Query pronte per tipo di allarme e pattern con Drain in go-report-error-patterns — v07

- **Stato** — bozza.
- **Autore** — Claude.
- Origine: richiesta del committente del 1 dicembre 2026. Drain non deve più tenere in memoria le righe per
  l'addestramento: le righe vanno salvate nella cartella `cache` dello script, risolta con `GOPaths`. Scopo
  indicato dal committente: **entrambi**, cioè meno memoria durante l'analisi e riuso delle righe tra un'esecuzione
  e l'altra.
- Questa versione modifica la v06 solo nelle parti indicate qui sotto; tutto il resto vale come scritto nella
  [v06](./SPEC-011-AlarmQueryTemplates-CODEX-v06.md).
  - §1.6 e §2.1 nuove: il motivo e ciò che vede chi usa lo script.
  - §3.8, §3.9, §3.10, §3.13 e §3.15: la lettura passa dalla cache, l'addestramento e la risoluzione leggono i file
    in streaming.
  - §3.16 nuova: la cache delle righe.
  - §4: verifiche su AWS e test nuovi (§4.7, §4.8).
  - §5: due voci cambiano, alcune si aggiungono.
  - §6: decisioni nuove D14–D16.

## 1. Perché

### 1.6 Memoria e letture ripetute

Con la v06 il motore `drain` tiene in memoria tutte le righe di un allarme per profilo: fino a $J \times 10.000$
righe (§3.10 della v06). Con 20 occorrenze piene e righe di 300 caratteri sono 200.000 stringhe, oltre 100 MB di
heap tra testo e oggetti, e restano tutte vive fino alla fine della risoluzione perché ogni gruppo conserva le
proprie righe.

Ogni esecuzione rilegge inoltre da CloudWatch le stesse finestre. Le finestre di un allarme passato non cambiano,
ma una seconda esecuzione (per un'altra soglia di Drain, un report rivisto o una prova) paga di nuovo i byte
analizzati: nell'esempio della §2 della v06, 85,9 MB per due occorrenze.

Le righe stanno già tutte nella risposta della query: salvarle una volta permette di non tenerle in memoria e di
non pagarle di nuovo.

## 2. Che cosa vede chi usa lo script

### 2.1 La cache delle righe

Alla prima esecuzione le righe di ogni occorrenza vengono salvate nella cartella `cache` dello script. Alla seconda
esecuzione, con lo stesso profilo, log group, query e finestra, le righe si leggono da lì e la query non parte:

```
Motore dei pattern: drain
[1/2] Lettura righe per allarme delle 2026-11-24T07:01:03.000Z (finestra: … -> …)...
  -> 1.284 righe dalla cache.
[2/2] Lettura righe per allarme delle 2026-11-24T09:12:33.000Z (finestra: … -> …)...
  -> 2.019 righe (44,7 MB analizzati), salvate in cache.
Pattern estratti con Drain: 3 su 3.303 righe.
Query eseguite: 1 · byte analizzati: 44,7 MB
```

I file stanno in `data/go-report-error-patterns/cache/drain/<allarme>/` (o sotto `GO_CACHE_DIR`). Per rileggere
da CloudWatch si cancella la cartella o si usa l'opzione della D15. I report non cambiano.

## 3. La proposta

### 3.8 Due motori, la stessa query — modifica

La query di lettura resta quella della v06. Per ogni occorrenza lo script cerca prima la voce di cache (§3.16):

- **voce presente**: nessuna query; le righe si leggono dal file;
- **voce assente**: la query della v06; le righe ricevute si ordinano e si scrivono nel file, poi la risposta si
  libera.

Il conteggio delle query e dei byte analizzati comprende solo le query eseguite davvero. Il motore `cloudwatch`
non cambia e non usa la cache (§5).

### 3.9 Limite delle 10.000 righe — modifica

L'avviso di troncamento si basa su `recordsMatched` e sul numero di righe ricevute, che la voce di cache conserva
(§3.16): una voce letta dalla cache ripete l'avviso, con «dalla cache» nel testo.

Con la cache la ripetibilità della §3.10 vale anche tra esecuzioni: la seconda esecuzione usa esattamente le righe
ricevute dalla prima, anche quando la finestra era troncata.

### 3.10 Pattern con Drain — modifica dell'addestramento

L'ordine di addestramento e i risultati per occorrenza restano quelli della v06. Cambia dove stanno le righe.

1. **Righe ordinate per file.** Prima di scrivere la voce di cache, le righe di un'occorrenza si ordinano per
   `@timestamp`, testo originale e `@ptr` (stringa vuota se assente), con il confronto lessicografico della v06.
   La risposta di una query, al più 10.000 righe, è l'unico insieme di righe tenuto in memoria per intero, e solo
   finché il file non è scritto.
2. **Unione in streaming.** L'addestramento legge i $J$ file insieme e a ogni passo prende la riga minima tra le
   righe in testa, confrontando timestamp, testo, indice dell'occorrenza e `@ptr`. Dentro un file l'indice
   dell'occorrenza è costante, quindi l'ordine di ogni file è coerente con quello globale e l'unione riproduce
   esattamente l'ordine della §3.10 della v06. Con $J$ piccolo basta confrontare le $J$ teste; il costo è
   $O(L \times J)$ con $L$ righe.
3. **Cosa resta in memoria.** Il modello Drain, i conteggi per gruppo e occorrenza e, per ogni occorrenza, il
   `clusterId` di ogni riga nell'ordine del file: un array di interi, circa 0,8 MB con `Int32Array` per 200.000
   righe. Il testo delle righe non resta in memoria.

Il passo 3 della v06 («il pattern di una riga è il modello finale del suo gruppo») non cambia: il `clusterId`
salvato al passo 3 collega ogni riga al suo gruppo anche nella seconda lettura.

### 3.13 Stabilità locale e globale dei token — modifica

Il criterio non cambia. La verifica diventa una seconda lettura dei file, senza unione: ogni file si legge
nell'ordine in cui è scritto e la riga $i$ dell'occorrenza $j$ appartiene al gruppo salvato in posizione $i$.

Per ogni gruppo con almeno un segnaposto lo stato è costante in memoria:

- la regex del modello finale, compilata una volta (§3.11 della v06);
- il valore candidato di ogni cattura, eliminato alla prima differenza;
- un indicatore di riga non corrispondente, che lascia tutti i segnaposto del gruppo;
- il primo `@ptr` visto e un indicatore di secondo evento distinto, per la soglia della §3.12 della v06.

Il risultato è lo stesso del calcolo sulle righe in memoria, perché il criterio non dipende dall'ordine delle righe.
La seconda lettura non parte con `resolveStaticTokens: false` o se nessun modello ha segnaposto.

### 3.15 Codice — modifica

| File                               | Contenuto                                                                                                                                                                                                                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/libs/log-cache.ts`            | Nuovo. Chiave e percorsi della voce con `GOPaths` (tipo `CACHE`); scrittura delle righe ordinate con `GOJSONListExporter` in JSONL e della voce con `GOJSONFileExporter`; lettura della voce con `GOJSONFileImporter` e delle righe con `GOJSONListImporter.importStream`. |
| `src/libs/drain-patterns.ts`       | `buildDrainPatterns` diventa asincrona e riceve per ogni occorrenza una sorgente di righe (`OccurrenceRowSource`): unione in streaming, addestramento, seconda lettura per la stabilità. Resta l'unico file che importa drain-ts e non conosce il filesystem.              |
| `src/types/OccurrenceRowSource.ts` | Nuovo. Occorrenza, numero di righe e funzione che restituisce un `AsyncIterable<AlarmLogRow>` nuovo a ogni chiamata.                                                                                                                                                       |
| `src/types/LogCacheEntry.ts`       | Nuovo. La voce di cache (§3.16).                                                                                                                                                                                                                                           |
| `src/libs/log-reader.ts`           | Restituisce le righe ricevute ordinate (§3.10, passo 1).                                                                                                                                                                                                                   |
| `src/libs/alarm-analysis.ts`       | Per ogni occorrenza: voce di cache o query e scrittura; log «dalla cache» / «salvate in cache»; passa a Drain le sorgenti di righe.                                                                                                                                        |
| `src/config.ts`                    | Il parametro della D15.                                                                                                                                                                                                                                                    |
| `README.md`                        | La cache: dove sta, quando si usa, come si rinnova.                                                                                                                                                                                                                        |

`drain-patterns.ts` riceve le sorgenti come interfaccia: i test le costruiscono in memoria con generatori, senza
file. La chiave si calcola con `createHash('sha256')` di `node:crypto`: go-common non ha una funzione di hash.

### 3.16 La cache delle righe

**Chiave.** SHA-256 del JSON di `{ version, profile, logGroup, query, start, end }`:

- `version`: versione del formato, oggi `1`; cambiarla invalida tutte le voci;
- `profile`: lo stesso log group in due account ha righe diverse;
- `query`: il testo completo della query di lettura, con le variabili sostituite e `limit 10000`. Un modello o una
  query a mano diversi danno un'altra chiave;
- `start`, `end`: la finestra in ISO 8601, margine `timeWindowExtraSeconds` compreso.

**File.** Due per voce, in `cache/drain/<allarme>/`, dove `<allarme>` è il nome dell'allarme con i caratteri fuori da
`[A-Za-z0-9._-]` sostituiti da `_`:

- `<chiave>.jsonl`: una riga JSON per evento, `{ "timestamp": …, "text": …, "pointer": … }`, nell'ordine del passo 1
  della §3.10;
- `<chiave>.json`: la voce, cioè gli stessi campi della chiave più `recordsMatched`, `rowsReceived`, `rowCount`,
  `bytesScanned` e `createdAt`.

**Completezza.** La voce `.json` si scrive dopo il file `.jsonl`: una voce senza `.json` è incompleta e si ignora,
e la query successiva la sovrascrive. Se la lettura di un `.jsonl` fallisce a metà, l'analisi dell'allarme su quel
profilo si ferma con un errore che indica il file da cancellare: un modello addestrato su metà delle righe darebbe
pattern sbagliati senza avvisare.

**Quando si scrive.** Solo se la finestra è chiusa da almeno il margine della D14: una finestra troppo recente può
non contenere ancora tutti gli eventi, e salvarla renderebbe permanente una lettura parziale. In quel caso il file
`.jsonl` si scrive nella cartella di output dell'esecuzione (`GOPaths.getExecutionOutputFilePath`), resta lì come gli
altri file dell'esecuzione e non viene mai riletto da un'altra esecuzione; il log non dice «salvate in cache».

**Quanto dura.** Le voci restano finché qualcuno non le cancella (D16).

## 4. Test e verifica

### 4.3 `drain-patterns.test.ts` — aggiunte

- I test della v06 girano sulle sorgenti in memoria e danno gli stessi pattern, conteggi, rapporti e risoluzioni.
- **Unione.** Righe con lo stesso timestamp in occorrenze diverse, divise tra due sorgenti: l'ordine di
  addestramento è quello della v06, verificato confrontando i risultati con quelli di una sola sorgente che
  contiene tutte le righe nell'ordine globale.
- **Seconda lettura.** Ogni sorgente viene letta due volte con la risoluzione accesa, una sola volta senza.

### 4.5 Verifica su AWS (committente) — aggiunte

8. **Riuso.** Lo stesso file di configurazione due volte: la seconda esecuzione scrive «Query eseguite: 0» e
   produce gli stessi report della prima.
9. **Rinnovo.** Cancellata `cache/drain/<allarme>/`, o con l'opzione della D15, le query ripartono.
10. **Memoria.** Su un allarme con molte occorrenze piene, confrontare il picco di memoria del processo con la v06.

### 4.7 `log-cache.test.ts` — nuovo

Su una cartella temporanea:

- la chiave cambia con profilo, log group, query, inizio e fine della finestra;
- scrittura e lettura restituiscono le stesse righe nello stesso ordine, con `@ptr` assente conservato;
- una voce senza `.json` non viene trovata;
- una finestra più recente del margine della D14 scrive le righe nella cartella di output e nessun file in
  `cache/drain/`.

### 4.8 `alarm-analysis.test.ts` — aggiunte

- Due analisi uguali sulla stessa cache: la seconda esegue zero query e produce gli stessi report.
- Con l'opzione della D15 la seconda analisi esegue di nuovo le query e riscrive le voci.
- Una voce troncata letta dalla cache ripete l'avviso di troncamento.

## 5. Fuori da questa specifica — modifiche

- **Il salvataggio del modello Drain** tra un'esecuzione e l'altra resta fuori: si salvano le righe, il modello si
  riaddestra a ogni esecuzione, così una modifica a soglie o maschere vale subito.
- **Cache per il motore `cloudwatch`**: rimandata. Le query di `pattern` restituiscono poche righe; il costo sta nei
  byte analizzati, e per quel motore servirebbe una cache anche delle query di risoluzione.
- **Pulizia automatica** delle voci vecchie: rimandata (D16).
- **Compressione** dei file JSONL: rimandata; 10.000 righe di 300 caratteri sono circa 3 MB per occorrenza.
- **Esecuzioni concorrenti** sulla stessa voce: scrivono lo stesso contenuto e la voce `.json` arriva per ultima;
  nessun blocco.
- **Cache condivisa tra macchine**: fuori; la cartella è locale come le altre di `data/`.

## 6. Le scelte del committente — aggiunte

- **D14 · Margine per le finestre recenti.** Aperta. Proposta: 30 minuti dalla fine della finestra. Una finestra
  chiusa da meno tempo si analizza senza salvarla in cache.
- **D15 · Come forzare la rilettura.** Aperta. Proposta: un parametro `cache.refresh` (`--cache-refresh`), falso
  per impostazione predefinita, che ignora le voci presenti e le riscrive. In alternativa basta cancellare la
  cartella, senza parametro.
- **D16 · Durata delle voci.** Aperta. Proposta: nessuna scadenza né pulizia automatica; il README indica la
  cartella da cancellare.
