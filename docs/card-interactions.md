# Interaction contract

## Reading

Keep the brand, issue number and action in predictable positions. Let readers select, copy and scroll the story. Use native scrolling on each side. Screen readers should encounter the heading before the text. Treat mascots as decorative where a nearby name already labels them.

The front action is **Pokaż ranking**. The reverse action is **Wróć do podsumowania**. Only an intentional button activation changes faces. A tap inside text, vertical swipe or drag selection should never trigger a flip.

## Turning

1. Preserve the active side’s scroll offset. Keep both faces mounted while switching.
2. Apply perspective around 1,500 px to the outer stage. Rotate an inner element 180° around Y in about 490 ms. Place the back at 180° initially and hide both reverse surfaces. The stage must not resize during rotation.
3. Put scrolling inside the faces. Certain overflow, clipping, opacity and filter values on a `preserve-3d` element can flatten its children. See [MDN on transform style](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/transform-style#description).
4. Make the inactive face inert and exclude it from the accessibility tree. Move focus to the newly visible control or a labelled heading without moving the reader’s scroll position. Expose one active primary button. Ignore duplicate activations during the short transition.
5. The reverse side opens at the winner on first entry. On later visits restore its offset. Returning to the story restores the previous sentence. Reset both scroll positions when the card ID changes.
6. Respect reduced motion and provide an immediate two-state switch if 3D is unavailable. Keyboard Enter and Space activate the same buttons.

## States

| State | Reader experience |
| --- | --- |
| Loading | One steady sheet, flying football and “Wczytuję kartę…” in a polite status region |
| Missing, malformed or unpublished | “Karta niedostępna” with no draft and no switch to another round |
| Temporary failure | “Sprawdź link lub spróbuj ponownie.” and an enabled “Spróbuj ponownie” action |
| No eligible scores | Keep the story. Replace the podium with “Brak wyników w tej kolejce”. Show only confirmed exclusions. |
| Large tie | Use a readable ordered list with the actual rank on every row. Do not discard tied entries. |

The offline file demonstrates the first two faces only. Loading and retry are separate artboards. Test in real Telegram webviews before release.
