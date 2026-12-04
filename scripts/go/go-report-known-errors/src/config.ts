/**
 * GO Report Known Errors - Configuration Module
 *
 * Script metadata and parameters. The API key of Watchtower is not a parameter: it is read from the environment only,
 * so it never appears in a command line.
 */

import { type GOConfigParameterOptions, GOConfigParameterType, type GOScriptMetadata } from '@go-automation/go-script';

/**
 * Script metadata
 */
export const scriptMetadata: GOScriptMetadata = {
  name: 'GO Report Known Errors',
  version: '1.0.0',
  description: 'Confronta gli errori noti di go-runbook, dei runbook YAML di go-runbooks e di Watchtower',
  authors: ['Team GO - Gestione Operativa'],
};

/**
 * Script parameter definitions
 */
export const scriptParameters: ReadonlyArray<GOConfigParameterOptions> = [
  {
    name: 'runbooks.dir',
    type: GOConfigParameterType.STRING,
    description: 'Cartella dei runbook YAML di go-runbooks (es. ../go-runbooks/data/runbooks), letta ricorsivamente',
    required: true,
    aliases: ['rd'],
  },
  {
    name: 'watchtower.url',
    type: GOConfigParameterType.STRING,
    description: 'Indirizzo di Watchtower (es. https://watchtower.example.com)',
    required: true,
    aliases: ['wu'],
  },
] as const;
