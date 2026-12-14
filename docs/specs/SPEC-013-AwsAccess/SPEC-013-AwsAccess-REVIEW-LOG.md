# SPEC-013 · Registro delle revisioni

## 11 dicembre 2026 · Richiesta e prime scelte del committente

- Il committente chiede un parametro unico `<prodotto>/<ambiente>/<accesso>` (esempio `send/prod/readonly`) che
  ricavi da una rubrica locale i profili AWS e l'ambiente, negli script e in `gor2`, così da non scrivere più nomi di
  profilo né l'ambiente.
- Decise: `gor2` compreso; INTEROP con l'account logico `main`; livello di accesso come nome libero;
  `--aws-profiles` insieme al nuovo parametro è un errore chiaro; il nuovo parametro segue lo standard di tutti gli
  altri parametri.
- Chiesto all'autore: un esempio concreto del client predefinito e una proposta per il nome del parametro.

## 11 dicembre 2026 · v01

- File: `SPEC-013-AwsAccess-CLAUDE-v01.md`, SHA256 `937f33e6906e8cf1aacad9d242693b16b48dd642ef25c91cf4ab789e69343098`.
- Scelte aperte: D1 (nome), D2 (più ambienti), D3 (parametri aggiunti da `GOScript`), D4 (controllo con STS).
