# Themes: what shipped theme mods teach

Read the bundled `plugin-authoring` `look.md` first for the API, `makeColors`, scene rules, `sound` and `style`. This page never repeats it. Instead it gathers what published theme mods and the Desktop 6.28899.6 renderer teach when a theme meets a real window. Evidence labels (`OBS`, `HARNESS`, `CODE`, `DOC`, `MOD`, `INF`) follow `builds-and-rules.md`; here `CODE` refers to Desktop 6.28899.6's renderer and `OBS` to live captures and audio checks on 6.28899.6 with engine 2.1.330. Final looks still require real light and dark screenshots and live listening.

## Sources

| Mod | Licence | Commit / build | Label |
|---|---|---|---|
| `theme-examples` (`anthropics/claude-plugins-official`) | Apache-2.0 | `0fbfda5` (2026-11-25); probes current + two older shapes | `DOC` |
| `cktang88/claude-garden-theme` | MIT | `d3cb730` (2026-11-19); engine 2.1.325, macOS | `MOD` |
| `spaut33/claude-pixel-office` | MIT | `9ccab43` (2026-11-23); Claude Code 2.1.330 | `MOD` |
| `loom` (`V-Songbird/mod-works`) | MIT | Engine 2.1.330, Desktop 6.28899.6, Windows | `DOC`, `CODE`, `OBS` |

`theme-examples` is Anthropic's own showcase (38 scenes, 9 with a `Shader`, 2 with sound), so its source counts as `DOC`. `MOD` marks patterns read from community mods without independent measurement.

## Choose the lightest tier that fits

| Kind | What changes | Reference mod |
|---|---|---|
| Colors only | `colors` from `makeColors`, no backdrop | `look.md` Paper |
| Still or looping scene | One SVG whose CSS loops, built once | Most `theme-examples` |
| Session-driven scene | SVG rebuilt from state on chosen events | Garden (per turn), Pixel Office (per tool) |
| Shader scene | `Shader` over a still SVG, pointer-reactive | Koi Pond, Ripple Tank, Loom |
| + Sound or `style` | Added in the same `$.theme.set` (Claude Code >= 2.1.329) | Koi Pond, Falling Sand, Loom |

## Setting the theme

- **Expect `isDrawn: false` at `session.start`.** The window can attach after `session.start`. Setting once works when the engine forwards the standing theme (`DOC`), and setting again on `session.attach` (`{ surface: 'desktop' }`) is a safe replacement (`MOD`, 2.1.325). Re-read stored preferences on `prompt.submit` if another session may change them, and expect a fresh session or `/clear` to stay unthemed until a message is sent (`DOC`).
- **Stop on fatal `makeColors` problems.** When `problems` contains a `"Desktop won't paint"` line, surface it and skip `$.theme.set` (`MOD`).
- **Retry without `sound` and `style` before trying older shapes.** Engines before 2.1.329 reject the whole `$.theme.set` call if `sound` or `style` is present (`does not know the attribute "sound"`, `DOC`). Catch `sound` and `style` in their own fallback step so an older build is not misread as a wrong backdrop shape (`DOC`).
- **Support pre-2.1.323 engines cleanly.** Older engines expect `backdrop.id` instead of `scene`; send `{ scene, id }` (cast to `ThemeSetArgs` on 2.1.330+) and read `e.props.scene ?? e.props.id` (`DOC`). Probe the newest shape first, then `backdrop.colorScheme`, then `$.ui.backdrop`, caching the first shape that works and advancing only on `TypeError` or unknown-attribute refusals (`DOC`).
- **Write `$` calls literally.** The static loader reads `$` calls directly from source: write `$.theme.set(shape)` plainly (under `// @ts-expect-error` when probing) rather than aliasing or passing the function (`DOC`). Derive `sound` types from `ThemeSetArgs` with `infer` so older type definitions still compile (`DOC`).
- **Never register a command named `theme`.** It collides with Claude Code's built-in terminal theme command (`DOC`).
- **Clear only on explicit user request.** `$.theme.clear()` clears whichever theme stands, including another mod's (`DOC`).
- **Account for marketplace caching and renames.** `/reload-plugins` only reloads local folders; marketplace installs run their cached version copy. To test an installed update: bump the version, run `claude plugin update <mod>@<marketplace>`, and restart (`OBS` 2.1.330). Renaming a mod resets stored choices and drops the backdrop in already-open sessions until a new session starts or a command re-applies it (`INF`).

## Drawing the backdrop

