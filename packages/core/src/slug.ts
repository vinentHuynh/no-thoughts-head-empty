/**
 * Filename slugification (AGENT.md §5.2): filename = slugified title; on
 * collision append `-2`, `-3`, … Kept pure and dependency-free so it produces
 * byte-identical results on every platform (protects the golden-file test).
 */

/** Slugify a note title into a filesystem/S3-safe basename (no extension). */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    // strip combining marks left by NFKD (é -> e)
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'untitled';
}

/**
 * Pick a collision-free slug given the set of basenames already taken (without
 * extension). Appends `-2`, `-3`, … per §5.2.
 */
export function uniqueSlug(title: string, taken: ReadonlySet<string>): string {
  const base = slugify(title);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
