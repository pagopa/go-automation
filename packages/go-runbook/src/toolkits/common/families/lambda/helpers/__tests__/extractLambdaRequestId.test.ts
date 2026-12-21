import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { extractLambdaRequestId } from '../extractLambdaRequestId.js';

describe('extractLambdaRequestId', () => {
  it('extracts the id from REPORT, START, inline and tab-separated application lines', () => {
    for (const [line, expected] of [
      [
        'REPORT RequestId: d848f0c5-1089-5c2b-9a3b-91a94511ee52  Duration: 10000.00 ms',
        'd848f0c5-1089-5c2b-9a3b-91a94511ee52',
      ],
      [
        'START RequestId: 11111111-2222-3333-4444-555555555555 Version: $LATEST',
        '11111111-2222-3333-4444-555555555555',
      ],
      [
        '[INFO] handler done RequestId: aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee extra',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      ],
      [
        '2026-01-01T00:00:00.000Z\t11111111-2222-3333-4444-555555555555\tERROR\tInvoke Error',
        '11111111-2222-3333-4444-555555555555',
      ],
    ] as const) {
      assert.strictEqual(extractLambdaRequestId(line), expected, line);
    }
  });

  it('prefers the invocation of the line to a request id quoted in its message', () => {
    assert.strictEqual(
      extractLambdaRequestId(
        '2026-01-01T00:00:00.000Z\t11111111-2222-3333-4444-555555555555\tERROR\t' +
          'retry failed after RequestId: aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      ),
      '11111111-2222-3333-4444-555555555555',
    );
    assert.strictEqual(
      extractLambdaRequestId('[INFO] previous END RequestId: aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'),
      'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    );
  });

  it('extracts the id of a JSON structured line from its top-level fields only', () => {
    assert.strictEqual(
      extractLambdaRequestId(
        '{"timestamp":"2026-12-17T17:12:04.583Z","level":"ERROR","requestId":"cf7186bb-4e61-4237-96d9-44514194502d","message":{"errorType":"Error","errorMessage":"CSOST Service error"}}',
      ),
      'cf7186bb-4e61-4237-96d9-44514194502d',
    );
    assert.strictEqual(
      extractLambdaRequestId(
        '{"timestamp":"2026-12-17T17:12:04.583Z","level":"WARN","message":{"requestId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"}}',
      ),
      undefined,
    );
  });

  it('extracts the id of a JSON platform line from its record', () => {
    for (const line of [
      '{"time":"2026-12-10T22:21:16.521Z","type":"platform.report","record":{"requestId":"b0f7fd5d-0404-43ea-9150-6d34d286a931","metrics":{"durationMs":180000.0},"status":"timeout"}}',
      '{"time":"2026-12-10T22:21:16.422Z","type":"platform.runtimeDone","record":{"requestId":"b0f7fd5d-0404-43ea-9150-6d34d286a931","status":"timeout"}}',
    ]) {
      assert.strictEqual(extractLambdaRequestId(line), 'b0f7fd5d-0404-43ea-9150-6d34d286a931', line);
    }
    assert.strictEqual(
      extractLambdaRequestId(
        '{"time":"2026-12-10T22:21:16.521Z","type":"custom","record":{"requestId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"}}',
      ),
      undefined,
    );
  });

  it('returns undefined when no request id is present', () => {
    assert.strictEqual(extractLambdaRequestId('just a log line'), undefined);
  });
});
