# Privacy Policy

YOYO is a local-first Chrome extension. It does not include analytics, tracking scripts, telemetry, or a hosted YOYO backend.

## Data YOYO Handles

YOYO may handle:

- text you select on a webpage;
- your configured OpenAI-compatible API key;
- your configured OpenAI-compatible API base URL and model name;
- your configured Piper TTS endpoint and voice settings.

## Where Selected Text Goes

When you select English text, YOYO sends that text to the OpenAI-compatible API endpoint that you configure in the options page.

When English TTS is enabled with Piper, YOYO also sends the selected English text to your configured Piper endpoint. By default, this endpoint is local:

```text
http://127.0.0.1:5000
```

If Browser TTS is used, speech playback is handled by the browser's built-in `speechSynthesis` API.

## Storage

YOYO stores settings in Chrome extension local storage on your device. YOYO does not send your API key to any server except the translation endpoint you configure.

## Network Requests

YOYO makes network requests only when:

- you select text that should be translated;
- you click the speaker button or test TTS;
- the extension needs to call your configured translation or TTS endpoint.

## No Analytics

YOYO does not collect usage analytics, browsing history, or personal profiles.

## User Responsibility

Because YOYO lets you bring your own translation and TTS endpoints, review the privacy policy of any third-party API provider you configure.
