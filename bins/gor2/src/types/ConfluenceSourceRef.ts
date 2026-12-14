/** A runbook page on the configured Confluence site. */
export interface ConfluenceSourceRef {
  readonly kind: 'confluence';
  readonly url: string;
  readonly pageId: string;
}
