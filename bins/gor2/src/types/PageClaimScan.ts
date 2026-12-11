/** Which YAML runbooks of the checkout declare a Confluence page id. */
export interface PageClaimScan {
  readonly complete: boolean;
  readonly claims: ReadonlyArray<string>;
  readonly unreadable: ReadonlyArray<string>;
}
