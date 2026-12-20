# Whistleprint Cards

An independent React, TypeScript and Vite viewer for a weekly Premier League story in Polish. The author writes every recap and owns the publish decision.

- Read the requested ticket in `docs/github-issues.md`, the linked specifications and relevant existing code. Work one issue at a time. Start with the approach, affected files and tests. When asked for a plan, stop before editing.
- Use English for project documentation, code and tests. Preserve Polish interface labels and story text. Avoid automatically translating, rewriting or correcting the author’s copy.
- Begin with `fixtures/matchweek-15.json`. Treat the HTML study as a visual reference. Implement real selectable text and native buttons. Never use a screenshot for the live card, make the whole face clickable or infer rank from the array index.
- Karol is a person. ChatGPT has one current Astra Max identity. SOL is historical. A duplicated or differently cased column needs explicit mapping. Preserve ties. An empty cell, a confirmed skip and a scored zero are distinct.
- The weekly matrix is authoritative for the selected week. Keep the season board and its “Ostatnia kolejka” field out of weekly ranking calculations.
- Keep both scroll positions, keyboard navigation and a reduced-motion state. Use local art and fonts. Keep the controls visible on small screens. Avoid runtime dependency on Lineup or external artwork.
- Never put a bot token, private sheet key, draft, service credentials or raw input sheet under `public/` or expose them through a client build. Do not fetch a private spreadsheet from a browser. Production should read only approved card data.
- Keep the implementation focused on this repository. Leave the other Whistleprint applications alone. Do not publish, deploy, change external data or send Telegram messages as part of a viewer ticket.
- Run the project’s actual lint, type, build and test commands where available. Report results and any device coverage that remains. Check the acceptance criteria before describing an issue as complete.
