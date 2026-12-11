import { setTimeout as sleep } from 'node:timers/promises';

import type { ConfluencePage } from '../types/ConfluencePage.js';
import type { ConfluenceUser } from '../types/ConfluenceUser.js';

const RETRY_STATUSES = new Set([429, 502, 503, 504]);
const GET_ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;

/**
 * Authenticated access to the configured Confluence site. Every request is built from the configured HTTPS base and
 * refuses redirects, so the credentials never reach another origin. Errors report status and path only, never bodies,
 * headers or credentials.
 */
export class ConfluenceClient {
  private readonly base: URL;
  private readonly authorization: string;

  constructor(
    baseUrl: string,
    user: string,
    token: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    const base = new URL(`${baseUrl.replace(/\/+$/, '').replace(/\/wiki$/, '')}/wiki/`);
    if (base.protocol !== 'https:') throw new Error('CONFLUENCE_BASE_URL must use HTTPS');
    this.base = base;
    this.authorization = `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`;
  }

  /**
   * Builds a client from `CONFLUENCE_BASE_URL`, `CONFLUENCE_USER` and `CONFLUENCE_API_TOKEN`.
   *
   * @param env - The environment
   * @returns The client
   * @throws Error when a variable is missing
   */
  static fromEnv(env: NodeJS.ProcessEnv): ConfluenceClient {
    const base = env['CONFLUENCE_BASE_URL'];
    const user = env['CONFLUENCE_USER'];
    const token = env['CONFLUENCE_API_TOKEN'];
    if (base === undefined || user === undefined || token === undefined || base === '' || user === '' || token === '') {
      throw new Error('Set CONFLUENCE_BASE_URL, CONFLUENCE_USER and CONFLUENCE_API_TOKEN');
    }
    return new ConfluenceClient(base, user, token);
  }

  /**
   * Reads a page with its storage and view bodies and its version.
   *
   * @param pageId - The page id
   * @returns The page
   */
  async page(pageId: string): Promise<ConfluencePage> {
    return (await this.get(
      `rest/api/content/${encodeURIComponent(pageId)}?expand=body.storage,body.view,version`,
    )) as ConfluencePage;
  }

  /**
   * Reads the authenticated user.
   *
   * @returns Account id and display name
   */
  async currentUser(): Promise<ConfluenceUser> {
    return (await this.get('rest/api/user/current')) as ConfluenceUser;
  }

  /**
   * Publishes a new version of a page with one `PUT`, never retried: a lost answer is recognized by reading the page.
   *
   * @param page - The page as read before the edit
   * @param body - The storage body to publish
   * @param message - The version message
   */
  async update(page: ConfluencePage, body: string, message: string): Promise<void> {
    const url = new URL(`rest/api/content/${encodeURIComponent(page.id)}`, this.base);
    if (url.origin !== this.base.origin) throw new Error('Confluence request outside the configured origin');
    const response = await this.fetchFn(url, {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: this.authorization },
      body: JSON.stringify({
        id: page.id,
        type: 'page',
        title: page.title,
        version: { number: page.version.number + 1, message },
        body: { storage: { representation: 'storage', value: body } },
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Confluence HTTP ${String(response.status)}: PUT ${url.pathname}`);
  }

  private async get(relative: string): Promise<unknown> {
    const url = new URL(relative, this.base);
    if (url.origin !== this.base.origin) throw new Error('Confluence request outside the configured origin');
    for (let attempt = 1; ; attempt += 1) {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: this.authorization },
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (RETRY_STATUSES.has(response.status) && attempt < GET_ATTEMPTS) {
        await sleep(retryDelay(response.headers.get('retry-after')));
        continue;
      }
      if (!response.ok) throw new Error(`Confluence HTTP ${String(response.status)}: GET ${url.pathname}`);
      const body: unknown = await response.json();
      return body;
    }
  }
}

function retryDelay(retryAfter: string | null): number {
  const seconds = Number(retryAfter ?? '1');
  return Number.isFinite(seconds) ? Math.min(5000, Math.max(250, seconds * 1000)) : 1000;
}
