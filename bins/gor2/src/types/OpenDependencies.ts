import type { ConfluenceClient } from '../confluence/ConfluenceClient.js';

/** What `open` needs from outside: the environment, the clock, and the Confluence client to use. */
export interface OpenDependencies {
  readonly env: NodeJS.ProcessEnv;
  readonly now: Date;
  readonly runsRoot?: string;
  readonly confluence?: ConfluenceClient;
}
