import type { ExecutionMode } from './ExecutionMode.js';

/**
 * Interfaccia di configurazione principale dello script Send Paper Request Error Check
 */
export interface SendPaperRequestErrorCheckConfig {
  /** Ambiente AWS di destinazione (dev, uat, test, prod, hotfix) */
  readonly envName?: string;

  /** Modalità di esecuzione (all o singolo modulo) */
  readonly mode: ExecutionMode;

  /** File di input contenente i requestId o IUN */
  readonly inputFile?: string;

  /** Nome del bucket S3 di destinazione */
  readonly bucket?: string;

  /** Forza l'esecuzione senza richiedere conferme interattive */
  readonly force?: boolean;

  /** Directory di output per risultati e report */
  readonly outputDir?: string;

  readonly glacierExpirationDays?: number;

  readonly glacierTier?: 'Bulk' | 'Standard' | 'Expedited';

  /** Configurazione specifica per la validazione PDF */
  readonly pdfValidationConcurrency?: number;

  /** Nome del profilo AWS SSO per autenticazione account Core*/
  readonly awsProfileCore?: string;

  /** Nome del profilo AWS SSO per autenticazione account Core*/
  readonly awsProfileConfinfo?: string;
}
