/**
 * Configuration System
 *
 * Complete configuration management system with multiple providers,
 * type conversion, secret handling, and access tracking.
 */

// Core
export * from './GOConfig.js';
export * from './GOConfigProvider.js';
export * from './GOConfigReader.js';
export * from './GOConfigKeyTransformer.js';
export * from './GOConfigTypeConverter.js';
export * from './GOConfigObjectFlattener.js';
export * from './GOSecretsSpecifier.js';

// Schema & Parameters
export * from './GOConfigParameter.js';
export * from './GOConfigParameterType.js';
export * from './yesParameter.js';
export * from './parameterValidators.js';
export type { GOIntegerValidatorOptions } from './GOIntegerValidatorOptions.js';
export * from './GOConfigSchema.js';
export * from './GOConfigHelpGenerator.js';

// Providers
export * from './providers/GOInMemoryConfigProvider.js';
export * from './providers/GOJSONConfigProvider.js';
export * from './providers/GOYAMLConfigProvider.js';
export * from './providers/GOEnvironmentConfigProvider.js';
export * from './providers/GOCommandLineConfigProvider.js';
export * from './providers/GOLambdaEventConfigProvider.js';
export * from './providers/GOPresetConfigProvider.js';

// Parsers (CLI arguments; file parsers live in ../parsers)
export * from './parsers/GOCLIArgumentParser.js';

// Display
export * from './GOConfigDisplayFormatter.js';

// Validation
export * from './validation/index.js';
