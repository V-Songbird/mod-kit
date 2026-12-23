# Composer chips, queued messages, slash popup, PR chips, key caps

CODE, read in Desktop's renderer on 5.11492 and not seen on screen, unless marked. Px are with a mouse.

A mod draws none of these. They are the neighbours of a band, a footer chip and a transcript row, and the model for a mod's own chips, counts and status words.

## 1. Attachment chips

Kinds: Image, Video, File, Quote. A pasted text is a File with the badge "PASTED" and the label "Pasted text". Only two states exist: pending and failed.

- Tile (image, video, file): a **120 × 120** square, radius 12, a 1 px hairline ring in `border-strong`.
- Pending: a shimmer over the tile, content at 50% opacity, badge hidden.
- Failed: content at 50%; a strip at the bottom, `caption` in `text-danger` on `surface-1`, padding 8 × 6, with a retry link in the same ink. Failure copy is a short noun phrase: "Too large to send", "Upload failed", "Can't read file", "Not allowed by your admin".
- Remove: a 20 px circle with an `X`, 8 px outside the top-end corner, hidden until the tile is hovered or focused, in a tooltip "Remove {item}". Delete or Backspace on a focused tile removes it.
- File tile: name in `footnote`, clamped to 4, 3 or 2 lines, split so the last 12 characters (the extension) stay; description in `caption` and secondary ink ("N lines" or a size); a neutral Badge with the uppercased extension.
- Quote row: radius 10, `fill-ghost-hover`, padding 6 px, a `Reply` icon in muted ink, the passage in secondary ink on one line between typographic quotes, an always-visible ghost `X`.
- Chips move and fade over .18 s; the row fades over .2 s.

## 2. Queued messages

- There is **no visible "queued" label**. A queued message is the user bubble in the muted ink. A pending one pulses in the secondary ink.
- Screen readers get a live status: "1 message queued. Will send after the current response."
- Actions sit outside the bubble, bottom-aligned, 6 px away: ghost icon-only Buttons "Send now", "Edit in composer", "Remove from queue".

The lesson for a mod: native shows "waiting" by muting the thing itself and by a live status for assistive tech, not by a label or a badge.

## 3. Slash-command popup

- Shell: 260 px wide and at most 480 px high, or at most 384 px (INF for which popup gets which). Row 32 px, section header 25, separator 9.
- Section header: `footnote`, medium, muted, 10 px side padding.
- Separator: 1 px in `border`, 10 px side inset, 4 px above and below.
- Row: 10 px side padding, 8 px gap, radius 8, body text. Highlighted: `fill-ghost-selected` (10% ink light, 15% dark).
- Row content in order: a 20 px icon at 50% opacity; the label, truncated, with the matched part semibold; an alias in the secondary ink; at the far end a `caption` subtitle; a neutral Badge.
- Plain rows add a suffix, an accent `Check` when checked, a Switch for toggles, a `CaretRight` for submenus.
- The description is **not in the row**: it is a separate hover card anchored to the active row (description, plugin, repository).
- Keys: arrows move, Tab and Enter pick, Esc closes. No key hint is drawn inside the popup.

For a mod's own list: a 28 px row, 8 px gap, label then muted value at the far end, the match or the selected thing in a heavier weight, the long explanation in a hover card, never in the row.

## 4. PR status

### Header chip: a text-only Badge

| Status | Variant | Text |
|---|---|---|
| merged | pro | Merged |
| closed, draft | neutral | Closed, Draft |
| queued, ready, approved | success | In merge queue, Ready to merge, Approved |
| conflicts, checks failing | danger | Merge conflicts, Checks failing |
| changes requested | warning | Changes requested |
| checks running, checks passing | neutral | Checks running, Checks passing |
| waiting for review, open | accent | Waiting for review, Open |

Badge: 22 px high, 12 px text, weight 500, a **transparent pill with a 1 px line and colored text**, not a tinted fill. The inks are the `text-accent`, `-success`, `-warning` and `-danger` of `desktop-tokens.md`; neutral is the secondary ink.

### Session-panel chip

Not a Badge: a 12 px icon and a label in the state color on that color at 18%; `draft` uses 5% ink.

| State | Icon | Ink light / dark |
|---|---|---|
| open, approved | GitPullRequest, CheckCircle | `#1e9e3c` / `#32d74b` |
| changes requested, closed | XCircle, GitPullRequestClosed | `#ff3a30` / `#ff6159` |
| conflicting | GitMergeConflict | `#c5621b` / `#fa832e` |
| draft | GitPullRequestDraft | `#737373` / `#a6a6a6` |
| queued | GitMergeQueue | `#98801f` / `#ffd014` |
| merged | GitMergedSimple | `#8e6bd9` / `#b796ff` |

A mod's state words use `success`, `warning`, `error` and plain ink (`recipes.md`, recipe 22).

### PR row in the Changes section

- Line 1, `footnote` in the secondary ink: state chip, repository and `#N` (tabular), " · " author, " · " a narrow relative date.
- Line 2: the title, body medium in primary ink, two lines at most; at the far end two pills (5% ink, 8 × 2 px padding): "{n} files" and the `+N −N` diffstat.

## 5. Goal section body

- Summary in the head: "Achieved in # turns", "Not checked yet", "# turns", "# turns · last check: {reason}".
- Body: the condition in body text, two lines at most; under it a status line in `footnote` and secondary ink; when met, a `Check` in `text-success` before it.
- Actions ("Edit goal", "Clear goal"): ghost icon Buttons, hidden until the card is hovered or focused.

## 6. Collapsed lines in a diff

"{count} unmodified lines" ("1 unmodified line"): one line with ellipsis, in the line-number ink, one character of side padding, not selectable; the count underlines on hover where the gap can be expanded.

## 7. Key caps

- Cap: **18 px high** at 12 px text, radius 4, a 1 px line at 18% of the ink, transparent, square for one character, 3 px side padding for more. Keys of one chord sit 2 px apart. Each key carries a spoken name for screen readers.
- A mod's hint for a key is plain `caption` text in `subtle` ink ("Ctrl+K"). It cannot draw a cap; a bordered Box around a letter only imitates one.

## 8. Sidebar session mark

- A 14 px slot holds a 6 px dot: running in muted ink (animated), awaiting in `fill-warning`, **unread in `fill-accent`**. Idle is a 6 px ring at 50%.
- A Code session shows its icon with the dot at the top-end corner; an error is a 10 px `Warning` there; awaiting is a `Hand` or `Help` icon in `text-warning`.

## Not read

The user bubble's base radius and padding, the slash popup shell's own style, per-file rows in Changes, the sidebar's hover actions.