- **Guard ownership and surface.** Check `e.props.plugin`, the scene name, and `e.surface` (`Backdrop` fires on both `desktop` and `mobile`), passing everything else to `next(e)` (`DOC` 2.1.330).
- **Answer immediately from a cached string.** Building the SVG in event hooks (persisting snapshots in `$.state` across reloads) and returning a cached string synchronously avoids frozen animations that late async answers can trigger (`MOD`, 2.1.325; `DOC` examples are async).
- **Stay well below 131,072 characters.** Desktop rewrites the markup, which grows it, and silently drops a scene that passes the limit: plain long paths fit up to about 110,000 characters, many short tags or CSS up to about 55,000 (`DOC` 2.1.354, `look.md`). Trim to that, and run-length-encode adjacent same-color pixels into merged `<path>` runs instead of emitting hundreds of `<rect>` nodes (`MOD`).
- **Hyphenate every SVG `id` and keep `href` local.** Desktop strips ids that match built-in page names (`open`, `clear`), breaking gradients and masks; a hyphen guarantees safety (`DOC`). Reuse shapes with `<use href="#my-id">`. Desktop's player takes no other `href`, no `<image>` or `<foreignObject>`, and nothing in the tree beside that one Svg: it draws such a scene and never moves it (`CODE` 19.56994.1). The preview names the piece (`SCENE_HELD_STILL`).

## Motion across redraws

Every redraw restarts all CSS and SMIL animations (rule 22 in `builds-and-rules.md`). Live with it in these ways:

- Redraw only at coarse boundaries (turn start/end or periodic state changes, `MOD`). A small change of the window is not one: the app already sizes the scene to its window (`DOC` 2.1.345), so leave `e.viewport` out of the SVG, or round it to coarse steps first.
- Carry animation phase forward with negative `animation-delay` from a shared clock (`-(now % period)` or `--at`/`--turn` custom properties, `MOD`).
- Carry SMIL forward with a negative `begin`, which Desktop's player takes (`HARNESS` 20.3155.2). Stop a one-shot with `fill="freeze"` 1 ms short of its length: a 2 s one plays that last bit at `-1.999s` and holds its end, but at `-2s` or beyond it falls back to its first position. Once it is over, its end value drawn without the `animate` is exact.

  ```js
  // now: ms since the motion began, kept across redraws. length: ms of the whole run, repeats included.
  const beginOf = (now, length, loops) => `${-(loops ? now % length : Math.min(now, length - 1)) / 1000}s`
  ```

- Keep timed visual switches at 400 ms or longer so the player does not treat them as flashing (`MOD`).
- End styles with a `prefers-reduced-motion: reduce` rule that halts motion into a composed resting frame (`DOC`, `MOD`).

## Light, dark, glass and layout

- **A mod cannot read the window's active mode.** Either ship light/dark twins with `overrideColorScheme` (`DOC`), or adapt one scene via `@media (prefers-color-scheme: dark)` (`MOD`; moves dynamically on Desktop >= 2.1.330, may render still on mobile, `DOC`). Shader scenes follow the window automatically (`DOC`).
- **Respect Desktop's glass tint luminance gate.** Across `theme-examples`, light scenes use pale tints (`opacity` 0.32–0.6), dark scenes near-black tints (`opacity` 0.3–0.6), and `blur` 0–22 (`blur: 16, opacity: 0.6` for shaders; `DOC`). `tint` must be a raw color (`DOC` 2.1.330). Desktop silently drops `glass.tint` when relative luminance is below `0.179` in light mode or above `0.179` in dark mode, marking `data-engine-glass-unsuited` (`GLASS_TINT_UNSUITED` in the preview; `CODE` 6.28899.6).
- **Glass turns conversation links into primary text ink.** While `glass` covers a playing backdrop, Desktop's stylesheet forces reply links to primary text color (`CODE`, `OBS` 6.28899.6). Neither `ThemeColors` nor `ThemeStyle` can override it; only `glass: false` leaves links accented. Decide glass on or off before building layout around it.
- **Keep focal artwork clear of the reading column and sidebar.** Frosted glass spans the composer column plus 24 px of fade per side at half of `max(6, blur)` (`CODE`). Scenes also run beneath the left sidebar and session rail, so anchor focal layers to edges with nested `<svg>`s or soften detail behind the chat (`DOC`, `MOD`).

## Shaders (`claude-code/shader`)

