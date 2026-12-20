# Private editorial approval

Stage 2 provides an owner-only editor and durable approval flow. It does not connect to Sheets, calculate live standings, or send Telegram messages.

## Access

Open the registered Mini App with the start parameter `editorial` (for example, `https://t.me/<bot>/<short-name>?startapp=editorial`). The server verifies fresh signed Telegram `initData` and requires its user ID to match `TELEGRAM_OWNER_ID`. Group membership is not editorial authorization. A browser without Telegram `initData`, an invalid signature, or a different Telegram account cannot read drafts or approve an edition.

The client contains editor code but no private card data or credentials. All editorial reads and writes go through the no-store `/api/editorial/` routes.

## Prepare and approve

1. Prepare and verify a clean `CardSnapshot` outside the browser. Do not upload a raw spreadsheet, credentials, or the week 15 fixture as production data; the weekly source pipeline remains unresolved and fixture-only.
2. Open **Panel redakcyjny** in the Telegram Mini App. Load an existing card ID or select a prepared JSON file. The file must match the validated card schema.
3. Edit the title and story text as needed, then select **Zapisz szkic**. Standings remain part of the combined snapshot and are not recalculated by the editor.
4. Select **Podgląd obu stron**. Read the story, open the ranking side, then select **Zatwierdź i opublikuj tę wersję**. The server publishes the exact stored preview and only then returns the stable Telegram Mini App link.
5. To correct a card, load it, edit and save a new draft, preview both sides, and approve again. The stable card ID remains the same and the revision increments.
6. To restore an earlier edition, select it under **Przywróć wersję**. This creates a new draft; it still requires a fresh preview and approval.

Saving a draft replaces the pending preview token. A stale token or a concurrent revision change is rejected. If a write fails, the current pointer remains on the last-good revision and no share link is returned. Nothing is posted to Telegram automatically.

## Private storage

Set `CARDS_DATA_DIR` to an existing server directory outside the application, `public/` and `dist/`, with permissions private to the server user (`0700`). Keep one API server process on the host using this filesystem store.

```text
CARDS_DATA_DIR/
  drafts/{cardId}.json
  editions/{cardId}/current.json
  editions/{cardId}/revisions/{revision}.json
  locks/{cardId}.lock
```

Draft and revision files are private. `current.json` is atomically replaced only after an immutable revision is written. The reader resolves only the revision selected by that pointer.
