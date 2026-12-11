import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GOScript } from '@go-automation/go-script';

import { parseGlacierItems } from '../retrieveGlacierS3.js';

/** Script fittizio che raccoglie gli avvisi del logger. */
function fakeScript(warnings: string[]): GOScript {
  return {
    logger: {
      warning: (message: string): void => {
        warnings.push(message);
      },
    },
  } as unknown as GOScript;
}

describe('parseGlacierItems', () => {
  it('legge righe IUN,fileKey senza sentAt', () => {
    assert.deepEqual(parseGlacierItems(['AAAA-BBBB-CCCC-202401-X-1,PN_AAR-1.pdf'], fakeScript([])), [
      { iun: 'AAAA-BBBB-CCCC-202401-X-1', fileKey: 'PN_AAR-1.pdf' },
    ]);
  });

  it('legge righe IUN,fileKey,sentAt togliendo gli spazi', () => {
    assert.deepEqual(parseGlacierItems([' AAAA-1 , PN_AAR-1.pdf , 2023-12-15T10:00:00Z '], fakeScript([])), [
      { iun: 'AAAA-1', fileKey: 'PN_AAR-1.pdf', sentAt: '2023-12-15T10:00:00Z' },
    ]);
  });

  it('salta le righe vuote in silenzio e segnala quelle malformate', () => {
    const warnings: string[] = [];
    const items = parseGlacierItems(
      ['', 'solo-una-colonna', ',PN_AAR-1.pdf', 'AAAA-1,PN_AAR-1.pdf'],
      fakeScript(warnings),
    );
    assert.deepEqual(items, [{ iun: 'AAAA-1', fileKey: 'PN_AAR-1.pdf' }]);
    assert.equal(warnings.length, 2);
  });
});
