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

## Reader access

Production builds must explicitly choose `VITE_CARD_ACCESS_MODE=public` or `restricted`, and the API must use the matching `CARDS_CARD_ACCESS_MODE`. Route same-origin `/api/` and `/published/` requests to `npm run start:server`; it does not host the viewer.

Public mode serves only the current approved snapshot at `/published/{cardId}.json` without Telegram membership checks. Approved cards are public, not secret link-only resources: card IDs are predictable. Restricted mode serves `/api/cards/{cardId}` only after Telegram identity and configured-group membership checks. The editorial routes remain owner-only in both modes. Keep `CARDS_DATA_DIR` private and outside the application directory; never put drafts, credentials or raw input sheets under `public/`.

See [Telegram integration](docs/telegram-integration.md), [editorial approval](docs/editorial-approval.md), [container deployment](docs/deployment.md), [architecture](docs/architecture.md) and the [implementation plan](docs/implementation-plan.md) for access, storage and deployment boundaries. The Homelab deployment is not configured by this repository.
