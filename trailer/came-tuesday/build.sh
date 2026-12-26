#!/bin/sh
# Sound first: it times the mouths. Then render the picture once and mux 1080p + 720p + SRT.
set -eu
out=${1:?Pass an output directory}
python=${2:-}
here=$(cd "$(dirname "$0")" && pwd)
stage=$(mktemp -d "${TMPDIR:-/tmp}/meridian-tuesday.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
name=Meridian-Came-Tuesday
mkdir -p "$out"

if [ -n "$python" ]; then
  "$python" "$here/sound.py" "$stage"
else
  uv run --offline --with numpy --with scipy python3 "$here/sound.py" "$stage"
fi

node "$here/render.cjs" "$stage/picture.mp4"
cp "$stage/$name.srt" "$out/"

mux() {
  picture=$1 movie=$2
  shift 2
  ffmpeg -hide_banner -loglevel error -y -i "$picture" -i "$stage/mix.wav" -i "$stage/$name.srt" \
    -map 0:v:0 -map 1:a:0 -map 2:s:0 "$@" -c:a aac -ar 48000 -b:a 256k \
    -c:s mov_text -disposition:s:0 0 -metadata:s:s:0 language=eng \
    -metadata:s:s:0 handler_name='English' -metadata:s:a:0 language=eng \
    -metadata title='Meridian — Came Tuesday' -movflags +faststart "$movie"
  python3 "$here/../fox/captions.py" "$movie"
}

mux "$stage/picture.mp4" "$out/$name-720p.mp4" -vf scale=1280:720:flags=lanczos \
  -c:v libx264 -preset slow -crf 21 -maxrate 6M -bufsize 12M -pix_fmt yuv420p \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709
mux "$stage/picture.mp4" "$out/$name.mp4" -c:v copy
