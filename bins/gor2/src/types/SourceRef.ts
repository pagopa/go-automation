import type { ConfluenceSourceRef } from './ConfluenceSourceRef.js';
import type { YamlSourceRef } from './YamlSourceRef.js';

/** What `open` was given, once recognized. */
export type SourceRef = ConfluenceSourceRef | YamlSourceRef;
