/** The ref a local checkout is on: a branch, or a detached commit. */
export interface CheckoutRef {
  readonly branch?: string;
  readonly sha?: string;
}
