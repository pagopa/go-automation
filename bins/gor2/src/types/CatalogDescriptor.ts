/** The fields of a catalog descriptor that gor2 reads. */
export interface CatalogDescriptor {
  readonly key: string;
  readonly product: string;
  readonly kind: string;
  readonly alarmNames: ReadonlyArray<string>;
  readonly knownErrors: ReadonlyArray<{ readonly code: string; readonly title: string; readonly resolution?: string }>;
}
