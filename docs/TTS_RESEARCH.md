# YOYO English TTS Research

## Goal

Add English read-aloud support to the existing YOYO Chrome extension without replacing the current English-to-Chinese selection translation workflow.

## Chrome Extension Constraint

Chrome extensions cannot directly launch arbitrary local Python or native binaries from a drag-loaded extension folder. The official Native Messaging path requires a separately installed native host manifest, while extension service workers can make cross-origin `fetch()` calls when host permissions are declared.

Because YOYO already has `<all_urls>` host permissions, the practical shape is:

- Keep YOYO as a normal unpacked Chrome extension.
- Run local TTS as a local HTTP service.
- Let the extension service worker request audio from that local service.
- Let the content script play the returned audio inside the selection overlay.

Sources:

- Chrome Native Messaging: https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
- Chrome extension network requests: https://developer.chrome.com/docs/extensions/develop/concepts/network-requests

## Options Compared

### Piper TTS

Piper is a fast local neural TTS engine. The current Open Home Foundation fork supports `pip install piper-tts`, English voices, a command-line interface, and a simple HTTP API that returns WAV audio from JSON text input.

Pros:

- Local and offline after model download.
- Small enough for a lightweight browser-adjacent workflow.
- Official HTTP API fits Chrome extension service-worker `fetch()`.
- English voices are available, including `en_US`.

Cons:

- Requires a local server process.
- Current fork is GPL-3.0, so bundling or redistribution needs license care.

Sources:

- Piper repository: https://github.com/OHF-Voice/piper1-gpl
- Piper HTTP API: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md
- Piper voices: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md
- `piper-tts` package: https://pypi.org/project/piper-tts/

### pyttsx3

pyttsx3 is an offline Python wrapper around platform speech engines such as SAPI5 on Windows, NSSpeechSynthesizer on macOS, and eSpeak elsewhere.

Pros:

- Simple Python API.
- Offline and uses installed system voices.
- Can save speech to a file.

Cons:

- Still requires a native/Python bridge for Chrome.
- Voice quality and availability depend on the operating system.
- Not an open neural voice model in the same sense as Piper.

Sources:

- pyttsx3 engine docs: https://pyttsx3.readthedocs.io/en/latest/engine.html
- pyttsx3 supported synthesizers: https://pyttsx3.readthedocs.io/en/latest/support.html

### Coqui TTS

Coqui TTS is a deep-learning toolkit with many models and voice-conversion features.

Pros:

- Powerful model ecosystem.
- Good for research, custom voices, and heavier synthesis tasks.

Cons:

- Much heavier than needed for selected-word/selected-sentence playback.
- Python and model requirements are more involved.
- The main repository's latest release is older than Piper's current package cadence.

Source:

- Coqui TTS repository: https://github.com/coqui-ai/TTS

## Decision

Use Piper as the default provider through its local HTTP API, with Browser TTS as a fallback.

Implemented shape:

- `background.js` calls Piper at `http://127.0.0.1:5000` by default and caches returned audio data URLs briefly.
- `content.js` adds a speaker button to the translation card and plays English source text.
- `options.html` / `options.js` expose provider, Piper endpoint, voice, `length_scale`, fallback, and a test playback button.
- `tools/start_piper_tts.sh` creates a local virtualenv under `~/.yoyou-piper`, installs `piper-tts[http]`, downloads an English voice, and starts the Piper HTTP server.

This keeps the extension drag-loadable while making the open-source local TTS path available with one companion local command.
