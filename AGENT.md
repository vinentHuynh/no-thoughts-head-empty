# Second Brain — Implementation Spec & To-Do List

A personal, local-first knowledge base: capture raw thoughts from anywhere, have an LLM classify and file them as Obsidian-compatible markdown, sync everything through S3, and explore via keyword search, semantic search, and an interactive brain-map graph. Single user (Vincent). No shipping deadline; correctness and learning value over speed.

---

## 1. Core Design Principles (do not violate)

1. **Markdown files in S3 are the sole source of truth.** Everything else (manifest, embeddings, graph edges, search indexes) is derived data that must be regenerable from the markdown alone.
2. **Local-first clients.** The mobile app and CLI hold a full local mirror of the vault. All search and graph computation happens on-device. The network is only used for sync and capture.
3. **Obsidian-compatible on disk.** Notes use YAML frontmatter + `[[wikilinks]]`. No custom syntax inside markdown files. The vault must remain readable by Obsidian (via the Remotely Save plugin pointed at the same bucket), grep, and any future tool.
4. **One writer to S3: the Lambda.** All creates, edits, and deletes flow through the API. Clients never write to the bucket directly. (Exception: Obsidian + Remotely Save on desktop may also write; see §9 conflict handling.)
5. **No secrets on clients.** The Anthropic and Bedrock calls happen server-side only. Clients authenticate to the API with a personal API key header.

---

## 2. Locked Decisions

| Decision             | Choice                                                                 |
| -------------------- | ---------------------------------------------------------------------- |
| Mobile client        | React Native + Expo (TypeScript)                                       |
| Mobile v1 capability | Full: capture, read, search, **edit**, delete                          |
| v1 feature scope     | Sync + keyword search + semantic search + brain-map graph (everything) |
| Storage              | S3 (markdown + sidecars). **No DynamoDB.**                             |
| Compute              | Single AWS Lambda behind a REST API Gateway (`{proxy+}`)               |
| Classification model | `claude-haiku-4-5` via Anthropic API (configurable to Sonnet)          |
| Embeddings           | Amazon Bedrock — Titan Text Embeddings v2 (1024-dim)                   |
| Full-text search     | MiniSearch (pure TS, runs on-device)                                   |
| Graph rendering      | react-force-graph / d3-force in the app                                |
| Note IDs             | ULID, stable for the life of the note                                  |
| Languages            | TypeScript for Lambda, shared core, and app. **CLI in Go** (see note). |

> **Decision change (2026-07-06):** the CLI is built in **Go**, not TypeScript.
> The app is React Native and must stay TS, so `core` is no longer literally
> "written once" — the CLI reimplements the client-side sync/search/graph logic
> in Go and talks to the Lambda over plain HTTP. Accepted trade-off: a single
> static `brain` binary + Go as a learning target, at the cost of duplicating
> client logic between the Go CLI and the TS app. There is no hard byte-compat
> trap (the CLI mostly consumes server-derived manifest/embeddings/graph;
> `sha256` and JSON agree across languages).

Prior art: an existing `obsidian-ingest` project already implements the classify → markdown pipeline locally (Haiku classification producing title/folder/tags/summary/related, YAML frontmatter, wikilinks, filename-collision handling, folder-aware filing that prefers existing vault folders). Port that logic into the Lambda rather than rewriting from scratch.

---

## 3. Repository Layout (monorepo)

```
second-brain/
  packages/
    core/          # shared TS: schemas, sync engine, search, graph — no I/O assumptions
    lambda/        # ingest/edit API, manifest + embeddings + graph maintenance
    cli/           # thin client over core (Node fs adapter)
    app/           # Expo app (expo-file-system adapter)
  infra/           # IaC (CDK or SAM) for bucket, Lambda, REST API Gateway, IAM
  docs/
```

`core` must be platform-agnostic: it receives a `FileStore` interface (read/write/delete/list local files) and an `ApiClient` interface, implemented differently by CLI (Node `fs`) and app (`expo-file-system`). This is the single most important structural decision — sync, search, and graph logic are written once.

