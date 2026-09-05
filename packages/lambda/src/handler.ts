/**
 * AWS API Gateway REST (v1) proxy adapter. Translates the Lambda proxy
 * integration event into an {@link ApiRequest}, runs the router, and maps the
 * {@link ApiResponse} back into a proxy result. Config is loaded once at cold
 * start.
 *
 * The API is fronted by a REST API Gateway with a `{proxy+}` catch-all, so every
 * path reaches this handler and the router (`router.ts`) does the dispatch.
 * Auth stays in-code via `x-api-key` (§6); API Gateway's native API-key feature
 * is not used.
 */

import type { Config } from './config.js';
import type { ApiRequest } from './http.js';
import { handleRequest } from './router.js';
import { resolveConfig } from './secrets.js';

/** Minimal subset of the API Gateway REST (v1) proxy event we consume. */
export interface ApiGatewayProxyEvent {
  httpMethod: string;
  path: string;
  headers?: Record<string, string | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
}

/** Lambda proxy integration response shape. */
export interface ApiGatewayProxyResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded: false;
}

let cachedConfig: Config | undefined;

export async function handler(
  event: ApiGatewayProxyEvent,
): Promise<ApiGatewayProxyResult> {
  cachedConfig ??= await resolveConfig();

  const req = toApiRequest(event);
  try {
    const res = await handleRequest(req, cachedConfig);
    return {
      statusCode: res.status,
      headers: res.headers,
      body: res.body,
      isBase64Encoded: false,
    };
  } catch (err) {
    // handleRequest already catches; this guards adapter-level failures.
    console.error('Unhandled error in handler', err);
    return {
      statusCode: 500,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ error: 'Internal error' }),
      isBase64Encoded: false,
    };
  }
}

function toApiRequest(event: ApiGatewayProxyEvent): ApiRequest {
  const method = event.httpMethod;
  const path = event.path || '/';

  // REST API Gateway preserves header casing as sent; normalize to lowercase so
  // the router can look up `x-api-key` reliably.
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(event.headers ?? {})) {
    headers[k.toLowerCase()] = v;
  }

  let body = event.body ?? null;
  if (body !== null && event.isBase64Encoded) {
    body = Buffer.from(body, 'base64').toString('utf8');
  }

  return { method, path, headers, body };
}
