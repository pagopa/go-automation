/** How a scaffold field is written as TypeScript. */
export type ScaffoldRender =
  'string' | 'record' | 'k8sAlarmName' | 'apiGwAlarmName' | 'list' | 'sendLogGroup' | 'sendLogGroupByEnvironment';
