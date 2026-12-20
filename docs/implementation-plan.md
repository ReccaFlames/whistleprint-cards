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

The delivery audience is group-only. Before the real data import, confirm live headers, the source unit, round settlement and the tie policy. Before distribution, confirm the bot username, the short name and whether the real recap can be posted.

## Issue 07 · group-only delivery roadmap

Readers must be verified Telegram group members. Allow creators, administrators and members; allow restricted users only when Telegram reports `is_member: true`; deny left or kicked users. Check membership on every protected read. Group membership does not grant editorial approval; owner authorization is separate.

1. **Stage 1 — protected reads (in progress).** Add a Cards-owned server module for `GET /api/cards/{id}`. Verify signed, fresh Telegram `initData`, check current group membership, and read only the current approved card. Fail closed on verification, membership, or storage errors. Return no-store responses; do not mount snapshots statically or add a public fallback. The access handler, Telegram adapters, read-only approved-card file store, and API-only Node listener are implemented. Production still requires private server configuration and deployment approval.
2. **Stage 2 — durable approval.** Replace the in-memory approval simulator with private durable drafts and immutable approved revisions. Publish only the exact revision the owner reviewed, update the current-revision pointer atomically, and retain the prior approved revision for rollback.
3. **Stage 3 — deployment rehearsal.** Wire the server to the authorized proxy and persistent storage, then rehearse permitted and denied reads, rebuild persistence, publication, and rollback. Do not access or deploy to the homelab until sanitized infrastructure details and explicit deployment approval are provided.

The weekly preparation job remains fixture-only. Live column IDs, score precision, and the outstanding source-data decisions must be confirmed before connecting it to real data or scheduling it. Keep bot tokens, raw sheets, drafts, and other private material out of the Vite client and `public/`.

## What was checked in this handoff

The weekly source transcription and expected snapshot were cross-checked. The JSON snapshot validates against the included schema. The offline study retains the full recap after paragraph whitespace is normalized. Both button handlers were exercised using a simulated document. The mobile, compact and desktop illustrations were rendered and visually inspected. The browser layout, animated transition, native scrolling, live spreadsheet access and actual Telegram webviews still need end-to-end testing during implementation.
