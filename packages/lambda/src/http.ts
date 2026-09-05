/**
 * Transport-agnostic HTTP shapes for the API router. The router works purely
 * over these types; `handler.ts` adapts an API Gateway REST proxy event to/from
 * them, and tests drive them directly.
 */

export interface ApiRequest {
  method: string;
  /** Path without query string, e.g. "/notes/01J8ZK...". */
  path: string;
  /** Header names are lowercased by the adapter. */
  headers: Record<string, string | undefined>;
  /** Raw request body (already base64-decoded), or null. */
  body: string | null;
}

export interface ApiResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** Max request body size (AGENT.md §6: cap body size at ~32 KB). */
export const MAX_BODY_BYTES = 32 * 1024;

/** An error carrying an HTTP status; thrown by handlers, caught by the router. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Build a JSON response. */
export function json(status: number, payload: unknown): ApiResponse {
  return {
    status,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  };
}

/** Build an error JSON response of the shape `{ error: string }`. */
export function errorResponse(status: number, message: string): ApiResponse {
  return json(status, { error: message });
}
