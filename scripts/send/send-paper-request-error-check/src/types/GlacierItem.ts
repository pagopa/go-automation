/**
 * Struttura di un elemento da ripristinare da Glacier.
 */
export interface GlacierItem {
  readonly iun: string;
  readonly fileKey: string;
  readonly sentAt?: string;
}
