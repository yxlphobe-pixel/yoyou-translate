#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACKAGE_NAME="yoyou-translate"
DIST_DIR="${ROOT_DIR}/dist/${PACKAGE_NAME}"
RELEASE_DIR="${ROOT_DIR}/release"
VERSION="$("${ROOT_DIR}/tools/read_manifest_version.sh")"
ZIP_PATH="${RELEASE_DIR}/${PACKAGE_NAME}-v${VERSION}.zip"

rm -rf "${DIST_DIR}"
mkdir -p "${DIST_DIR}" "${RELEASE_DIR}"

rsync -a \
  --exclude '.git' \
  --exclude '.DS_Store' \
  --exclude '.piper-venv' \
  --exclude '.venv' \
  --exclude 'venv' \
  --exclude 'node_modules' \
  --exclude '.github' \
  --exclude '.gitignore' \
  --exclude 'dist' \
  --exclude 'release' \
  --exclude 'tests' \
  --exclude 'tools/__pycache__' \
  --exclude 'tools/generate_icons.py' \
  --exclude 'tools/package_extension.sh' \
  --exclude 'tools/read_manifest_version.sh' \
  --exclude '*.pyc' \
  "${ROOT_DIR}/" "${DIST_DIR}/"

rm -f "${ZIP_PATH}"
(
  cd "${ROOT_DIR}/dist"
  zip -qr "${ZIP_PATH}" "${PACKAGE_NAME}"
)

echo "Created unpacked extension: ${DIST_DIR}"
echo "Created zip archive: ${ZIP_PATH}"