```typescript
interface FileStore {
  read(path: string): Promise<string | null>;
  write(path: string, content: string): Promise<void>;
  delete(path: string): Promise<void>;
  list(): Promise<string[]>;
}
```

---

## 4. S3 Bucket Layout

```
bucket/
  notes/<Folder>/<slugified-title>.md    # Obsidian-compatible notes
  manifest.json                          # sync index (schema §5)
  embeddings.json                        # { [noteId]: number[] }  (1024-dim)
  graph.json                             # precomputed edges (schema §7)
```

- Bucket is private; versioning ON (cheap undo for a personal vault).
- Obsidian Remotely Save may be pointed at `notes/` for desktop viewing.

---

## 5. Data Schemas

### 5.1 Manifest (`manifest.json`)

```typescript
interface Manifest {
  version: 1;
  updatedAt: string; // ISO timestamp of last write
  notes: Record<string, ManifestEntry>; // keyed by note ID (ULID)
}

interface ManifestEntry {
  id: string; // ULID, never changes across rename/move
  key: string; // S3 key, e.g. "notes/Projects/cli-auto-sort.md"
  hash: string; // sha256 of file content — the change detector
  size: number; // bytes
  createdAt: string;
  modifiedAt: string;
  title: string; // denormalized for instant UI
  folder: string;
  tags: string[];
}
```

Purpose: one small GET answers "what exists and what changed." Denormalized title/folder/tags let clients render lists, tag filters, and title search before any note bodies download.

### 5.2 Note file format

```markdown
---
id: 01J8ZK3V9GQ4T2M7XN5PW6RB8D
title: A CLI that auto-sorts notes
created: 2026-07-06T14:32:00Z
tags: [idea, obsidian, node]
summary: Build a small ingest tool that classifies and files thoughts.
---

<original thought text, lightly cleaned>

Related: [[Personal Knowledge Management]] · [[Automation]]
```

Rules:

- `id` in frontmatter is mandatory — files are self-describing.
- Wikilinks are written as titles (Obsidian-compatible) but **resolved by ID at index time** in clients: at index build, map title → id; if a linked title doesn't resolve, treat as an unresolved link (render non-tappable, exclude from graph edges).
- Filename = slugified title; on collision append `-2`, `-3`, …
- Nothing custom goes in the markdown. Embeddings/graph data live only in sidecars.

### 5.3 Embeddings sidecar (`embeddings.json`)

`{ [noteId: string]: number[] }` — Titan v2, 1024 dims, embedding computed over `title + "\n" + body`. Re-embed on every edit.

---

## 6. API (single Lambda, REST API Gateway)

Auth: every request requires header `x-api-key: <personal key>` checked against an environment/SSM value. Reject otherwise with 401. Rate limiting unnecessary (single user), but cap body size at ~32 KB.

