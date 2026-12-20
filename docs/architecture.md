# A viewer and a private publishing workflow

Serve the independent viewer at `cards.whistleprint.dev` on the homelab only after the owner reviews the deployment configuration. No homelab files have been inspected and no proxy, storage mount or live Sheets integration is configured by this repository. The drawing files and fonts are local. Neither existing application is a runtime dependency for a reader.

## Flow

1. **Prepare privately.** The weekly preparation tool is still fixture-only. Live column IDs, precision and the unresolved source-data questions must be confirmed before it can produce a production snapshot.
2. **Import and write manually.** The owner uploads a clean `CardSnapshot` through the private editor and writes or edits the story there. The browser does not read Sheets or raw input. No model generates prose.
3. **Review together.** Render the combined story and standings using the reader itself. The owner must open the ranking side before the exact saved revision can be approved. Draft files remain outside all static paths.
4. **Approve deliberately.** A fresh owner action publishes only the reviewed revision. Saving a changed draft invalidates its preview. A failed pointer update leaves the last-good edition selected.
5. **Distribute.** Return a stable card link only after the pointer update succeeds. The author shares it manually; no Telegram message is sent. A correction increments the revision without changing the card ID. Prior revisions remain private and can be restored only as a new draft for review.

## Serving modes

| Audience | Reader data flow |
| --- | --- |
| Public | Serve `/published/{id}.json` on the same origin. It returns only the current approved snapshot and requires no Telegram identity. Approved cards are public resources, not secret links; IDs are predictable. |
| Restricted | Serve `/api/cards/{id}` on the same origin. Require fresh server-verified Telegram identity and current group membership on every read. No public JSON fallback or shared caching. |

`CARDS_CARD_ACCESS_MODE` selects the server route and must match `VITE_CARD_ACCESS_MODE` in the viewer build. In either mode, editorial routes use a separate owner-ID allowlist; the public reader cannot access drafts or change publication. Treat public editions as discoverable. The local MVP can run entirely from a fixture.

## Integration boundaries

- If live Sheets preparation is later authorized, configure worksheet access, credentials and season aliases privately. Use [Sheets batch reads](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchGet) with explicit ranges and `UNFORMATTED_VALUE` when using underlying numeric rates. Confirm percentage units directly in the Sheet. Use a configured format only if the contest explicitly ranks displayed values.
- [Sheets authorization scopes](https://developers.google.com/workspace/sheets/api/scopes) apply to the spreadsheet. Publish a clean projection. Keep the raw data, access material, private logs, draft history and approval records outside the static directory.
- Before first deployment, configure DNS, TLS and host routing for Cards. Only the viewer needs rebuilding for a UI change. New editions are data. There is no need to rebuild Lineup or change the Football API to display a round.
