/**
 * A role to assume, usually in another account, with the credentials of the profile.
 */
export interface AWSAssumedRole {
  /** ARN of the role, e.g. `arn:aws:iam::123456789012:role/my-readonly-role`. */
  readonly roleArn: string;

  /** Name of the session, which CloudTrail shows in the account of the role. */
  readonly sessionName: string;
}
