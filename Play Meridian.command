#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
url=http://127.0.0.1:7842/
job=com.jameshwade.meridian.local
meridian_ready() {
  curl -fs --noproxy '*' --max-time 1 "$url" | grep -q '<title>Meridian · World map</title>'
}

if ! meridian_ready && ! launchctl list "$job" >/dev/null 2>&1; then
  if curl -s --noproxy '*' --max-time 1 "$url" >/dev/null; then
    print -u2 "Another app is using port 7842. Close it and reopen Meridian."
    exit 1
  fi
  mkdir -p .private
  launchctl submit -l "$job" -o "$PWD/.private/server.log" -e "$PWD/.private/server-error.log" -- \
    /usr/bin/env "PATH=$PATH" "$(command -v python3)" "$PWD/server.py" --port 7842 --watch --tailscale --cloudflare
fi

for attempt in {1..30}; do
  if meridian_ready; then
    open "$url"
    python3 tailnet.py --port 7842 || true
    exit
  fi
  sleep 0.2
done
print -u2 "Meridian did not start. See $PWD/.private/server-error.log for details."
exit 1
