---
'@pagopa/go-common': minor
---

Aggiunge `createListExporter`, che crea l'esportatore di liste adatto a un `GOExportFormat`. `GOFileListExporter` accetta elementi di qualsiasi tipo con l'opzione `formatLine`. `GOCSVListExporter`, `GOJSONListExporter` e `GOHTMLListExporter` creano la cartella di destinazione se manca.
