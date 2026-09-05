/**
 * Data schemas for the second-brain vault (AGENT.md §5, §7).
 *
 * Markdown files in S3 are the sole source of truth. Everything in this file
 * that is NOT the note markdown itself (manifest, embeddings, graph) is derived
 * data that must be regenerable from the markdown alone (the `rebuild` command).
 */

/** S3 key of the sync index. */
export const MANIFEST_KEY = 'manifest.json';
/** S3 key of the embeddings sidecar. */
export const EMBEDDINGS_KEY = 'embeddings.json';
/** S3 key of the precomputed graph edges. */
export const GRAPH_KEY = 'graph.json';
/** Prefix under which Obsidian-compatible notes live. */
export const NOTES_PREFIX = 'notes/';

/** Titan Text Embeddings v2 dimensionality. */
export const EMBEDDING_DIM = 1024;

// ---------------------------------------------------------------------------
// Manifest (§5.1)
// ---------------------------------------------------------------------------

/**
 * One small GET answers "what exists and what changed." Denormalized
 * title/folder/tags let clients render lists and title search before any
 * note bodies download.
 */
export interface Manifest {
  version: 1;
  /** ISO timestamp of last write. */
  updatedAt: string;
  /** Keyed by note ID (ULID). */
  notes: Record<string, ManifestEntry>;
}

export interface ManifestEntry {
  /** ULID, never changes across rename/move. */
  id: string;
  /** S3 key, e.g. "notes/Projects/cli-auto-sort.md". */
  key: string;
  /** sha256 of file content — the change detector. */
  hash: string;
  /** bytes */
  size: number;
  createdAt: string;
  modifiedAt: string;
  /** denormalized for instant UI */
  title: string;
  folder: string;
  tags: string[];
}

// ---------------------------------------------------------------------------
// Note frontmatter (§5.2)
// ---------------------------------------------------------------------------

/**
 * Parsed YAML frontmatter of a note file. `id` is mandatory — files are
 * self-describing. Nothing custom goes in the markdown; embeddings/graph data
 * live only in sidecars.
 */
export interface NoteFrontmatter {
  /** ULID */
  id: string;
  title: string;
  /** ISO timestamp */
  created: string;
  tags: string[];
  summary: string;
}

/** A note fully materialized in memory: frontmatter + raw body + wikilinks. */
export interface ParsedNote {
  frontmatter: NoteFrontmatter;
  /** The markdown body below the frontmatter (excludes the `---` fences). */
  body: string;
  /** Wikilink targets as written (titles), in document order, de-duplicated. */
  wikilinks: string[];
}

// ---------------------------------------------------------------------------
// Embeddings sidecar (§5.3)
// ---------------------------------------------------------------------------

/**
 * `{ [noteId]: number[] }` — Titan v2, 1024 dims, embedding computed over
 * `title + "\n" + body`. Re-embed on every edit.
 */
export type Embeddings = Record<string, number[]>;

// ---------------------------------------------------------------------------
// Graph (§7)
// ---------------------------------------------------------------------------

export type EdgeKind = 'link' | 'tag' | 'semantic';

export interface Edge {
  /** note ID */
  source: string;
  /** note ID */
  target: string;
  kind: EdgeKind;
  /** link: 1.0 · tag: 0.3 per shared tag (cap 0.9) · semantic: cosine score */
  weight: number;
}

export interface GraphFile {
  version: 1;
  updatedAt: string;
  edges: Edge[];
}
