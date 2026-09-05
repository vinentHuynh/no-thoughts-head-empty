/**
 * API-key authentication (AGENT.md §6). No secrets on clients; the server holds
 * the personal key and checks the `x-api-key` header on every request.
 */

/**
 * Constant-time string comparison to avoid leaking the key via response timing.
 * Length is intentionally compared in a way that still runs the full loop.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  let mismatch = aBytes.length ^ bBytes.length;
  const len = Math.max(aBytes.length, bBytes.length);
  for (let i = 0; i < len; i++) {
    mismatch |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return mismatch === 0;
}

/** True iff the presented header value matches the configured key. */
export function isAuthorized(
  presented: string | undefined,
  expected: string,
): boolean {
  if (!presented) return false;
  return timingSafeEqual(presented, expected);
}
