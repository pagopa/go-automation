import type { RunbookDescriptor } from '@pagopa/go-runbook/toolkits/common';

import type { KnownErrorFormIssue } from './KnownErrorFormIssue.js';
import type { WatchtowerKnownError } from './WatchtowerKnownError.js';

/**
 * What the three sources hold for one product, gathered in one pass before its section of the report is written.
 */
export interface ProductSources {
  readonly descriptors: RunbookDescriptor[];
  readonly goCodes: Set<string>;
  readonly yamlCodes: Set<string>;
  readonly unpairedYaml: string[];
  readonly watchtower: WatchtowerKnownError[];
  readonly formIssues: KnownErrorFormIssue[];
}
