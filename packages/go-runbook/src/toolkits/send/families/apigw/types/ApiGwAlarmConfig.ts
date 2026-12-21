import type { CaseAction, KnownError, PipelineHook, RunbookMetadata } from '../../../../../engine/index.js';
import type { RunbookAnalysisDefaults } from '../../../../common/analysis/RunbookAnalysisDefaults.js';
import type { ApiGwPipelineAnchor } from './ApiGwPipelineAnchor.js';
import type { ApiGwService } from '../../../../common/families/apigw/types/ApiGwService.js';
import type { KnownUrl } from '../../../../common/parsing/knownUrls/KnownUrl.js';
import type { ApiGwQueryProfile } from '../profiles/ApiGwQueryProfile.js';
import type { ApiGwAuthorizerFailureCheckConfig } from '../../../../common/families/apigw/types/ApiGwAuthorizerFailureCheckConfig.js';
import type { ApiGwExecutionLogAnalysisMode } from '../../../../common/families/apigw/types/ApiGwExecutionLogAnalysisMode.js';
import type { AccountLogGroup } from '../../../../common/accounts/AccountLogGroup.js';
import type { ApiGwIntegrationLambda } from './ApiGwIntegrationLambda.js';

/**
 * Declarative configuration consumed by {@link createSendApiGwAlarmRunbook}.
 *
 * La factory assembla un {@link Runbook} interamente validato a partire
 * da questi input, così che gli autori di runbook debbano fornire solo i
 * dati specifici del proprio allarme (entry service, services, known URLs,
 * known errors).
 *
 * La pipeline è **dinamica**: solo l'entry service è eseguito di default;
 * gli altri servizi sono raggiunti solo quando un {@link KnownUrl}
 * osservato durante l'analisi punta a loro.
 */
export interface ApiGwAlarmConfig {
  /** Identificatore univoco del runbook */
  readonly id: string;
  /** Metadati (l'`id` è preso da {@link ApiGwAlarmConfig.id}) */
  readonly metadata: Omit<RunbookMetadata, 'id'>;
  /** Log group dell'API Gateway su cui è scattato l'allarme */
  readonly apiGwLogGroup: AccountLogGroup;
  /**
   * Codice di stato HTTP minimo considerato errore. Default `500`,
   * coerente con la query canonica di `go-runbooks`.
   */
  readonly minStatusCode?: number;
  /** Search this lower threshold only when the initial AccessLog query returns no rows. */
  readonly fallbackMinStatusCode?: number;
  /**
   * Abilita la paginazione opzionale dei risultati della query AccessLog.
   * Default `false` per preservare il comportamento legacy.
   */
  readonly paginateAccessLogResults?: boolean;
  /**
   * Entry service: il primo microservizio analizzato per qualunque trace
   * sopravvissuto al parsing del API Gateway. Obbligatorio, salvo con `integrationLambda`.
   */
  readonly entryService?: ApiGwService;
  readonly integrationLambda?: ApiGwIntegrationLambda;
  /**
   * Microservizi aggiuntivi raggiungibili da {@link entryService}
   * attraverso URL noti. L'ordine non conta: ciascun servizio viene
   * visitato solo quando un {@link KnownUrl} risolto in analisi lo cita
   * come target.
   */
  readonly services?: ReadonlyArray<ApiGwService>;
  /** Known URL: il servizio o il downstream che una riga d'errore chiama, dove scende il suo nodo. */
  readonly knownUrls: ReadonlyArray<KnownUrl>;
  /**
   * Gate opzionale per errori della Lambda authorizer. Quando configurato,
   * viene eseguito subito dopo la query AccessLog e prima di execution log,
   * parsing trace id e pipeline per-servizio.
   */
  readonly authorizerFailureCheck?: ApiGwAuthorizerFailureCheckConfig;
  /** Casi noti valutati contro il contesto risultante */
  /**
   * Custom steps spliced into the canonical pipeline at named points.
   *
   * See {@link ApiGwPipelineAnchor} for the available positions.
   */
  readonly hooks?: ReadonlyArray<PipelineHook<ApiGwPipelineAnchor>>;
  readonly knownErrors: ReadonlyArray<KnownError>;
  /** Extra analysis references; the builder always prepends the primary resource. */
  readonly analysisDefaults?: RunbookAnalysisDefaults;
  /**
   * Action eseguita quando nessun caso noto matcha. Quando omessa, la
   * factory genera una default action che riassume le var raccolte
   * (incluso `terminationReason`).
   */
  readonly fallbackAction?: CaseAction;
  /**
   * Profilo di query da usare per assemblare la pipeline.
   */
  readonly queryProfile?: ApiGwQueryProfile;
  /**
   * Override del limite `maxRequestIds` dell'execution log per questo
   * runbook. Quando assente, viene usato `spec.maxRequestIds` (per SEND:
   * 50). Ignorato se la capability executionLog non è attiva.
   */
  readonly executionLogMaxRequestIds?: number;
  /**
   * Behaviour of the optional execution-log branch. Default `terminal`
   * preserves the legacy pipeline. `best-effort` treats execution logs as
   * enrichment and always falls through to application logs when they are
   * unavailable or do not identify a known error.
   */
  readonly executionLogAnalysisMode?: ApiGwExecutionLogAnalysisMode;
  /** Limite iterazioni anti-loop opzionale forwarded all'engine */
  readonly maxIterations?: number;
}
