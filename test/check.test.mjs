import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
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

// CLI entry-point detection: symlinked bin and unusual paths must still run.
const CLI = fileURLToPath(new URL('../bin/static-link-check.mjs', import.meta.url));
const broken = () => site({ 'index.html': '<a href="/nope/">x</a>' });

function runCli(script, dist) {
  return spawnSync(process.execPath, [script, dist], { encoding: 'utf8' });
}

test('CLI run through a symlink exits non-zero on a broken link', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slc-bin-'));
  const link = path.join(dir, 'static-link-check');
  symlinkSync(CLI, link);
  const r = runCli(link, broken());
  assert.equal(r.status, 1);
  assert.match(r.stderr, /broken internal link/);
});

test('CLI run from a path with a space and non-ASCII exits non-zero', () => {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'slc-sp-')), 'my tool é');
  mkdirSync(dir);
  const copy = path.join(dir, 'static-link-check.mjs');
  copyFileSync(CLI, copy);
  const r = runCli(copy, broken());
  assert.equal(r.status, 1);
  assert.match(r.stderr, /broken internal link/);
});
