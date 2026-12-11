#!/bin/sh
# Makes the .momopack files of a whole dump folder with every CPU core (see tools/momopacks.mjs).
#   tools/momopacks.sh <dump folder> <output folder> [--jobs N]
repo="$(cd "$(dirname "$0")/.." && pwd)"
[ -d "$repo/node_modules" ] || (cd "$repo" && npm install --no-audit --no-fund) || exit 1
exec node "$repo/tools/momopacks.mjs" "$@"
