/**
 * The API router (AGENT.md §6). Transport-agnostic: it takes an {@link ApiRequest}
 * and a {@link Config} and returns an {@link ApiResponse}. `handler.ts` adapts an
 * API Gateway REST proxy event to this shape.
 *
 * Phase 0 implements only auth + a health route. Later phases add the note,
 * manifest, embeddings, graph, and search routes here.
 */

import { isAuthorized } from './auth.js';
import type { Config } from './config.js';
import {
  errorResponse,
  HttpError,
  json,
  MAX_BODY_BYTES,
  type ApiRequest,
  type ApiResponse,
} from './http.js';

const SERVICE = 'second-brain';
const VERSION = 1;

export async function handleRequest(
  req: ApiRequest,
  config: Config,
): Promise<ApiResponse> {
  try {
    // §6: every request requires the personal key. Reject otherwise with 401.
    if (!isAuthorized(req.headers['x-api-key'], config.apiKey)) {
      return errorResponse(401, 'Unauthorized');
    }

    // §6: cap body size at ~32 KB.
    if (req.body && byteLength(req.body) > MAX_BODY_BYTES) {
      return errorResponse(413, 'Request body too large');
    }

    return await route(req, config);
  } catch (err) {
    if (err instanceof HttpError) return errorResponse(err.status, err.message);
    // Unexpected: don't leak internals to the client, but the adapter logs it.
    return errorResponse(500, 'Internal error');
  }
}

async function route(req: ApiRequest, _config: Config): Promise<ApiResponse> {
  const key = `${req.method} ${req.path}`;
  switch (key) {
    case 'GET /':
    case 'GET /health':
      return json(200, { ok: true, service: SERVICE, version: VERSION });
    default:
      // Later phases add: POST /notes, PUT /notes/:id, DELETE /notes/:id,
      // GET /manifest, GET /notes/:id, POST /notes/batch-get, GET /embeddings,
      // GET /graph, POST /search/embed.
      return errorResponse(404, `Not found: ${req.method} ${req.path}`);
  }
}

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}
