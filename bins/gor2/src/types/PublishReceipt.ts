/** `published.json`: the outcome of the one publication of a run. */
export interface PublishReceipt {
  readonly pageId: string;
  readonly version: number;
  readonly bodySha256: string;
  readonly publishedAt: string;
  readonly verified: boolean;
  readonly errors: ReadonlyArray<string>;
}
