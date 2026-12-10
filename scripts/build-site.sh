#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$root"
mkdir -p site/ocr/core site/ocr/lang
cp index.html style.css app.mjs rhythm.mjs live.mjs song.mjs site/
pack() {
  local name="$1" dir="$2" tarball
  mkdir -p "$tmp/$dir"
  tarball="$(cd "$tmp/$dir" && npm pack --silent "$name")"
  tar -xzf "$tmp/$dir/$tarball" -C "$tmp/$dir"
}
pack tesseract.js@6.0.1 js
pack tesseract.js-core@6.0.0 core
pack @tesseract.js-data/eng@1.0.0 lang
cp "$tmp/js/package/dist/tesseract.min.js" "$tmp/js/package/dist/worker.min.js" site/ocr/
cp "$tmp/core/package"/tesseract-core*.wasm.js site/ocr/core/
cp "$tmp/core/package"/tesseract-core*.wasm site/ocr/core/
cp "$tmp/lang/package/4.0.0_best_int/eng.traineddata.gz" site/ocr/lang/
mkdir -p site/ocr/licenses
for p in js core lang; do
  for f in "$tmp/$p/package"/LICENSE* "$tmp/$p/package"/NOTICE*; do
    if [ -f "$f" ]; then cp "$f" "site/ocr/licenses/$p-$(basename "$f")"; fi
  done
done
printf '%s\n' 'Tesseract.js 6.0.1 — Apache-2.0 — https://github.com/naptha/tesseract.js' 'Tesseract.js-core 6.0.0 — Apache-2.0 — https://github.com/naptha/tesseract.js-core' 'English trained data @tesseract.js-data/eng 1.0.0 — Apache-2.0 — https://github.com/naptha/tessdata' > site/ocr/licenses/THIRD-PARTY.txt
test -s site/ocr/worker.min.js
test -s site/ocr/core/tesseract-core-simd-lstm.wasm.js
test -s site/ocr/lang/eng.traineddata.gz
