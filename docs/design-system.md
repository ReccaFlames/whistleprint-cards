# Drawing the weekly card

[Phone](../design/mobile-preview.png) · [End of story](../design/card-end.png) · [Compact](../design/compact-back.png) · [Desktop](../design/desktop-back.png) · [States](../design/states.png) · [Mascots](../design/mascots.png)

A cream notebook page is taped onto a tactics board. Put the silliness into crooked stars, highlighter, facial expressions and a handwritten headline. Keep long passages, faces, scores and controls easy to identify.

## Geometry

| Viewport in CSS px | Page target | Body text | Details |
| --- | --- | --- | --- |
| 390 × 844 | 360 × 798 | 17 / 27 | 30 px inner left, 17 right, 62 header, 165 illustrated lead, 56 control |
| 320 × 568 | 298 × 526 | 16 / 25 | 23 left, 12 right, 53 header, 121 lead, 51 control |
| 1440 × 900 | 546 × 820 | 18 / 29 | 44 left, 28 right. Centre a single page over the full pitch. |

These are reference layouts. Fit the available viewport after applying insets. Keep action targets at least 44 px tall. For large text or a short viewport, let the heading and illustrations scroll away with the content. Preserve the controls and the last paragraph. Only one side appears at a time. The comparison image shows both to support review.

Use a thin navy outline and two offset sheet edges. Place a pink vertical margin between a row of punched holes and the text. Leave space above the paper for tape. Keep blue writing rules aligned with the body line height. Do not draw rules through characters. Long names wrap and rows expand.

## Colour and typography

| Use | Token |
| --- | --- |
| Page and pitch | `#FFFDF5` and `#115B48` |
| Outlines and reading text | `#101A50` and `#18254D` |
| Pen blue and marker | `#1849EF` and `#FFE648` |
| Accent and rule | `#D73F23` and `#D4E5EF` |
| Gold, silver, bronze | `#FFE648`, `#CDDEF7`, `#FFAA68` |

Use local Caveat Bold for title, score, position, buttons and the Cards suffix. Use Nunito Regular and Bold for the story and names. Test ą ć ę ł ń ó ś ź ż, currency, percentages, emoji, long words and screen zoom. Retain the accompanying OFL notices. The official whistle and wordmark are unchanged. The SVG artboards embed fonts for browser viewing. Some design editors may require the supplied fonts installed.

## Asset map

Use the paths relative to `public/assets/`. Every mascot is an individual transparent vector file. The visual proof includes optional flourishes which can be omitted on narrow screens.

| Path | Use |
| --- | --- |
| `branding/whistleprint-logo.svg` and `branding/whistleprint-mark.svg` | Original lockup or compact mark |
| `mascots/{mascotId}.svg` | DeepSeek whale, Karol supporter, ChatGPT brain, Gemini star, Sakana shark, Mistral wind, Qwen robot, Grok scribble, Bielik eagle. Kimi has a reserved cat illustration. Use `default.svg` for unknowns. |
| `decorations/board.svg`, `grass.webp` | Tactics overlay and subtle texture over pitch green |
| `decorations/tape.svg`, `highlight.svg`, `underline.svg`, `ink-red.svg` | Page, issue number and accents |
| `decorations/crown.svg`, `rays.svg`, `star.svg`, `cup.svg` | Decorations separate from the mascot so the winner can change |
| `decorations/podium-*.svg` | Stretch the podium block behind a real place number. Both silvers use the same height. |
| `decorations/margin-note.svg` | Unranked contestant note |
| `decorations/action-yellow.svg` and `flip.svg` | Action background and icon, with real Polish labels |

The square icon and wide banner in `brand/` are separate promotional originals. Check the current upload screen for the desired export size. The banner works across rounds and contains no score data.

## Keeping the interface readable

Use real HTML for data and text. Treat the SVGs in the design directory as reference drawings. The offline HTML is a design study with one sample and no network calls. It may flow differently from the fixed SVG and PNG artboards. In the compact view let the results scroll when needed, including the note below Grok. Keep the primary action outside that scrolling area.
