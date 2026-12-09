# create-runbook

Scaffolds a new runbook in the go-runbook inventory
(`packages/go-runbook/src/inventory/<product>/<family>/<id>/`) from a template and,
by default, registers it in the manifest of its product
(`packages/go-runbook/src/inventory/<product>/manifest.ts`). Every consumer of the
catalog (`go-analyze-alarm`, `go-rta-check`, the Lambda of go-watchtower-pro) then
sees it.

## Usage

```bash
# fully interactive
pnpm create:runbook

# non-interactive (API Gateway alarm)
pnpm create:runbook \
  --type api-gateway \
  --id pn-foo-BAR-ApiGwAlarm \
  --description "Analizza gli allarmi API Gateway di pn-foo" \
  --api-gw-log-group "<AccessLog log group>" \
  --entry-service pn-foo \
  --authorizer pn-b2bAuthorizerLambda

# non-interactive (Lambda LogInvocationErrors alarm)
pnpm create:runbook \
  --type lambda \
  --id pn-fooLambda-LogInvocationErrors-Alarm \
  --description "Analizza gli allarmi LogInvocationErrors di pn-fooLambda" \
  --entry-lambda pn-fooLambda \
  --event-source sqs

# preview only, write nothing
pnpm create:runbook --type base --id pn-foo-Bar --dry-run
```

## Templates

| id            | files generated                                                                  | description                                |
| ------------- | -------------------------------------------------------------------------------- | ------------------------------------------ |
| `api-gateway` | `knownServices.ts`, `knownUrls.ts`, `knownErrors.ts`, `runbook.ts`               | Full API Gateway alarm runbook             |
| `lambda`      | `knownServices.ts`, `downstreamErrorPatterns.ts`, `knownErrors.ts`, `runbook.ts` | Lambda `LogInvocationErrors` alarm runbook |
| `service`     | `knownServices.ts`, `knownErrors.ts`, `runbook.ts`                               | Application-log alarm runbook              |
| `base`        | `runbook.ts`                                                                     | Generic `RunbookBuilder` runbook           |

Every template exports its builder as `buildRunbook()`: the runbook's identity is
its directory, not the function name. When wiring is enabled a `registration.ts`
is generated too, declaring the runbook's catalog identity.

Template sources live in `bins/runbook-templates/<id>/*.template` and use
`{{TOKEN}}` placeholders.

## AWS accounts

Runbooks ship in the published `@pagopa/go-runbook`: no generated file may contain an
AWS account id, an ARN with an account or an AWS profile name. The scaffolder refuses
to write a runbook whose answers would put one there (only the synthetic ids
`000000000000` and `123456789012` are accepted).

A runbook that reads accounts other than the occurrence's declares **logical accounts**
(`<product>/<account>`, e.g. `SEND_ACCOUNTS.core`) through `accountSelections()`; the
account ids live in the execution configuration (`aws.account.directory`). See
[docs/guides/RUNBOOKENGINE.md §7.1](../../docs/guides/RUNBOOKENGINE.md#71-account-ambienti-e-permessi).

## Adding a new template type

1. Create `bins/runbook-templates/<new-id>/` with the `*.template` files.
2. Add a `RunbookTemplate` descriptor (see `src/templates/apiGatewayTemplate.ts`)
   and register it in `src/templates/runbookTemplates.ts`.

No changes to the generator engine are required.

## Flags

| flag                   | description                                                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--type <id>`          | Template id (`api-gateway` \| `lambda` \| `service` \| `base`); prompted if omitted                                                                         |
| `--id <runbook-id>`    | Runbook id and directory name                                                                                                                               |
| `--description <text>` | Runbook metadata description                                                                                                                                |
| `--version <semver>`   | Runbook metadata version (default: `1.0.0`)                                                                                                                 |
| `--team <team>`        | Runbook metadata team (default: `GO`)                                                                                                                       |
| `--tags <csv>`         | Comma-separated metadata tags                                                                                                                               |
| `--product <name>`     | Watchtower product: `SEND` \| `INTEROP`; prompted if omitted. It chooses the inventory folder; the SEND templates reject `INTEROP`                          |
| `--family <name>`      | Inventory family, required by the `base` template (SEND: `apigw`, `lambda`, `downstream`, `service`; INTEROP: `apigw`, `k8s`); fixed by the other templates |
| `--categories <csv>`   | Comma-separated automatic catalog categories                                                                                                                |
| `--no-wire`            | Do not generate `registration.ts` nor touch the product `manifest.ts`                                                                                       |
| `--dry-run`            | Render and print without writing or wiring                                                                                                                  |
| `--yes`                | Skip the confirmation prompt                                                                                                                                |

API Gateway template inputs: `--api-gw-log-group`, `--entry-service`,
`--var-prefix`, `--log-group`, `--execution-log-group`, `--authorizer`.

Lambda template inputs: `--entry-lambda`, `--var-prefix`, `--event-source`.

Service template inputs: `--service-name`, `--var-prefix`, `--log-group`.

## The code of a new known error

Every known error has a `code`, the same in go-runbooks and in Watchtower: the templates write the code of their
example known error, and for a new one in an existing runbook

```bash
pnpm known-error:code <runbook-key> <name-in-kebab-case>   # add --common for a known error of the whole family
```

prints the code to write in its declaration. For a runbook not registered yet, or documented only in go-runbooks,
add `--product <PRODUCT> --kind <KIND>`.

## Tests

```bash
pnpm create:runbook:test
```
