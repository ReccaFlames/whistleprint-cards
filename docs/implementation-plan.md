# Supervised delivery

Use the [first prompt](../START-HERE.md#first-copilot-prompt) to plan issue 01. Review the proposed files before implementation. Continue in small changes with one acceptance review per issue.

| Phase | Deliverable | Review gate |
| --- | --- | --- |
| 01 | Local two-sided reader | Can the author read the whole story and return to it after checking the scores? |
| 02 | Uniwersum art and small screens | Does the card still work on a 320 px screen, with larger text and with missing art? |
| 03 | Data-driven standings | Does the renderer handle the two independent ties and a skipped week? |
| 04 | Telegram launch | Does each link resolve only its intended card across clients? |
| 05 | Private standings job | Does the actual Sheet reproduce week 15 without duplicate rows or fabricated denominators? |
| 06 | Preview and publication | Can the author safely correct a draft and explicitly approve an exact revision? |
| 07 | Homelab deployment | Does a redeploy preserve existing cards, access boundaries and rollback? |

## Useful first review

Read a sentence about Man City. Rotate to the rankings, locate both silver winners, then come back to the same sentence. Scroll to the final Bielik joke. Repeat using the keyboard and reduced motion. If that feels natural, move to the remaining art and integration work.

## Decisions for later

The selected reader audience is public: anyone with a card link can read its approved edition. Card IDs are predictable, so this is not a secret-link access model. Drafts, previews, approvals, and corrections remain owner-only through fresh Telegram authentication. Before the real data import, confirm live headers, the source unit, round settlement and the tie policy. Before distribution, confirm the bot username, the short name and whether the real recap can be posted.

## Issue 07 · delivery access roadmap

Choose `public` or `restricted` explicitly for card reads. Public mode exposes only current approved snapshots; restricted mode verifies Telegram group membership on each read. Neither mode grants editorial access, which remains owner-authorized.

1. **Stage 1 — approved reads (implemented; deployment pending).** `CARDS_CARD_ACCESS_MODE` selects either public `GET /published/{id}.json` or restricted `GET /api/cards/{id}`. Both read only the current approved revision; restricted mode verifies fresh Telegram `initData` and group membership. The server exposes only the selected reader route and uses no draft or fixture fallback. Production still requires private server configuration and deployment approval.
2. **Stage 2 — durable approval (implemented; deployment pending).** A private owner UI accepts a clean `CardSnapshot`, keeps drafts outside the client build, and requires a fresh preview before approval. The file store retains immutable revisions and atomically switches the current pointer. Owner authentication uses verified Telegram `initData` plus `TELEGRAM_OWNER_ID`; group membership does not grant editorial access. Corrections retain the stable card ID, and a prior revision can only be restored as a new draft for review.
3. **Stage 3 — container packaging and local smoke check (implemented; homelab rehearsal pending).** The Cards repo builds a restricted Nginx viewer and a private Node API image; Nginx proxies same-origin `/api/` requests to the API. `npm run smoke:containers` verifies routing, an unpublished API port, and draft persistence across API container replacement. Wire the images to the authorized ingress and persistent storage in the Homelab repo, then rehearse permitted and denied reads, publication, and rollback. Do not inspect or deploy to the homelab until sanitized infrastructure details and explicit deployment approval are provided.

The weekly preparation job remains fixture-only. Live column IDs, score precision, and the outstanding source-data decisions must be confirmed before connecting it to real data or scheduling it. Keep bot tokens, raw sheets, drafts, and other private material out of the Vite client and `public/`.

## What was checked in this handoff

The weekly source transcription and expected snapshot were cross-checked. The JSON snapshot validates against the included schema. The offline study retains the full recap after paragraph whitespace is normalized. Both button handlers were exercised using a simulated document. The mobile, compact and desktop illustrations were rendered and visually inspected. The browser layout, animated transition, native scrolling, live spreadsheet access and actual Telegram webviews still need end-to-end testing during implementation.
