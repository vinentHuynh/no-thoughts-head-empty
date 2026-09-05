# Second Brain

A personal, local-first knowledge base: capture raw thoughts, have an LLM
classify and file them as Obsidian-compatible markdown, sync through S3, and
explore via keyword search, semantic search, and a brain-map graph.

See [AGENT.md](./AGENT.md) for the full spec. Single user, no deadline —
correctness and learning value over speed.

## Monorepo layout

```
packages/
  core/     shared TS: schemas, sync engine, search, graph — no I/O assumptions
  lambda/   ingest/edit API behind a REST API Gateway (auth, routing)
  cli/      Go CLI — talks to the API over HTTP (see packages/cli)
  app/      Expo app (expo-file-system adapter)          — not started
infra/      CDK: bucket, Lambda, REST API Gateway, IAM, budget alarm
```

`core` is platform-agnostic: it depends only on the `FileStore` and `ApiClient`
ports (`packages/core/src/ports.ts`), implemented per client. Sync, search, and
graph logic are written once.

## Status: Phase 0 (skeleton) complete

- `core` — data schemas (§5, §7), `FileStore`/`ApiClient` ports, `slugify`,
  `sha256Hex`.
- `lambda` — `x-api-key` auth (constant-time compare), 32 KB body cap, health
  route, API Gateway REST proxy adapter, cold-start SSM secret resolution.
- `infra` — private versioned bucket, Node 20 Lambda, REST API Gateway
  (`{proxy+}`, auth NONE), bucket-scoped IAM + Titan-embed `bedrock:InvokeModel`,
  $5 budget alarm.

**Acceptance (§14 Phase 0):** `curl` with the API key returns 200; without, 401. ✅

## Develop

```bash
pnpm install
pnpm -r test         # unit tests (core + lambda)
pnpm -r typecheck

# Run the API locally (same router the Lambda uses) and smoke-test it:
API_KEY=dev-key pnpm --filter @second-brain/lambda dev
curl -s localhost:8787/health -H 'x-api-key: dev-key'   # {"ok":true,...}  200
curl -si localhost:8787/health                          # {"error":...}    401
```

## Deploy (infra)

Prerequisites: an AWS account, credentials (see below), and the two secrets
stored as SSM SecureStrings:

```bash
aws ssm put-parameter --type SecureString --name /second-brain/api-key           --value "$(openssl rand -hex 24)"
aws ssm put-parameter --type SecureString --name /second-brain/anthropic-api-key --value "sk-ant-..."

pnpm --filter @second-brain/infra deploy --profile second-brain
```

The stack outputs the API Gateway URL and bucket name. The Lambda resolves both
secrets from SSM at cold start (`packages/lambda/src/secrets.ts`).
