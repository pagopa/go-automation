import { applyEditPlan, parseEditPlan } from '../confluence/applyEditPlan.js';
import { confirmationHash, documentDiff } from '../confluence/documentDiff.js';
import { sha256 } from '../confluence/storage.js';
import { publicationChecks } from '../confluence/structure.js';
import { RunStore } from '../run/RunStore.js';
import type { CodeModel } from '../types/CodeModel.js';
import type { ConfluencePort } from '../types/ConfluencePort.js';
import type { PageClaimScan } from '../types/PageClaimScan.js';
import type { PageClaimsPort } from '../types/PageClaimsPort.js';
import type { PreparedPatch } from '../types/PreparedPatch.js';
import type { PublishIntent } from '../types/PublishIntent.js';
import type { PublishReceipt } from '../types/PublishReceipt.js';

const PREVIEW = 120;
const SHOWN_CHANGES = 8;

/**
 * `patch`: applies `plan.json` of the run to the page as read by `open`, adds or merges the changelog line signed by
 * the authenticated user, checks structure and content, and saves the body to publish. Nothing is sent.
 *
 * @param dir - The run folder
 * @param options - Plan file inside the run, and the AWS profiles the page must not receive
 * @param confluence - Confluence, for the authenticated user
 * @param now - The clock, for the changelog date
 * @returns The result printed on stdout
 */
export async function patchCommand(
  dir: string,
  options: { readonly plan: string; readonly profiles: ReadonlyArray<string> },
  confluence: Pick<ConfluencePort, 'currentUser'>,
  now: Date,
): Promise<Record<string, unknown>> {
  const page = await editablePage(dir);
  const plan = parseEditPlan(await RunStore.readJson<unknown>(dir, options.plan));
  const user = await confluence.currentUser();
  const code = await RunStore.readJson<CodeModel>(dir, 'code.json');
  const applied = applyEditPlan(page.storage, plan, { accountId: user.accountId, date: romeDate(now) }, [
    ...options.profiles,
    ...code.knownErrors.map((error) => error.code),
  ]);
  const patch: PreparedPatch = {
    pageId: page.id,
    baseVersion: page.version,
    baseSha256: sha256(page.storage),
    bodySha256: sha256(applied.body),
    author: { accountId: user.accountId, displayName: user.displayName },
    revision: plan.revision,
    changelog: applied.changelog,
    changes: applied.changes,
  };
  await RunStore.writeText(dir, 'proposed.storage.html', applied.body);
  await RunStore.writeText(dir, 'baseline.storage.html', applied.baseline);
  await RunStore.writeJson(dir, 'patch.json', patch);
  return {
    ok: true,
    operations: applied.changes.length,
    changelog: applied.changelog,
    changes: applied.changes.slice(0, SHOWN_CHANGES).map((change) => ({
      op: change.op,
      target: change.target,
      before: change.before.slice(0, PREVIEW),
      after: change.after.slice(0, PREVIEW),
    })),
    next: 'diff, then show the whole diff to the committente before asking to publish',
  };
}

/**
 * `diff`: writes and returns the whole review document of the prepared revision and the hash to confirm. Repeats the
 * ownership scan: a page claimed by a go-runbooks YAML, or a scan that did not complete, stops here.
 *
 * @param dir - The run folder
 * @param claims - The go-runbooks checkout
 * @returns The summary and the full text, printed without the stdout limit
 */
export async function diffCommand(
  dir: string,
  claims: PageClaimsPort,
): Promise<{ readonly summary: Record<string, unknown>; readonly text: string }> {
  const page = await editablePage(dir);
  const { patch, proposed } = await preparedPatch(dir, page.storage);
  assertUnclaimed(await claims.scanPageClaims(page.id));
  const diff = documentDiff(page.storage, proposed);
  const hash = confirmationHash({ ...patch, accountId: patch.author.accountId });
  const text = [
    `page ${page.id} "${page.title}" version ${String(page.version)} -> ${String(page.version + 1)}`,
    `changelog (${patch.changelog}): ${patch.revision}`,
    diff.text,
  ].join('\n');
  await RunStore.writeText(dir, 'diff.txt', `${text}\n`);
  return {
    summary: { ok: true, removed: diff.removed, added: diff.added, confirm: hash, next: `publish --confirm ${hash}` },
    text,
  };
}

/**
 * `publish --confirm <hash>`: the one write to Confluence. Recomputes the hash, checks the authenticated account, the
 * live page against the base and the ownership, saves the intention, sends one `PUT` and verifies the stored page. A
 * repeated `publish` after a lost answer recognizes the publication from the intention and writes nothing.
 *
 * @param dir - The run folder
 * @param confirm - The hash `diff` printed
 * @param confluence - Confluence
 * @param claims - The go-runbooks checkout
 * @param now - The clock
 * @returns The result printed on stdout
 */
