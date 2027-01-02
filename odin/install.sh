#!/usr/bin/env bash
# Source on the Linux x64 build runner. Keep this release and checksum together.
set -euo pipefail
dir="${RUNNER_TEMP:?}/odin"
mkdir -p "$dir"
curl --fail --location --silent --show-error --retry 4 \
  https://github.com/odin-lang/Odin/releases/download/dev-2026-12a/odin-linux-amd64-dev-2026-12a-christmas.tar.gz \
  --output "$dir.tar.gz"
echo "891edd28dd430925b1d22de0d73e731eb9a74d049bf16ee50244e970b94c00c3  $dir.tar.gz" | sha256sum --check
tar -xzf "$dir.tar.gz" --strip-components=1 -C "$dir"
export PATH="$dir:$PATH"
odin version
