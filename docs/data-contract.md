# Card contract · version 1

Use the [week 15 example](../fixtures/matchweek-15.json) alongside the [structural schema](../fixtures/card.schema.json). The example uses visible whole percentages. Live scoring precision remains an owner decision.

| Field | Meaning |
| --- | --- |
| `schemaVersion` | Reader contract version. Reject unsupported structures gracefully. |
| `cardId` | Stable lowercase identifier such as `pl_2026_27_mw15`. Validate it as a league, season and round. |
| `revision` | Positive integer for an approved edition or private preview. Publication is a server-side action. |
| `competition`, `season`, `matchweek` | Reader-facing scope. Ensure these agree with the requested ID. |
| `title`, `summary` | Author-owned plain text. Preserve line breaks, Polish letters and emojis. Never render untrusted HTML. |
| `metric`, `scorePrecision` | This example uses hit rate, with scores in percentage points. Precision describes the source. |
| `rankings` | Ordered list. Each record has an explicit place, `id`, `kind`, `name`, `mascotId`, numeric `scorePct` and optional version. Counts are optional and must be sourced. |
| `unranked` | Confirmed exclusions. Null rank and null score. Render `no_picks` as “Bez typów”. |

Validate unique identities across both arrays and the competition ranking sequence beyond structural validation. Validate each score from 0 to 100. If counts are present, require both counts and check that correct picks do not exceed eligible picks. Validate against the configured rounding rule. Resolve mascot IDs through a trusted asset map.

## Files used only for the study

- [Weekly input](../fixtures/weekly-input.json) transcribes the visible cells of rows 14 and 15. The order follows the supplied matrix. In a live Sheet use validated header mappings and stable slot IDs. Preserve missing columns, including trailing blanks.
- [Contestants](../fixtures/contestants.json) describes the human and model identities. The slot labels are aliases for this study.
- [Reading layout](../fixtures/reading-layout.json) indicates where the visual study breaks the supplied paragraph and adds emphasis. It illustrates the design. For new cards, the author can enter line breaks directly. Do not infer editorial highlights or jokes in the ranking job.
- [Season checks](../fixtures/season-checks.json) show why weekly data cannot be recovered from the general board. Never ship this file with the viewer.
- [Ranking cases](../fixtures/ranking-cases.json) are synthetic tests, except where explicitly labelled week 15.

Treat development fixtures as private test material. Keep them out of the production bundle, including import paths that Vite could package. Only the approved card can be published.
