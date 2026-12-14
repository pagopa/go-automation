import type { GOHTMLFragment } from './GOHTMLFragment.js';

/** Value the `html` template literal accepts: text and numbers are escaped, fragments inserted, `false` and `undefined` skipped. */
export type GOHTMLValue = string | number | false | undefined | GOHTMLFragment | ReadonlyArray<GOHTMLValue>;
