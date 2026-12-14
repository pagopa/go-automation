/** The modules `rta` and `replay` load after compiling go-runbook, so the execution runs the code just changed. */
export interface RunbookRuntime {
  readonly watchtowerRunbook: typeof import('@go-automation/go-watchtower-runbook');
  readonly runtime: typeof import('@pagopa/go-runbook/runtime');
  readonly engine: typeof import('@pagopa/go-runbook');
  readonly common: typeof import('@pagopa/go-runbook/toolkits/common');
  readonly output: typeof import('@pagopa/go-runbook/output');
  readonly inventory: typeof import('@pagopa/go-runbook/inventory');
}
