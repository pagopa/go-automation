/** Where a new runbook enters the manifest of its product. */
export interface ManifestRegistration {
  readonly key: string;
  readonly constName: string;
  readonly product: string;
  readonly family: string;
}
