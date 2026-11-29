# Phone layout diagnosis

Reviewed the Canvas and Terminal phone images from the showcase and recaptured `main` (`fa88082`) in Chromium at 390×844 and 360×780. The paired captures use Dash, Parallel research, 19.6 seconds: seven helper lanes and a board with several writes, rather than a sparse idle frame. The final before images were recaptured on the release base (`c2c5bd4`).

- **Hierarchy:** The orb is the right hero, but its orbit geometry consumes roughly the first third of the display. The conversation then leads into four rows of equally emphasized helper controls, so the newest useful answer arrives low on the screen.
- **Organization:** The active-lane controls have no visible heading. Their pill shapes compete with similarly outlined board cards and the epoch badge. Reading the conversation and reading its findings should be one top-to-bottom flow; inspecting a model is a separate action.
- **Density:** More lanes should not push the latest finding off the useful part of the screen. At 360×780 the board starts around y=525; the History handle at y=725 competes for the remaining space. Conversely, the Terminal example has a large unused stretch below just two short entries.
- **Clipping:** The page is not horizontally overflowing. The board is a non-scrollable clipped region with a permanent 32px fade, so it soft-clips real text. History is a different representation; opening it should not be the only way to read the next finding. The decorative grip also suggests a drag the sheet does not support.

## Layout contract

Keep the existing theme and orb art, and leave wide views and recorded clips alone. Put the current findings directly below the conversation. Give the finding list the flexible height and its own scroll region, with no permanent text mask. Group helper buttons in a labeled, lower-priority dock above History, with consistent columns and hit areas. Align everything but the orb to one inset. Keep status, lane inspection, corrections and history intact.
