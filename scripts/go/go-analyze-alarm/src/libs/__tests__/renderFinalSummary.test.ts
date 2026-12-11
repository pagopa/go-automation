import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GOLogger } from '@pagopa/go-common/logging';
import type { Runbook, RunbookExecutionResult } from '@pagopa/go-runbook';

import { AWS_ACCOUNT_ENVIRONMENT_PARAM } from '@pagopa/go-runbook/toolkits/common';
import { SEND_ACCOUNTS } from '@pagopa/go-runbook/toolkits/send';

import { renderFinalSummary } from '../renderFinalSummary.js';

/** A logger that records every call as `method: text`. */
function recordingLogger(): { readonly logger: GOLogger; readonly lines: string[] } {
  const lines: string[] = [];
  // Safe: renderers only call logging methods, each recorded with its first argument.
  const logger = new Proxy(
    {},
    {
      get:
        (_target, method) =>
        (...args: unknown[]): void => {
          const [text] = args;
          lines.push(`${String(method)}: ${typeof text === 'string' ? text : JSON.stringify(text)}`);
        },
    },
  ) as GOLogger;
  return { logger, lines };
}

// Safe: the renderers read only status, detections, vars and the failure reason.
const RESULT = {
  status: 'completed',
  detections: [],
  finalContext: { vars: new Map<string, string>(), params: new Map([[AWS_ACCOUNT_ENVIRONMENT_PARAM, 'uat']]) },
  trace: { execution: {} },
} as unknown as RunbookExecutionResult;

function runbookWith(runbookContext: unknown): Runbook {
  // Safe: only runbookContext is read.
  return { runbookContext } as unknown as Runbook;
}

const API_GW = {
  kind: 'apigw',
  apiGwLogGroup: 'API-Gateway-Execution-Logs',
  queryProfileId: 'p',
  services: [{ name: 'interop-be-api', varPrefix: 'api', logGroup: '/aws/eks/interop-be-api' }],
};

describe('renderFinalSummary', () => {
  it('never renders the SEND service-chain summary for an INTEROP API Gateway runbook', () => {
    const interop = recordingLogger();
    renderFinalSummary(interop.logger, runbookWith({ ...API_GW, product: 'INTEROP' }), RESULT);
    const send = recordingLogger();
    renderFinalSummary(send.logger, runbookWith({ ...API_GW, product: 'SEND' }), RESULT);

    assert.deepStrictEqual(interop.lines, [
      'section: INTEROP API Gateway Runbook Summary',
      'fields: {"API Gateway log group":"API-Gateway-Execution-Logs","Service":"interop-be-api"}',
    ]);
    assert.ok(!send.lines.includes('section: INTEROP API Gateway Runbook Summary'));
  });

  it('presents an INTEROP K8S runbook as such, not as a SEND service runbook', () => {
    const service = {
      kind: 'service',
      queryProfileId: 'p',
      service: { name: 'interop-be-x', logGroup: '/l', varPrefix: 'x' },
    };
    const k8s = recordingLogger();
    renderFinalSummary(k8s.logger, runbookWith({ ...service, product: 'INTEROP' }), RESULT);
    const send = recordingLogger();
    renderFinalSummary(send.logger, runbookWith({ ...service, product: 'SEND' }), RESULT);

    assert.deepStrictEqual(k8s.lines, ['section: INTEROP K8S Runbook Summary', 'fields: {"Service":"interop-be-x"}']);
    assert.deepStrictEqual(send.lines, ['section: Service Runbook Summary', 'fields: {"Service":"interop-be-x"}']);
  });

  it('names the SEND API Gateway log group of the environment of the execution, also in UAT', () => {
    const send = recordingLogger();
    const apiGwLogGroup = { account: SEND_ACCOUNTS.core, name: { prod: 'access-prod', uat: 'access-uat' } };
    renderFinalSummary(send.logger, runbookWith({ ...API_GW, apiGwLogGroup, product: 'SEND' }), RESULT);

    assert.deepStrictEqual(send.lines, [
      'section: SEND API Gateway Runbook Summary',
      'fields: {"API Gateway log group":"access-uat","Service":"interop-be-api"}',
    ]);
  });
});
