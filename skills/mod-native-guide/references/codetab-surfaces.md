# Code-tab native surfaces beside a mod

What Claude draws natively around a pane or band: code blocks, inline code, diffs, the composer's notices, the session panel, the sidebar rows, loading and empty states, scrollbars, selection and focus. Use it to match a neighbour, in look and in wording, and to avoid redrawing what the app already shows.

- Everything here is CODE, read in Desktop's renderer and not seen on screen. Layouts and strings come from 5.11492; what is marked "now" was read again in 19.39161.7.
- Hex values are for comparing against a screenshot. A mod writes theme keys. Token values: [desktop-tokens.md](desktop-tokens.md).

## Sizes

| Use | Size and line |
|---|---|
| `footnote` | 13 on 17 px |
| `caption` | 12 on 17 px |
| Body | 14 on 20 px. In a transcript message the person's text-size setting changes it |
| Code | 13 on 19 px |
| Reply prose and the composer's draft | 15 px, on 21 px |
| Control | 28 px with a mouse, 32 px on touch; 24, 28 and 40 px for `xs`, `sm` and `lg` |
| Head of a session panel section | 24 px, INF; 32 px for a list row in the panel |

## 1. Code block, inline code, diff

**Code block in the transcript.**

- As wide as its content, up to the column; full width when shell output follows. Radius 8 px, with a 1 px outline in `border` drawn inside.
- No header strip and no line numbers. Padding 12 px above and below, 10 px plus one character at the left.
- The language label and the buttons sit over the top right corner: the label is `caption` in the secondary ink (now), at most 20 characters; the buttons are 28 px ghost icons, "Copy code" and then "Copied" (es-419 "Copiar código", "Copiado"), centered on the first line.
- A code block a mod draws with `Code` has line numbers and wraps, with the copy button at the top right.
- Elsewhere, as in settings, a code block is a filled box: radius 8 px on `alpha-1`, a 24 to 36 px header, and a copy button that shows on hover.

**Inline code** (now). Mono at 0.9 em in the surrounding ink, on the ghost-hover fill, no border, radius 4 px, padding 1 × 4 px. Older builds drew it red with a hairline.

**Diff rows.**

- Added and removed inks are `--cds-text-git-added` and `--cds-text-git-removed`; modified lines take the accent.
- A changed row's background is the surface mixed with 12% of that ink in light and 20% in dark; a changed word adds 15% and 20%. A context row is barely tinted.
- The gutter marks a changed line with a 3 px inset bar. Line numbers are muted, and secondary on changed lines. The number cell is padded 18 px on the left; a line 4 px at the start and 12 px at the end.
- Unified, wrapped, file header off. A side-by-side view needs 560 px. The gap between hunks is a 4 px strip, or a row that expands.
- Words: "Side by side", "Needs a wider pane", "Word wrap" (es-419 "Ajuste de línea"), "{n} files", "No file changes in this pull request."

## 2. Composer

- **Placeholder.** Muted ink, fading in after half a second: "What's up next?", "Reply…" (es-419 "Responde…").
- **Notices.** A banner above the composer: now radius 14 px, padding 12 × 14 px; gap 6 px to the composer, at most 600 px of copy. An `Info` or `Warning` icon, a medium-weight title, a secondary body, `secondary` Buttons, and a ghost "Dismiss" (es-419 "Descartar"). Neutral is `surface-1` with a ring; warning and danger take the tinted `bg-warning` or `bg-danger` with ink and ring of the same family.
- **Queued messages.** Above the composer, in the message's own text size: "Queued" ("En cola"), "{n} queued", "Remove queued message" ("Quitar mensaje en cola").
- **Attachment chips.** "Image", "File", "Pasted text" ("Texto pegado"), "Quote" ("Cita"), "{n} lines". Failures: "Upload failed", "No longer available", "Attach again from your device", "Can't be sent to this session".
- **The `+` menu.** "Add files or photos", "Slash commands", "Connectors", "Manage connectors", "Add connectors", "Browse connectors", "Reconnect", "Connecting…", "Plugins", "Add plugins", "Manage plugins", "Browse plugins", "Search plugins", "No matches", "{n} skills", "Managed by your organization".

## 3. Session panel: Changes, Compact session, Goal, Connectors

