import { getErrorMessage } from '@pagopa/go-common/errors';
import { GOJSONFileExporter, GOJSONListExporter } from '@pagopa/go-common/exporters';
import { GOJSONFileImporter, GOJSONListImporter } from '@pagopa/go-common/importers';
import { createHash } from 'node:crypto';
import type { AlarmLogRow } from '../types/AlarmLogRow.js';
import type { LogCacheEntry } from '../types/LogCacheEntry.js';
import type { LogCacheKey } from '../types/LogCacheKey.js';
import type { OccurrenceLogRead } from '../types/OccurrenceLogRead.js';

const CACHE_VERSION = 1;
const UNSAFE_FILE_NAME_CHARS = /[^A-Za-z0-9._-]/g;

/**
 * Keeps the rows read for each occurrence window in the script cache, so later runs skip the query and Drain
 * reads them back as a stream instead of holding them in memory.
 */
export class OccurrenceLogCache {
  private readonly refreshed = new Set<string>();

  /**
   * @param resolveCacheFile - Maps a file name to its path in the cache directory
   * @param profile - AWS profile used for the reads
   * @param region - Region of the clients used for the reads
   * @param refresh - Whether to ignore the entries already present
   */
  constructor(
    private readonly resolveCacheFile: (fileName: string) => string,
    private readonly profile: string,
    private readonly region: string,
    private readonly refresh: boolean,
  ) {}

  /**
   * Finds the complete entry of a read.
   * @param key - Read to look up
   * @returns The entry, or undefined if missing, incomplete, from another format version, or refreshing and not
   *   yet saved by this instance
   */
  public async find(key: LogCacheKey): Promise<LogCacheEntry | undefined> {
    if (this.refresh && !this.refreshed.has(this.baseName(key))) return undefined;
    const importer = new GOJSONFileImporter<LogCacheEntry>({ inputPath: this.entryPath(key), optional: true });
    const entry = await importer.import();
    return entry?.version === CACHE_VERSION ? entry : undefined;
  }

  /**
   * Invalidates the previous entry, writes the rows, then the entry that marks them complete.
   * @param key - Read that produced the rows
   * @param read - Rows in training order and query statistics
   * @returns The written entry
   */
  public async save(key: LogCacheKey, read: OccurrenceLogRead): Promise<LogCacheEntry> {
    // The rows file is rewritten in place: until the new entry replaces this marker, which has no
    // version and so never passes find, an interrupted refresh cannot leave old metadata over partial rows.
    await this.entryExporter(key).export({ pending: true });
    await new GOJSONListExporter<AlarmLogRow>({ outputPath: this.rowsPath(key), jsonl: true }).export(read.rows);
    const entry: LogCacheEntry = {
      version: CACHE_VERSION,
      profile: this.profile,
      region: this.region,
      alarmName: key.alarmName,
      logGroup: key.logGroup,
      query: key.query,
      start: key.start,
      end: key.end,
      recordsMatched: read.statistics.recordsMatched,
      rowsReceived: read.rowsReceived,
      truncated: read.truncated,
      rowCount: read.rows.length,
      bytesScanned: read.statistics.bytesScanned,
      createdAt: new Date().toISOString(),
    };
    await this.entryExporter(key).export(entry);
    this.refreshed.add(this.baseName(key));
    return entry;
  }

  /**
   * Streams the rows of a read from the beginning of its file.
   * @param key - Read whose rows were saved
   * @returns Rows in the order they were written
   * @throws If the file is missing or a line is not valid JSON
   */
  public async *rows(key: LogCacheKey): AsyncGenerator<AlarmLogRow> {
    const path = this.rowsPath(key);
    try {
      yield* new GOJSONListImporter<AlarmLogRow>({ jsonl: true }).importStream(path);
    } catch (error: unknown) {
      throw new Error(`File di cache non leggibile "${path}": cancellarlo e rieseguire. ${getErrorMessage(error)}`, {
        cause: error,
      });
    }
  }

  private entryExporter(key: LogCacheKey): GOJSONFileExporter {
    return new GOJSONFileExporter({ outputPath: this.entryPath(key), pretty: true, indent: 2 });
  }

  private rowsPath(key: LogCacheKey): string {
    return this.resolveCacheFile(`${this.baseName(key)}.jsonl`);
  }

  private entryPath(key: LogCacheKey): string {
    return this.resolveCacheFile(`${this.baseName(key)}.json`);
  }

  private baseName(key: LogCacheKey): string {
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          CACHE_VERSION,
          this.profile,
          this.region,
          key.alarmName,
          key.logGroup,
          key.query,
          key.start,
          key.end,
        ]),
      )
      .digest('hex');
    return `drain-${key.alarmName.replace(UNSAFE_FILE_NAME_CHARS, '_')}-${hash}`;
  }
}
