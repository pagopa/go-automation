/** A Watchtower alarm a runbook answers to, with its product. */
export interface WatchtowerTarget {
  readonly productId: string;
  readonly productName: string;
  readonly alarmId: string;
  readonly alarmName: string;
}
