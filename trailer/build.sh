#!/bin/sh
# Run with a GeneralUser GS .sf2 file, an output path and an optional Python interpreter.
set -eu
font=${1:?Pass the GeneralUser GS soundfont}
out=${2:?Pass a destination MP4}
python=${3:-python3}
src=$(dirname "$0")
work=$(mktemp -d "${TMPDIR:-/tmp}/meridian-build.XXXXXXXX")
printf 'Working files in %s\n' "$work"
"$python" "$src/score.py" "$font" "$work/score.wav"
"$python" "$src/foley.py" "$work/foley.wav"
node "$src/render.cjs" "$work/picture.mp4"
ffmpeg -loglevel error -n -i "$work/picture.mp4" -i "$work/score.wav" -i "$work/foley.wav" \
  -filter_complex '[1:a]volume=-3.6dB[m];[2:a]volume=-5dB[f];[m][f]amix=inputs=2:normalize=0,alimiter=limit=0.84:attack=5:release=120:level=false:latency=true[a]' \
  -map 0:v -map '[a]' -c:v copy -c:a aac -b:a 256k -ar 48000 \
  -metadata title='Meridian — One Tiny Typo' -movflags +faststart "$out"
ffprobe -v error -show_entries stream=codec_name,width,height,duration,nb_frames,sample_rate,channels "$out"
