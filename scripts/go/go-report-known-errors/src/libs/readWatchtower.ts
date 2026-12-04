import { GOConcurrencyPool } from '@pagopa/go-common/concurrency';
import { GOHttpClientError, type GOHttpClient } from '@pagopa/go-common/http';

import type {
  CodePredicate,
  WatchtowerKnownError,
  WatchtowerKnownErrorRow,
  WatchtowerListPage,
  WatchtowerNamedRow,
  WatchtowerProductRow,
  WatchtowerReferenceRow,
  WatchtowerResolution,
  WatchtowerSnapshot,
} from '../types/index.js';

/** The largest page of a list of Watchtower. */
const PAGE_SIZE = 100;

/** The path of the known errors, under which their alarms, runbooks and resolutions are. */
const KNOWN_ERRORS_PATH = '/api/known-errors';

/** How many known errors have their alarms, runbooks and resolutions read at the same time. */
const CONCURRENCY = 4;

/**
 * Reads a path of Watchtower. An error keeps only the path and the HTTP status: neither the body of the answer nor a
 * message that could quote it reaches the logs.
 */
async function get<T>(client: Pick<GOHttpClient, 'get'>, path: string): Promise<T> {
  try {
    return await client.get<T>(path);
  } catch (error) {
    const status =
      error instanceof GOHttpClientError && error.statusCode !== undefined
        ? `HTTP ${error.statusCode}`
        : 'request failed';
    // eslint-disable-next-line preserve-caught-error -- the caught error holds the body of the answer, kept out of logs.
    throw new Error(`Watchtower GET ${path.split('?')[0] ?? path}: ${status}`);
  }
}

async function readAll<Row>(client: Pick<GOHttpClient, 'get'>, path: string): Promise<ReadonlyArray<Row>> {
  const rows: Row[] = [];
  for (;;) {
    // The next page starts after the rows read so far, also when the server answers pages smaller than asked.
    const page = await get<WatchtowerListPage<Row>>(client, `${path}?limit=${PAGE_SIZE}&offset=${rows.length}`);
    rows.push(...page.items);
    if (page.items.length === 0 || rows.length >= page.total) return rows;
  }
}

function namesByProduct(
  rows: ReadonlyArray<WatchtowerNamedRow>,
  products: ReadonlyMap<string, string>,
): ReadonlyMap<string, ReadonlySet<string>> {
  const names = new Map<string, Set<string>>();
  for (const { productId, name, archivedAt } of rows) {
    const product = products.get(productId);
    // An archived alarm cannot be linked any more, so it is not a link the known error misses.
    if (product === undefined || (archivedAt ?? null) !== null) continue;
    const set = names.get(product) ?? new Set<string>();
    set.add(name);
    names.set(product, set);
  }
  return names;
}

/**
 * Reads, only reading, the known errors of Watchtower with the names of their alarms and runbooks and their
 * resolutions, and the names of the alarms and of the runbooks of every product. Each product is named by its slug in
 * upper case, as go-runbook names it. The resolutions of a known error are read only when the report compares its
 * code, its alarms and runbooks only when the report checks its links, an archived one never; each only when the known
 * error has some, four known errors at a time: the `V1-` known errors need none.
 *
 * @param client - The HTTP client of Watchtower, with its address and the API key
 * @param compares - Whether the report compares a code: it is in go-runbook or in a YAML runbook
 * @param checksLinks - Whether the report checks the links of a code: it is in go-runbook
 * @returns What the report compares
 */
export async function readWatchtower(
  client: Pick<GOHttpClient, 'get'>,
  compares: CodePredicate,
  checksLinks: CodePredicate,
): Promise<WatchtowerSnapshot> {
  const [productRows, alarmRows, runbookRows, knownErrorRows] = await Promise.all([
    readAll<WatchtowerProductRow>(client, '/api/products'),
    readAll<WatchtowerNamedRow>(client, '/api/alarms'),
    readAll<WatchtowerNamedRow>(client, '/api/runbooks'),
    readAll<WatchtowerKnownErrorRow>(client, KNOWN_ERRORS_PATH),
  ]);
  const products = new Map(productRows.map(({ id, slug }) => [id, slug.toUpperCase()]));
  const pool = new GOConcurrencyPool(CONCURRENCY);
  const knownErrors = await Promise.all(
    knownErrorRows.map(async (row) =>
      pool.run(async (): Promise<WatchtowerKnownError> => {
        const wanted = compares(row.code);
        const linked = row.archivedAt === null && checksLinks(row.code);
        const path = `${KNOWN_ERRORS_PATH}/${row.id}`;
        const names = async (count: number, members: string): Promise<ReadonlyArray<string>> =>
          linked && count > 0
            ? (await readAll<WatchtowerReferenceRow>(client, `${path}/${members}`)).map(({ name }) => name)
            : [];
        const [alarmNames, runbookNames, resolutions] = await Promise.all([
          names(row.alarmCount, 'alarms'),
          names(row.runbookCount, 'runbooks'),
          wanted && row.resolutionCount > 0
            ? get<ReadonlyArray<WatchtowerResolution>>(client, `${path}/resolutions`)
            : [],
        ]);
        return {
          product: products.get(row.productId) ?? row.productId,
          code: row.code,
          name: row.name,
          cause: row.cause,
          archived: row.archivedAt !== null,
          alarmNames,
          runbookNames,
          resolutions,
        };
      }),
    ),
  );
  return {
    knownErrors,
    alarmNames: namesByProduct(alarmRows, products),
    runbookNames: namesByProduct(runbookRows, products),
  };
}
