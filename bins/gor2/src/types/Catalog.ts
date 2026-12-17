import type { CatalogDescriptor } from './CatalogDescriptor.js';

/** The resolution methods of the runbook catalog, as loaded from the sources. */
export interface Catalog {
  resolveByAlarmName(alarmName: string): { readonly descriptor: CatalogDescriptor } | undefined;
  resolveByKey(key: string): { readonly descriptor: CatalogDescriptor } | undefined;
  listDescriptors(): ReadonlyArray<CatalogDescriptor>;
}
