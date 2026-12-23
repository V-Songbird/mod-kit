# Engine mounts and transcript framing

Where Desktop mounts mod drawings (Code tab and Cowork), how a transcript row is asked, framed, withheld and refused, and which prompt-side APIs have a host. Every line is CODE, read in the app's renderer and not seen on screen, unless it says otherwise. Section 2a was read on Desktop 18.19841 and the rest on 5.11492; the mounts, the asked components, the withheld rows and `onlyRewrites` below were found again in 19.39161.7.

## 1. Mount table

| Mount | Component served | Where on screen |
|---|---|---|
| EngineAboveBand.Band | AbovePrompt | Code tab, above the composer |
| EngineRailPane, PluginPane.Tile, PluginPaneOpener | Pane (rail, dock, tile) | Code tab; panes are `{id, title, plugin, body, onClose}` |
| EngineFooterStrip | SessionMode chips, status lines | Code tab footer, aligned to its end |
| EngineNoticeView, EngineNoticesBridge | toasts and notices | Code tab composer area |
| EngineComposerHost, EngineDraftPaint | prompt edit, suggest, fill and decorations | Code tab composer |
| EngineSelectionHost | `$.ui.selection` | Code tab |
| EngineBackdrop.Layer | Backdrop, theme scene | Code tab page |
| EngineSpinnerAsker | Spinner | Code tab |
| EngineQuestionCards (Docked, Inline) | AskUserQuestion | Code tab |
| EnginePromptHint | PromptHint | Code tab composer (19.39161.7) and Cowork |
| The transcript rows | AssistantMessage, UserMessage, CommandOutput, ToolUse, ToolResult, ToolGroup | Code tab and Cowork transcripts |
| CoworkEngineSites | band, status lines, PromptHint, chip, footnote lines | Cowork composer |
| CoworkPaneSeat | Pane | Cowork, right side |

No mount was found for a popout window, a mobile bridge or a plain chat. A Cowork session mounts mods only when its CLI declares that it serves the UI surface (`servesUiSurface`).

### 1a. Cowork

- The composer region draws, in order: theme colors, composer seats (PromptHint and the prompt editor), the band, a footnote line, the status chip and hint, the status. Footnotes clamp at two lines.
- Every Cowork site sits in an error boundary that draws nothing: a failing mod leaves no trace there. Hover cards are not lifted (INF: the flag is absent).
- A pane sits beside the chat, 400 px wide by default, resizable from 280 to 640 px; with less than 280 px free it lies over the chat. More than one pane adds tabs. Escape closes it when the pane asked for `closeOnEscape`.
- PromptHint is asked again 300 ms after the draft changes. Its text is cut at 512 characters and to one line, with a tooltip for the rest.

### 1b. Code tab

- The band returns nothing when the session is not this computer's or no mod hooks `AbovePrompt`.
- The host adds a quiet "Turn off <name>" Button to the band row of a plugin installed as `<name>@<marketplace>` that the session reports as `can_disable` (CODE 19.39161.7, not seen on screen; older builds did so only for `@builtin` ones).
- A rail pane is capped at the host's row count and scrolls inside. While empty it shows the host's placeholder.
- When a site draws, a see-through surface under it drops its own background and shadow.

## 2. Transcript sites

One wrapper (`withEngineMessageRow`) serves every message row, in the Code tab and in Cowork:

- It asks with `{ surface: "desktop", component, requestId, props }`. A session no mod hooked is not asked, and the row stays native.
- While the first answer is awaited the native row keeps its space, invisible. After 5 s the row shows as **withheld**: the native row with its text replaced by "…".
- A drawn row sits in a frame at most 70vh tall with its own vertical scroll, and 1 px of side bleed so focus rings are not cut. Only a reply in the Code tab's conversation (`AssistantMessage`) has no height limit; its text folded into a run of work does (CODE 19.39161.7). Where the spec says `frameInkOnly`, the frame shows only when the tree has real ink: a Button, Input, Select, Svg, Client or Code, or text.
- `onlyRewrites` rows (`ToolResult`, `CommandOutput`, some `UserMessage`) accept only the documented props back. Any other tree is refused, the host logs "a ui.render hook answered a message row with props outside the documented shape; its tree was refused", and the row stays native.

