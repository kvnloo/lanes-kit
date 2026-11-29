#!/usr/bin/env bash
# Per-theme contact sheets of the phone shots: scripts/sheets-after.sh <pairsDir> <kind:after|before>
set -euo pipefail
d=$1; kind=${2:-after}
here=$(cd "$(dirname "$0")" && pwd)
for th in talk canvas dash glass terminal paper synth; do
  bash "$here/sheet.sh" "$d/sheet-$kind-$th.jpg" \
    "$d/$kind/ci-triage-$th-12.4.png" "$d/$kind/ci-triage-$th-15.9.png" "$d/$kind/ci-triage-$th-0023.png" \
    "$d/$kind/parallel-research-$th-12.4.png" "$d/$kind/parallel-research-$th-22.4.png" "$d/$kind/parallel-research-$th-0029.png" >/dev/null
done
ls "$d"/sheet-$kind-*.jpg
