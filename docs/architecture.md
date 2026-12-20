# A viewer and a private publishing workflow

Serve the independent viewer at `cards.whistleprint.dev` on the same homelab as the other Whistleprint services. Reuse the domain, HTTPS reverse proxy and Sheets integration. The drawing files and fonts are local. Neither existing application is a runtime dependency for a reader.

## Flow

1. **Prepare privately.** A scheduled Python job reads the chosen result row, roster and summary. Match by league, season and round. Validate completeness before ranking. Check [the ranking policy](ranking-rules.md) for unresolved cases.
2. **Write manually.** The owner writes one `Matchweek_Summaries` record with `card_id`, `title`, `summary_text` and `updated_at`. Keep the ranking algorithm separate from the story. No model generates prose.
3. **Review together.** Render a private preview of a particular combined revision. Show conflicts and the exact positions behind the author’s jokes. Do not expose a draft path on the public server.
4. **Approve deliberately.** A restricted owner action publishes the reviewed snapshot. If the story, mapping or scores changed, refresh the draft and require another review. The preparation job has no authority to publish.
5. **Distribute.** Return the Telegram link only on success. The author posts it manually. A later correction produces a new revision with the same stable card ID. Retain the previous edition privately. Failure leaves the previous public snapshot untouched.

## Serving modes

| Audience | Reader data flow |
| --- | --- |
| Public | Read `/published/pl_2026_27_mw15.json` on the same origin. Give the web server a read-only mount of a persistent directory. Publish by atomic replacement on the same filesystem and revalidate on subsequent requests. Keep the directory separate from the Vite build. |
| Restricted | Serve a protected same-origin `/api/cards/{id}` route. Require server-verified Telegram identity and an authorization decision on every read. No public JSON mount, unguarded browser fallback or shared caching of private responses. |

Treat any public URL as discoverable. Agree the mode before releasing real data. The local MVP can run entirely from a fixture. A private implementation needs a small protected data service.

## Integration boundaries

- Configure the actual worksheet, credentials and season aliases privately. Use [Sheets batch reads](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchGet) with explicit ranges and `UNFORMATTED_VALUE` when using underlying numeric rates. Confirm percentage units directly in the Sheet. Use a configured format only if the contest explicitly ranks displayed values.
- [Sheets authorization scopes](https://developers.google.com/workspace/sheets/api/scopes) apply to the spreadsheet. Publish a clean projection. Keep the raw data, access material, private logs, draft history and approval records outside the static directory.
- Before first deployment, configure DNS, TLS and host routing for Cards. Only the viewer needs rebuilding for a UI change. New editions are data. There is no need to rebuild Lineup or change the Football API to display a round.
