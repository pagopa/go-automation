import type { YamlKnownError } from './YamlKnownError.js';

/**
 * A YAML runbook of go-runbooks, with what the report reads of it.
 */
export interface YamlRunbook {
  /** `metadata.id`, the name of the file. */
  readonly id: string;
  /** The product of the folder it is in, the first under the folder read, in upper case (`send` gives `SEND`). */
  readonly folderProduct: string | undefined;
  /** True when it documents an alarm: it is in an `alarms` folder or its blocks name an alarm. */
  readonly isAlarm: boolean;
  /** The alarm names its blocks and variables declare. */
  readonly alarmNames: ReadonlyArray<string>;
  readonly knownErrors: ReadonlyArray<YamlKnownError>;
  /** True when a block lists known errors through shared references, which the report does not read. */
  readonly hasSharedReferences: boolean;
}