What each row sends in the Code tab:

- **AssistantMessage**: `{ text, isFirstOfReply }`, for text items that are not empty.
- **UserMessage**: `{ text, origin, isExpanded: true }`, for the person's own prompts; not for queued, held, failed or synthetic ones. Only the text can be rewritten.
- **ToolUse**: `{ tool_use_id, tool, input, isRunning, isErrored, isInterrupted, output }`. A run of calls folded into one line is asked once per call. A question tool that is running or waiting for approval is not asked. A rewrite may change the name, `input` or `output`.
- **ToolResult**: `{ tool_use_id, tool, output, isErrored }`, only once the tool has ended with output.
- **ToolGroup**: asked again only when a tool's id, status or output length changes, so streaming text does not ask again; never while a tool waits for approval.

Cowork sends the same shapes, with these differences: `requestId` is `<message uuid>-c<segment>-t<index>` for a reply and `<message uuid>-r<index>` for text in a tool timeline; `UserMessage` only for finished prompts; `Spinner` may rewrite the status words, with phase `thinking`, `requesting` or `responding`. A failing row falls back to the native one.

## 2a. Which transcript rows reach a mod (Desktop 18.19841.1.0)

Read on Desktop 18.19841 with the engine 2.1.332 types. The Code tab is meant unless a line names Cowork. Where section 2 differs, this section holds.

"Asked" means the host sends a `ui.render` event for the row, so a hook can answer. The components asked on a transcript or its edges are `AssistantMessage`, `UserMessage`, `CommandOutput`, `ToolUse`, `ToolResult`, `ToolGroup`, `AskUserQuestion`, `Placed`, `AgentRow` and `CommandRow`, with `Spinner`, `Pane`, `AbovePrompt`, `BesidePrompt`, `SessionMode`, `PromptHint`, `ContextMenu` and `Theme` outside it. 19.39161.7 asks the same set. The engine's `RenderComponent` type lists all but `Theme` (DOC 2.1.354).

| Row kind | Asked as | Rewrite on 18.19841 |
|---|---|---|
| Assistant text | `AssistantMessage`, props `text` and `isFirstOfReply` only | text rewrite or own tree, since the spec has no `onlyRewrites` |
| Slash-command output (a text row with a command run) | `CommandOutput` | `onlyRewrites` |
| Tool header | `ToolUse`; a coalesced run is asked once per call | `name`, `input` (when valid) and string `output`, or own tree |
| Tool result under a standalone header | `ToolResult`, only once the call is not running and has output | `onlyRewrites` |
| Tool group | `ToolGroup`, as a footer after the native group line | own tree only |
| User prompt | `UserMessage` | text rewrite or own tree; the spec has no `onlyRewrites` here |
| Hook notice row (item kind `hook_notice`) | never asked | none |
| Queued command (a send whose delivery state is "queued") | never asked while queued; asked as `UserMessage` once delivered | none while queued |
| Narration (item kind `narration_summary`) | never asked | none |
| Compaction line (item kind `compacted`) | never asked | none |
| Thinking | never asked | none |

No component in the types stands for the rows marked "never asked", and no code that builds an ask names them.

### Assistant text

Asked for a text item with text that is not channel-backed, not spoken aloud and carries no host stamp. Desktop never sets the type's optional `isSummary`, so a hook cannot tell a summary row from a reply.

### Narration

A thinking block counts as narration when its signature, a protobuf field, decodes to the word `narration`; the app turns it into a text row of its own kind and never asks a mod for it. Any fold rule built on what a mod receives must count text rows only and must not expect narrations: check the screen for loose rows that no hook answered. The Code tab folds no narration by default (`foldNarration: "never"`). Which engine setting writes that signature was not found.

### What an empty answer does

