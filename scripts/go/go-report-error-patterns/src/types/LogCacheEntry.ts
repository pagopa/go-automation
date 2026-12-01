import type { LogCacheKey } from './LogCacheKey.js';

/** Cached read of one occurrence; written after its rows, so its presence marks a complete entry. */
export interface LogCacheEntry extends LogCacheKey {
  readonly version: number;
  readonly profile: string;
  readonly region: string;
  readonly recordsMatched: number;
  readonly rowsReceived: number;
  readonly truncated: boolean;
  readonly rowCount: number;
  readonly bytesScanned: number;
  readonly createdAt: string;
}
