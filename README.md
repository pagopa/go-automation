<p align="center">
  <img src="docs/assets/logo.svg" alt="Logo di GO Automation" width="112" height="112">
</p>

<h1 align="center">GO Automation</h1>

<p align="center">
  Il monorepo TypeScript degli script e delle automazioni del GO SDK.<br>
  Automazioni affidabili, osservabili e scalabili per la Service Line QA&OPS di PagoPA.
</p>

<p align="center">
  <img alt="Node.js" src="https://img.shields.io/badge/node-22%20%7C%2024%20%7C%2026-339933?logo=node.js&logoColor=white">
  <img alt="pnpm" src="https://img.shields.io/badge/pnpm-%3E%3D10.28-F69220?logo=pnpm&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white">
  <img alt="ESLint" src="https://img.shields.io/badge/ESLint-10-4B32C3?logo=eslint&logoColor=white">
  <img alt="AWS Lambda" src="https://img.shields.io/badge/AWS-Lambda-FF9900?logo=awslambda&logoColor=white">
</p>

---

**GO Automation** è parte del **GO Software Development Kit (GO SDK)**, un toolkit progettato per abilitare processi e automazioni affidabili, osservabili e scalabili all'interno della Service Line QA&OPS di PagoPA.

Il repository tratta script e automazioni come componenti software a tutti gli effetti: script CLI organizzati per dominio, funzioni Lambda che ne riusano la logica e librerie condivise, tutti sviluppati, verificati e rilasciati con la stessa toolchain.

## Principi

- **Code Quality.** L'intera codebase opera in TypeScript strict mode, con ESLint configurato secondo standard rigorosi: i difetti emergono in compilazione e non in produzione.
- **Common Core.** La libreria `@pagopa/go-common` centralizza inizializzazione, validazione, logging, gestione degli errori e output, così gli script restano snelli e focalizzati.
- **Clean Structure.** Script raggruppati per dominio, naming uniforme e configurazioni standardizzate rendono il repository leggibile anche al crescere della codebase.

## Struttura del repository

| Percorso     | Contenuto                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------ |
| `packages/`  | Librerie condivise; `@pagopa/go-common`, `@pagopa/go-aws` e `@pagopa/go-runbook` sono pubblicate |
| `scripts/`   | Script CLI organizzati per dominio: `aws/`, `go/`, `send/`, `interop/`                           |
| `functions/` | Funzioni Lambda che riusano la logica degli script                                               |
| `bins/`      | Scaffolding, controlli di qualità, build e deploy                                                |
| `infra/`     | Immagini Docker e infrastruttura                                                                 |
| `docs/`      | Guide, specifiche, bozze e asset                                                                 |

## Avvio rapido

Servono Node.js con versione `^22.22.2`, `^24.15.0` o `>=26.0.0` e pnpm 10.28+.

```bash
git clone git@github.com:pagopa/go-automation.git
cd go-automation

pnpm install
pnpm build:common

pnpm --filter=go-report-alarms dev -- --help
```

I dettagli, compresi la configurazione di AWS SSO e dell'IDE, sono nella [guida all'avvio](docs/guides/ONBOARDING.md).

## Documentazione

| Documento                                                                        | Contenuto                                                      |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| [Onboarding](docs/guides/ONBOARDING.md)                                          | Guida rapida per i nuovi sviluppatori (setup IDE, AWS SSO)     |
| [Architettura](docs/guides/ARCHITECTURE.md)                                      | Principi, struttura del monorepo, workspace pnpm, build system |
| [Coding Guidelines](docs/guides/GUIDE_LINES.md)                                  | Standard di codifica, naming conventions, best practices       |
| [Convenzioni](docs/guides/CONVENTIONS.md)                                        | Uso di `go-common` negli script                                |
| [go-common](docs/guides/GOCOMMON.md)                                             | Documentazione della libreria `@pagopa/go-common`              |
| [Scripts](docs/guides/SCRIPTS.md)                                                | Architettura, convenzioni, quality gates, Lambda, toolchain    |
| [Template README](docs/guides/README-TEMPLATE.md)                                | Modello di README per gli script                               |
| [Runbook Engine](docs/guides/RUNBOOKENGINE.md)                                   | Reference del motore di esecuzione runbook (`go-runbook`)      |
| [Output delle diagnostiche](docs/guides/runbook-evidence.md)                     | Output delle diagnostiche dei runbook                          |
| [Account AWS logici](docs/guides/AWS_LOGICAL_ACCOUNTS.md)                        | Account AWS logici e rubrica                                   |
| [Testing Strategy](docs/guides/TESTING_STRATEGY.md)                              | Strategia di test del monorepo                                 |
| [Deploy](docs/guides/DEPLOY.md)                                                  | Pacchettizzazione e rilascio degli script                      |
| [Rilasci](docs/guides/RELEASING.md)                                              | Versioni e rilasci dei package pubblicati                      |
| [Controlli dei package pubblicati](docs/guides/PUBLISHED_PACKAGES_CHECKS.md)     | Report API, smoke test e budget di import                      |
| [Controllo delle licenze](docs/guides/CHECK_LICENSE_REPORT.md)                   | Verifica delle licenze delle dipendenze                        |
| [Quality gate](docs/guides/QUALITY_GATES_COMPARISON.md)                          | Quality gate, linting e verifica dei repository GO             |
| [Semplificazione di go-runbook](docs/guides/GO_RUNBOOK_SIMPLIFICATION_REVIEW.md) | Analisi di semplificazione dopo la riorganizzazione            |
| [Troubleshooting](docs/guides/TROUBLESHOOTING.md)                                | Soluzioni ai problemi comuni e FAQ                             |
| [pnpm deploy e Go to Definition](docs/guides/pnpm-deploy-vs-go-to-definition.md) | Conflitto tra `pnpm deploy` e "Go to Definition" di VS Code    |

Le specifiche sono in [`docs/specs`](docs/specs/README.md), le bozze in [`docs/drafts`](docs/drafts/README.md). Per contribuire: [CONTRIBUTING.md](CONTRIBUTING.md).

---

<p align="center">
  <sub>Realizzato dal Team GO (Gestione Operativa) · PagoPA</sub>
</p>
