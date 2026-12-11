/** A piece of markup in a document: a tag, a comment or a CDATA section, with where it starts. */
export interface MarkupToken {
  readonly index: number;
  readonly text: string;
}
