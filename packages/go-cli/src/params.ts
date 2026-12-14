import {
  GOCLIArgumentParser,
  GOConfigKeyTransformer,
  type GOConfigParameterOptions,
  GOConfigParameterType,
  GOConfigTypeConverter,
  type GOPrompt,
  type GOPromptMultiselectOption,
  type GOPromptNumberOptions,
  type GOPromptTextOptions,
} from '@go-automation/go-script';
import type { GOLogger } from '@pagopa/go-common/logging';
import type { DiscoveredScript } from './discovery.js';

/** Parameter types whose value is a list. */
const ARRAY_PARAMETER_TYPES: ReadonlySet<GOConfigParameterType> = new Set([
  GOConfigParameterType.STRING_ARRAY,
  GOConfigParameterType.INT_ARRAY,
  GOConfigParameterType.DOUBLE_ARRAY,
  GOConfigParameterType.BOOL_ARRAY,
  GOConfigParameterType.BUFFER_ARRAY,
]);

/**
 * Validates and informs the user about script parameters.
 * If in interactive mode, prompts for missing mandatory parameters.
 */
export async function validateAndInformParameters(
  script: DiscoveredScript,
  args: string[],
  prompt: GOPrompt,
  logger: GOLogger,
  isInteractive: boolean,
): Promise<{ valid: boolean; back?: boolean; finalArgs: string[] }> {
  if (!script.parameters) {
    logger.error(`Parameters for script ${script.id} are not loaded.`);
    return { valid: false, finalArgs: args };
  }

  const parameters = script.parameters;
  const parsed = GOCLIArgumentParser.parse(args);
  const finalArgs = [...args];

  console.log(`\nScript: ${script.metadata.name} (v${script.metadata.version ?? '1.0.0'})`);
  if (script.metadata.description) {
    console.log(`${script.metadata.description}\n`);
  }

  const mandatoryParams = parameters.filter((p) => p.required);
  const optionalParams = parameters.filter((p) => !p.required);

  const missingMandatory: GOConfigParameterOptions[] = [];

  // 1. Validate already provided arguments
  for (const param of parameters) {
    if (isParamProvided(param, parsed)) {
      const value = getParamValue(param, parsed);
      if (param.validator) {
        const validationResult = param.validator(value);
        if (validationResult !== true) {
          const flag = GOConfigKeyTransformer.toCLIFlag(param.name);
          logger.error(`Invalid value for ${flag}: ${String(validationResult)}`);
          return { valid: false, finalArgs: args };
        }
      }
    }
  }

  // 2. Display Mandatory Parameters
  if (mandatoryParams.length > 0) {
    console.log('MANDATORY PARAMETERS:');
    for (const param of mandatoryParams) {
      const isProvided = isParamProvided(param, parsed);
      const status = isProvided ? '✔' : '✖';
      const flag = GOConfigKeyTransformer.toCLIFlag(param.name);
      const value = isProvided ? formatValue(getParamValue(param, parsed)) : 'Missing!';
      console.log(`  ${status} ${flag.padEnd(25)} ${value.toString().padEnd(30)} (${param.description ?? ''})`);

      if (!isProvided) {
        missingMandatory.push(param);
      }
    }
    console.log('');
  }

  // 3. Display Optional Parameters (Status Only)
  if (optionalParams.length > 0) {
    console.log('OPTIONAL PARAMETERS:');
    for (const param of optionalParams) {
      const isProvided = isParamProvided(param, parsed);
      const flag = GOConfigKeyTransformer.toCLIFlag(param.name);
      let value = '[Not provided]';
      if (isProvided) {
        value = formatValue(getParamValue(param, parsed));
      } else if (param.defaultValue !== undefined) {
        value = `${formatValue(param.defaultValue)} [Default]`;
      }
      console.log(`  - ${flag.padEnd(25)} ${value.padEnd(30)} (${param.description ?? ''})`);
    }
    console.log('');
  }

  // 4. Handle Missing Mandatory Parameters
  if (missingMandatory.length > 0) {
    if (isInteractive) {
      console.log('Some mandatory parameters are missing. Please provide them:\n');
      for (const param of missingMandatory) {
        const flag = GOConfigKeyTransformer.toCLIFlag(param.name);
        const value = await promptForParam(param, prompt);

        if (value === undefined) {
          return { valid: false, back: true, finalArgs };
        }

        if (value === '') {
          logger.error(`Mandatory parameter ${flag} is still missing. Execution aborted.`);
          return { valid: false, finalArgs };
        }

        // Add to final args
        pushArg(finalArgs, flag, value, param.type);
      }
    } else {
      logger.error('Missing mandatory parameters. Execution aborted.');
      return { valid: false, finalArgs };
    }
  }

  // 5. Explicitly Prompt for Optional Parameters in Interactive Mode
  if (isInteractive && optionalParams.length > 0) {
    const unprovidedOptional = optionalParams.filter((p) => !isParamProvided(p, parsed));

    if (unprovidedOptional.length > 0) {
      const wantOptional = await prompt.confirm(
        `Do you want to configure any of the ${unprovidedOptional.length} optional parameters?`,
        false,
      );

      if (wantOptional === undefined) {
        return { valid: false, back: true, finalArgs };
      }

      if (wantOptional) {
        const selectedNames = await prompt.multiselect<string>(
          'Select optional parameters to configure:',
          unprovidedOptional.map((p) => {
            const option: GOPromptMultiselectOption = {
              title: `${GOConfigKeyTransformer.toCLIFlag(p.name)} (${p.name})`,
              value: p.name,
            };
            if (p.description) option.description = p.description;
            return option;
          }),
        );

        if (selectedNames === undefined) {
          return { valid: false, back: true, finalArgs };
        }

        for (const name of selectedNames) {
          const param = unprovidedOptional.find((p) => p.name === name);
          if (param) {
            const flag = GOConfigKeyTransformer.toCLIFlag(param.name);
            const value = await promptForParam(param, prompt);

            if (value === undefined) {
              return { valid: false, back: true, finalArgs };
            }

            if (value !== '') {
              pushArg(finalArgs, flag, value, param.type);
            }
          }
        }
      }
    }
  }

  return { valid: true, finalArgs };
}