- **Write `<Shader module="...">` as a literal string.** Put each scene in its own `switch` case (ending in `satisfies never`). A dynamic path or aliased `Shader` leaves the still SVG bare (`DOC` 2.1.330).
- **Know the language and published caps.** Shaders are a TypeScript subset (`buffer`, `table`, `dt`, `pointers`, `time`, `size`) with no `while`, recursion, or imports (`DOC`). Limits: 64-char scene names (`[A-Za-z0-9_-]`), at most 8 `values`, and `ui.pointer` throttled to 2 clicks/sec (`DOC`).
- **Stream live updates through `values`, never by replacing the SVG.** Updating `values` alone keeps the shader running with per-frame easing `1 - e^(-dt/0.3)` (~1 s settle), quantized to ~1/1024 of range and charged 10 bits per change (buffers clear past 16,384 bits; `CODE`). Swapping the SVG string halts the shader for at least 1 s (plus 4 ms of extra rest per ms of startup past 500 ms, capped at 60 s), wipes all buffers, and cross-fades the first frame over 500 ms (`CODE`). Rebuild the SVG only on rare milestones such as turn end.
- **Keep the still SVG static and consistent.** Desktop shows the still SVG alone for ~1 s at startup (`OBS` 6.28899.6), permanently under Reduce Motion or software rendering, and during 60 s flash or 300 s slowness cooldowns (`CODE`). Never put CSS/SMIL animations in an SVG under a `Shader`: Desktop re-rasterizes and uploads animated SVGs every other frame (`CODE`). Share layout constants between the still SVG and shader so state never jumps on handoff (`OBS` 6.28899.6). Unpainted areas reveal Desktop's surface color (`CODE`).
- **Let the player rest at idle.** After 90 unchanged frames with no pointer inside the window, Desktop drops to 1 frame every 250 ms (`CODE`). Perpetual motion keeps the GPU awake continuously; tie animation to active turns or pointer events (`OBS`).
- **Handle pointer interaction in the shader, and size `ui.pointer` targets generously.** Shader `pointers` give zero-latency hover and drag (`down === 1 && gone === 0` while held; `gone` counts seconds after release; `where.xy - where.zw` gives drag delta; `1 - over` filters out app chrome; `DOC` 2.1.330/332). `ui.pointer` quantizes coordinates to 1/64 of the backdrop (~15 pt on a 960 pt window), so keep click targets wider than one step (`CODE` 6.28899.6).
- **Never guess the chat column.** `composer` reports `[left, bottom, right, top]` normalized `0..1` (y-up), polled every 250 ms while no dialog or menu is open, starting at all zeros (`CODE` 6.28899.6). Sidebars and side panes shift the column off-center, so skip column-aligned elements until `composer` is non-zero (`OBS`).
- **Do not rely on the `still` uniform.** On Desktop 6.28899.6 Reduce Motion prevents the shader worker from starting at all, displaying the still SVG directly (`CODE`).

### Shader cost budgeting

Run `claude plugin validate` before and after every shader edit and watch four figures: verdict, fast-GPU ms, fps, and weak-GPU sharpness.

| Operation | Price / vector lane |
|---|---|
| `add sub mul min max step mix clamp floor fract abs` | 1 |
| `div sqrt sin cos exp log` | 4 |
| `mod` | 6 |
| `pow smoothstep` | 9 |
| `tanh` | 12 |
| `atan` | 20 |

- **How budgets behave (`CODE` 6.28899.6):** Frame cap is `300 / fps` ms (5 ms at 60 fps, 10 ms at 30 fps). A printed cost pinned at the cap means Desktop cut sharpness (`0.5..2.0`; under `0.5` on a fast GPU fails validation). Memory caps at 20 MB on weak GPUs and 60 MB on fast GPUs; every buffer is double-buffered, and fixed `size`/`scale` buffers never shrink with sharpness. Loops charge `body * turns` (4 turns for `pointers`).
- **What cuts cost fastest (2.1.330 validator):**
  - Start with `validate`'s per-line hotspot shares (e.g., `44% at hooks/loom.ts:79`).
  - Move per-pixel `pointers` loops into a small `1×128` prepass buffer (took Loom from 4.98 ms / sharpness 0.72 down to 3.74 ms / sharpness 0.94).
  - Keep `scene` sampling to a single read per pixel (a second sample dropped weak-GPU sharpness from 0.87 to 0.62).
  - Use quarter-resolution simulation buffers, clamped displacements, linear ramps instead of `exp`/`pow`/`smoothstep`, constant reciprocals instead of division, and local variables for repeated helpers (took early Loom from 2.76 ms to 1.34 ms).

## Sound

