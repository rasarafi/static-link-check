#!/usr/bin/env node
// Pre-deploy link checker for a built static site.
//
// Usage: static-link-check [dir] [--require <file>]... [--min-redirects <n>]
//
// Checks every root-relative href/src in the built HTML against the
// filesystem, the way a byte-comparing static host (Apache, nginx) would:
//  - percent-encoded paths are decoded first;
//  - a link that resolves ONLY after Unicode normalization (NFC/NFD) is
//    reported as its own failure ("normalization-mismatched link"), because
//    the host compares raw bytes and would answer 404 even though the link
//    looks fine on screen and passes checkers that normalize for you.
// Optional: --require <file> asserts a file exists in the output;
// --min-redirects <n> asserts <dir>/.htaccess has at least n Redirect lines.

import { readFileSync, readdirSync, existsSync, statSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export function check(dist, { require = [], minRedirects = 0 } = {}) {
  const errors = [];
  if (!existsSync(dist)) return { errors: [`${dist}/ does not exist`], pages: 0 };

  const htmlFiles = [];
  (function walk(d) {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      statSync(p).isDirectory() ? walk(p) : f.endsWith('.html') && htmlFiles.push(p);
    }
  })(dist);

  // A target resolves if it is a file, or a directory holding an index.html.
  const resolves = (t) =>
    existsSync(t) && (statSync(t).isDirectory() ? existsSync(path.join(t, 'index.html')) : true);

  for (const file of htmlFiles) {
    const html = readFileSync(file, 'utf8');
    for (const [, rawUrl] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
      if (rawUrl.startsWith('//')) continue; // protocol-relative: external
      let decoded;
      try {
        decoded = decodeURIComponent(rawUrl);
      } catch {
        errors.push(`${file}: malformed percent-encoding in link ${rawUrl}`);
        continue;
      }
      if (resolves(path.join(dist, decoded))) continue;
      const nfc = decoded.normalize('NFC');
      const nfd = decoded.normalize('NFD');
      if (
        (nfc !== decoded && resolves(path.join(dist, nfc))) ||
        (nfd !== decoded && resolves(path.join(dist, nfd)))
      ) {
        errors.push(
          `${file}: normalization-mismatched link ${rawUrl} (resolves only after Unicode normalization)`
        );
      } else {
        errors.push(`${file}: broken internal link ${rawUrl}`);
      }
    }
  }

  for (const f of require) {
    if (!existsSync(path.join(dist, f))) errors.push(`missing ${dist}/${f}`);
  }

  if (minRedirects > 0) {
    const ht = path.join(dist, '.htaccess');
    const n = existsSync(ht)
      ? (readFileSync(ht, 'utf8').match(/^(RedirectMatch|Redirect)\s/gm) || []).length
      : 0;
    if (n < minRedirects) errors.push(`.htaccess: expected >= ${minRedirects} redirect lines, found ${n}`);
  }

  return { errors, pages: htmlFiles.length };
}

function main(argv) {
  let dist = 'dist';
  const opts = { require: [], minRedirects: 0 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--require') opts.require.push(argv[++i]);
    else if (argv[i] === '--min-redirects') opts.minRedirects = Number(argv[++i]);
    else dist = argv[i];
  }
  const { errors, pages } = check(dist, opts);
  if (errors.length) {
    console.error(errors.join('\n'));
    console.error(`\nFAILED: ${errors.length} issue(s) across ${pages} pages`);
    process.exit(1);
  }
  console.log(`OK: ${pages} pages, links valid`);
}

function isEntryPoint() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) main(process.argv.slice(2));
