/** Loads something once per AWS profile. */
export type ProfileLoaderFn<T> = (profile: string) => Promise<T>;
