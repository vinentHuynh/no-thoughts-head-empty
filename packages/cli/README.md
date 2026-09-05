# brain — second-brain CLI (Go)

A single static Go binary that talks to the second-brain Lambda over HTTP and
(as later phases land) holds a local mirror of the vault for on-device search
and graph work. See [AGENT.md §11](../../AGENT.md).

> The CLI is Go; the Lambda, shared `core`, and the app are TypeScript. The
> client-side sync/search/graph logic is reimplemented here in Go rather than
> shared from `@second-brain/core` (see the decision note in AGENT.md §2).

## Build & test

```bash
cd packages/cli
go build -o brain .     # produces ./brain
go test ./...
go vet ./...
```

## Configure

Environment variables override an optional JSON file at
`~/.config/second-brain/config.json`:

| Var             | Meaning                                    | Default                    |
| --------------- | ------------------------------------------ | -------------------------- |
| `BRAIN_API_URL` | REST API Gateway base URL                  | —                          |
| `BRAIN_API_KEY` | personal `x-api-key` value                 | —                          |
| `BRAIN_VAULT`   | local vault dir                            | `~/.second-brain/vault`    |

```json
{ "apiUrl": "https://xxx.lambda-url.us-east-1.on.aws", "apiKey": "…" }
```

## Commands

| Command              | Status  |
| -------------------- | ------- |
| `brain capture "…"`  | ready (needs Phase 1 API) |
| `brain doctor`       | ready   |
| `brain sync`         | phase 2 |
| `brain open <id>`    | phase 2 |
| `brain search "…"`   | phase 3 |
| `brain edit <id>`    | phase 4 |
| `brain rm <id>`      | phase 4 |
| `brain rebuild`      | phase 4 |

`brain doctor` verifies config, connectivity, and auth against `GET /health`:

```bash
BRAIN_API_URL=http://localhost:8787 BRAIN_API_KEY=dev-key brain doctor
```
