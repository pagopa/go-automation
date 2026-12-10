/** Why an AWS read failed: the resource is not there, the identity may not read it, or the read itself failed. */
export type AwsReadFailureKind = 'NOT_FOUND' | 'DENIED' | 'ERROR';
