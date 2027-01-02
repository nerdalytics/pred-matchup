#!/usr/bin/env bash
# Run from the repository root. No fast math or unchecked array access.
set -euo pipefail
out=reports/odin
node odin/generate.mjs
build=(odin build "$out/src" -o:speed -vet -source-code-locations:filename -no-entry-point -build-mode:obj)
if [[ ${1:-both} != wasm ]]; then
  includes=$(node -p "require('node:path').resolve(process.execPath, '../../include/node')")
  "${build[@]}" -reloc-mode:pic -out:"$out/native.o"
  cc -std=c17 -O2 -Wall -Wextra -Werror -fPIC -shared -I"$includes" odin/bridge.c "$out/native.o" -lm -pthread -ldl -o "$out/next.node"
  mv "$out/next.node" "$out/duels.node"
  node -e "require('./$out/duels.node')"
fi
if [[ ${1:-both} != native ]]; then
  "${build[@]}" -target:freestanding_wasm32 -out:"$out/wasm.o"
  linker=(wasm-ld)
  if command -v wasm-ld-18 >/dev/null; then
    linker=(wasm-ld-18)
  elif ! command -v wasm-ld >/dev/null && command -v zig >/dev/null; then
    linker=(zig wasm-ld)
  fi
  "${linker[@]}" --no-entry --export=score_pair --export=workspace_size --export=entrant_size \
    --export=layout_json --export=layout_size --strip-all "$out/wasm.o" -o "$out/next.wasm"
  mv "$out/next.wasm" "$out/duels.wasm"
fi
