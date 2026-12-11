import type { ScaffoldField } from './ScaffoldField.js';

/** Whether the copied runbook has the property a scaffold field writes. */
export type DonorHasFieldFn = (field: ScaffoldField) => boolean;
