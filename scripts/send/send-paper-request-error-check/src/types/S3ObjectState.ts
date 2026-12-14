/**
 * Stato di un oggetto su S3 SafeStorage (versioni e delete marker)
 */
export interface S3ObjectState {
  readonly found: boolean;
  readonly hasDeleteMarker: boolean;
  readonly error?: unknown;
}
