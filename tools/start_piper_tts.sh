#!/usr/bin/env bash
set -euo pipefail

PIPER_HOME="${YOYO_PIPER_HOME:-${HOME}/.yoyou-piper}"
VENV_DIR="${PIPER_HOME}/venv"
DATA_DIR="${PIPER_HOME}/voices"
VOICE="${YOYO_PIPER_VOICE:-en_US-lessac-medium}"
HOST="${YOYO_PIPER_HOST:-127.0.0.1}"
PORT="${YOYO_PIPER_PORT:-5000}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required to run Piper TTS." >&2
  exit 1
fi

if [ ! -d "${VENV_DIR}" ]; then
  mkdir -p "${PIPER_HOME}"
  python3 -m venv "${VENV_DIR}"
fi
mkdir -p "${DATA_DIR}"

"${VENV_DIR}/bin/python" -m pip install --upgrade pip
"${VENV_DIR}/bin/python" -m pip install "piper-tts[http]"
"${VENV_DIR}/bin/python" -m piper.download_voices "${VOICE}" --download-dir "${DATA_DIR}"

echo "Starting YOYO Piper TTS server"
echo "Voice: ${VOICE}"
echo "URL: http://${HOST}:${PORT}"
exec "${VENV_DIR}/bin/python" -m piper.http_server -m "${VOICE}" --data-dir "${DATA_DIR}" --host "${HOST}" --port "${PORT}"
