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

Before the real data import, confirm live headers, the source unit, round settlement and the tie policy. Before distribution, decide public versus group-only access, the bot username, the short name and whether the real recap can be posted. The visual proof requires no credentials or deployment.

## What was checked in this handoff

The weekly source transcription and expected snapshot were cross-checked. The JSON snapshot validates against the included schema. The offline study retains the full recap after paragraph whitespace is normalized. Both button handlers were exercised using a simulated document. The mobile, compact and desktop illustrations were rendered and visually inspected. The browser layout, animated transition, native scrolling, live spreadsheet access and actual Telegram webviews still need end-to-end testing during implementation.
