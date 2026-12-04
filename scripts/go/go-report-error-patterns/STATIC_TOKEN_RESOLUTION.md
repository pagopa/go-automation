# Risoluzione dei Token Statici nei Pattern dei Log CloudWatch

> **Data:** 2026-11-25\
> **Script:** `go-report-error-patterns`

---

## 1. Panoramica e Obiettivo

Durante l'analisi dei log tramite AWS CloudWatch Logs Insights, il comando `pattern <campo>` raggruppa le righe simili identificando le parti variabili mediante segnaposto. CloudWatch può classificare come variabili elementi lessicalmente dinamici (come numeri, codici HTTP, ID o percorsi) che, nel contesto specifico dell'attivazione dell'allarme, potrebbero avere un valore costante. Con il motore `cloudwatch`, lo script risolve il marcatore letterale `<*>`. I segnaposto con etichette CloudWatch, ad esempio `<Time-1>`, rimangono nel pattern. [Documentazione AWS di `pattern`](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Pattern.html)

La funzionalità di **Risoluzione dei Token Statici** (`resolveStaticTokens: true`) verifica empiricamente se ciascun segnaposto all'interno dei pattern estratti abbia mantenuto un valore invariato durante le finestre temporali di allarme. Se un token risulta costante, il segnaposto viene sostituito con il suo valore reale nel report finale, preservando informazioni diagnostiche essenziali (es. codici di stato HTTP stabili, tenant fissi o percorsi specifici).

Il motore predefinito `drain` risolve i token in memoria e abilita la risoluzione per impostazione predefinita. Con `patternEngine: "cloudwatch"` il raggruppamento usa il comando nativo `pattern` e la risoluzione si abilita con `resolveStaticTokens: true`.

---

## 2. Modello di Esecuzione: Query Dedicata per Singolo Pattern

Con il motore `cloudwatch`, dato l'insieme di pattern $P_1, P_2, \dots, P_N$ individuati dalla query iniziale $Q$, lo script esegue **una query di risoluzione mirata per ciascun pattern $P_k$** che contiene almeno un token `<*>`, in ogni occorrenza in cui il pattern si è manifestato. La query di un'occorrenza copre l'intervallo dall'inizio della sua prima finestra alla fine dell'ultima e tiene, con un filtro su `@timestamp`, le sole righe delle finestre: una finestra senza righe del pattern non blocca la risoluzione.

### Motivazione tecnica

In CloudWatch Logs Insights, il comando `parse` richiede che il template di corrispondenza (glob o regex) sia una stringa letterale prefissata nel testo della query al momento dell'invocazione.

La query dedicata permette di usare una regex e campi di cattura specifici per $P_k$. L'aggregazione statistica opera sulle righe di log che corrispondono alla regex di $P_k$. Quando un valore contiene il separatore usato dalla query per costruire il campo, più suddivisioni possono corrispondere alla stessa regex.

---

## 3. Anatomia della Query di Risoluzione Empirica dei Token per il $k$-esimo Pattern ($Q_{\text{res}}^{(k)}$)

### Notazione Formale