export async function publishCommand(
  dir: string,
  confirm: string | undefined,
  confluence: ConfluencePort,
  claims: PageClaimsPort,
  now: Date,
): Promise<Record<string, unknown>> {
  const page = await editablePage(dir, true);
  const { patch, proposed } = await preparedPatch(dir, page.storage);
  const baseline = await RunStore.readText(dir, 'baseline.storage.html');
  if (await RunStore.has(dir, 'published.json')) {
    const receipt = await RunStore.readJson<PublishReceipt>(dir, 'published.json');
    if (receipt.verified && receipt.bodySha256 === patch.bodySha256) {
      return { ok: true, status: 'already-published', version: receipt.version };
    }
    throw new Error('This run already published a revision: open the page again for a new one');
  }
  const user = await confluence.currentUser();
  if (user.accountId !== patch.author.accountId)
    throw new Error('The authenticated account is not the changelog author');
  if (confirm !== confirmationHash({ ...patch, accountId: user.accountId })) {
    throw new Error('The hash does not match the prepared revision: run diff and confirm its hash');
  }
  assertUnclaimed(await claims.scanPageClaims(page.id));
  const current = await confluence.page(page.id);
  const currentBody = current.body?.storage?.value ?? '';
  const intent = (await RunStore.has(dir, 'publish-intent.json'))
    ? await RunStore.readJson<PublishIntent>(dir, 'publish-intent.json')
    : undefined;
  const recovered =
    intent?.bodySha256 === patch.bodySha256 &&
    current.version.number === intent.expectedVersion &&
    publicationChecks(baseline, proposed, currentBody, current.body?.view?.value ?? '', user.accountId).length === 0;
  if (!recovered) {
    if (current.version.number !== patch.baseVersion || sha256(currentBody) !== patch.baseSha256) {
      throw new Error('The page changed after open: open it again and prepare the revision again');
    }
    const next: PublishIntent = {
      pageId: page.id,
      baseSha256: patch.baseSha256,
      bodySha256: patch.bodySha256,
      expectedVersion: patch.baseVersion + 1,
    };
    await RunStore.writeJson(dir, 'publish-intent.json', next);
    await confluence.update(current, proposed, patch.revision);
  }
  const published = recovered ? current : await confluence.page(page.id);
  const stored = published.body?.storage?.value ?? '';
  await RunStore.writeText(dir, 'published.storage.html', stored);
  const errors = [
    ...publicationChecks(baseline, proposed, stored, published.body?.view?.value ?? '', user.accountId),
    ...(published.version.number === patch.baseVersion + 1 ? [] : ['Unexpected published version']),
  ];
  const receipt: PublishReceipt = {
    pageId: page.id,
    version: published.version.number,
    bodySha256: patch.bodySha256,
    publishedAt: now.toISOString(),
    verified: errors.length === 0,
    errors,
  };
  await RunStore.writeJson(dir, 'published.json', receipt);
  if (errors.length > 0) {
    throw new Error(`Published, but the check failed: ${errors.join('; ')}. Do not publish again; see published.json`);
  }
  return { ok: true, status: recovered ? 'recovered' : 'published', version: published.version.number };
}

/**
 * The date of the changelog line, as the pages write it: dd/mm/yyyy in Rome.
 *
 * @param now - The clock
 * @returns The date
 */
export function romeDate(now: Date): string {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);
}

async function editablePage(
  dir: string,
  publishing = false,
): Promise<{ readonly id: string; readonly title: string; readonly version: number; readonly storage: string }> {
  const manifest = await RunStore.manifest(dir);
  if (manifest.source.kind !== 'confluence') throw new Error('This run reads a YAML runbook: change the YAML instead');
  if (!publishing && (await RunStore.has(dir, 'published.json'))) {
    throw new Error('This run already published a revision: open the page again for a new one');
  }
  assertUnclaimed(await RunStore.readJson<PageClaimScan>(dir, 'claims.json'));
  const page = await RunStore.readJson<{ readonly id: string; readonly title: string; readonly version: number }>(
    dir,
    'page.json',
  );
  return { ...page, storage: await RunStore.readText(dir, 'page.storage.html') };
}

async function preparedPatch(
  dir: string,
  base: string,
): Promise<{ readonly patch: PreparedPatch; readonly proposed: string }> {
  const patch = await RunStore.readJson<PreparedPatch>(dir, 'patch.json');
  const proposed = await RunStore.readText(dir, 'proposed.storage.html');
  if (sha256(proposed) !== patch.bodySha256 || sha256(base) !== patch.baseSha256) {
    throw new Error('The prepared revision changed after patch: run patch again');
  }
  return { patch, proposed };
}

function assertUnclaimed(scan: PageClaimScan): void {
  if (scan.claims.length === 1) throw new Error('The page is managed by a go-runbooks YAML: change the YAML');
  if (scan.claims.length > 1) throw new Error('More than one go-runbooks YAML claims the page: stop');
  if (!scan.complete)
    throw new Error('The go-runbooks checkout was not fully scanned: ownership unknown, cannot publish');
}
