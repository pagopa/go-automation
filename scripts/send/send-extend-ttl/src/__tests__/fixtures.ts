/** Fixture condivise dei test di send-extend-ttl. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { GOScript } from '@go-automation/go-script';

import type { SelectionWindow, SendExtendTtlConfig, ShipmentRow } from '../types/index.js';

/** Path del file di configurazione spedito con lo script. */
const CONFIG_PATH: string = path.join(import.meta.dirname, '..', '..', 'configs', 'config.json');

/** La forma di `configs/config.json`. */
interface ShippedConfig {
  readonly accounts: { readonly core: string };
  readonly table: {
    readonly name: string;
    readonly partitionKey: string;
    readonly sortKey: string;
    readonly ttlAttribute: string;
  };
}

/** Legge la configurazione spedita, che e' la sola fonte dei nomi di risorsa. */
export function readShippedConfig(): ShippedConfig {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) as ShippedConfig;
}

const SHIPPED = readShippedConfig();

/** Una configurazione valida, sovrascrivibile campo per campo. */
export function makeConfig(overrides: Partial<SendExtendTtlConfig> = {}): SendExtendTtlConfig {
  return {
    inputFile: 'requestIds.txt',
    awsProfiles: ['send-core-test'],
    awsRegion: 'eu-south-1',
    extend: false,
    extensionDays: 365,
    strictNotFound: false,
    includeExpired: false,
    forceUnconditional: false,
    dryRun: false,
    yes: false,
    tableName: SHIPPED.table.name,
    tablePartitionKey: SHIPPED.table.partitionKey,
    tableSortKey: SHIPPED.table.sortKey,
    tableTtlAttribute: SHIPPED.table.ttlAttribute,
    accountsCore: SHIPPED.accounts.core,
    ...overrides,
  };
}

/** La forma di tabella che i lib si aspettano. */
export function makeShape(): {
  tableName: string;
  partitionKey: string;
  sortKey: string;
  ttlAttribute: string;
} {
  return {
    tableName: SHIPPED.table.name,
    partitionKey: SHIPPED.table.partitionKey,
    sortKey: SHIPPED.table.sortKey,
    ttlAttribute: SHIPPED.table.ttlAttribute,
  };
}

/** Una finestra di 30 giorni da un istante fisso. */
export const WINDOW: SelectionWindow = { days: 30, now: new Date('2026-01-01T00:00:00Z') };

/** Un TTL a `days` giorni da {@link WINDOW}, in secondi epoch. */
export function ttlInDays(days: number): number {
  return WINDOW.now.getTime() / 1000 + days * 86_400;
}

/** Una riga della tabella. */
export function makeRow(addressType: string, ttl: number, requestId = 'REQ_1'): ShipmentRow {
  return { requestId, addressType, ttl };
}

/** Righe registrate dal logger finto. */
interface RecordedLogs {
  readonly errors: string[];
  readonly warnings: string[];
  readonly lines: string[];
  readonly sections: string[];
}

/** Come il prompt deve rispondere, e se la run e' un dry run. */
export interface FakeScriptOptions {
  /** Valore reso da `prompt.confirm`; `undefined` e' l'annullamento con Ctrl+C. */
  readonly confirm?: boolean | undefined;

  /** Se c'e' un terminale a cui chiedere. Falso in chain, CI e Lambda */
  readonly canPromptUser?: boolean;

  /** Cio' che l'operatore digita alla conferma di produzione; `undefined` e' Esc */
  readonly typed?: string | undefined;

  /** L'account a cui risolve il profilo */
  readonly accountId?: string;
}

/** Uno script finto: logger, paths, prompt e dry run. */
export function fakeScript(
  outputDirectory?: string,
  options: FakeScriptOptions = {},
): {
  readonly script: GOScript;
  readonly logs: RecordedLogs;
  readonly questions: string[];
  readonly typed: string[];
} {
  const logs: RecordedLogs = { errors: [], warnings: [], lines: [], sections: [] };
  const questions: string[] = [];
  const typed: string[] = [];

  const script = {
    logger: {
      section: (text: string) => logs.sections.push(text),
      info: (text: string) => logs.lines.push(text),
      text: (text: string) => logs.lines.push(text),
      success: (text: string) => logs.lines.push(text),
      warning: (text: string) => logs.warnings.push(text),
      error: (text: string) => logs.errors.push(text),
    },
    paths: { resolvePath: (name: string) => path.join(outputDirectory ?? os.tmpdir(), name) },
    prompt: {
      confirm: async (question: string): Promise<boolean | undefined> => {
        questions.push(question);
        return await Promise.resolve(options.confirm);
      },
      text: async (question: string): Promise<string | undefined> => {
        typed.push(question);
        return await Promise.resolve(options.typed);
      },
    },
    aws: {
      clients: {
        getClientProvider: () => ({
          resolveAccountId: async () => await Promise.resolve(options.accountId ?? '123456789012'),
        }),
      },
    },
    environment: { canPromptUser: options.canPromptUser ?? true },
  } as unknown as GOScript;

  return { script, logs, questions, typed };
}
