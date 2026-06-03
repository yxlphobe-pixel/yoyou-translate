#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
node -e "console.log(require('${ROOT_DIR}/manifest.json').version)"