An empty answer here means a tree with no `engine` node (no `next(e)` inside it) and no ink: a `Box` with no children, or an empty string. A mod has no pass either: an answer that is exactly `next(e)` unchanged, or the literal `{ type: "engine", ref: 0 }`, reaches the wire as an `engine` node with reference 1 (OBS 2.1.341, in a live `claude -p` session over stream-json, which sent reference 0 only for a component no hook took), and Desktop counts any reference but 0 as drawn (CODE 18.57950, `sN`). The row is then drawn in its frame, with the native row in the slot where that node sits, so it looks native; a row whose spec sets `frameInkOnly` hides that inkless frame and keeps the native row in place (CODE 18.57950, `S8`). Whether the frame adds space in the app is UNVERIFIED.

- **ToolUse.** Any answer but an `engine` node with reference 0 counts as drawn. Once a drawn answer exists and every call of the row is answered, the native row is no longer rendered: its only way back is the slot where the tree places an `engine` node. An empty `Box` therefore removes the native tool header, and leaves an empty frame about 15 px tall (OBS). A coalesced run keeps its native rows until one call has drawn and every call has answered. A row awaiting approval, or a question tool's row with no answer yet, is not asked. A running row is asked, with `isRunning: true`.
- **ToolUse and the result.** When the answer holds no `engine` node and the call is finished, the host also mounts the call's `ToolResult` ask under it, hidden unless that answer has ink.
- **ToolGroup.** The drawing is a footer after the group's own line, which draws whatever the answer is. The footer is hidden unless the tree has ink (a `Button`, `Input`, `Select`, `Svg`, `Client`, `Code`, non-empty `Markdown` or text, a `Box` with a background or a border, a `Text` with a background or `inverse`); an `engine` node counts as no ink. It returns nothing for an expanded group. Which group shapes ask it is NOT SETTLED: a group of calls of one kind with other steps asks a framed `ToolUse` row instead.
- **AssistantMessage.** An empty tree with no `engine` node is drawn instead of the native row, in a frame with no content.

### What a missing or refused answer does

A row has no answer when the hook gives none before the 5 s timer, when the CLI refuses the ask, when the answer holds no tree, and when Desktop's wire validator refuses the tree, a string at the root included.

- **The store** keeps a null answer as unanswered while the session is known to be hooked for the component, and asks such a row once more; otherwise, after two unanswered rows, it sets the component not hooked.
- **A component given up.** Once it is not hooked, the store asks none of its later rows. An invalidate that names one of its rows clears that, so its rows can be asked again.
- **Message rows** (`AssistantMessage`, `UserMessage`, `ToolResult`, `CommandOutput`): one that mounts while its component is hooked and has no answer hides its native row, and after 5 s shows it with "…" as its text. One that mounts while the component is not known to be hooked shows its native row and stays so.
- **ToolUse and ToolGroup** have no timer and no withheld state: the native header, or the native group line, stays until a drawn answer arrives.
- **Order.** INF: a component is known to be hooked from the answers of earlier rows, so an unanswered message row after an answered one is withheld, while rows that mount before any answer, as a reopened session's do, show their native rows. The Desktop preview settles rows this way, in order.

## 3. Prompt-side APIs and their hosts

| API | Desktop host | What it does |
|---|---|---|
| `prompt.suggest` | Code tab and Cowork | Accepted only when the composer is empty and the session is not busy. How it paints: `engine-behaviour.md` section 1 |
| `prompt.edit`, `prompt.fill` with decorations | Code tab and Cowork | Writes the draft; decorations are painted over it (`engine-behaviour.md` section 2). Cowork answers `filled` or `refused` |
| `ui.ask` | Question cards | At most 4 questions with up to 4 options each, of kind `choice`, `text` or `number` |
| `ui.notify` | Notices | Not drawn in Desktop sessions (traps row 15) |
| `ui.selection` | Code tab only | What the person has selected |
| `ui.open` | Pane seats | A pane and a view are the same host |

## 4. Density and the second color layer are gone

Older builds switched sizes with `data-density` and colors with `data-cds-fizzy-lake`. In 19.39161.7 neither name exists in the app: the comfortable sizes and the second layer's colors are the root's own, and one set of tokens is left. Read them in [desktop-tokens.md](desktop-tokens.md).

## 5. The built-in band

One built-in plugin draws a band, `cc-plugin-you-should-know@builtin`. The host matches it by its id and gives it a treatment of its own, so its look is not one a mod can ask for.
