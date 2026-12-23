# How Desktop's engine behaves around a mod's tree

CODE unless marked: read in Desktop's engine, Code tab and composer on 5.11492, and in part again on 6.28899, 18.19841 and 19.39161.7; a line that changed names its build. INF marks inference. Little of it was seen on screen.

## 0. Which elements a surface gives (`$.ui.resolve(e)`)

Every surface gives Box, Text, Button, Input, Select, Link, Code, Markdown, Progress and Image. The rest (DOC 2.1.354, `Elements`):

| `e.surface` | Also has |
|---|---|
| `terminal` | Client, Raster |
| `desktop` | **Svg**, Client, Shader |
| `mobile` | **Svg**, Shader |
| `vscode` | **Svg** |

- **`'Svg' in ui` does not tell the surface.** The table a mod gets holds a stub, which draws a fragment, for every element name the engine knows and the surface lacks. So `'X' in ui` answers one question only: does this engine version know element X. Whether the surface draws it is `e.surface`: test `e.surface === 'terminal'` first. An `Svg` written on the terminal draws nothing (probed with `claude plugin test`, 2.1.319 and 2.1.325).
- `Progress` is new in 2.1.325. On an older engine `ui.Progress` is undefined, so a mod that must run there tests `'Progress' in ui`.
- Another plugin can change the table: a `ui.resolve` hook may answer with its own. An element it leaves out draws a fragment, and the engine logs `$.ui.resolve: <Name> was withheld by a ui.resolve hook; it draws a fragment`.
- There are four surfaces, not two. A mod that branches on `e.surface === 'terminal'` treats `mobile` and `vscode` as Desktop; nothing in this skill was measured on those two.

## 1. `$.prompt.suggest`

Earlier builds were reported as "shown, never drawn" (OBS). The composer does have the paint path since 5.11492:

- The engine answers `{ shown }`. It is true only when a composer exists, is empty, and the session is not busy.
- The composer paints the text over the empty draft, one line with an ellipsis, in the muted ink, and blanks the placeholder. <kbd>Tab</kbd> or the forward arrow accepts it.
- It paints under narrower conditions than the answer: not in bash mode, with an attachment on the draft, or while dictating. INF: this is how a mod can be told "shown" while nothing is painted.

Rule for a mod: treat `isShown` (`shown` on the wire) as "accepted", not "visible". Keep the Button that calls `$.prompt.fill` as the reliable path. UNVERIFIED on screen.

## 2. `$.prompt.fill` decorations

- Reply shape `{supported:true, text, cursor, decorations?, superseded?}`. Run schema: `{start, end, color?, backgroundColor?, dimColor?, bold?, italic?, underline?, strikethrough?}`.
- The engine first mends the list: runs are clamped to the text, an empty one is dropped alone, edges move to a grapheme start and later entries win (DOC 2.1.354). Desktop then drops the whole list, text kept, when: it is not an array; it has more than 500 runs; a run fails the schema; runs overlap, are unordered or have `end <= start`; the last `end` passes the text; or any offset is off a grapheme boundary.
- **Bold is semibold (580), not 700.** `dimColor` is the color at 60%, or the dim ink. Hex, `rgb()`, `hsl()`, theme keys and the fixed ANSI names resolve; anything else is dropped.
- Desktop paints no virtual text: the name does not exist in the app (19.39161.7).
- Refused or dropped: text over 1,000,000 characters; a rewrite that "would add characters the person cannot see" or "would not read back as written" (debug log); a fill over an unread non-empty draft the host did not fill (`filled:false`).

## 3. When a drawn site is asked again

- A site is keyed by the JSON of its props. The DOM is rebuilt only when the answer object changes.
- Pacing: `AssistantMessage`, `Pane` and `AbovePrompt` **coalesce** (an ask in flight marks the site dirty and one more ask follows the answer); every other component **supersedes** (the new ask aborts the one in flight).
- Minimum gap between asks: **1,000 ms** for AskUserQuestion, AssistantMessage, CommandOutput, InfoNotice, Spinner, ToolGroup, ToolProgress, ToolResult, ToolUse, TurnDuration, UserMessage and AgentRow; 500 ms for Theme; **0 ms** for AbovePrompt, Pane, SessionMode and PromptHint (6.28899).
- Width: `bodyColumns = floor((clientWidth - padding) / cellWidth)`, once per animation frame; while a pointer is down in the site the update is held and sent 200 ms after release. So a drag does not redraw the tree under the pointer.
- A viewport change re-asks every site of the session, 150 ms after it settles.
- `$.ui.invalidate` with instances re-asks those; without, and on session start, warm and serve events, it re-asks every site.
- There is **no clock**: nothing re-asks on a timer. A value that changes with time needs the mod to invalidate (INF).
- An ask times out at 20 s; an unanswered ask is retried once; two misses mark the component unhooked and it draws nothing.
- Between asks the old tree stays on screen. It is cleared only by a null answer.
- Empty pane: "Nothing to show yet" with "{plugin} has not drawn in this pane", hidden for 0.5 s and then faded in. A pane that answers within half a second never flashes it.

Rules for a mod: a transcript row cannot animate faster than once a second; a band or pane can redraw as fast as it invalidates, so throttle on the mod's side; never rely on a redraw during a drag.

## 4. Limits on a tree