/**
 * Helper to push an argument to the final arguments list
 */
function pushArg(
  args: string[],
  flag: string,
  value: string | number | boolean | string[],
  type: GOConfigParameterType,
): void {
  if (type === GOConfigParameterType.BOOL) {
    // An explicit false must reach the script: the parameter's default may be true.
    args.push(value === true ? flag : `${flag}=false`);
  } else if (Array.isArray(value)) {
    args.push(flag, value.join(','));
  } else {
    args.push(flag, value.toString());
  }
}

/**
 * Check if a parameter is provided in the parsed arguments
 */
function isParamProvided(param: GOConfigParameterOptions, parsed: Map<string, string | string[]>): boolean {
  // GOCLIArgumentParser returns flags as they are in the command line (without dashes)
  const cliFlag = GOConfigKeyTransformer.toCLIFlag(param.name).replace(/^--/, '');

  if (parsed.has(cliFlag)) return true;

  // Check aliases
  if (param.aliases) {
    for (const alias of param.aliases) {
      const aliasKey = alias.replace(/^-+/, '');
      if (parsed.has(aliasKey)) return true;
    }
  }

  return false;
}

/**
 * Get parameter value from parsed arguments
 */
function getParamValue(param: GOConfigParameterOptions, parsed: Map<string, string | string[]>): string | string[] {
  const raw = getRawParamValue(param, parsed);
  // The parser keeps a single value verbatim (commas included): array
  // parameters split it here, as GOConfigReader does when converting.
  return ARRAY_PARAMETER_TYPES.has(param.type) ? GOConfigTypeConverter.toStringArray(raw) : raw;
}

/**
 * Get the raw parsed value of a parameter, by flag or alias
 */
function getRawParamValue(param: GOConfigParameterOptions, parsed: Map<string, string | string[]>): string | string[] {
  const cliFlag = GOConfigKeyTransformer.toCLIFlag(param.name).replace(/^--/, '');

  const val = parsed.get(cliFlag);
  if (val !== undefined) return val;

  if (param.aliases) {
    for (const alias of param.aliases) {
      const aliasKey = alias.replace(/^-+/, '');
      const aliasVal = parsed.get(aliasKey);
      if (aliasVal !== undefined) return aliasVal;
    }
  }

  return '';
}

/**
 * Format value for display
 */
function formatValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return String(value);
}

/**
 * Prompt for a parameter value based on its type with live validation
 */
async function promptForParam(
  param: GOConfigParameterOptions,
  prompt: GOPrompt,
): Promise<string | number | boolean | string[] | undefined> {
  const flag = GOConfigKeyTransformer.toCLIFlag(param.name);
  const message = `Enter value for ${flag} (${param.description ?? ''})`;

  switch (param.type) {
    case GOConfigParameterType.BOOL:
      return await prompt.confirm(message, param.defaultValue as boolean);

    case GOConfigParameterType.INT:
    case GOConfigParameterType.DOUBLE: {
      const initial = typeof param.defaultValue === 'number' ? param.defaultValue : undefined;
      const options: GOPromptNumberOptions = {
        validate: (val: number) => {
          if (param.validator) {
            return param.validator(val);
          }
          return true;
        },
      };
      if (initial !== undefined) options.initial = initial;
      return await prompt.number(message, options);
    }

    case GOConfigParameterType.STRING_ARRAY:
    case GOConfigParameterType.INT_ARRAY:
    case GOConfigParameterType.DOUBLE_ARRAY: {
      const initial = Array.isArray(param.defaultValue) ? (param.defaultValue as string[]).join(',') : undefined;
      const options: GOPromptTextOptions = {
        validate: (val: string) => {
          if (param.validator) {
            const parts = val.split(',').map((s) => s.trim());
            return param.validator(parts);
          }
          return true;
        },
      };
      if (initial !== undefined) options.initial = initial;
      const resp = await prompt.text(`${message} (comma-separated)`, options);
      if (resp === undefined) return undefined;
      return resp.trim() === '' ? '' : resp.split(',').map((s) => s.trim());
    }

    default: {
      const initial = typeof param.defaultValue === 'string' ? param.defaultValue : undefined;
      const options: GOPromptTextOptions = {
        validate: (val: string) => {
          if (param.validator) {
            return param.validator(val);
          }
          return true;
        },
      };
      if (initial !== undefined) options.initial = initial;
      return await prompt.text(message, options);
    }
  }
}
