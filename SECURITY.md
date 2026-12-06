# Security policy

## Reporting a problem

Please report security problems privately, never in a public issue:

1. Open this repository's [Security tab](https://github.com/creator35lwb-web/MoatPillar/security).
2. Choose **Report a vulnerability**.
3. Describe what you found, where, and how to reproduce it.

Only you and the maintainer can see the report. You'll get a reply as soon as possible; MoatPillar has one maintainer, so it can take a few days. Please allow reasonable time for a fix before you discuss the problem publicly. With your agreement, you'll be credited in the published advisory.

If you come across a secret, such as an API key or a token, please don't use it or share it. Report where you found it, so that it can be revoked.

## What to report

- A secret in the repository or its history
- A way to change what the dashboard or the Telegram channel shows without the maintainer's approval
- A way to make the dashboard run a script or load content from the data it displays
- A weakness in the repository's GitHub Actions workflows

A wrong number, a broken page or a stale dashboard isn't a security problem. Please [open an ordinary issue](https://github.com/creator35lwb-web/MoatPillar/issues/new/choose) for those.

## What is covered

The code on the `main` branch and the [live dashboard](https://creator35lwb-web.github.io/MoatPillar/). If you run your own copy, please check first whether the problem is in this repository's code or in your own setup.
