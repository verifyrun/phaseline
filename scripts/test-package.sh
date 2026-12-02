#!/usr/bin/env bash
# Install one packed archive into a newly created empty project and test what a consumer gets.
#   bash scripts/test-package.sh ARCHIVE.tgz
# The project directory is removed afterwards. Set PHASELINE_KEEP_CONSUMER=1 to keep it for
# inspection; its path is printed either way. A run never reuses or touches an earlier directory.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
archive=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
consumer=$(mktemp -d)
echo "consumer project: $consumer"
if [ -z "${PHASELINE_KEEP_CONSUMER:-}" ]; then trap 'rm -rf "$consumer"' EXIT; fi
cd "$consumer"
echo '{"private":true,"type":"module"}' > package.json
npm install --offline --ignore-scripts --no-audit --no-fund "$archive"
pkg="$consumer/node_modules/@verifyrun/phaseline"
cli="$consumer/node_modules/.bin/phaseline"
test "$("$cli" --version)" = "$(node -p "require('$root/package.json').version")"
(cd "$pkg" && node "$root/scripts/run-checks.mjs")
# What the archive ships: the approved license, the documented entry points, the samples the
# commands use, and nothing else.
node "$root/tests/package-contents.mjs" "$pkg" "$cli"

# Frozen outside examiners, run unmodified against the installed command. Their expectations are
# not edited to make a candidate pass.
python3 "$root/tests/independent-decisions.py" "$cli"
python3 "$root/tests/standalone-qualification/release-semantics.py" "$cli"
node "$root/tests/standalone-qualification/restart-consumer.mjs" "$cli"
python3 "$root/tests/standalone-qualification/two-edition-reader.py" "$cli"

# What the published 0.4.1 and 0.5.0-rc.54 commands printed, replayed byte for byte. A difference
# must be one tests/qualification/established.py names, in the way it names.
python3 "$root/tests/qualification/established.py" replay "$cli" "$root/tests/qualification/established-0.4.1.json"
python3 "$root/tests/qualification/established.py" replay "$cli" "$root/tests/qualification/established-0.5.0-rc.54.json"
# An independent reader of the grammar, and SQLite executing a rule in two editions.
python3 "$root/tests/qualification/examine.py" "$cli" --grammar 0.5
# One subject carried from a first edition into a second by separate processes sharing only files.
node "$root/tests/restart-v2-consumer.mjs" "$cli"

cp "$root/tests/types.ts" "$root/tests/compare-consumer.ts" "$root/tests/compare-unsafe.ts" \
  "$root/tests/tsconfig.json" "$root/tests/tsconfig.unsafe.json" \
  "$root/tests/standalone-qualification/old-types.mts" \
  "$root/tests/output-shapes.mjs" "$root/tests/contract-statements.mjs" "$root/tests/property.mjs" .
tsc="$root/node_modules/typescript/bin/tsc"
node "$tsc" -p tsconfig.json
# The strict consumer also runs against the installed package: a guarantee added and withdrawn in
# both directions, a changed guarantee, a retained one, an equivalent rewording and an owner-only change.
node "$tsc" -p tsconfig.json --noEmit false --outDir built
node built/compare-consumer.js
# The narrowing the earlier types allowed must not compile against the installed types: first the
# frozen negative example with the command its README gives, then both directions of the edit.
node "$root/scripts/expect-rejected.mjs" "$tsc" old-types.mts 7:TS2322 8:TS2769 -- \
  --strict --module nodenext --target es2022 old-types.mts
node "$root/scripts/expect-rejected.mjs" "$tsc" compare-unsafe.ts -- -p tsconfig.unsafe.json
# Every generated compare and decide result is one of the declared shapes, and each is reached.
node output-shapes.mjs
# CONTRACT.md, statement by statement: limits, names, witness order, exit codes and refusals.
node contract-statements.mjs "$cli"
ln -s "$root/node_modules/fast-check" node_modules/fast-check
node property.mjs
