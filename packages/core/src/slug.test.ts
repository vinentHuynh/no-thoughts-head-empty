import { describe, expect, it } from 'vitest';
import { slugify, uniqueSlug } from './slug.js';
import { sha256Hex } from './hash.js';

describe('slugify', () => {
  it('lowercases and hyphenates', () => {
    expect(slugify('A CLI that auto-sorts notes')).toBe(
      'a-cli-that-auto-sorts-notes',
    );
  });

  it('strips accents and punctuation', () => {
    expect(slugify('Café — déjà vu!')).toBe('cafe-deja-vu');
  });

  it('falls back to "untitled" for empty results', () => {
    expect(slugify('   ')).toBe('untitled');
    expect(slugify('!!!')).toBe('untitled');
  });
});

describe('uniqueSlug', () => {
  it('returns the base slug when free', () => {
    expect(uniqueSlug('My Note', new Set())).toBe('my-note');
  });

  it('appends -2, -3 on collision', () => {
    const taken = new Set(['my-note', 'my-note-2']);
    expect(uniqueSlug('My Note', taken)).toBe('my-note-3');
  });
});

describe('sha256Hex', () => {
  it('matches the known digest of the empty string', async () => {
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('is stable and content-sensitive', async () => {
    expect(await sha256Hex('hello')).toBe(await sha256Hex('hello'));
    expect(await sha256Hex('hello')).not.toBe(await sha256Hex('hellp'));
  });
});
