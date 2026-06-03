# Release Guide

YOYO is released as an unpacked Chrome extension folder and a zip archive.

## Prepare

Run checks:

```bash
node --check background.js
node --check content.js
node --check options.js
node --check popup.js
node tests/regression.mjs
```

If Chrome for Testing or Chromium is available, run:

```bash
CHROME_PATH="/path/to/Chrome for Testing" node tests/e2e-extension.mjs
```

## Package

```bash
./tools/package_extension.sh
```

Outputs:

- `dist/yoyou-translate`: unpacked extension folder;
- `release/yoyou-translate-v<version>.zip`: zip archive for GitHub Releases.

## Publish

1. Commit source changes.
2. Push to GitHub.
3. Create a GitHub Release with the version from `manifest.json`.
4. Upload the zip archive from `release/`.

## Versioning

Update `manifest.json` before packaging a new release.
