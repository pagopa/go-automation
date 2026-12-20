/**
 * The token of the next page of a CloudWatch answer. A token that comes back would repeat the same pages forever, or
 * leave out the others.
 *
 * @param returned - Token of the page just read
 * @param seen - Tokens already followed in this read, where the new one is added
 * @returns The token to follow, or `undefined` at the last page
 * @throws Error when the token was already followed
 */
export function followingToken(returned: string | undefined, seen: Set<string>): string | undefined {
  if (returned === undefined || returned === '') return undefined;
  if (seen.has(returned)) throw new Error('CloudWatch repeated a page: the answer is not whole');
  seen.add(returned);
  return returned;
}
