import type { AwsReadFailureKind } from '../types/AwsReadFailureKind.js';

/** A failed AWS CLI read, classified; the message carries the error code, never the output of the CLI. */
export class AwsReadError extends Error {
  constructor(
    message: string,
    readonly kind: AwsReadFailureKind,
  ) {
    super(message);
    this.name = 'AwsReadError';
  }
}
