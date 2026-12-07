/**
 * Minimum NCAA games required for a current-season prospect to appear/forecast.
 *
 * Rule (as of early 2026-27): season ~7 games played league-wide → floor(7/2)=3.
 * Each calendar week after the Dec 6, 2026 anchor increases the minimum by 1.
 */
export const MIN_GAMES_ANCHOR = new Date(Date.UTC(2026, 11, 6)); // 2026-12-06
export const MIN_GAMES_AT_ANCHOR = 3;

export function currentMinGames(asOf: Date = new Date()): number {
  const ms = asOf.getTime() - MIN_GAMES_ANCHOR.getTime();
  const weeks = Math.max(0, Math.floor(ms / (7 * 24 * 60 * 60 * 1000)));
  return MIN_GAMES_AT_ANCHOR + weeks;
}
