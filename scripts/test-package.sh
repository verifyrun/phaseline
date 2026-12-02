#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
archive=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
consumer=$(mktemp -d)
trap 'rm -rf "$consumer"' EXIT
cd "$consumer"
echo '{"private":true,"type":"module"}' > package.json
npm install --offline --ignore-scripts --no-audit --no-fund "$archive"
pkg="$consumer/node_modules/@verifyrun/phaseline"
test "$(node_modules/.bin/phaseline --version)" = "$(node -p "require('$root/package.json').version")"
(cd "$pkg" && node "$root/scripts/run-checks.mjs")
# The frozen outside examiner drives the installed command: 75 decisions and three comparisons.
python3 "$root/tests/independent-decisions.py" "$consumer/node_modules/.bin/phaseline"
cp "$root/tests/types.ts" "$root/tests/compare-consumer.ts" "$root/tests/compare-unsafe.ts" \
  "$root/tests/tsconfig.json" "$root/tests/tsconfig.unsafe.json" \
  "$root/tests/output-shapes.mjs" "$root/tests/property.mjs" .
tsc="$root/node_modules/typescript/bin/tsc"
node "$tsc" -p tsconfig.json
# The strict consumer also runs against the installed package: a guarantee added and withdrawn in
# both directions, a changed guarantee, an equivalent rewording and an owner-only change.
node "$tsc" -p tsconfig.json --noEmit false --outDir built
node built/compare-consumer.js
# The narrowing the earlier types allowed must not compile against the installed types.
node "$root/scripts/expect-rejected.mjs" "$tsc" tsconfig.unsafe.json compare-unsafe.ts
# Every generated compare and decide result is one of the declared shapes, and each is reached.
node output-shapes.mjs
ln -s "$root/node_modules/fast-check" node_modules/fast-check
node property.mjs
