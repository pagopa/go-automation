import { defineInteropK8sAlarm, type InteropK8sAlarm } from '../../../../toolkits/interop/index.js';

/** The `interop-be-tenant-process` INTEROP k8s alarm in every environment. */
export const K8S_INTEROP_BE_TENANT_PROCESS_ERRORS_ALARM: InteropK8sAlarm = defineInteropK8sAlarm({
  runbookKey: 'k8s-interop-be-tenant-process-errors',
  podApp: 'interop-be-tenant-process',
  varPrefix: 'tenantProcess',
});
