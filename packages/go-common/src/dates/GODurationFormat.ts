import { Duration } from 'luxon';

const UNITS = ['days', 'hours', 'minutes', 'seconds', 'milliseconds'] as const;

/**
 * Formats a duration in milliseconds as localized text, from days down to milliseconds.
 *
 * Units equal to zero are omitted and no unit above days is used, so a week stays `7 days`.
 * Zero is rendered as zero seconds in the requested locale.
 *
 * @param ms - Duration in milliseconds, finite and non-negative
 * @param locale - BCP 47 locale of the text (default `en`)
 * @returns Localized duration, such as `1 hr, 5 min` in `en` or `1 h e 5 min` in `it`
 * @throws Error when the value is negative or not finite
 *
 * @example
 * ```typescript
 * formatDuration(3_900_000); // '1 hr, 5 min'
 * formatDuration(150_000, 'it'); // '2 min e 30 s'
 * formatDuration(0, 'it'); // '0 s'
 * ```
 */
export function formatDuration(ms: number, locale = 'en'): string {
  if (!Number.isFinite(ms) || ms < 0) {
    throw new Error(`Invalid duration: ${String(ms)} ms (expected a finite, non-negative number)`);
  }
  const text = Duration.fromMillis(ms)
    .shiftTo(...UNITS)
    .reconfigure({ locale })
    .toHuman({ unitDisplay: 'short', showZeros: false });
  return text === '' ? Duration.fromObject({ seconds: 0 }, { locale }).toHuman({ unitDisplay: 'short' }) : text;
}
