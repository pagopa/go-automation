import type { ProductReport } from './ProductReport.js';

/**
 * The report of the known errors of the three sources, one section per product.
 */
export interface KnownErrorsReport {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly products: ReadonlyArray<ProductReport>;
}