- The panel scrolls with its bar hidden and its edges faded. A section has a title, a count summary, a menu and a body. **A mod's section carries the plugin's name where the summary goes, and a menu with one item, "Close"** ("Cerrar"). An empty section hides.
- **Changes** ("Cambios"), with "{n} pull requests". Status words: Merged (Fusionado), Closed (Cerrado), Draft (Borrador), In merge queue (En cola de fusión), Merge conflicts, Changes requested (Cambios solicitados), Checks failing, Checks running (Ejecutando verificaciones), Checks passing, Ready to merge, Approved (Aprobado), Waiting for review, Open. "No checks reported yet.", "Couldn't refresh just now. Showing the last loaded checks."
- **Compact session** ("Compactar sesión") is an entry of the slash list, not a row of the panel; "Compacting session…" while it runs.
- **Goal** ("Objetivo") is a section of its own.
- **Connectors**: "{n} connected", "{n} to reconnect" ("{n} por reconectar"). Rows in `footnote` with a trailing state, "Off" ("Desactivado") or "Unavailable" ("No disponible") in the muted ink and "Reconnect" ("Reconectar") in the warning ink; "Authenticate" ("Autenticar"), "Manage connectors". Row padding 6 × 4 px.

## 4. Sidebar session list (Code tab)

- The list is 288 px wide. A row (now): 32 px tall, 14 px text, a 28 px leading slot with a 20 px icon, 8 px gap, radius 8 px, a 24 px control inside. On touch it is 44 px with a 36 px control.
- A row with a description stacks it 2 px below in 12 px on a 16 px line. A long meta line fades its last 24 px.
- Hover and keyboard focus take the ghost-hover fill, the open row the ghost-selected fill. Focus adds an inset 1 px accent ring with a soft 6 px glow. Hover actions fade in at the end of the row, in the muted ink.
- Group headings are 12 px, 16 px below the group before.
- **Status marks.** A 6 px dot: accent for ready or unread, `fill-warning` for waiting, `fill-danger` for an error, muted and blinking (1.2 s, still under reduced motion) while it runs. An inactive one is a hollow ring at half strength.
- Words: Pinned (Fijado), Recents (Recientes), Today (Hoy), Yesterday (Ayer), This week (Esta semana), Older (Anteriores), New session (Nueva sesión), Show more sessions (Mostrar más sesiones), Running (Ejecutando), Needs attention (Requiere atención), Needs input (Requiere información), Waiting for you (Esperando tu respuesta), Unread (Sin leer).

## 5. Plugin, skill and connector cards

- "Suggested skills" ("Se sugirieron Skills") and "Suggested connectors" ("Conectores sugeridos") in the Code transcript are **tool-call rows, not cards**.
- A mod's interface is named by the host in three places: "Plugin panes" labels the tab list of its panes, "Plugin status lines" titles the popover that holds status lines with no room, and "Plugin" is the kind of its tab.

## 7. Usage-meter thresholds

- A meter turns to the warning fill at 75% and to the danger fill at 90%, unless its caller gives a tone. Below that it is the accent fill.
- The bar is 4 px tall and round, on a track in `--cds-chart-reference-tint` (now). It has `role="progressbar"`.
- The header's ring is 14 px with a 2 px stroke, round caps, a `border-strong` track, and turns over 300 ms.

## 8. Empty and loading states

- **Spinner**: 12, 16 or 20 px, stroke 1.5 to 2, a `border` track with a muted arc, one turn a second, still under reduced motion.
- **Skeleton**: bars one line tall with a 2 s sweep. **Shimmering text** marks a verb in progress ("Working…", "Thinking…"). INF from use: a spinner for a button or section, a skeleton for a list, shimmering text for the agent's progress.
- A placeholder shows only after half a second, so a fast load never flashes.
- There is no empty-state component: a line of body or `footnote` text in the muted ink. Words: "No results" ("Sin resultados"), "No matches" ("Sin coincidencias"), "Nothing to list" ("No hay nada que mostrar"), "No matching files." ("No se encontraron archivos coincidentes."), "Loading…" ("Cargando…"), "Loading older messages" ("Cargando mensajes anteriores").

## 9. Scrollbars, selection and focus

- Scrollbars are thin, with a translucent ink thumb on a clear track (now `--cds-alpha-4`). The panel and the sidebar hide theirs and fade their edges.
- Text selection is the system's highlight.
- A focused control has a 1 px gap in the page color, a 1 px accent ring and a soft 6 px accent halo (now).
- Titles, toggles and copy status cannot be selected; the rest of the transcript can.

## Not read

The rows of the slash and mention popups, the class of an attachment chip or a queued row, the body of a PR row and of Goal, the diff's wording for collapsed lines, and a component for keyboard hints.
