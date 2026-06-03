# Security Policy

## Supported Versions

YOYO currently supports the latest version on the default branch.

## Reporting a Vulnerability

Please open a private security advisory on GitHub if available, or contact the maintainer privately before publishing exploit details.

Include:

- affected version or commit;
- steps to reproduce;
- expected and actual behavior;
- impact assessment;
- suggested fix if you have one.

## Security Notes

- YOYO stores API keys in Chrome extension local storage.
- YOYO sends selected text to the translation endpoint configured by the user.
- YOYO sends selected text to the configured Piper endpoint when TTS is enabled.
- Do not commit API keys, local credentials, or private endpoint secrets.
