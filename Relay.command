#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo 'Install Node.js 22 or newer, or open Hatcher-Relay.html for offline mode.'
  exit 1
fi
exec node companion.mjs "$@"
