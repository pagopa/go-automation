import type { DeriveFieldFn } from './DeriveFieldFn.js';
import type { ScaffoldRender } from './ScaffoldRender.js';

/** A field of the new runbook that its family defines: where it is written and how it is checked. */
export interface ScaffoldField {
  readonly flag: string;
  readonly property: string;
  readonly kind: 'property' | 'constant';
  readonly scope?: ReadonlyArray<string>;
  readonly required: boolean;
  readonly pattern: Pick<RegExp, 'test'>;
  readonly render: ScaffoldRender;
  readonly derive?: DeriveFieldFn;
  readonly accountFlag?: string;
  readonly onlyIfDonorHas?: boolean;
}
