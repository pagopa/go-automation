/** Derives a scaffold field from the values given, or `undefined` when they are not enough. */
export type DeriveFieldFn = (values: Readonly<Record<string, string>>) => string | undefined;
