# GitHub issues · Whistleprint Cards

Copy one section into each issue. Use the suggested prompt in Copilot to plan that issue. Follow the ticket order for the first pass. Keep live data and production access out of the first prototype.

## 01 · Read the week 15 card and turn it over

Build only the local reader in the React + TypeScript scaffold. Use the single approved development fixture and local CSS. Keep both faces mounted.

**Review material**

[card-interactions.md](../docs/card-interactions.md) · [card-front.png](../design/card-front.png) · [card-back.png](../design/card-back.png) · [matchweek-15.json](../fixtures/matchweek-15.json)

**Acceptance**

- [ ] The Polish recap is complete, selectable and safely rendered as text. Paragraph breaks are permitted.
- [ ] Pokaż ranking and Wróć do podsumowania work with touch, keyboard and mouse. Scrolling and text selection do not flip the card.
- [ ] Focus stays on the visible side, reduced motion works, and the previous sentence is still visible on return.
- [ ] The reverse displays the supplied ranks and scores from the fixture. The app works without Telegram, live data or an account.

**Copilot prompt**

> Plan issue 01 only. Identify the smallest component boundary and acceptance tests. Wait for my review before editing.

## 02 · Apply the Uniwersum artwork and responsive layout

Use the bundled brand, local fonts and mascot files. Implement the mobile and desktop design.

**Review material**

[design-system.md](../docs/design-system.md) · [compact-back.png](../design/compact-back.png) · [desktop-front.png](../design/desktop-front.png) · [mascots.png](../design/mascots.png)

**Acceptance**

- [ ] The original whistle and the notebook styling remain recognizable on both sides.
- [ ] At 320 × 568, 390 × 844 and 1440 × 900 the CTA remains reachable, the final paragraph can be read and there is no horizontal scrolling.
- [ ] A missing mascot uses the default football. Colour is never the sole indicator of place.
- [ ] Provide comparison screenshots and demonstrate 200% zoom, long names and Polish glyphs.

**Copilot prompt**

> Plan the visual changes for issue 02. Reuse local assets. Call out any responsive trade-offs before editing.

## 03 · Read different rankings without losing anyone

Validate snapshot shape and identity, derive the visual podium from explicit ranks and handle empty or crowded cases.

**Review material**

[ranking-rules.md](../docs/ranking-rules.md) · [data-contract.md](../docs/data-contract.md) · [ranking-cases.json](../fixtures/ranking-cases.json)

**Acceptance**

- [ ] The week 15 podium reads 2–1–2 and the list continues 4, 5, 6, 6, 8. Every ranked ID appears once.
- [ ] Bielik is unranked, Karol is human and the current ChatGPT entry appears once. A real 0% remains a score.
- [ ] A tie for third gives both contestants bronze. The next entry is fifth. Overflowing podium groups become a readable list.
- [ ] The renderer accepts different card titles and winner mascots. It never recalculates places from displayed rounded scores.

**Copilot prompt**

> Plan issue 03 and show which tests cover a tie for silver, a tie for bronze, no scores and an unknown mascot.

## 04 · Resolve a named Telegram link

Add one validated routing boundary and an optional Telegram adapter. Use non-sensitive development data for device testing.

**Review material**

[telegram-integration.md](../docs/telegram-integration.md) · [states.png](../design/states.png)

**Acceptance**

- [ ] Named Telegram links and allowed browser links select the same explicit ID. Invalid or conflicting IDs leave the correct error state.
- [ ] The shell handles loading, retry, an unavailable card and operation outside Telegram.
- [ ] Height and safe-area changes preserve the controls and reading position. Record the Telegram device matrix.
- [ ] No browser code contains bot or Sheets credentials. A protected edition cannot be accessed through a public fallback.

**Copilot prompt**

> Plan the Telegram adapter for issue 04 including the browser-only path. Identify the manual device checks.

## 05 · Prepare weekly standings privately

Extend the existing private data pipeline only in its authorized workspace. Confirm live column IDs and precision before connecting it.

**Review material**

[architecture.md](../docs/architecture.md) · [ranking-rules.md](../docs/ranking-rules.md) · [weekly-input.json](../fixtures/weekly-input.json) · [contestants.json](../fixtures/contestants.json)

**Acceptance**

- [ ] An offline test maps the visible week 15 row to the supplied snapshot, including the two 75% Astra columns.
- [ ] Equal Astra values collapse into one contestant. Conflicting scores block the draft. Historical SOL keeps its version identity.
- [ ] A missing score, zero, pending match and author-confirmed no picks are distinct. Source errors stop publication.
- [ ] Changing the general board cannot change weekly ranks. Confirm source units and compare a second historical row before scheduling.

**Copilot prompt**

> Plan the private import using sanitized fixtures first. List any missing live mappings or policy decisions and keep the frontend free of Sheets access.

## 06 · Approve a combined story and standings revision

Offer a private preview and a deliberate owner action. Keep the story manual and the prepare job separate from publication.

**Review material**

[architecture.md](../docs/architecture.md) · [editorial-review.md](../docs/editorial-review.md) · [editorial-approval.md](../docs/editorial-approval.md)

**Acceptance**

- [ ] Draft data is inaccessible from the public viewer. The owner checks both faces together.
- [ ] Changes made after the preview invalidate the pending approval. Publication writes the reviewed revision only.
- [ ] A failed update preserves the last good edition. A reapproved correction keeps its link and increments its revision.
- [ ] The author receives a share link after success. No automatic Telegram post is sent.

**Copilot prompt**

> Plan the smallest private preview and manual approval flow for issue 06. Include a correction rehearsal and a rollback test.

## 07 · Deploy Cards to the existing homelab

Choose the audience with the owner, then plan the appropriate independent HTTPS host, deployment configuration and persistent storage.

**Review material**

[architecture.md](../docs/architecture.md) · [telegram-integration.md](../docs/telegram-integration.md)

**Acceptance**

- [ ] The chosen audience has been explicitly reviewed. Group-only mode verifies identity and permission for every data read, with no static bypass.
- [ ] The deployed frontend excludes fixtures, draft files, design exports, credentials and private logs.
- [ ] A viewer rebuild preserves existing editions. A weekly publish requires no app rebuild. Old links keep their season.
- [ ] Smoke tests pass for permitted clients and denied requests. Include a rollback plan. Existing Whistleprint apps remain unchanged.

**Copilot prompt**

> Plan issue 07 against the existing proxy and storage. Describe validation and rollback. Wait for explicit deployment instructions.
