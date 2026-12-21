import { RunbookProducts } from '../../../../common/registration/RunbookProduct.js';
import type { PipelineHook } from '../../../../../engine/index.js';
import type { ApiGwPipelineAnchor } from '../types/ApiGwPipelineAnchor.js';
import type { ApiGwRunbookContext } from '../../../../common/families/apigw/output/ApiGwRunbookContext.js';
import type { ApiGwQueryProfile } from '../profiles/ApiGwQueryProfile.js';
import { resolveApiGwQueryProfile } from '../profiles/resolveApiGwQueryProfile.js';
import { renderQueryTemplate } from '../../../../common/queries/renderQueryTemplate.js';
import { KnownUrlsRegistry } from '../../../../common/parsing/knownUrls/KnownUrlsRegistry.js';
import type { ApiGwAlarmConfig } from '../types/ApiGwAlarmConfig.js';
import type { ApiGwService } from '../../../../common/families/apigw/types/ApiGwService.js';
import { getEffectiveExecutionLogGroup, isExecutionLogEnabled } from './executionLogEnablement.js';
import { validateApiGwAlarmConfig } from './validateApiGwAlarmConfig.js';
import type { AccountLogGroup } from '../../../../common/accounts/AccountLogGroup.js';

const DEFAULT_MIN_STATUS_CODE = 500;

export interface ApiGwAlarmBuildContext {
  readonly config: ApiGwAlarmConfig;
  readonly profile: ApiGwQueryProfile;
  readonly hooks: ReadonlyArray<PipelineHook<ApiGwPipelineAnchor>>;
  readonly minStatus: number;
  readonly apiGwQuery: string;
  readonly apiGwFallbackQuery?: string;
  readonly registry: KnownUrlsRegistry;
  readonly allServices: ReadonlyArray<ApiGwService>;
  readonly servicesInRunbook: ReadonlySet<string>;
  readonly executionLogEnabled: boolean;
  readonly effectiveExecutionLogGroup?: string | AccountLogGroup;
  readonly runbookContext: ApiGwRunbookContext;
}

/**
 * Validates the configuration of a SEND API Gateway alarm and resolves what its pipeline needs: query profile,
 * access-log queries, services, known URLs and execution log.
 *
 * @param config - Configuration of the alarm
 * @returns The build context of the pipeline
 * @throws Error when the configuration is invalid
 */
export function resolveApiGwAlarmBuildContext(config: ApiGwAlarmConfig): ApiGwAlarmBuildContext {
  const profile = resolveApiGwQueryProfile(config);

  validateApiGwAlarmConfig(config, profile);

  const minStatus = config.minStatusCode ?? DEFAULT_MIN_STATUS_CODE;
  const fallbackMin = config.fallbackMinStatusCode;
  if (fallbackMin !== undefined && (!Number.isInteger(fallbackMin) || fallbackMin < 400 || fallbackMin >= minStatus)) {
    throw new Error('fallbackMinStatusCode must be an integer >= 400 and lower than minStatusCode');
  }
  const apiGwQuery = renderQueryTemplate(profile.accessLog.query, {
    values: { '{{minStatusCode}}': String(minStatus) },
    queryId: `${profile.id}.accessLog`,
  });

  const allServices: ReadonlyArray<ApiGwService> =
    config.entryService === undefined ? [] : [config.entryService, ...(config.services ?? [])];
  assertUniqueServiceNames(allServices);

  const effectiveExecutionLogGroup = getEffectiveExecutionLogGroup(config);
  const context: ApiGwAlarmBuildContext = {
    config,
    profile,
    hooks: config.hooks ?? [],
    minStatus: fallbackMin ?? minStatus,
    apiGwQuery,
    ...(fallbackMin !== undefined
      ? {
          apiGwFallbackQuery: renderQueryTemplate(profile.accessLog.query, {
            values: { '{{minStatusCode}}': String(fallbackMin) },
            queryId: `${profile.id}.accessLog.fallback`,
          }),
        }
      : {}),
    registry: new KnownUrlsRegistry(config.knownUrls),
    allServices,
    servicesInRunbook: new Set(allServices.map((service) => service.name)),
    executionLogEnabled: isExecutionLogEnabled(config, profile),
    runbookContext: {
      kind: 'apigw',
      product: RunbookProducts.SEND,
      services: allServices,
      apiGwLogGroup: config.apiGwLogGroup,
      queryProfileId: profile.id,
      traceIdVar: profile.accessLog.schema.traceIdContextVar,
      traceIdLabel: profile.accessLog.schema.traceIdLabel,
    },
  };

  return effectiveExecutionLogGroup === undefined ? context : { ...context, effectiveExecutionLogGroup };
}

function assertUniqueServiceNames(services: ReadonlyArray<ApiGwService>): void {
  const seenNames = new Set<string>();
  for (const service of services) {
    if (seenNames.has(service.name)) {
      throw new Error(`Duplicate service name in API Gateway runbook config: '${service.name}'`);
    }
    seenNames.add(service.name);
  }
}