- $Q$ è la query iniziale associata all'allarme, generata aggiungendo `pattern CP` a $Q_{\text{base}}$.
- $CP$ è il campo target indicato da `patternField` nella query manuale o nel modello.
- $P_1, \dots, P_N$ sono gli $N$ pattern individuati dall'esecuzione di $Q$.
- $P_k$ è il generico $k$-esimo pattern ($k \in \{1, \dots, N\}$) contenente $M_k$ token variabili `<*>`.
- $Q_{\text{base}}$ è la pipeline a monte, definita dalle righe risolte della query manuale o del modello (si veda la [Sezione 4](#4-pipeline-a-monte)).
- $Q_{\text{res}}^{(k)}$ è la query di risoluzione mirata generata per il pattern $P_k$.

### Struttura della Query $Q_{\text{res}}^{(k)}$

Lo script esegue l'escape delle parti letterali di $P_k$, sostituisce ciascun `<*>` con un gruppo di cattura nominato come `(?<t0>.*?)` e ancora la regex con `^` e `$`. Gli indici delle catture vanno da $0$ a $M_k - 1$.

```text
<Q_base>
| parse CP /^<letterale iniziale>(?<t0>.*?)<letterale successivo>...$/
| filter ispresent(t0)
| stats count_distinct(t0) as cd0, earliest(t0) as v0,
        count_distinct(t1) as cd1, earliest(t1) as v1,
        ...
```

> [!NOTE]
> **Approfondimento funzioni CloudWatch**\
> Per la spiegazione dettagliata del comando `stats`, delle funzioni di aggregazione `count_distinct` ed `earliest` e della funzione condizionale `ispresent`, si rimanda all'[Appendice A.2](#appendice-a2-keyword-stats-count_distinct-earliest-e-funzione-ispresent).

---

## 4. Pipeline a Monte

### 4.1 Incompatibilità tecnica della query iniziale $Q$ con `stats`

Il comando `pattern CP` aggrega già i log in gruppi di pattern. Per applicare `parse` e `stats` ai singoli eventi, lo script usa la pipeline di preparazione $Q_{\text{base}}$ e aggiunge il **blocco di risoluzione**, ovvero la sequenza `parse | filter ispresent | stats`.

La configurazione fornisce direttamente $Q_{\text{base}}$ tramite `query.lines` o il modello. La query di ricerca $Q$ e quella di risoluzione $Q_{\text{res}}^{(k)}$ partono entrambe da queste righe.

### 4.2 Comandi Mantenuti in $Q_{\text{base}}$

- **`filter`**: tutti i filtri a monte dell'allarme (es. `filter status like /5../`, filtri su pod, namespace, ecc.) rimangono attivi per isolare rigorosamente il perimetro dei log di errore.
- **`fields`**: trasformazioni e proiezioni, compresa la generazione di campi sintetici (es. `fields concat(sourceIp, " - ", status, " - ", requestPath) as msg`).
- **`parse`**: eventuali estrazioni intermedie eseguite prima del comando `pattern`.

### 4.3 Comandi da omettere in $Q_{\text{base}}$

Durante la migrazione da `queryAwsCloudWatch`, riportare in `query.lines` i comandi di preparazione. Lo script rifiuta `pattern` nella pipeline base e riusa le altre righe configurate.

- **`pattern CP`** viene aggiunto dallo script alla sola query di ricerca nativa. Il campo $CP$ si indica in `patternField`.
- **`display`** seleziona i campi da mostrare nei risultati. Il blocco di risoluzione deve leggere $CP$ e restituire gli alias aggregati da `stats`. [Documentazione AWS di `display`](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Display.html)
- **`sort`** è superfluo per la risoluzione, perché `earliest()` individua il valore del record con il timestamp più remoto. Logs Insights ammette `sort` dopo l'ultimo `stats`.
- **`limit`** limita le righe restituite. Logs Insights lo ammette dopo l'ultimo `stats`. La risoluzione calcola le metriche aggregate sui log corrispondenti nella finestra. [Documentazione AWS di `stats`](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Stats.html)

### 4.4 Coerenza di Contesto

La query $Q_{\text{res}}^{(k)}$ usa lo stesso log group, le stesse finestre temporali, i medesimi filtri e gli stessi campi derivati della ricerca iniziale. Il filtro su `t0` seleziona le righe che corrispondono alla regex di $P_k$.

---

## 5. Esempio Pratico End-to-End

### Configurazione di partenza

```json
{
  "profile": "prod-account",
  "alarmName": "interop-selfcare-1.0-prod-apigw-5xx",
  "logGroup": "amazon-apigateway-interop-access-logs-prod",
  "alarmHistoryStartDate": "2026-11-25T00:00:00Z",
  "alarmHistoryEndDate": "2026-11-26T00:00:00Z",
  "patternEngine": "cloudwatch",
  "resolveStaticTokens": true,
  "query": {
    "lines": [
      "filter apigwId = \"xyz123\"",
      "filter status like /5../",
      "fields concat(sourceIp, \" - \", status, \" - \", requestPath) as msg"
    ],
    "patternField": "msg"
  }
}
```

Lo script genera la query iniziale $Q$ per il campo target `msg`.

```text
filter apigwId = "xyz123"
| filter status like /5../
| fields concat(sourceIp, " - ", status, " - ", requestPath) as msg
| pattern msg
```

Supponiamo che $Q$ restituisca il pattern $P_1$.

```text
<*> - 504 - /api/v1/payments/<*>
```

Il pattern presenta $M_1 = 2$ token variabili. $t_0$ corrisponde all'IP sorgente e $t_1$ al sotto-percorso della richiesta.

### Query di risoluzione generata $Q_{\text{res}}^{(1)}$

Lo script aggiunge a $Q_{\text{base}}$ il blocco di risoluzione per $P_1$.

```text
filter apigwId = "xyz123"
| filter status like /5../
| fields concat(sourceIp, " - ", status, " - ", requestPath) as msg
| parse msg /^(?<t0>.*?) \- 504 \- \/api\/v1\/payments\/(?<t1>.*?)$/
| filter ispresent(t0)
| stats count_distinct(t0) as cd0, earliest(t0) as v0, count_distinct(t1) as cd1, earliest(t1) as v1
```

---

## 6. Algoritmo di Valutazione della Stabilità

L'esecuzione della query $Q_{\text{res}}^{(k)}$ sulle finestre temporali di un'occorrenza restituisce le coppie $(cd_i, v_i)$ in una riga di metriche aggregate, per ciascun token $i \in \{0, \dots, M_k - 1\}$.

- **$cd_i$** (_Count Distinct_, prodotto da `count_distinct(t_i)`): rappresenta il numero totale di valori univoci e distinti assunti dal token $t_i$ in tutte le righe di log che hanno fatto match con il pattern durante le finestre temporali dell'occorrenza considerata.
- **$v_i$** (_Value_, prodotto da `earliest(t_i)`): rappresenta il valore assunto dal token $t_i$ nel primo log in ordine cronologico. Se il token non varia ($cd_i = 1$), $v_i$ rappresenta a tutti gli effetti l'unico valore costante assunto dal token.

La classificazione di un token come **stabile** avviene su due livelli gerarchici.

### 6.1 Livello Intra-Occorrenza (Finestre Temporali della $j$-esima Occorrenza)

Sia $j \in \{1, \dots, J\}$ l'indice della specifica occorrenza di attivazione dell'allarme analizzata.

- Se **$cd_i = 1$** e $v_i$ è presente, il token è stabile durante l'occorrenza $j$. Il valore costante osservato è **$v_i$**.
- Se **$cd_i > 1$**: il token ha assunto valori differenti (es. richieste originate da IP diversi o endpoint con parametri variabili) $\rightarrow$ il token è **variabile** e rimane `<*>`.
- Se **$cd_i = 0$** o il campo è assente/nullo: il token non è risolvibile $\rightarrow$ rimane `<*>`.

### 6.2 Livello Cross-Occorrenza (Tutte le $J$ Occorrenze dell'Allarme)

Se l'allarme si è attivato $J$ volte nell'intervallo storico monitorato, il token $t_i$ è promosso a stabile nel report finale quando sono soddisfatte entrambe le condizioni.

1. È risultato stabile ($cd_i = 1$ con $v_i$ presente) in **tutte** le occorrenze $j \in \{1, \dots, J\}$ in cui il pattern $P_k$ si è manifestato.
2. Ha registrato **lo stesso identico valore $v_i$** in ciascuna di esse.

> **Esempio**\
> Se nell'occorrenza $j = 1$ si osserva $t_0 = \text{"10.0.0.1"}$ con $cd_0 = 1$, ma nell'occorrenza $j = 2$ si osserva $t_0 = \text{"10.0.0.2"}$ con $cd_0 = 1$, il token è localmente stabile nelle singole finestre ma globalmente variabile tra le diverse attivazioni. Pertanto, nel report finale $t_0$ rimarrà `<*>`.

Se una query di risoluzione fallisce o non restituisce alcuna riga, lo script conserva il pattern originale.

### 6.3 Risoluzione in memoria con Drain

Con Drain, lo script legge il testo di `patternField`, il timestamp e il puntatore `@ptr` con una query per finestra di ogni occorrenza. Addestra un unico modello per allarme e profilo, ordinando le righe scaricate per timestamp crescente, testo, indice dell'occorrenza e puntatore. Il modello finale di ogni cluster è usato nel report di tutte le occorrenze in cui il cluster compare.

La risoluzione usa una regex del modello finale per verificare il testo originale delle righe assegnate al cluster. `<*>` cattura un intero token e le maschere `<UUID>` e `<HEX>` catturano rispettivamente un UUID e un esadecimale con prefisso `0x` o `0X`. Se una riga non corrisponde alla regex, lo script conserva tutti i segnaposto del cluster.

Un valore viene ripristinato se è uguale in quella posizione in ogni riga del cluster e se il cluster contiene almeno due `@ptr` distinti e valorizzati. Lo stesso evento letto nelle finestre di due occorrenze vale una volta per la soglia e contribuisce ai conteggi di entrambe le occorrenze.

Per esempio, due eventi distinti con lo stesso secondo UUID producono il risultato seguente.

```text
Evento A   error ids 550e8400-e29b-41d4-a716-446655440000-6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f
Evento B   error ids 550e8400-f29b-41d4-a716-446655440001-6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f
Modello    error ids <UUID>-<UUID>
Risultato  error ids <UUID>-6f1c2a9e-4b7d-4e2a-9c3f-1a2b3c4d5e6f
```

La verifica avviene in memoria sui record scaricati, fino a 10.000 per finestra. Quando CloudWatch segnala più righe corrispondenti del limite, lo script registra il troncamento e analizza le righe ricevute.

---

## 7. Ricomposizione Posizionale del Pattern

Quando uno o più token risultano stabili, il pattern risolto viene ricomposto sostituendo i segnaposto in base al loro indice. Per CloudWatch il marcatore è `<*>`.

```typescript
let index = 0;
const reconstructed = pattern.replace(/<\*>/g, (placeholder) => stableValues.get(index++) ?? placeholder);
```

La sostituzione percorre una sola volta il pattern originale, così un valore inserito può contenere a sua volta il testo `<*>` senza alterare la posizione delle sostituzioni successive. I token variabili conservano il proprio segnaposto. Per Drain la stessa ricomposizione riconosce `<*>` come token intero e include `<UUID>` e `<HEX>`.

---

## 8. Appendice

### Appendice A.1: Template Glob in CloudWatch `parse`

In AWS CloudWatch Logs Insights, il comando `parse` supporta tra le modalità di estrazione le espressioni regolari (tramite delimitatori `/…/`) e i **template glob** (stringhe racchiuse tra doppi apici `""` o singoli apici `''`). Il blocco di risoluzione usa l'espressione regolare mostrata nella Sezione 3. Un `parse` a monte può usare anche un glob.

Un **template glob** è una stringa di pattern matching che utilizza uno o più caratteri jolly `*` (asterisco) per catturare porzioni di testo e associarle a variabili nominate specificate nella clausola `as <var1>, <var2>, ...`.

- **Funzionamento:** CloudWatch confronta la stringa di log da sinistra a destra: le porzioni di testo letterali devono corrispondere esattamente, mentre ciascun `*` cattura i caratteri intermedi fino al delimitatore letterale successivo.
- **Esempio:**
  ```text
  parse @message "Status: * - Error: *" as httpStatus, errorMsg
  ```
- [AWS CloudWatch Logs Insights - Sintassi ed esempi del comando parse](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Parse.html)

### Appendice A.2: Keyword `stats`, `count_distinct`, `earliest` e Funzione `ispresent`

Il comando `stats` calcola funzioni aggregate sui log restituiti dalla pipeline di query.

- **`stats`**: parola chiave che avvia il blocco di aggregazione dei dati. Raggruppa i log e genera righe di riepilogo con i valori calcolati dalle funzioni specificate.
- **`count_distinct(campo)`**: funzione di aggregazione che restituisce il numero di valori univoci e distinti assunti dal campo indicato (ignorando i record nulli o assenti).\
  _Nel nostro contesto:_ se $cd_i = \text{count\_distinct}(t_i) = 1$, indica che il token $t_i$ non ha subito alcuna variazione durante l'intervallo temporale analizzato, qualificandosi come empiricamente stabile.
- **`earliest(campo)`**: funzione di aggregazione che restituisce il valore del campo specificato relativo al log con il timestamp temporale più remoto (il primo in ordine cronologico) tra quelli considerati.\
  _Nel nostro contesto:_ permette di estrarre in modo deterministico ed efficiente il valore reale del token stabile, evitando la necessità di ordinare preliminarmente l'intero set di dati con `sort`.
- **`ispresent(campo)`** restituisce `true` se il campo esiste. `filter ispresent(t0)` fa sì che `stats` consideri le righe che corrispondono alla regex di $P_k$. Sulle righe senza corrispondenza, `parse` lascia indefinita la cattura `t0`.
- **Riferimento documentazione AWS:**
  - [AWS CloudWatch Logs Insights - Comando stats e funzioni di aggregazione](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Stats.html)
  - [AWS CloudWatch Logs Insights - Funzioni di supporto e operatori](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-operations-functions.html)
