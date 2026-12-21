#!/bin/sh
# Use the isolated instruments and effects from the parent trailer build.
set -eu
stems=${1:?Pass the folder containing score.wav and foley.wav}
out=${2:?Pass an output directory}
python=${3:-python3}
here=$(dirname "$0")
stage=$(mktemp -d "${TMPDIR:-/tmp}/meridian-fox.XXXXXXXX")
printf 'Dialogue and mix in %s\n' "$stage"
mkdir -p "$out"
"$python" "$here/mix.py" "$stems" "$stage"
cp -n "$stage/Meridian-Fox.srt" "$out/"
for size in '' '-720p'
do
  ffmpeg -hide_banner -loglevel error -n -i "$here/../Meridian$size.mp4" \
    -i "$stage/mix.wav" -i "$stage/Meridian-Fox.srt" \
    -map 0:v:0 -map 1:a:0 -map 2:s:0 -c:v copy -c:a aac -ar 48000 -b:a 256k \
    -c:s mov_text -disposition:s:0 0 -metadata:s:s:0 language=eng \
    -metadata:s:s:0 handler_name='English' -metadata:s:a:0 language=eng \
    -metadata:s:a:0 handler_name='Fox narration' -metadata title='Meridian — One Tiny Typo (Fox narration)' \
    -movflags +faststart "$out/Meridian-Fox$size.mp4"
  "$python" "$here/captions.py" "$out/Meridian-Fox$size.mp4"
done