| Method & path           | Behavior                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /notes`           | **Capture.** Body `{ text }`. Classify with Haiku (title, folder, tags, summary, related — reuse obsidian-ingest prompt, including passing existing folder list so it prefers existing folders). Write markdown to S3, compute embedding, update `manifest.json`, `embeddings.json`, `graph.json`. Return the full `ManifestEntry` + note body.             |
| `PUT /notes/:id`        | **Edit.** Body `{ content, baseHash }`. If `baseHash` ≠ current manifest hash → 409 (stale edit; client must re-sync and re-apply). Otherwise write file, recompute hash, re-embed, update manifest + embeddings + graph. Title/tags/folder are re-parsed from the submitted frontmatter; if title changed, move the S3 object (new key), keep the same ID. |
| `DELETE /notes/:id`     | Remove note file, manifest entry, embedding, and its graph edges.                                                                                                                                                                                                                                                                                           |
| `GET /manifest`         | Return `manifest.json` (support `If-None-Match`/ETag for cheap polling).                                                                                                                                                                                                                                                                                    |
| `GET /notes/:id`        | Return raw markdown.                                                                                                                                                                                                                                                                                                                                        |
| `POST /notes/batch-get` | Body `{ ids: string[] }` → `{ [id]: content }`. Used by sync to fetch changed notes in one round trip.                                                                                                                                                                                                                                                      |
| `GET /embeddings`       | Return `embeddings.json`.                                                                                                                                                                                                                                                                                                                                   |
| `GET /graph`            | Return `graph.json`.                                                                                                                                                                                                                                                                                                                                        |
| `POST /search/embed`    | Body `{ query }` → `{ vector }`. Embeds a search query via Bedrock so clients can run semantic search locally. This is the **only** network call in the search path.                                                                                                                                                                                        |

Implementation notes:

- Manifest/embeddings/graph updates are read-modify-write. Use S3 conditional writes (`If-Match` on ETag) with one retry, since Remotely Save could theoretically race (§9).
- Classification failure → 502 with the model error surfaced; do not write partial state. Order of writes: note file first, then sidecars; a crash between them is repaired by the rebuild command (§11).

---

## 7. Graph (brain map) edge generation

Runs in the Lambda after any write/edit/delete; full recompute is fine at personal scale (thousands of notes = trivial).

```typescript
interface GraphFile {
  version: 1;
  updatedAt: string;
  edges: Edge[];
}
interface Edge {
  source: string; // note ID
  target: string; // note ID
  kind: 'link' | 'tag' | 'semantic';
  weight: number; // link: 1.0 · tag: 0.3 per shared tag (cap 0.9) · semantic: cosine score
}
```

Edge sources:

1. **link** — explicit `[[wikilinks]]` resolved title→ID (unresolved links produce no edge).
2. **tag** — notes sharing ≥1 tag; weight 0.3 × shared-tag count, capped at 0.9.
3. **semantic** — cosine similarity ≥ **0.75** (make threshold configurable via env var; expect tuning). Cap semantic edges at **top 5 per note** to prevent hairballs.

Deduplicate: if a link edge exists between two notes, drop the tag/semantic edges between them (keep the strongest kind only: link > semantic > tag).

Client rendering rules (app):

- Default view is the **local graph**: selected note + 2 hops. Whole-vault view exists but is secondary — full-graph hairballs are what make Obsidian mobile's graph useless.
- Edge kind → visual: link = solid, tag = dashed, semantic = dotted/translucent. Node size ∝ degree. Tap node → open note; long-press → recenter graph.
- Use react-force-graph (or d3-force in a WebView if RN perf disappoints). Precomputed edges come from `graph.json` via sync; layout is computed on-device.

---

## 8. Sync engine (`core/sync.ts`) — the load-bearing module

State: local mirror of `notes/` + a locally persisted copy of the last-applied manifest.

Algorithm (pull):

1. `GET /manifest` (with ETag; 304 → done).
2. Diff remote manifest vs local state by ID:
   - remote ID missing locally → **download** (collect for batch-get)
   - hash differs → **download**
   - local ID absent from remote → **delete locally**
3. `POST /notes/batch-get` for the collected IDs; write files via `FileStore`.
4. Fetch `embeddings.json` and `graph.json` **only if** manifest `updatedAt` advanced.
5. Persist new manifest as local state. Emit progress events (UI progress bar uses `size`).

Push (edits/creates/deletes made in the app):

- All mutations go through the API immediately when online (the API is the writer; there is no direct-to-S3 push).
- **Offline queue**: mutations are appended to a durable local queue (`expo-file-system` / JSON file for CLI). On reconnect, flush in order. Creates are conflict-free (append-only). Edits carry `baseHash`; on 409, surface a conflict to the user: show local vs remote, let them choose or re-apply (no auto-merge; audience of one).

Concurrency: single sync at a time (mutex); capture is allowed during sync.

---

## 9. Conflict & multi-writer policy

- Primary writers: the Lambda (via app/CLI). Secondary possible writer: Obsidian desktop via Remotely Save on the same bucket.
- Policy: **last-writer-wins per file**, detected via manifest hash. If Remotely Save writes a note directly, the manifest becomes stale; the **rebuild command** (§11) reconciles. Acceptable trade-off for a single user; do not build CRDTs.
- Recommendation in docs: treat Obsidian desktop as read-mostly, or run rebuild after desktop editing sessions.

---

## 10. Search (`core/search.ts`) — all on-device

1. **Instant layer** — prefix/exact match over manifest titles + tags. Zero setup, available right after manifest sync.
2. **Full-text** — MiniSearch over `{ id, title, tags, body }` with field boosts (title 3×, tags 2×, body 1×), `prefix: true`, `fuzzy: 0.2`. Build the index at app start from local files (tens of ms for thousands of notes); incrementally `add`/`replace`/`discard` docs as sync applies changes. **Do not persist the index** — rebuild is cheap.
3. **Semantic** — `POST /search/embed` for the query vector, then brute-force cosine similarity against local `embeddings.json` (a few thousand 1024-dim vectors = milliseconds in JS). Works offline in degraded mode (skip semantic, keyword only).
4. **Hybrid ranking** — run keyword + semantic in parallel; merge with Reciprocal Rank Fusion: `score(d) = Σ 1/(60 + rank_i(d))`. Return top 20 with match-kind badges (keyword/semantic/both).

---

## 11. CLI (`packages/cli`) — Go

A standalone **Go** program (single static `brain` binary; standard library
only where practical). It reimplements the client-side pieces of `core` in Go —
a `FileStore` over the OS filesystem, sync diff, keyword + semantic search, RRF,
wikilink resolution, graph consumption, offline queue — and talks to the Lambda
over plain HTTP with the `x-api-key` header. Commands:

```
brain capture "<text>"        # POST /notes (also accepts stdin)
brain sync                     # pull sync
brain search "<query>" [--semantic-only|--keyword-only]
brain open <id|title>          # print note (or $EDITOR)
brain edit <id>                # open in $EDITOR, PUT on save
brain rm <id>
brain rebuild                  # admin: rebuild manifest/embeddings/graph from bucket markdown
brain doctor                   # sanity checks: auth, manifest vs local drift, orphaned embeddings
```

`rebuild` runs client-side against S3 with admin credentials (or as a Lambda admin route): list `notes/**`, parse frontmatter, recompute hashes → new manifest; re-embed anything missing; recompute graph. This is the recovery path that makes every sidecar disposable — it must exist and be tested.

---

## 12. Expo app (`packages/app`)

Screens (React Navigation, bottom tabs):

1. **Capture** (default tab) — a text box and a send button. Opens focused with keyboard up. Success → toast with classified title/folder, box clears. Works offline via queue. Also register as an iOS/Android **share-sheet target** so text can be captured from any app.
2. **Search / Browse** — search bar (hybrid search as you type, debounced 200 ms), results list with title/folder/tags/snippet; below the bar when empty: recent notes + tag chips (from manifest).
3. **Note view** — rendered markdown (`react-native-markdown-display` + a wikilink preprocessor that turns `[[Title]]` into tappable in-app links resolved by ID); backlinks section (computed from graph link-edges); buttons: edit, show in graph, delete.
4. **Editor** — plain-text markdown editor (v1: a decent TextInput with monospace font is fine; no WYSIWYG). Save → `PUT` with `baseHash`; 409 → conflict screen (local vs remote side-by-side, pick one).
5. **Graph** — local graph of selected note (2 hops), per §7 rendering rules; a toggle for full-vault view.

App-level: sync on foreground + pull-to-refresh; sync status indicator; settings screen (API URL, API key stored in `expo-secure-store`, semantic threshold display).

Distribution: personal use — Expo development build / internal distribution or TestFlight. No app-store polish required.

---

## 13. Infra & security checklist

- [ ] Private S3 bucket, versioning enabled, lifecycle rule to expire old versions after 90 days.
- [ ] Lambda (Node 20, TS bundled via esbuild) with IAM scoped to this bucket + `bedrock:InvokeModel` for Titan embed only.
- [ ] REST API Gateway with a `{proxy+}` catch-all, `AuthorizationType.NONE` (auth handled in-code via `x-api-key`; API Gateway's native API-key/usage-plan feature is not used). Light stage throttling as cost insurance. _(Decision 2026-07-06: chose REST API Gateway over a Function URL.)_
- [ ] Anthropic API key + personal API key in SSM Parameter Store (SecureString), read at cold start.
- [ ] CloudWatch logs with 30-day retention; log classification failures with the raw model output.
- [ ] Budget alarm at $5/month (everything here should be ≈ $0 + Anthropic usage).

---

## 14. Build order (each phase ends runnable & tested)

**Phase 0 — Skeleton.** Monorepo (pnpm workspaces), `core` package with schemas + `FileStore` interface, infra stack deploying bucket + hello-world Lambda. ✅ _Done when: `curl` with API key returns 200; without, 401._

**Phase 1 — Ingest.** Port obsidian-ingest classification into `POST /notes`; write note + maintain manifest, embeddings, graph. ✅ _Done when: three POSTs produce valid Obsidian-openable markdown in S3, a correct manifest, 3 embeddings, and expected edges (test with two notes sharing a tag)._

**Phase 2 — Sync + CLI read path.** `core/sync.ts`, `brain sync`, `brain search` (keyword only), `brain open`. ✅ _Done when: fresh machine → `brain sync` mirrors the bucket; a new POST followed by sync downloads exactly one file._

**Phase 3 — Full search.** `/search/embed`, semantic + RRF hybrid in core, wired into CLI. ✅ _Done when: a conceptual query with zero keyword overlap returns the right note via semantic ranking._

**Phase 4 — Write path.** `PUT`/`DELETE`, `brain edit`/`brain rm`, offline queue in core, 409 staleness path, `brain rebuild` + `brain doctor`. ✅ _Done when: an edit with a stale baseHash 409s; rebuild from bucket reproduces byte-identical manifest._

**Phase 5 — App: capture + read.** Expo scaffold, secure-store settings, Capture tab (incl. share sheet), sync on foreground, Search/Browse, Note view with tappable wikilinks + backlinks. ✅ _Done when: thought captured from phone appears in Obsidian desktop via Remotely Save, and app search finds it._

**Phase 6 — App: edit + graph.** Editor with conflict screen; Graph tab per §7. ✅ _Done when: local 2-hop graph renders <1 s for a 1k-note vault on device; edits from phone round-trip correctly._

**Phase 7 — Polish (optional).** Tag management, folder browser, note templates, nightly full graph recompute, embedding model swap experiment.

---

## 15. Testing expectations

- `core` gets real unit tests: sync diff logic (new/changed/deleted matrices), RRF merging, wikilink parsing + ID resolution, edge generation (dedup + thresholds), offline queue replay order.
- Lambda gets integration tests against localstack or a dev bucket: full POST→manifest→embedding→graph invariants; 409 path; rebuild idempotency (run twice → identical output).
- Golden-file test: a fixed input thought + mocked classifier output must produce a byte-exact markdown file (protects Obsidian compatibility from regressions).

## 16. Explicit non-goals (v1)

- Multi-user anything, auth beyond one API key, sharing.
- CRDT/merge resolution beyond last-writer-wins + 409.
- Vector database, OpenSearch, or any server-side search.
- WYSIWYG editing, image/attachment support (text notes only in v1).
- Publishing Obsidian plugins — Obsidian integrates purely via Remotely Save on the bucket.

## 17. Known open questions (implementer may decide, document the choice)

- Slug collision vs. title rename interplay: on rename, whether to keep the old slug (stable URL-ish keys) or re-slug (cleaner names). Suggested: re-slug + S3 move, since IDs carry identity anyway.
- Exact semantic-edge threshold (start 0.75) and per-note edge cap (start 5) — tune against the real vault.
- Whether `GET /manifest` polling or a `Last-Modified` HEAD check is friendlier for app-foreground sync; either is fine.
