#!/usr/bin/env bash
# Side-by-side contact sheet: scripts/sheet.sh out.jpg a.png b.png ... (each scaled to 390 px wide, hstacked)
set -euo pipefail
out=$1; shift
args=(); filt=""; i=0
for f in "$@"; do args+=(-i "$f"); filt+="[$i:v]scale=390:-2,pad=400:ih:5:0:black[v$i];"; i=$((i+1)); done
inputs=""; for ((j=0;j<i;j++)); do inputs+="[v$j]"; done
ffmpeg -v error -y "${args[@]}" -filter_complex "${filt}${inputs}hstack=inputs=$i" -q:v 3 "$out"
echo "$out"
