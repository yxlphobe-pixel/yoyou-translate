# Architecture

YOYO is a Manifest V3 Chrome extension with a small local-first architecture.

## Components

### Content Script

`content.js` runs on webpages. It:

- listens for text selection;
- filters unsupported selections;
- renders the translation overlay in a Shadow DOM;
- sends translation and TTS messages to the background service worker;
- plays returned audio data URLs or Browser TTS.

### Background Service Worker

`background.js` is the central integration layer. It:

- reads configuration from Chrome extension local storage;
- calls OpenAI-compatible chat completions APIs;
- calls Piper HTTP for TTS audio;
- caches recent translations and short-lived TTS audio responses;
- returns sanitized status information to the popup and options page.

### Options Page

`options.html`, `options.js`, and `options.css` provide configuration for:

- translation API key, base URL, and model;
- TTS provider;
- Piper endpoint, voice, and length scale;
- Piper fallback behavior;
- TTS playback testing.

### Popup

`popup.html`, `popup.js`, and `popup.css` show the current configuration status and link to the options page.

## Translation Flow

1. User selects English text on a webpage.
2. `content.js` validates the selection.
3. `content.js` sends `translate-selection` to `background.js`.
4. `background.js` calls the configured `/chat/completions` endpoint.
5. The translated Chinese text is returned to the content script.
6. The content script renders the result in the overlay.

## TTS Flow

1. User clicks the speaker button in the overlay.
2. `content.js` sends `synthesize-tts` with the English source text.
3. `background.js` calls the configured Piper endpoint.
4. Piper returns WAV audio.
5. `background.js` returns an audio data URL.
6. `content.js` plays the audio in the page.
7. If Piper fails and fallback is enabled, YOYO uses Browser TTS.

## Why Piper Runs Separately

Chrome extensions cannot directly launch arbitrary local Python or native binaries. Running Piper as a local HTTP service keeps YOYO easy to load as an unpacked extension while still enabling local open-source speech synthesis.

See [TTS_RESEARCH.md](TTS_RESEARCH.md) for the full local TTS comparison.
