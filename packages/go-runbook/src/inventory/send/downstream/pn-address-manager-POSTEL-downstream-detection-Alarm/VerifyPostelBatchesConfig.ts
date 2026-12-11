import type { AccountLogGroup } from '../../../../toolkits/send/index.js';

export interface VerifyPostelBatchesConfig {
  readonly id: string;
  readonly label: string;
  readonly fromStep: string;
  readonly logGroup: AccountLogGroup;
  readonly recoveryAfterMinutes?: number;
}
