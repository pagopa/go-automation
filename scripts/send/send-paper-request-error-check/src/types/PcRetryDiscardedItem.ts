/**
 * RequestId scartato dalla verifica PCRETRY perché già in uno stato senza errori
 */
export interface PcRetryDiscardedItem {
  readonly requestId: string;
  readonly checkedRequestId: string;
  readonly status: string;
}
