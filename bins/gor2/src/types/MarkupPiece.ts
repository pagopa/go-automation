import type { MarkupToken } from './MarkupToken.js';

/** Markup or a character entity inside a fragment: an entity carries its name or number. */
export interface MarkupPiece extends MarkupToken {
  readonly entity?: string;
}
