/**
 * Content hashing — the manifest change-detector (AGENT.md §5.1).
 *
 * Uses Web Crypto (`globalThis.crypto.subtle`), available in Node 20+, modern
 * browsers, and Expo (with a polyfill), so `core` stays platform-agnostic.
 */

/** sha256 of a UTF-8 string, lowercase hex. */
export async function sha256Hex(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
