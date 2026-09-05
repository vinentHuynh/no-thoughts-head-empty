import { describe, expect, it } from 'vitest';
import { handleRequest } from './router.js';
import type { Config } from './config.js';
import type { ApiRequest } from './http.js';
import { MAX_BODY_BYTES } from './http.js';

const config: Config = {
  apiKey: 'secret-key',
  bucket: 'test-bucket',
  anthropicApiKey: '',
  classifyModel: 'claude-haiku-4-5',
  semanticThreshold: 0.75,
};

function req(over: Partial<ApiRequest> = {}): ApiRequest {
  return {
    method: 'GET',
    path: '/health',
    headers: { 'x-api-key': 'secret-key' },
    body: null,
    ...over,
  };
}

describe('handleRequest auth (Phase 0 done-when)', () => {
  it('returns 200 on the health route with the correct key', async () => {
    const res = await handleRequest(req(), config);
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, service: 'second-brain' });
  });

  it('returns 200 on GET / with the correct key', async () => {
    const res = await handleRequest(req({ path: '/' }), config);
    expect(res.status).toBe(200);
  });

  it('returns 401 when the key header is missing', async () => {
    const res = await handleRequest(req({ headers: {} }), config);
    expect(res.status).toBe(401);
  });

  it('returns 401 when the key is wrong', async () => {
    const res = await handleRequest(
      req({ headers: { 'x-api-key': 'nope' } }),
      config,
    );
    expect(res.status).toBe(401);
  });
});

describe('handleRequest guards', () => {
  it('returns 404 for unknown authorized routes', async () => {
    const res = await handleRequest(req({ path: '/nope' }), config);
    expect(res.status).toBe(404);
  });

  it('returns 413 when the body exceeds the size cap', async () => {
    const big = 'x'.repeat(MAX_BODY_BYTES + 1);
    const res = await handleRequest(
      req({ method: 'POST', path: '/notes', body: big }),
      config,
    );
    expect(res.status).toBe(413);
  });
});
