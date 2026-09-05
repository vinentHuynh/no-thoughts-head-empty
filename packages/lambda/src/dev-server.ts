/**
 * Local dev server — runs the exact same {@link handleRequest} router over a
 * plain Node HTTP listener so the API can be exercised with `curl` without
 * deploying to AWS. Not used in production (API Gateway invokes `handler`).
 *
 *   API_KEY=dev-key pnpm --filter @second-brain/lambda dev
 *   curl -s localhost:8787/health -H 'x-api-key: dev-key'   # 200
 *   curl -si localhost:8787/health                          # 401
 */

import { createServer } from 'node:http';
import { loadConfig } from './config.js';
import type { ApiRequest } from './http.js';
import { handleRequest } from './router.js';

const port = Number(process.env.PORT ?? 8787);
const config = loadConfig();

const server = createServer((nodeReq, nodeRes) => {
  const chunks: Buffer[] = [];
  nodeReq.on('data', (c: Buffer) => chunks.push(c));
  nodeReq.on('end', async () => {
    const url = new URL(nodeReq.url ?? '/', 'http://localhost');
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(nodeReq.headers)) {
      headers[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : v;
    }
    const req: ApiRequest = {
      method: nodeReq.method ?? 'GET',
      path: url.pathname,
      headers,
      body: chunks.length ? Buffer.concat(chunks).toString('utf8') : null,
    };
    const res = await handleRequest(req, config);
    nodeRes.writeHead(res.status, res.headers);
    nodeRes.end(res.body);
  });
});

server.listen(port, () => {
  console.log(`second-brain dev server on http://localhost:${port}`);
});
