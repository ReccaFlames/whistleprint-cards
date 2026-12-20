# Container deployment contract

The Cards repository builds two images. The Homelab deployment owns ingress, TLS, service discovery, secrets, and the persistent host volume; this repository does not configure or access that infrastructure.

## Images and routing

Build both images from the repository root. The viewer defaults to restricted mode. For public reading, build it with `--build-arg VITE_CARD_ACCESS_MODE=public` and configure the API with `CARDS_CARD_ACCESS_MODE=public`; both modes must match.

```sh
docker build -t whistleprint-cards-viewer:local .
docker build -f deploy/Dockerfile.api -t whistleprint-cards-api:local .
```

For example, build a public-reading viewer with:

```sh
docker build --build-arg VITE_CARD_ACCESS_MODE=public -t whistleprint-cards-viewer:public .
```

The viewer image is an unprivileged Nginx container listening on port `8080`. Route `https://cards.whistleprint.dev/` to this viewer. Nginx proxies `/api/` and `/published/` to `cards-api:3000` while preserving the paths. Give the API container the internal DNS name `cards-api` on the viewer's private network, and ensure that name resolves before starting or reloading the viewer. Do not publish or attach the API port to public ingress. The API image binds to `0.0.0.0:3000` inside its container; `EXPOSE` does not publish that port.

Run `npm run smoke:containers` to build both viewer modes and the API, then exercise the public and restricted routes locally. The check uses dummy Telegram settings, an isolated Docker network and a temporary named volume; it verifies the API is not host-published, public reads return only an approved edition, restricted mode has no public route, and a draft survives API container replacement. It removes its named test resources when it exits. It does not contact Telegram or deploy to the Homelab.

## API configuration and storage

Inject the required server settings through the Homelab repository's private runtime configuration, never a build argument or image layer:

| Variable | Handling |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Secret; inject using the host's secret mechanism |
| `CARDS_CARD_ACCESS_MODE` | Required; `public` or `restricted`, matching the viewer build |
| `TELEGRAM_GROUP_ID` | Private runtime configuration; required only in restricted mode |
| `TELEGRAM_OWNER_ID` | Owner's numeric Telegram ID |
| `TELEGRAM_INIT_DATA_MAX_AGE_SECONDS` | Positive integer |
| `CARDS_TELEGRAM_SHARE_URL_TEMPLATE` | HTTPS `t.me` Mini App URL with one `{cardId}` in `startapp`; register the Mini App before setting this |
| `CARDS_DATA_DIR` | Defaults to `/var/lib/whistleprint-cards` in the API image |

`CARDS_SERVER_HOST` and `CARDS_SERVER_PORT` default to `0.0.0.0` and `3000` in the API image. Keep the API on a private network reachable by the viewer only.

Mount a persistent host directory at `/var/lib/whistleprint-cards`. Create it outside the application and web roots with mode `0700`, owned by the API image's `node` user (UID/GID `1000`). Back up the entire directory consistently; pause the API while taking a filesystem copy. Run exactly one API process against this local filesystem store.

## Rehearsal gates

Before production use, confirm the Homelab ingress routes the new origin to the viewer and the API remains private. In public mode, rehearse an unauthenticated approved-card read and confirm drafts remain inaccessible; in restricted mode, test permitted and denied membership. Also rehearse a valid owner approval, persistence across container rebuild/restart, and restoring an earlier revision as a new draft. Use non-production card data for the first end-to-end rehearsal.

This repository does not create the Mini App registration, Homelab service definitions, DNS/TLS records, secrets, or host directory. Those steps remain pending sanitized Homelab details and explicit deployment approval.
