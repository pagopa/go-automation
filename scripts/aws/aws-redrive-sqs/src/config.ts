import {
  type GOConfigParameterOptions,
  GOConfigParameterType,
  type GOScriptMetadata,
  integerValidator,
} from '@go-automation/go-script';

import { MAX_BATCH_SIZE, MAX_VISIBILITY_TIMEOUT_SECONDS } from './libs/validators.js';

export const scriptMetadata: GOScriptMetadata = {
  name: 'AWS Redrive SQS',
  version: '1.0.0',
  description: 'Redrives SQS messages - Moves messages from a source queue to a target queue.',
  authors: ['Team GO - Gestione Operativa'],
};

export const scriptParameters: ReadonlyArray<GOConfigParameterOptions> = [
  {
    name: 'aws.profile',
    type: GOConfigParameterType.STRING,
    description: 'AWS SSO profile name',
    required: true,
    aliases: ['ap'],
  },
  {
    name: 'source.queue',
    type: GOConfigParameterType.STRING,
    description: 'Source SQS queue name or URL',
    required: true,
    aliases: ['sq', 'src'],
  },
  {
    name: 'target.queue',
    type: GOConfigParameterType.STRING,
    description: 'Target SQS queue name or URL',
    required: true,
    aliases: ['tq', 'dst'],
  },
  {
    name: 'limit',
    type: GOConfigParameterType.INT,
    description: 'Max messages to move',
    required: false,
    aliases: ['lm'],
    validator: integerValidator('--limit', { min: 1 }),
  },
  {
    name: 'dry.run',
    type: GOConfigParameterType.BOOL,
    description: 'Simulate the move without actual sending/deleting',
    defaultValue: false,
    aliases: ['dr'],
  },
  {
    name: 'visibility.timeout',
    type: GOConfigParameterType.INT,
    description: `Visibility timeout for received messages (0-${String(MAX_VISIBILITY_TIMEOUT_SECONDS)} seconds)`,
    defaultValue: 60,
    aliases: ['vt'],
    validator: integerValidator('--visibility-timeout', { min: 0, max: MAX_VISIBILITY_TIMEOUT_SECONDS }),
  },
  {
    name: 'batch.size',
    type: GOConfigParameterType.INT,
    description: `Batch size for SQS operations (1-${String(MAX_BATCH_SIZE)})`,
    defaultValue: 10,
    aliases: ['bs'],
    validator: integerValidator('--batch-size', { min: 1, max: MAX_BATCH_SIZE }),
  },
  {
    name: 'max.empty.receives',
    type: GOConfigParameterType.INT,
    description: 'Stop after this many consecutive empty polls (with 20s long-poll, total wind-down ≈ value × 20s)',
    defaultValue: 3,
    aliases: ['mer'],
    validator: integerValidator('--max-empty-receives', { min: 1 }),
  },
  {
    name: 'concurrency',
    type: GOConfigParameterType.INT,
    description:
      'Number of parallel receive→send→delete worker pipelines (default 1, sequential). Note: with >1, --limit becomes approximate.',
    defaultValue: 1,
    aliases: ['cc'],
    validator: integerValidator('--concurrency', { min: 1 }),
  },
] as const;
