# Whistleprint Cards

An independent React, TypeScript and Vite viewer for the weekly Premier League story in Polish. The restricted release includes group-verified card reads and a private owner approval page. Story text remains manual; the weekly source pipeline is still fixture-only.

## Local development

```sh
npm run dev
npm test
npm run lint
npm run build
```

The development viewer uses only `fixtures/matchweek-15.json`. Do not treat that fixture as production-approved data.

## Restricted server

Build the static viewer with `VITE_CARD_ACCESS_MODE=restricted` and route same-origin `/api/` requests to `npm run start:server`. The server does not host static files. Keep `CARDS_DATA_DIR` private and outside the application directory; never put drafts, credentials or raw input sheets under `public/`.

See [Telegram integration](docs/telegram-integration.md), [editorial approval](docs/editorial-approval.md), [container deployment](docs/deployment.md), [architecture](docs/architecture.md) and the [implementation plan](docs/implementation-plan.md) for access, storage and deployment boundaries. The Homelab deployment is not configured by this repository.
