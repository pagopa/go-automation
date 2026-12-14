import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { resolveSource } from '../resolveSource.js';

const BASE = 'https://example.atlassian.net/wiki';
const REPO = 'pagopa/go-runbooks';

describe('resolveSource', () => {
  it('reads the page id from a Confluence page path or from the pageId parameter', () => {
    assert.deepEqual(resolveSource('https://example.atlassian.net/wiki/spaces/PN/pages/123/Title', BASE, REPO), {
      kind: 'confluence',
      url: 'https://example.atlassian.net/wiki/spaces/PN/pages/123/Title',
      pageId: '123',
    });
    const viaQuery = resolveSource('https://example.atlassian.net/wiki/pages/viewpage.action?pageId=456', BASE, REPO);
    assert.equal(viaQuery.kind === 'confluence' ? viaQuery.pageId : '', '456');
  });

  it('refuses a page of another origin, and a Confluence URL with no configured site', () => {
    assert.throws(
      () => resolveSource('https://evil.example.com/wiki/spaces/PN/pages/123', BASE, REPO),
      /configured Confluence/,
    );
    assert.throws(
      () => resolveSource('https://example.atlassian.net/wiki/spaces/PN/pages/123', undefined, REPO),
      /CONFLUENCE_BASE_URL/,
    );
  });

  it('maps blob and raw GitHub URLs of go-runbooks to a path below data/runbooks and a ref', () => {
    assert.deepEqual(
      resolveSource('https://github.com/pagopa/go-runbooks/blob/feature/x/data/runbooks/send/a/b.yaml', BASE, REPO),
      {
        kind: 'yaml',
        input: 'https://github.com/pagopa/go-runbooks/blob/feature/x/data/runbooks/send/a/b.yaml',
        runbookPath: 'send/a/b.yaml',
        requestedRef: 'feature/x',
      },
    );
    const raw = resolveSource(
      'https://raw.githubusercontent.com/pagopa/go-runbooks/main/data/runbooks/send/c.yaml',
      BASE,
      REPO,
    );
    assert.equal(raw.kind === 'yaml' ? raw.requestedRef : '', 'main');
  });

  it('refuses another repository, a non-blob github.com URL and a path leaving data/runbooks', () => {
    assert.throws(
      () => resolveSource('https://github.com/other/repo/blob/main/data/runbooks/a.yaml', BASE, REPO),
      /pagopa\/go-runbooks/,
    );
    assert.throws(
      () => resolveSource('https://github.com/pagopa/go-runbooks/tree/main/data/runbooks/a.yaml', BASE, REPO),
      /blob/,
    );
    assert.throws(() => resolveSource('../go-runbooks/data/runbooks/../../secret.yaml', BASE, REPO), /leave/);
  });

  it('accepts a local YAML path, relative to data/runbooks when it contains it', () => {
    const local = resolveSource('../go-runbooks/data/runbooks/send/a.yaml', BASE, REPO);
    assert.deepEqual(local, {
      kind: 'yaml',
      input: '../go-runbooks/data/runbooks/send/a.yaml',
      runbookPath: 'send/a.yaml',
    });
    assert.throws(() => resolveSource('notes.txt', BASE, REPO), /\.yaml/);
  });
});
