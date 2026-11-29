#!/usr/bin/env bash
# Screenshots for the v0.2.0 README in docs/media/: the context board (desktop, phone, "What the voice sees"), the
# jarvis theme (desktop, phone, the NEEDS YOU moment) and the three orb families side by side. Needs ffmpeg on PATH.
#   scripts/readme-media-v2.sh
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d "${TMPDIR:-/tmp}/lk-media2.XXXXXX")
out="$here/docs/media"
mkdir -p "$out"
cap() { node "$here/scripts/capture.mjs" page "$@" >/dev/null; }
jpg() { ffmpeg -v error -y -i "$1" -vf "$2" -q:v 3 "$3"; }

# context board (board v2), talk theme: desktop, phone, and the readout the voice sees
cap "$tmp/cb-d.png" "index.html?capture&scenario=context-board&theme=talk&t=26.4&paused" 1200 640
jpg "$tmp/cb-d.png" "scale=1000:-2" "$out/context-board-desktop.jpg"
cap "$tmp/cb-v.png" "index.html?capture&scenario=context-board&theme=talk&t=26.4&paused&dev=1" 1200 1000
jpg "$tmp/cb-v.png" "crop=620:900:580:20,scale=520:-2" "$out/voice-sees.jpg"
cap "$tmp/cb-p.png" "index.html?capture&scenario=context-board&theme=talk&t=26.4&paused" 390 844 --dpr=2
jpg "$tmp/cb-p.png" "scale=390:-2" "$out/context-board-phone.jpg"

# jarvis theme (the Jarvis design language): v1 feed and board v2, desktop and phone
cap "$tmp/jv-d.png" "index.html?capture&scenario=parallel-research&theme=jarvis&t=22.4&paused" 1200 760 --full
jpg "$tmp/jv-d.png" "scale=1000:-2" "$out/theme-jarvis.jpg"
cap "$tmp/jv-cb.png" "index.html?capture&scenario=context-board&theme=jarvis&t=26.4&paused" 1200 640
jpg "$tmp/jv-cb.png" "scale=1000:-2" "$out/jarvis-board-desktop.jpg"
cap "$tmp/jv-p.png" "index.html?capture&scenario=context-board&theme=jarvis&t=26.4&paused" 390 844 --dpr=2
jpg "$tmp/jv-p.png" "scale=390:-2" "$out/jarvis-board-phone.jpg"
cap "$tmp/jv-n.png" "index.html?capture&scenario=context-board&theme=jarvis&t=29.4&paused" 390 844 --dpr=2
jpg "$tmp/jv-n.png" "scale=390:-2" "$out/jarvis-needs-you-phone.jpg"
cap "$tmp/jv-ci.png" "index.html?capture&scenario=ci-triage&theme=jarvis&t=23&paused" 390 844 --dpr=2
jpg "$tmp/jv-ci.png" "scale=390:-2" "$out/phone-jarvis.jpg"

# the three orb families: thinking-orbs, ice-orb, jarvis-orb (the orbit of the same call)
cap "$tmp/o1.png" "index.html?capture&scenario=ci-triage&theme=talk&orb=thinking-orbs&t=18&paused" 1200 640
cap "$tmp/o2.png" "index.html?capture&scenario=ci-triage&theme=talk&orb=ice-orb&t=18&paused" 1200 640
cap "$tmp/o3.png" "index.html?capture&scenario=ci-triage&theme=jarvis&t=18&paused" 1200 640
for i in 1 2 3; do ffmpeg -v error -y -i "$tmp/o$i.png" -vf "crop=276:400:54:6,scale=300:-2" "$tmp/oc$i.png"; done
ffmpeg -v error -y -i "$tmp/oc1.png" -i "$tmp/oc2.png" -i "$tmp/oc3.png" -filter_complex "hstack=inputs=3" -q:v 3 "$out/orb-families.jpg"
du -ch "$out"/*.jpg | tail -1
