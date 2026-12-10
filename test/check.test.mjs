import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check } from '../bin/static-link-check.mjs';

// "é" as one code point (NFC) vs "e" + combining accent (NFD).
const NFC = 'café';
const NFD = 'café';

function site(files) {
  const d = mkdtempSync(path.join(tmpdir(), 'slc-'));
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    writeFileSync(path.join(d, p), body);
  }
  return d;
}

test('valid link, directory index and percent-encoded path pass', () => {
  const d = site({
    'index.html': `<a href="/about/">a</a><a href="/${encodeURIComponent(NFC)}/">c</a>`,
    'about/index.html': '<p>about</p>',
    [`${NFC}/index.html`]: '<p>cafe</p>',
  });
  assert.deepEqual(check(d).errors, []);
});

test('missing page is a broken link', () => {
  const d = site({ 'index.html': '<a href="/nope/">x</a>' });
  assert.match(check(d).errors[0], /broken internal link \/nope\//);
});

test('link that only resolves after normalization is its own failure', () => {
  const d = site({
    'index.html': `<a href="/${encodeURIComponent(NFD)}/">x</a>`,
    [`${NFC}/index.html`]: '<p>cafe</p>',
  });
  assert.match(check(d).errors[0], /normalization-mismatched link/);
});

test('--require and --min-redirects', () => {
  const d = site({ 'index.html': '<p>x</p>', '.htaccess': 'Redirect /a /b\n' });
  assert.equal(check(d, { require: ['404.html'] }).errors.length, 1);
  assert.equal(check(d, { minRedirects: 2 }).errors.length, 1);
  assert.deepEqual(check(d, { minRedirects: 1 }).errors, []);
});
