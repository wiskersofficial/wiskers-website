#!/bin/sh
# Convert WAVs parked by render-learn-voice.mjs (when afconvert could not run in a sandbox) into the voice/ folder.
# usage: scripts/convert-learn-voice.sh [wavdir]   (default: $TMPDIR/lvwav)
set -e
dir="${1:-${TMPDIR:-.}/lvwav}"; out="$(dirname "$0")/../public/practice/learn-telemetry/voice"
for w in "$dir"/*.wav; do [ -e "$w" ] || continue; afconvert -f m4af -d aac -b 48000 "$w" "$out/$(basename "${w%.wav}").m4a" && rm "$w"; done
echo converted into "$out"
