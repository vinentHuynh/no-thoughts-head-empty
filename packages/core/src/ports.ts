/**
 * Ports (interfaces) that `core` depends on but does not implement.
 *
 * This is the single most important structural decision (AGENT.md §3): sync,
 * search and graph logic are written once against these interfaces and wired
 * to concrete adapters by each client — CLI (Node `fs`) and app
 * (`expo-file-system`).
 */

import type {
  Embeddings,
  GraphFile,
  Manifest,
  ManifestEntry,
} from './schemas.js';

/**
 * A flat local mirror of the vault. Paths are S3-relative keys, e.g.
 * "notes/Projects/cli-auto-sort.md".
 */
export interface FileStore {
  /** Returns file contents, or null if the path does not exist. */
  read(path: string): Promise<string | null>;
  write(path: string, content: string): Promise<void>;
  delete(path: string): Promise<void>;
  /** Every path currently present in the mirror. */
  list(): Promise<string[]>;
}

/** The note body returned alongside a manifest entry on capture. */
export interface CaptureResult {
  entry: ManifestEntry;
  body: string;
}

/**
 * The network surface of the single Lambda (AGENT.md §6). Clients never talk
 * to S3 directly; every mutation flows through here. Implementations attach the
 * `x-api-key` header and handle transport.
 */
export interface ApiClient {
  /** POST /notes — classify + file a raw thought. */
  capture(text: string): Promise<CaptureResult>;
  /** PUT /notes/:id — edit; throws {@link StaleEditError} on a 409. */
  edit(id: string, content: string, baseHash: string): Promise<ManifestEntry>;
  /** DELETE /notes/:id */
  remove(id: string): Promise<void>;
  /**
   * GET /manifest. `etag` enables cheap polling; a 304 resolves to
   * `{ notModified: true }`.
   */
  getManifest(
    etag?: string,
  ): Promise<
    | { notModified: true }
    | { notModified: false; manifest: Manifest; etag: string | undefined }
  >;
  /** GET /notes/:id — raw markdown. */
  getNote(id: string): Promise<string>;
  /** POST /notes/batch-get — fetch many changed notes in one round trip. */
  batchGet(ids: string[]): Promise<Record<string, string>>;
  /** GET /embeddings */
  getEmbeddings(): Promise<Embeddings>;
  /** GET /graph */
  getGraph(): Promise<GraphFile>;
  /** POST /search/embed — embed a query vector for local semantic search. */
  embedQuery(query: string): Promise<number[]>;
}

/** Thrown by {@link ApiClient.edit} when the server rejects a stale baseHash. */
export class StaleEditError extends Error {
  constructor(
    public readonly id: string,
    /** The current server-side content, if the response included it. */
    public readonly remoteContent?: string,
  ) {
    super(`Stale edit for note ${id}: baseHash did not match current manifest`);
    this.name = 'StaleEditError';
  }
}
