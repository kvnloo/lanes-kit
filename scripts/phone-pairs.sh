#!/usr/bin/env bash
# Before/after phone shots for every theme: 2 scenarios x 3 moments, 390x844 @2x.
#   scripts/phone-pairs.sh <beforeRoot> <outDir>
set -euo pipefail
before=$1; out=$2
here=$(cd "$(dirname "$0")/.." && pwd)
specs=()
for th in talk canvas dash glass terminal paper synth; do
  for m in ci-triage:12.4 ci-triage:15.9 ci-triage:23 parallel-research:12.4 parallel-research:22.4 parallel-research:29; do
    specs+=("${m%%:*}:$th:${m##*:}")
  done
done
node "$here/scripts/phone-shots.mjs" "$out/after" "${specs[@]}" > "$out/after.jsonl"
node "$here/scripts/phone-shots.mjs" "$out/before" --root="$before" "${specs[@]}" > "$out/before.jsonl"
echo "done: $(wc -l < "$out/after.jsonl") after, $(wc -l < "$out/before.jsonl") before"
