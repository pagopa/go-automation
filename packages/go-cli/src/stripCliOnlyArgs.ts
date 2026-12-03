import { GOConfigKeyTransformer } from '@go-automation/go-script';
import type { GOConfigParameterOptions } from '@go-automation/go-script';

/**
 * Removes the flags of `cliOnly` parameters from an argument list.
 *
 * Such a parameter (`--yes`) is an approval that has to be given on the run it
 * applies to. Saved into a preset it would come back as an argument on every
 * later run and be accepted as if the operator had typed it again.
 *
 * @param parameters - The script's declared parameters
 * @param args - Arguments about to be saved
 * @returns The arguments without any `cliOnly` flag, `--flag=value` forms included
 */
export function stripCliOnlyArgs(
  parameters: ReadonlyArray<GOConfigParameterOptions>,
  args: ReadonlyArray<string>,
): string[] {
  const flags = new Set<string>();
  for (const parameter of parameters) {
    if (parameter.cliOnly !== true) continue;

    flags.add(GOConfigKeyTransformer.toCLIFlag(parameter.name));
    for (const alias of parameter.aliases ?? []) {
      flags.add(`--${alias}`);
      flags.add(`-${alias}`);
    }
  }

  return args.filter((arg) => !flags.has(arg.split('=')[0] ?? arg));
}
