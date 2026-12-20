# Ranking only the selected round

The week 15 snapshot is based on the displayed percentages in row **15** of the weekly board and the author’s clarifications. The season board is context for the writer. The supplied screenshots do not establish the underlying weekly denominators or precision.

## Expected week 15

| Rank | Contestant | Score | Treatment |
| --- | --- | --- | --- |
| 1 | DeepSeek | 100% | Centre, gold |
| 2 | Karol | 75% | Human, silver left |
| 2 | ChatGPT | 75% | Astra Max, silver right |
| 4 | Gemini | 63% | First list row |
| 5 | Sakana | 60% | Weekly place, separate from season bronze |
| 6 | Mistral | 56% | Shared sixth |
| 6 | Qwen | 56% | Shared sixth |
| 8 | Grok | 50% | Final ranked entry |
| — | Bielik | Bez typów | Confirmed skip, no numeric place |

There are eight ranked entries, two shared places and no bronze. Kimi has a blank in the week 15 row and no explanation in the story. Omit Kimi in the fixture. The automation should flag unresolved participation for review.

## Normalization rules

1. Select the explicit competition, season and matchweek. Require one result row. Validate configured headers and source IDs before reading cells. The column slots in [weekly-input.json](../fixtures/weekly-input.json) are local aliases only. Do not rely on a screenshot’s clipped headings.
2. Map `KarolAI` to the human `karol`. Map ChatGPT to one stable participant `chatgpt`. Retain `SOL` for historic editions and `Astra Max` for the current one. The author confirms these are versions of a single participant. Preserve the version selected for every published card.
3. Assign the two Astra columns distinct source IDs even if their headers differ only in case. If both have equal scores, emit one Astra row. One populated slot can supply the score. If both are populated but differ, stop for review. If both SOL and Astra appear, require a configured active version for that round. Never average, pick the larger score, or silently overwrite an entry.
4. Require the declared numeric unit. A Sheets percentage cell with raw value `0.75` represents 75%. The fixture uses percentage points and contains `75`. A value of `1` is ambiguous without a unit. Retain a true scored zero. Treat missing values, errors, pending matches and zero eligible picks separately.
5. Use authoritative weekly scores when available. If rebuilding from individual predictions becomes necessary, confirm the formula, what settles a pick, voids, postponed games, `NO_BET` and any minimum participation rule with the owner. Never recover counts by guessing from a rounded percentage. A skipped round adds no zero.
6. For week 15, compare displayed scores and follow the author’s ties. For future automation, confirm whether the contest ranks exact rates or rounded values. Prefer source precision unless rounding is part of the rules. With exact counts, compare ratios without rounding. If rounding hides different places, expose sufficient precision in the UI.
7. Sort by descending performance. Give each contestant **one plus the number of strictly better contestants**. Keep the configured roster order inside ties. A shared place is not broken by name. Publish explicit ranks.
8. With three distinct leaders show 2–1–3. With week 15 show 2–1–2. Two equal winners both get gold and the next gets third. For four or more medal recipients or crowded names, switch to a labelled medal list. Keep every contestant once. Never force a bronze or leave an announced rank out of the list.

Use the [edge cases](../fixtures/ranking-cases.json) to test each rule independently.
