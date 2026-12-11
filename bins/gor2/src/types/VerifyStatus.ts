/** Outcome of one existence check: absent only after a search that succeeded, denied when permissions refused it. */
export type VerifyStatus = 'FOUND' | 'ABSENT' | 'DENIED' | 'ERROR' | 'INVALID' | 'NO_PROFILE' | 'NOT_APPLICABLE';
