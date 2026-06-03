# YOYO Translate

[简体中文](README.zh-CN.md)

YOYO is a lightweight Chrome extension for English-to-Chinese selection translation. Select English text on any webpage, and YOYO shows a small translation card near your selection. It can also read the selected English text aloud with local Piper TTS, with Browser TTS as a fallback.

YOYO is intentionally simple: no build step, no account system, no hosted backend. You bring your own OpenAI-compatible chat completion API and, optionally, a local Piper TTS server.

## Features

- Translate selected English words, phrases, and sentences into Simplified Chinese.
- Works with OpenAI-compatible `/chat/completions` APIs.
- Reads the original English selection aloud.
- Uses local Piper TTS over HTTP by default.
- Falls back to the browser's built-in `speechSynthesis` when Piper is unavailable.
- Stores configuration locally in Chrome extension storage.
- Ships as a plain Manifest V3 unpacked extension.

## Install From Source

1. Download or clone this repository.
2. Open Chrome and go to `chrome://extensions/`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the repository folder that contains `manifest.json`.
6. Open YOYO settings and fill in your translation API configuration.
7. Select English text on a webpage to translate it.

## Translation Configuration

YOYO requires an OpenAI-compatible chat completions API:

- `OPENAI_API_KEY`: your API key.
- `OPENAI_BASE_URL`: usually an endpoint ending in `/v1`, such as `https://api.openai.com/v1`.
- `OPENAI_MODEL`: the model name you want to use.

YOYO accepts either a base `/v1` URL or a full `/chat/completions` URL.

## English TTS With Piper

YOYO cannot directly start local Python or native binaries from a Chrome extension. Instead, it talks to a local Piper HTTP service.

Start Piper locally:

```bash
./tools/start_piper_tts.sh
```

The script will:

- create a virtual environment under `~/.yoyou-piper`;
- install `piper-tts[http]`;
- download the default English voice `en_US-lessac-medium`;
- start Piper at `http://127.0.0.1:5000`.

Then select English text on a webpage and click the speaker button in YOYO's translation card.

To use a different voice:

```bash
YOYO_PIPER_VOICE=en_US-amy-medium ./tools/start_piper_tts.sh
```

## TTS Settings

The options page supports:

- `TTS_PROVIDER`: `piper`, `browser`, or `off`.
- `YOYO_PIPER_ENDPOINT`: default `http://127.0.0.1:5000`.
- `YOYO_PIPER_VOICE`: optional voice name sent to Piper.
- `YOYO_PIPER_LENGTH_SCALE`: speech speed/length control, clamped from `0.5` to `2`.
- `YOYO_PIPER_FALLBACK`: use Browser TTS if Piper is unavailable.

## Privacy

YOYO does not collect analytics and does not run a hosted service.

Selected text is sent only to the OpenAI-compatible API endpoint you configure. If Piper TTS is enabled, selected English text is also sent to your configured Piper endpoint, which is normally local at `127.0.0.1`.

Your API key and settings are stored in Chrome extension local storage on your device.

See [PRIVACY.md](PRIVACY.md) for details.

## Project Structure

```text
.
├── manifest.json
├── background.js
├── content.js
├── options.html
├── options.js
├── options.css
├── popup.html
├── popup.js
├── popup.css
├── icons/
├── tools/
│   └── start_piper_tts.sh
├── docs/
│   └── TTS_RESEARCH.md
└── tests/
    ├── regression.mjs
    └── e2e-extension.mjs
```

## Development

This project uses plain JavaScript, HTML, and CSS. No build step is required.

Run syntax checks:

```bash
node --check background.js
node --check content.js
node --check options.js
node --check popup.js
```

Run unit-style regression checks:

```bash
node tests/regression.mjs
```

Run Chrome extension E2E with Chrome for Testing or Chromium:

```bash
CHROME_PATH="/path/to/Chrome for Testing" node tests/e2e-extension.mjs
```

Package a loadable extension folder and zip:

```bash
./tools/package_extension.sh
```

The packaged extension will be written to `dist/yoyou-translate`, and a zip archive will be written to `release/`.

## Troubleshooting

### The extension says it is not configured

Open YOYO settings and fill in `OPENAI_API_KEY`, `OPENAI_BASE_URL`, and `OPENAI_MODEL`.

### Piper playback falls back to Browser TTS

Make sure the Piper server is running:

```bash
curl http://127.0.0.1:5000/voices
```

If your Piper server runs on another port, update `YOYO_PIPER_ENDPOINT` in the options page.

### Chrome does not load the extension

Make sure you select the folder that contains `manifest.json`.

## License

MIT. See [LICENSE](LICENSE).
