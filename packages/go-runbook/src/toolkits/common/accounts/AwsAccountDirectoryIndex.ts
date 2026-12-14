import type { AWSAccountDirectoryEntry } from '@pagopa/go-aws/profiles';

import type { AwsLogicalAccount } from './AwsLogicalAccount.js';

/**
 * Lookups over a validated account directory.
 * The entries come from `parseAwsAccountDirectory`, which guarantees one
 * environment per account id.
 */
export class AwsAccountDirectoryIndex {
  private readonly accountIds = new Map<string, string>();
  private readonly environments = new Map<string, string>();
  private readonly products = new Map<string, Set<string>>();

  /**
   * @param entries - Validated directory entries
   */
  constructor(entries: ReadonlyArray<AWSAccountDirectoryEntry>) {
    for (const entry of entries) {
      this.accountIds.set(`${entry.logicalAccount}/${entry.environment}`, entry.accountId);
      this.environments.set(entry.accountId, entry.environment);
      const products = this.products.get(entry.accountId) ?? new Set<string>();
      products.add(entry.logicalAccount.slice(0, entry.logicalAccount.indexOf('/')));
      this.products.set(entry.accountId, products);
    }
  }

  /**
   * @param accountId - AWS account id
   * @returns The environment the account belongs to, or `undefined` if not in the directory
   */
  environmentOf(accountId: string): string | undefined {
    return this.environments.get(accountId);
  }

  /**
   * @param account - Logical account
   * @param environment - Environment
   * @returns The account id of the logical account in the environment, or `undefined`
   */
  accountIdOf(account: AwsLogicalAccount, environment: string): string | undefined {
    return this.accountIds.get(`${account}/${environment}`);
  }

  /**
   * @param accountId - AWS account id
   * @param product - Product, the part of a logical account before `/`
   * @returns Whether the directory lists the account under a logical account of the product
   */
  belongsTo(accountId: string, product: string): boolean {
    return this.products.get(accountId)?.has(product) ?? false;
  }
}
