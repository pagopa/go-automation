import assert from 'node:assert/strict';

import type { FakeAwsClient } from './FakeAwsClient.js';

/**
 * Checks that each request received the very signal expected: for `deepStrictEqual` two different signals are equal.
 *
 * @param client - Double that recorded the requests
 * @param signals - Signal of each request, in send order
 */
export function assertSignals(client: FakeAwsClient, signals: ReadonlyArray<AbortSignal>): void {
  assert.strictEqual(client.sendOptions.length, signals.length);
  for (const [index, signal] of signals.entries()) {
    const options = client.sendOptions[index] as { readonly abortSignal?: AbortSignal } | undefined;
    assert.ok(options?.abortSignal === signal, `request ${String(index)} received another signal`);
  }
}
