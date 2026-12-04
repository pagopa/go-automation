/**
 * How many known errors of a product each source has, and how many all three have.
 */
export interface KnownErrorTotals {
  readonly goRunbook: number;
  readonly yaml: number;
  readonly watchtower: number;
  readonly inAll: number;
}
