/**
 * Send Extend Ttl - Configuration Module
 *
 * Contains script metadata and parameters definition.
 */

import { Core } from '@go-automation/go-common';

/**
 * Script metadata
 *
 * `supportsDryRun` is declared for `--extend`, the only thing here that
 * writes. The check on its own is a read, and a dry run of it would differ
 * from a real one only by withholding the answer.
 */
export const scriptMetadata: Core.GOScriptMetadata = {
  name: 'Send Extend Ttl',
  version: '1.0.0',
  description: 'Extends the TTL of analogue shipments in pn-PaperAddress',
  authors: ['Team GO - Gestione Operativa'],
  supportsDryRun: true,
};

/**
 * Script parameter definitions
 *
 * Aliases are initialisms, never whole words: an alias is resolved against
 * every provider and `GOEnvironmentConfigProvider` loads the whole of
 * `process.env`, so a word-shaped alias silently picks up an unrelated
 * exported variable. The `Resources` group carries no alias at all.
 */
export const scriptParameters: ReadonlyArray<Core.GOConfigParameterOptions> = [
  {
    name: 'input.file',
    type: Core.GOConfigParameterType.STRING,
    description: 'File of request ids, one per line or as the first column of a CSV',
    required: true,
    aliases: ['if'],
  },
  {
    name: 'aws.profile',
    type: Core.GOConfigParameterType.STRING,
    description: 'AWS SSO profile of the core account, which is the only one holding this table',
    required: true,
    aliases: ['ap'],
  },
  {
    name: 'aws.region',
    type: Core.GOConfigParameterType.STRING,
    description: 'AWS region holding the table',
    required: false,
    aliases: ['ar'],
    defaultValue: 'eu-south-1',
  },
  {
    name: 'expires.days',
    type: Core.GOConfigParameterType.INT,
    description:
      'Selection window in days. Computed from today when omitted: days left this month + days next month + 3',
    required: false,
    aliases: ['exd'],
    validator: Core.positiveIntegerValidator('--expires-days'),
  },
  {
    name: 'extend',
    type: Core.GOConfigParameterType.BOOL,
    description: 'Write the new TTLs. Off by default: this is the one action that changes anything',
    required: false,
    aliases: ['ext'],
    defaultValue: false,
  },
  {
    name: 'extension.days',
    type: Core.GOConfigParameterType.INT,
    description: 'Days each extension adds to the TTL the row already carries',
    required: false,
    aliases: ['exnd'],
    defaultValue: 365,
    validator: Core.positiveIntegerValidator('--extension-days'),
  },
  {
    name: 'strict.not.found',
    type: Core.GOConfigParameterType.BOOL,
    description:
      'Treat a request id the table does not hold as a failure. Off by default: a CSV straight from the task carries a header row, which answers not-found and is not a problem',
    required: false,
    defaultValue: false,
    aliases: ['snf'],
  },
  {
    name: 'include.expired',
    type: Core.GOConfigParameterType.BOOL,
    description:
      'Also extend shipments whose TTL has already passed. Off by default: extending a shipment nobody is tracking is a decision the procedure does not make for the operator',
    required: false,
    defaultValue: false,
    aliases: ['ie'],
  },
  {
    name: 'force.unconditional',
    type: Core.GOConfigParameterType.BOOL,
    description:
      'Write the new TTL without conditioning it on the one that was read. Removes the only protection against running the extension twice on the same shipment',
    required: false,
    defaultValue: false,
    aliases: ['fu'],
  },
  {
    name: 'yes',
    type: Core.GOConfigParameterType.BOOL,
    description: 'Skip the confirmation that covers every planned write',
    required: false,
    defaultValue: false,
  },
  {
    name: 'output.file',
    type: Core.GOConfigParameterType.STRING,
    description: 'Report path. Only the report lists every request id and row',
    required: false,
    aliases: ['of'],
  },
  {
    name: 'output.format',
    type: Core.GOConfigParameterType.STRING,
    description: 'Report format',
    required: false,
    aliases: ['ofm'],
    defaultValue: 'json',
  },
  {
    name: 'table.name',
    type: Core.GOConfigParameterType.STRING,
    description: 'Table holding the shipment addresses. Shipped in configs/config.json',
    required: true,
    group: 'Resources',
  },
  {
    name: 'table.partitionKey',
    type: Core.GOConfigParameterType.STRING,
    description: 'Partition key attribute of that table. Shipped in configs/config.json',
    required: true,
    group: 'Resources',
  },
  {
    name: 'table.sortKey',
    type: Core.GOConfigParameterType.STRING,
    description: 'Sort key attribute of that table. Shipped in configs/config.json',
    required: true,
    group: 'Resources',
  },
  {
    name: 'table.ttlAttribute',
    type: Core.GOConfigParameterType.STRING,
    description: 'Attribute DynamoDB expires the item on. Shipped in configs/config.json',
    required: true,
    group: 'Resources',
  },
  {
    name: 'accounts.core',
    type: Core.GOConfigParameterType.STRING,
    description: 'Profile-name fragment marking the account that owns the table. Shipped in configs/config.json',
    required: true,
    group: 'Resources',
  },
] as const;
