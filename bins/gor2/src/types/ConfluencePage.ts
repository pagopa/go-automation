/** The fields of a Confluence page that gor2 reads. */
export interface ConfluencePage {
  readonly id: string;
  readonly title: string;
  readonly version: { readonly number: number };
  readonly body?: {
    readonly storage?: { readonly value: string };
    readonly view?: { readonly value: string };
  };
}
