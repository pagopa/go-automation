import type { GoRunbooksCheckout } from '../goRunbooks/GoRunbooksCheckout.js';

/** What the YAML commands need from the go-runbooks checkout. */
export type YamlCheckout = Pick<
  GoRunbooksCheckout,
  'readRunbook' | 'writeRunbook' | 'userAlias' | 'render' | 'validate' | 'installedGoRunbookVersion'
>;
