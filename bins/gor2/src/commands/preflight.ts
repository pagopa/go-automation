import { ConfluenceClient } from '../confluence/ConfluenceClient.js';
import { DEFAULT_GO_RUNBOOKS_DIR, DEFAULT_GO_RUNBOOKS_REPO } from '../constants.js';
import { GoRunbooksCheckout } from '../goRunbooks/GoRunbooksCheckout.js';
import { errorExcerpt } from '../output/compact.js';
import { watchtowerFromEnv } from '../watchtower/watchtowerAccess.js';

const CONFLUENCE_VARIABLES = ['CONFLUENCE_BASE_URL', 'CONFLUENCE_USER', 'CONFLUENCE_API_TOKEN'] as const;

/**
 * Says what is configured: Confluence and Watchtower variables (names only, never values), the go-runbooks checkout
 * and, with `online`, whether the Confluence and Watchtower credentials work.
 *
 * @param env - The environment
 * @param online - Also call Confluence
 * @returns The result printed on stdout
 */
export async function preflight(env: NodeJS.ProcessEnv, online: boolean): Promise<Record<string, unknown>> {
  const missing = (names: ReadonlyArray<string>): string[] => names.filter((name) => (env[name] ?? '') === '');
  const checkoutDir = env['GO_RUNBOOKS_DIR'] ?? DEFAULT_GO_RUNBOOKS_DIR;
  const goRunbooks = await new GoRunbooksCheckout(checkoutDir)
    .identity()
    .then((identity) => ({
      ok: identity.repoSlug?.toLowerCase() === (env['GO_RUNBOOKS_REPO'] ?? DEFAULT_GO_RUNBOOKS_REPO).toLowerCase(),
      repo: identity.repoSlug,
      ref: identity.ref.branch ?? identity.ref.sha,
    }))
    .catch((error: unknown) => ({ ok: false, error: errorExcerpt(error) }));
  const confluenceMissing = missing(CONFLUENCE_VARIABLES);
  let confluence: Record<string, unknown> = { ok: confluenceMissing.length === 0, missing: confluenceMissing };
  if (online && confluenceMissing.length === 0) {
    confluence = await ConfluenceClient.fromEnv(env)
      .currentUser()
      .then((user) => ({ ok: true, user: user.displayName }))
      .catch((error: unknown) => ({ ok: false, error: errorExcerpt(error) }));
  }
  const watchtower = await watchtowerStatus(env, online);
  return {
    ok: confluence['ok'] === true && goRunbooks.ok,
    node: process.version,
    confluence,
    watchtower,
    goRunbooks,
  };
}

async function watchtowerStatus(env: NodeJS.ProcessEnv, online: boolean): Promise<Record<string, unknown>> {
  try {
    const { client } = watchtowerFromEnv(env);
    if (!online) return { ok: true };
    return { ok: true, products: (await client.listProducts()).length };
  } catch (error: unknown) {
    return { ok: false, error: errorExcerpt(error) };
  }
}
