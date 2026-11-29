#!/usr/bin/env bash
# Regenerate the README screenshots in docs/media/ (small JPEGs): every theme on the desktop panel and
# on the phone layout, plus one phone before/after pair. Needs ffmpeg on PATH.
#   scripts/readme-media.sh <before-checkout-for-the-pair (optional)>
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/lk-media.XXXXXX")
out="$here/docs/media"
mkdir -p "$out"
for th in talk canvas dash glass terminal paper synth; do
  node "$here/scripts/capture.mjs" page "$tmp/desk-$th.png" "index.html?capture&scenario=parallel-research&theme=$th&t=22.4" 1200 760 --full >/dev/null
  ffmpeg -v error -y -i "$tmp/desk-$th.png" -vf "scale=1000:-2" -q:v 4 "$out/theme-$th.jpg"
done
specs=()
for th in talk canvas dash glass terminal paper synth; do specs+=("ci-triage:$th:23"); done
node "$here/scripts/phone-shots.mjs" "$tmp/phone" "${specs[@]}" >/dev/null
for th in talk canvas dash glass terminal paper synth; do
  ffmpeg -v error -y -i "$tmp/phone/ci-triage-$th-0023.png" -vf "scale=390:-2" -q:v 4 "$out/phone-$th.jpg"
done
if [ "${1:-}" != "" ]; then
  node "$here/scripts/phone-shots.mjs" "$tmp/before" --root="$1" ci-triage:canvas:12.4 >/dev/null
  node "$here/scripts/phone-shots.mjs" "$tmp/after" ci-triage:canvas:12.4 >/dev/null
  ffmpeg -v error -y -i "$tmp/before/ci-triage-canvas-12.4.png" -i "$tmp/after/ci-triage-canvas-12.4.png" \
    -filter_complex "[0:v]scale=390:-2,pad=410:ih:0:0:black[a];[1:v]scale=390:-2[b];[a][b]hstack" -q:v 4 "$out/phone-before-after.jpg"
fi
du -ch "$out"/*.jpg | tail -1