**Whole tree.** Desktop 18.19841 refuses it past 160,000 entries (strings included), past 35 levels, when one child of a top `Box` holds more than 262,144 characters of text, when a node object is used twice, or when it holds a `div`, `span` or `b`. Desktop 5.11492 and 6.28899 stopped at **2,000 nodes**, depth **32** and **262,144** characters, with a `Select`'s options and a `Markdown`'s links counted as nodes: a mod that fits there fits everywhere. Over any bound the whole answer is refused and the site clears, with no message to the person. A `Client` module's answer has other bounds ([Client](desktop-elements.md#client)).

**One node** (a failing node degrades to its children only; the rest survives):

| Thing | Bound |
|---|---|
| `Select` options | 500 |
| `Input` rows | clamped to 200 |
| `Input` length | 16,384 |
| `Link` href | 2,048 characters, `https:`, or `http:` only for `localhost`, `127.0.0.1` or `[::1]`; otherwise drawn as plain text (6.28899) |
| `Markdown` pressable links | 500, each 2,048 |
| `Svg` | source 131,072 characters, width and height 4,096, no children |
| Client key, module and plugin ids | 256 characters |

**Other bounds.** 64 panes per roster (more refuses the whole roster). Toast and status text up to 4,096 characters; the Code tab keeps a toast at least 6 s and cuts it to 239 characters plus "…". A toast lasts 4 s by default; the CLI refuses more than 60 s before it is sent (`terminal.md`). A `Client` post over 100,000 characters is not sent, more than 32 timers is refused, a render must answer within 2 s.

### What the person sees when a mod fails

| Failure | On screen | What the mod should do |
|---|---|---|
| The hook throws, or answers something that is not a tree | the hook is skipped: its `.catch` answers, else the site draws as if the mod had passed, and only the debug log says why (OBS 2.1.354). A pane then shows "Nothing to show yet" | catch inside the hook and return the error state (`recipes.md`, recipe 18) |
| The tree passes a whole-tree bound | refused whole, same as above, with no message to the person | cap every list before building it; count about six nodes per row with an Svg |
| One node breaks its own bound (a 501st option, a bad `href`, an oversized Svg) | only that node degrades to its children or to plain text | nothing: the rest draws |
| The hook does not answer in 20 s | the old tree stays; after a retry and a second miss the component draws nothing until the session re-asks | never await a slow call inside `ui.render`: read from `$.state`, and fill the state from an event |
| The hook runs past its budget (10 s, DOC 2.1.332, types) | the engine drops the answer; the person may see the skip as a dim transcript line only while the folder hot-reloads | same |
| State of an old shape after an update | reads as absent | the empty state is also the "shape changed" state: make it read well |

## 5. Hover cards, exactly

- A card is a Box with `position="absolute"`, `display="none"` and `hover={{ display: 'flex' }}`. Where the site lifts hover cards (the band and the rail pane, not the dock pane) it becomes a native popover, and its anchor can be focused and is described by it.
- Stripped from a lifted card: its position, size, margin, padding, border and `backgroundColor`.
- Host chrome instead: as wide as its content up to 360 px, padding 12 × 16, `surface-3`, radius 12, ring plus the popover shadow. A card too tall for the window scrolls.
- Opens **at once** on pointer enter and on keyboard focus. Closes 150 ms after pointer leave, on focus out, on <kbd>Esc</kbd>, on any scroll outside the card and on resize. No cap on how many are open; a card open before a redraw is shown again after it.
- Position: **above** the anchor, left edges aligned (not centered), 8 px from the window edges; below when it does not fit above. If it cannot be placed it closes.
- A card that is not lifted is plain CSS hover: it never opens on touch or keyboard.

## 6. Focus and keys inside a site

- No roving focus and no arrow navigation: <kbd>Tab</kbd> walks buttons, inputs, selects, links and hover anchors in document order.
- Focus ring: the focus shadow on `:focus-visible`, the same ring as native controls.
- `autoFocus` focuses the first such element at draw time, only if nothing in the site already has focus. Focus is restored after a redraw by key, else by index.
- `hotkey` takes one digit, lowercase letter or ASCII punctuation mark (DOC 2.1.354). The Button gets a small cue square. It fires only when the key comes from inside the site, without Ctrl, Meta or Alt, without Shift unless the key is a digit, not during IME composition, and not while typing in a field. A held key does not repeat the press. If two Buttons of one site share a hotkey the **last** in document order is pressed.
- <kbd>Esc</kbd> in a mod field blurs it and returns focus to the host; it also closes an open hover card or Select list. Elsewhere the engine leaves Esc alone.
- `Input`: a single line submits on <kbd>Enter</kbd>; a multi-line one only when it has a `submitLabel`, with <kbd>Shift</kbd>+<kbd>Enter</kbd> for a newline and <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to submit. IME composition is held until it ends.

## 7. Select and Input as drawn

`Select` is a custom combobox, not a native `<select>`.

- Button: control height, padding 8 px right and 12 px left, `fill-field`, a 14 px caret in the secondary ink.
- List: a popover on `surface-3`, radius 12, ring and popover shadow; as wide as the button, at least 128 px and at most 320 px; at most 320 px high. Opens 4 px below, left-aligned; above when below does not fit.
- Option: full control height, 12 px sides, one line with ellipsis; the active or hovered option takes `fill-ghost-hover`; a 12 px check mark at the end, its slot reserved on every row.
- Keys: arrows, Home, End, PageUp and PageDown (10 rows) move; Enter or Space choose; Esc closes; typing jumps by prefix within 600 ms. A Select with no options does not open.
- `Input`: no autocomplete and no spellcheck; its spoken name is `label`, else `key`; at most 16,384 characters. Placeholder in muted ink; hover ring `border-strong`.

These are the native field tokens (`native-forms.md`): a mod field and list match native ones without any prop.
