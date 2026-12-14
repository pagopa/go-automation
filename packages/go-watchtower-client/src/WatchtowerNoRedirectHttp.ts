import { GOHttpClientError } from '@pagopa/go-common/http';

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * The GET and POST the Watchtower client needs, sent with `fetch` and `redirect: 'error'`: a redirect is a failure,
 * so neither the credentials of the login nor a bearer token ever reach another URL. Errors are
 * {@link GOHttpClientError}s with status and body, as the default transport reports them, so the client renews a token
 * on 401 and adds the Watchtower reason the same way.
 */
export class WatchtowerNoRedirectHttp {
  constructor(
    private readonly baseUrl: string,
    private readonly defaultHeaders: Readonly<Record<string, string>>,
    private readonly timeoutMs: number = DEFAULT_TIMEOUT_MS,
  ) {}

  /**
   * Sends a GET below the base URL.
   *
   * @param path - Path starting with `/`
   * @param headers - Headers added to the default ones
   * @returns The JSON body
   */
  async get<T>(path: string, headers: Readonly<Record<string, string>> = {}): Promise<T> {
    return await this.send<T>('GET', path, undefined, headers);
  }

  /**
   * Sends a POST with a JSON body below the base URL.
   *
   * @param path - Path starting with `/`
   * @param body - Value serialized as JSON
   * @param headers - Headers added to the default ones
   * @returns The JSON body
   */
  async post<T>(path: string, body?: unknown, headers: Readonly<Record<string, string>> = {}): Promise<T> {
    return await this.send<T>('POST', path, body, headers);
  }

  private async send<T>(
    method: string,
    path: string,
    body: unknown,
    headers: Readonly<Record<string, string>>,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: { ...this.defaultHeaders, ...headers },
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (error: unknown) {
      throw new GOHttpClientError(
        `${method} ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const text = await response.text();
    const parsed = parseBody(text, response.headers.get('content-type'));
    if (!response.ok) {
      throw new GOHttpClientError(`HTTP ${String(response.status)}: ${method} ${path}`, response.status, parsed, 1);
    }
    return parsed as T;
  }
}

function parseBody(text: string, contentType: string | null): unknown {
  if (text === '' || contentType?.includes('json') !== true) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
