# static-link-check

A pre-deploy internal link checker for a built static site (`dist/`), with one
check most link checkers lack: **Unicode normalization mismatches**.

## The problem it catches

A page whose file name contains non-ASCII text (Bengali, accented Latin, ...)
can be stored on disk in one Unicode form (NFC) while a link to it is written
in another (NFD). They look identical on screen. Apache and nginx compare
paths as raw bytes, so on the server that link is a 404. Most link checkers
normalize for you and report the link as fine. This one reports it as a
separate failure: `normalization-mismatched link`.

## Use

```sh
node bin/static-link-check.mjs dist
node bin/static-link-check.mjs dist --require 404.html --require .htaccess --min-redirects 30
```

It reads every `href`/`src` that starts with `/`, percent-decodes it, and
checks it against the filesystem (a directory counts if it holds `index.html`).
Exit code 1 and a list of problems on failure, one `OK` line otherwise.

Optional assertions: `--require <file>` (must exist in the output) and
`--min-redirects <n>` (`.htaccess` must hold at least n `Redirect` lines, a
guard against shipping a site that lost its old-URL redirects).

## Test

```sh
npm test    # node:test, no dependencies
```

External links are not checked. Node 18+.

Run it on Linux or in CI. macOS file systems look names up regardless of Unicode
normalization, so there the mismatch check cannot fire.

For general link checking (external URLs, anchors, many formats) use a full tool
such as [lychee](https://github.com/lycheeverse/lychee). This one does one narrow
job that those tools smooth over.

## Origin

Extracted from the pre-deploy check of a static site with non-ASCII file names,
where normalization-mismatched names made correct-looking links return 404.
