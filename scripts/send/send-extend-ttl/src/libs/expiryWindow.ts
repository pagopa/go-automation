/**
 * The date arithmetic the procedure makes the operator do by hand.
 *
 * The Confluence page asks for `--expires` to be
 * *"giorni rimanenti del mese corrente + giorni totali del mese successivo + 3"*,
 * computed at the moment of running. That is a formula, not a judgement, so it
 * is computed here and only overridden on request.
 *
 * Everything is UTC. A TTL is an epoch second and has no timezone; resolving
 * "how many days until" through the operator's local offset would make the
 * same table answer differently depending on who ran it and when.
 */

/** Seconds in a day, which is the unit a DynamoDB TTL is counted in. */
const SECONDS_PER_DAY = 86_400;

/** Milliseconds in a day. */
const MS_PER_DAY = 86_400_000;

/** Days the procedure adds as margin on top of the two months. */
const MARGIN_DAYS = 3;

/**
 * How many days the given month has.
 *
 * @param year - Full year
 * @param month - Zero-based month index, as Date uses
 * @returns Day count, leap years included
 */
export function daysInMonth(year: number, month: number): number {
  // Day 0 of the following month is the last day of this one.
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/**
 * The selection window, by the formula the page prescribes.
 *
 * @param now - The moment the run is happening
 * @returns Days ahead within which a shipment counts as due
 */
export function expiryWindowDays(now: Date): number {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  const remainingThisMonth = daysInMonth(year, month) - now.getUTCDate();
  const nextMonth = month === 11 ? daysInMonth(year + 1, 0) : daysInMonth(year, month + 1);

  return remainingThisMonth + nextMonth + MARGIN_DAYS;
}

/**
 * Whole days from now until a TTL, **signed**.
 *
 * The reference takes `Math.abs` of the difference, so a TTL that passed ten
 * days ago is reported as ten days *remaining*, on a line that also prints the
 * expiry date in the past. Here an expired TTL is a negative number and gets
 * said so.
 *
 * @param ttlSeconds - The TTL, in epoch seconds
 * @param now - The moment the run is happening
 * @returns Days remaining; negative once the TTL has passed
 */
export function daysUntil(ttlSeconds: number, now: Date): number {
  return Math.floor((ttlSeconds * 1000 - now.getTime()) / MS_PER_DAY);
}

/**
 * The TTL an extension would write.
 *
 * Counted from the TTL the item already carries, not from today, which is what
 * the reference does and what "extend by a year" means in the procedure. It is
 * also why the write has to be conditional: applied twice it compounds.
 *
 * @param ttlSeconds - The TTL the item carries, in epoch seconds
 * @param days - Days to add
 * @returns The new TTL, in epoch seconds
 */
export function extendedTtl(ttlSeconds: number, days: number): number {
  return ttlSeconds + days * SECONDS_PER_DAY;
}

/**
 * An epoch second as an ISO instant, for reading.
 *
 * @param ttlSeconds - The TTL, in epoch seconds
 * @returns ISO 8601 string
 */
export function ttlAsIso(ttlSeconds: number): string {
  return new Date(ttlSeconds * 1000).toISOString();
}
