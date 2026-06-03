# Contributing

Thanks for helping improve YOYO.

## Development Setup

YOYO is a plain Chrome extension. No build step is required.

1. Clone the repository.
2. Open Chrome at `chrome://extensions/`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the repository folder that contains `manifest.json`.

## Code Style

- Keep the extension dependency-free unless a dependency clearly pays for itself.
- Prefer plain JavaScript, HTML, and CSS.
- Keep UI changes small and readable.
- Avoid storing secrets in the repository.
- Keep Chrome Manifest V3 compatibility.

## Checks

Run syntax checks:

```bash
node --check background.js
node --check content.js
node --check options.js
node --check popup.js
```

Run regression checks:

```bash
node tests/regression.mjs
```

Run E2E with Chrome for Testing or Chromium:

```bash
CHROME_PATH="/path/to/Chrome for Testing" node tests/e2e-extension.mjs
```

## Packaging

Create a clean unpacked extension folder and zip archive:

```bash
./tools/package_extension.sh
```

## Pull Requests

Please include:

- a short description of the change;
- screenshots or notes for UI changes;
- validation steps you ran;
- any follow-up work or known limitations.
