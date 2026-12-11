/** `publish-intent.json`: written just before the `PUT`, so a lost answer can be recognized. */
export interface PublishIntent {
  readonly pageId: string;
  readonly baseSha256: string;
  readonly bodySha256: string;
  readonly expectedVersion: number;
}
