import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { computeRunbookTimeRange } from '../../../../../runtime/index.js';
import { executeWithLogs } from '../../../../../__tests__/helpers/executeWithLogs.js';
import { logRow } from '../../../../../__tests__/helpers/logRow.js';
import type { RunbookLogsExecution } from '../../../../../__tests__/helpers/RunbookLogsExecution.js';
import { buildRunbook } from '../runbook.js';

const ALARM_DATETIME = '2026-12-18T03:38:14.164Z';
const TRACE_ID =
  'Self=1-6b24aa96-1b7a6e314c3213693fa7d88d;Root=1-6b24aa96-0575131c473fe2676016ee0c;Parent=2464466ceebf16cc;Sampled=0';

const DOCUMENTED_FAILURE = '[AUD_DL_ACCEPT] FAILURE - CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA';

/** The other warnings of the real trace of the occurrence, and the one seen in the traces of two more. */
const TRACE_WARNINGS: ReadonlyArray<string> = [
  'missing trace_id',
  'Signature verification failed.',
  'Ending process CieCheckerImpl.validateMandate() with errors=org.bouncycastle.cms.CMSException - Message: Error in generating CMSSignedData',
  'CIE Checker error identified: KO_EXC_GENERATE_CMSSIGNEDDATA -> Exception: PnInvalidCieDataException',
  'Ending process _acceptIOMandate with errors=CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA',
  'pn-exception 422 catched problem=class Problem {\n    type: GENERIC_ERROR\n    status: 422\n    title: CIE Data validation error: KO_EXC_GENERATE_CMSSIGNEDDATA\n}',
];

/**
 * Runs the runbook over the window of a real occurrence: the error scan returns the audit row with `message`, the
 * trace read the warnings and the same audit row, which CloudWatch may return with another `@ptr`.
 */
async function execute(
  message: string,
  warnings: ReadonlyArray<string> = [],
  stackTrace = '',
): Promise<RunbookLogsExecution> {
  const runbook = buildRunbook();
  const { startTime, endTime } = computeRunbookTimeRange(runbook, { kind: 'single', at: ALARM_DATETIME });
  const row = (level: string, text: string, pointer: string): ReturnType<typeof logRow> => {
    const fields = { level, message: text, trace_id: TRACE_ID };
    return logRow({
      '@timestamp': '2026-12-18T03:37:58.998Z',
      ...fields,
      '@message': JSON.stringify({ ...fields, stack_trace: stackTrace }),
      '@ptr': pointer,
    });
  };
  return executeWithLogs(
    runbook,
    { alarmName: runbook.metadata.id, alarmDatetime: ALARM_DATETIME, startTime, endTime },
    (query) =>
      query.includes('error_category =')
        ? [row('ERROR', message, 'scan')]
        : [row('ERROR', message, 'trace'), ...warnings.map((text, index) => row('WARN', text, `w${String(index)}`))],
  );
}

/** The status of every error of the trace, in reading order. */
function traceStatuses({ result }: RunbookLogsExecution): ReadonlyArray<boolean> {
  return (result.tree ?? [])
    .filter(({ target }) => target === 'pn-mandate-trace')
    .map(({ detections }) => detections.length > 0);
}

describe('pn-mandate FR04 acceptance failure known errors', () => {
  it('recognizes the documented CIE data validation failure and every row of its trace, the audit row once', async () => {
    const execution = await execute(DOCUMENTED_FAILURE, TRACE_WARNINGS);
    assert.deepStrictEqual([...new Set(execution.matchedIds)], ['SEND_SERVICE_PMAFF04A_CIE-CMS-GEN-FAI']);
    assert.deepStrictEqual(
      traceStatuses(execution),
      TRACE_WARNINGS.map(() => true),
    );
  });

  it('recognizes the failure when its trace has no rows left to read', async () => {
    assert.ok((await execute(DOCUMENTED_FAILURE)).matchedIds.length > 0);
  });

  it('leaves another error of the same trace unrecognized', async () => {
    const execution = await execute(DOCUMENTED_FAILURE, [
      'Service pn-data-vault returned errors=500',
      'Failed to persist audit result KO_EXC_GENERATE_CMSSIGNEDDATA: database timeout',
    ]);
    assert.deepStrictEqual(traceStatuses(execution), [false, false]);
  });

  it('leaves a failure that only quotes the documented one in its stack trace to the unknown error', async () => {
    const execution = await execute('[AUD_DL_ACCEPT] FAILURE - CIE Data missing values', [], DOCUMENTED_FAILURE);
    assert.deepStrictEqual(execution.matchedIds, []);
  });

  it('leaves another validation code or another audit failure to the unknown error', async () => {
    for (const message of [
      '[AUD_DL_ACCEPT] FAILURE - CIE Data validation error: KO_OTHER',
      '[AUD_DL_ACCEPT] FAILURE - CIE Data missing values',
    ]) {
      assert.deepStrictEqual(
        (await execute(message, ['missing trace_id', 'Signature verification failed.'])).matchedIds,
        [],
        message,
      );
    }
  });

  it('reads the FR04 failures only', async () => {
    const { queries } = await execute('[AUD_DL_ACCEPT] FAILURE - CIE Data missing values');
    assert.match(queries[0]?.query ?? '', /error_category = 'FR04'/);
  });
});