- **Put sound in `$.theme.set`, not `$.audio.play`.** A Windows terminal plays nothing; an app showing a Windows session may be handed the clip, a PCM WAV of at most 1 MiB (`DOC` 2.1.354).
- **Keep cues soft, sparse, and brief.** Draw notes from one pentatonic scale or filtered noise, drop `ask` cues quickly so they never sound like system chimes, and keep frequent `tool` cues near ambience volume (`DOC`). Share one sound spec between light and dark twins so switching modes keeps ambience seamless (`DOC`).
- **Sync click visuals to release, not press.** `click` cues play across the entire bare backdrop (they cannot be restricted to one hit box) and fire on pointer-up; triggering visual feedback when `gone` begins aligns motion and audio (`OBS` 6.28899.6).

## Palette, glass, and visual craft recipes

Patterns refined on Loom (Desktop 6.28899.6, `OBS`) that `makeColors` alone does not cover:

- **Script figure-to-ground contrast in both modes.** `makeColors` validates app text, not backdrop artwork; enforce >= 2.5:1 between backdrop figures and ground in light and dark.
- **Harmonize generated palettes in OKLCH.** Contrast alone allows clashing pairs: keep grounds low-chroma, put chroma in figures, and constrain hue pairs within 45 deg or 150–210 deg apart. Derive dark grounds from the artwork's own hue rather than blending toward one blue-black (which turns reds muddy brown).
- **Tint app colors lightly and offer an off switch.** Keep `makeColors` tinting to 5–8% on surfaces and 2–4% on text, reserving full chroma for the accent; provide a `colors off` option to pair the backdrop with default app colors.
- **Express glass opacity by how much scene remains visible.** `opacity: 0.9` leaves only 10% of the backdrop visible, and `opacity: 0.85` already hides the still SVG during the first second of load (`OBS`); lower opacity with moderate blur (`blur: 6, opacity: 0.45`) keeps texture legible without turning into a gray slab. Always judge glass with conversation panels drawn.
- **Build textures at real point scale.** Divide screenshot pixels by display scale (767 px at 150% = 512 pt); keep fine grain near ~4 pt and strokes >= 1 row thick so threads never read as bricks or broken dashes.
- **Keep edges flush and motion restrained.** End painted regions cleanly without frayed seams, skip hover zoom effects, keep click ripples subtle (~6 pt), and ship a seed command to inspect variants quickly. Test invariants like contrast and size rather than unsettled visuals.

## Staying out of the way

- **Never block the session.** End hooks with `.catch(($, e, next) => next(e))` (`MOD`), wrap background tasks (`DOC`), and log diagnostics with `{ to: 'debug' }` so nothing prints into the transcript (`DOC` 2.1.330).
- **Register commands outside `$.theme.set`'s `try` block.** A theme failure should never prevent slash commands from registering, and commands should report refused `sound` or `style` calls accurately (`INF`).
- **Avoid hook latency and state races.** Never `await` inside `tool.call` (read state in `Backdrop` instead), cancel any `clock.after` timer you replace, serialize atom updates through a promise queue with `shape` tags (`MOD`, `INF`), and document all `$.store` keys in the mod's README (`DOC`).

## Before shipping a theme

- [ ] `makeColors` reports no `"Desktop won't paint"` error.
- [ ] `isDrawn: false` on `session.start` is not surfaced as an error.
- [ ] `sound` and `style` each have an isolated fallback retry without them.
- [ ] `Backdrop` checks `e.props.plugin`, scene name, and `surface`, returning a cached string.
- [ ] Worst-case SVG stays under 110,000 characters, or 55,000 with many short tags; every `id` contains a hyphen; all `href`s are `#id`.
- [ ] Redraws preserve animation phase and leave finished parts finished; no timed switch is shorter than 400 ms.
- [ ] `prefers-reduced-motion: reduce` shows a complete resting picture; shader still SVGs share constants with the shader and contain no CSS/SMIL animations.
- [ ] Click targets exceed 1/64 backdrop step; holds check `down === 1 && gone === 0`; column framing waits for non-zero `composer`.
- [ ] `claude plugin validate` ran before and after shader changes without regressing ms or weak-GPU sharpness.
- [ ] SVG source changes only on rare events; nothing animates forever at rest; no link color is promised under `glass`.
- [ ] Commands register outside `$.theme.set`'s `try`; replaced timers are cancelled; no `await` sits in `tool.call`.
- [ ] Figure-to-ground contrast passes script checks in light and dark modes, inspected visually with a long code block and larger text.
- [ ] `$.theme.clear()` runs only on explicit user request.
