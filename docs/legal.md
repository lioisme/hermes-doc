---
title: License, name and privacy
description: AGPL-3.0-only licensing, the Hermes name disclaimer, logo attribution, and the website's no-analytics privacy stance.
---

# License, name and privacy

## License

Hermes Router is licensed under the **GNU Affero General Public License v3.0 only** (AGPL-3.0-only).

Network users can obtain the corresponding source at the project repository:

- https://github.com/lioisme/hermes-router
- https://github.com/lioisme/hermes-core

The `NOTICE` file records the copyright and the corresponding-source links. The current `LICENSE` is the authoritative text.

## Name

Hermes Router is an independent self-hosted AI gateway. It is **not affiliated with, endorsed by, or connected to Hermes Agent** or any other product or project that uses the name “Hermes”. The shared name is coincidental.

The product name and logo identify this project. Do not use them to imply endorsement of a fork, a hosted service or a commercial offering.

## Logo attribution

The mark is **The Networked Caduceus**: the public-domain caduceus from Wikimedia Commons (original by Rama; vector by Eliot Lash, 2006), with a provider node added at each wing tip. The mother path is unmodified. The complete attribution is in the repository `NOTICE`.

## Privacy

This website:

- has no analytics, advertising pixels, tracking scripts or third-party embeds;
- stores only your theme and language preference in local storage (handled by VitePress);
- does not set marketing cookies;
- links to an external live demo; that deployment has its own data and privacy practices.

The gateway software itself has no telemetry and no hosted control plane. It contacts only the upstream providers you configure, plus optional public model-catalog and price sources when those sync features are enabled.

## Content accuracy

The documentation describes version `0.0.4` as of 2026-12-24. Public capabilities change; when a page and the code disagree, the repository code is authoritative; `docs/API.md` is a companion. The site deliberately lists known limitations rather than smoothing them over.

## Security

For a suspected vulnerability, follow `SECURITY.md` in the repository and contact the maintainer privately. Do not include live credentials in a report.

## Contributing

Issues and pull requests are welcome at https://github.com/lioisme/hermes-router. The repository documents its build, test and audit gates; changes are expected to keep those gates green.
