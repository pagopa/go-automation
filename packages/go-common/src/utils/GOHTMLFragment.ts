/**
 * HTML text that is already safe to insert into a document: composed by `html` or marked as trusted by `rawHtml`.
 *
 * The `html` template literal inserts a fragment as it is and escapes every other value, so wrapping text in a
 * fragment is the explicit act of trusting it. Create fragments with `html` or `rawHtml`, never with the
 * constructor directly.
 */
export class GOHTMLFragment {
  /**
   * @param html - HTML text to insert without escaping
   */
  constructor(readonly html: string) {}

  /**
   * Returns the HTML text, so a fragment can be written or compared as a string.
   */
  public toString(): string {
    return this.html;
  }
}
