#!/bin/sh
set -eu

if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
    echo "Install Python 3.12 or newer as python3 to play Meridian." >&2
    exit 1
fi

exec python3 "$(dirname "$0")/server.py" --open --watch "$@"
