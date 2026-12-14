/**
 * SEND (Sistema di Notificazione Digitale) Notifications SDK
 * TypeScript SDK for creating and managing digital and analog notifications
 */

// Export services
export * from './services/index.js';

// Export builders
export * from './builders/index.js';

// Export workers
export * from './workers/index.js';

// Unified dispatch module (namespace)
export * as Dispatch from './dispatch/index.js';

// Main SDK class for convenience
export { SENDNotifications } from './SENDNotifications.js';

export { extractIun } from './iun/iun.js';
