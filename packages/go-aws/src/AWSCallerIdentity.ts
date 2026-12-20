/**
 * The identity of the credentials that the clients use, as returned by `sts:GetCallerIdentity`: with a role, that of
 * the role.
 */
export interface AWSCallerIdentity {
  /** 12-digit AWS account id owning the credentials. */
  readonly accountId: string;
  /** ARN of the caller (for an SSO session: `arn:aws:sts::<account>:assumed-role/AWSReservedSSO_<set>_<hash>/<user>`). */
  readonly arn?: string;
}
