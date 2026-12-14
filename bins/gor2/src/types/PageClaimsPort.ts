import type { PageClaimScan } from './PageClaimScan.js';

/** Scans the go-runbooks checkout for the YAML runbooks that claim a page. */
export interface PageClaimsPort {
  scanPageClaims(pageId: string): Promise<PageClaimScan>;
}
