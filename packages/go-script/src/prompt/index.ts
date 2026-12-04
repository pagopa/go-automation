/**
 * Prompt Module Export
 */

export { GOPrompt } from './GOPrompt.js';
export { GOPromptInterruptedError } from './GOPromptInterruptedError.js';
export { GOMultiSpinner } from './GOMultiSpinner.js';
export type { GOMultiSpinnerOptions } from './GOMultiSpinner.js';
export { GOLoadingBar } from './GOLoadingBar.js';
export type { GOLoadingBarOptions } from './GOLoadingBarOptions.js';
export * from './GOPrompt.js';
export { confirmWrite, GO_WRITE_NEEDS_CONFIRMATION } from './confirmWrite.js';
export type { GOWriteConfirmationRequest } from './confirmWrite.js';
export {
  confirmProductionWrite,
  confirmWriteWithProduction,
  GO_PROD_WRITE_NEEDS_OPERATOR,
} from './confirmProductionWrite.js';
export type { GOProductionWriteRequest, GOWriteWithProductionRequest } from './confirmProductionWrite.js';
export {
  GO_PRODUCTION_ACCOUNT_IDS,
  isProductionIdentifier,
  isProductionTarget,
  resolveAwsProductionTargets,
} from './productionTarget.js';
export type { GOProductionTarget } from './productionTarget.js';
