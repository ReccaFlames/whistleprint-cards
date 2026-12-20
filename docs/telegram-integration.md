# Telegram launch and browser fallback

## Named Mini App

Configure an HTTPS viewer at `https://cards.whistleprint.dev/`. Register a named Mini App in BotFather with the short name `card` if available. Substitute the actual bot and registered short name. The links below are templates.

| Context | Example |
| --- | --- |
| Telegram group | `https://t.me/YourBotName/card?startapp=pl_2026_27_mw15` |
| Owner editorial UI | `https://t.me/YourBotName/card?startapp=editorial` |
| Normal browser for a public card | `https://cards.whistleprint.dev/?card=pl_2026_27_mw15` |

A Telegram link opens the Mini App. The two sides rotate inside the viewer. Public mode lets anyone with the card link read the approved edition; restricted mode requires membership in the configured group, even when the link is forwarded elsewhere.

## Viewer sequence

1. In Telegram, read `tgWebAppStartParam` or the SDK’s `start_param` as an untrusted routing hint. A regular browser can use `?card=` where permitted. Reject conflicting or malformed IDs, unsupported leagues, invalid seasons and rounds outside the Premier League range. Never accept arbitrary URLs or filesystem paths.
2. Start the loading state and call `ready()` when the viewer shell is ready. Request expansion if needed. Observe changes in stable height and safe-area insets. Keep the action clear of the host controls. Use the actual browser viewport if the SDK is absent.
3. Load one approved card through the configured source, validate the ID and schema, then render the front. A bad ID must never fall back to another week or source. On a network failure retain a working retry. Late responses for an earlier navigation must not overwrite the current edition.
4. In restricted mode, send raw `initData` to the backend for verification using the documented Telegram procedure. Enforce freshness and verified membership. Never trust `initDataUnsafe` to determine identity or permission. The bot token stays server-side. Public mode does not require Telegram identity for card reads.
5. Check on Telegram iOS, Android and desktop. Test scrolling a long paragraph without a flip, returning to it, rotation and compact heights, a forwarded link, an invalid ID, a stale signed session and an unauthorized reader. Test plain Safari and Chromium separately if public.

## Data access mode

Production builds must set `VITE_CARD_ACCESS_MODE` to `public` or `restricted`, and the API must set the matching `CARDS_CARD_ACCESS_MODE`. Public mode reads `/published/{cardId}.json` without authentication; the server returns only the current approved snapshot, never a draft. Those cards are public resources, not secret links: anyone can request a known or guessed card ID. Restricted mode reads only `/api/cards/{cardId}` and sends Telegram `initData` for server verification. The server exposes only the route for its selected mode, so a failed or unauthorized restricted request never falls back to public data. An unset or unsupported mode fails closed. Development mode reads only the checked-in matchweek 15 fixture.

## Server-side verification

`server/telegram-adapters.ts` verifies the raw `initData` query using Telegram's bot-token HMAC procedure and checks the signed `auth_date`. Its `maxAgeSeconds` is required configuration; choose it when composing the server rather than relying on a hidden default. Invalid signatures, duplicate fields, stale timestamps, or missing/unsafe user IDs are rejected.

In restricted mode, the membership adapter calls [`getChatMember`](https://core.telegram.org/bots/api/methods/getchatmember) for the configured group on each read and does not cache membership. Telegram only guarantees this method for other users when the bot is an administrator in that chat. Keep the bot token and group ID in server-only configuration, never in `VITE_*` variables or the client build. Public mode does not need `TELEGRAM_GROUP_ID`.

Start the API-only server with `npm run start:server`. It requires `CARDS_CARD_ACCESS_MODE`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_ID`, `TELEGRAM_INIT_DATA_MAX_AGE_SECONDS`, `CARDS_DATA_DIR`, and `CARDS_TELEGRAM_SHARE_URL_TEMPLATE`; `TELEGRAM_GROUP_ID` is additionally required in restricted mode. `CARDS_SERVER_HOST` defaults to `127.0.0.1` and `CARDS_SERVER_PORT` to `3000`.

`TELEGRAM_OWNER_ID` is the owner's personal numeric Telegram user ID, not a chat/group ID. The editorial routes verify fresh signed `initData` and compare that ID on every request, regardless of reader mode. Being a group member does not grant editorial access. Open the registered Mini App with `startapp=editorial` to use the private editor; a normal browser without Telegram `initData` is denied.

`CARDS_DATA_DIR` must already exist, be private to the server user (mode `0700`), and be outside the application directory, including Vite `public/` and `dist/`. The store creates private `drafts/`, `editions/` and `locks/` subdirectories. Drafts are stored under `drafts/{cardId}.json`; immutable approved snapshots are under `editions/{cardId}/revisions/{revision}.json`; `editions/{cardId}/current.json` is the atomically replaced pointer. The reader follows only that pointer and never reads a draft or legacy flat-file fallback. Run a single API server process against this local filesystem store.

`CARDS_TELEGRAM_SHARE_URL_TEMPLATE` must be an HTTPS `t.me` Mini App URL with exactly one `{cardId}` placeholder in its `startapp` parameter (for example `https://t.me/YourBotName/card?startapp={cardId}`). The API server handles API and published-card requests but does not serve the viewer or static files. The editorial UI accepts only a validated `CardSnapshot`; it does not fetch a spreadsheet or make the week 15 fixture production-ready.

[Direct links](https://core.telegram.org/bots/webapps#direct-link-mini-apps) · [SDK fields and events](https://core.telegram.org/bots/webapps#initializing-mini-apps) · [Validation](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)

The included icon and banner are source designs for the owner. This package registers no bot and sends no messages.

[Phone layout illustration](../design/telegram-preview.png) shows an example of the space left by host controls. The app renders only the green pitch and paper. Keep the system bar, browser title and phone frame out of the viewer.
