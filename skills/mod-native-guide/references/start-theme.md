# Start here: a theme

What a theme of colors and a soft backdrop needs beyond the bundled `plugin-authoring` skill's `look.md`, taken from [themes.md](themes.md) and the measurements it cites. Read `look.md` and its `examples/look.ts` first: they hold the API, `makeColors`, the scene rules and `style`. Open themes.md only for a `Shader`, sound, a scene rebuilt from the session, or a theme that stores choices. When the installed types disagree with this page, the types win.

## What the host does

- **One set names the whole theme.** Send `colors`, `backdrop` and any `style` in one `$.theme.set` from `session.start`; a later set replaces it (DOC, `look.md`). `isDrawn: false` there is not a failure: the terminal draws no look, and a window that attaches later gets the theme that stands (DOC, `theme-examples`; themes.md, Setting the theme).
- **`Backdrop` is asked on `desktop` and `mobile`.** Pass on any other surface, and any ask whose `e.props.plugin` or `e.props.scene` is not yours. Answer at once, from a source built once (themes.md, Drawing the backdrop).
- **The glass frosts the chat column.** The scene shows sharp only in the side margins, so keep its subject at the edges and away from the middle and the foot (DOC, `look.md`; themes.md, Recipes). A glass with no `tint` takes the panel color of the mode showing. A `tint` is one raw color: Desktop drops one under relative luminance 0.179 in light mode or above it in dark mode (`GLASS_TINT_UNSUITED`; CODE, renderer), so a theme for both modes gives none (themes.md, Light, dark and layout).
- **Under glass, links take the text color** (CODE, renderer). No palette changes that; only `glass: false` does.
- **A scene has limits.** Under 131,072 characters, pure vector, every `id` with a hyphen, `href` only as `#some-id`, and a `prefers-reduced-motion: reduce` rule that stops every animation on a finished picture (DOC, MOD; themes.md, Drawing the backdrop, Motion across redraws).
- **A theme never blocks the session.** Catch around the set, log with `{ to: 'debug' }`, and return `next(e)` (themes.md, Staying out of the way).

## Skeleton (`theme-examples`, `look.md`, a Mod Kit theme matched on Desktop)

Copy `make-colors.js` and `make-colors.d.ts` from `plugin-authoring` into `hooks/`, as `look.md` says, and leave them as they are.

```tsx
import type { Register, ThemeSetArgs, ThemeStyle } from 'claude-code'
import { makeColors } from './make-colors.js'

const PLUGIN = 'my-theme'                       // the name in plugin.json
const SCENE_NAME = 'calm-mist'                  // a hyphen, like every id in the scene

const palette = makeColors({
  label: 'Calm mist',
  roles: { accent: '#3f7a72', danger: '#b04a3f', success: '#4f7f4a', warning: '#a8771c', pro: '#6a5a94' },
  light: { gray: { anchors: { 'surface-0': '#e9eeeb', 'surface-1': '#eff3f0', 'surface-2': '#f6f8f6', 'text-primary': '#1d2925', 'text-secondary': '#3b4944', 'text-muted': '#55635d' } } },
  dark: { gray: { anchors: { 'surface-0': '#161c1b', 'surface-1': '#1b2220', 'surface-2': '#202826', 'surface-3': '#252e2c', 'text-primary': '#e5ece8', 'text-secondary': '#bdc8c3', 'text-muted': '#97a59f' } } },
})

// One scene for both modes: it reads the mode itself. Subjects sit in the corners.
const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<style>
.mist-ground { fill: #e8eeeb; } .mist-a { stop-color: #b9d6cf; } .mist-b { stop-color: #cdd9ea; }
.drift-1 { animation: drift-one 70s ease-in-out infinite alternate; }
.drift-2 { animation: drift-two 90s ease-in-out infinite alternate; }
@keyframes drift-one { to { transform: translate(60px, 40px); } }
@keyframes drift-two { to { transform: translate(-70px, 30px); } }
@media (prefers-color-scheme: dark) { .mist-ground { fill: #141a19; } .mist-a { stop-color: #23443f; } .mist-b { stop-color: #25304a; } }
@media (prefers-reduced-motion: reduce) { .drift-1, .drift-2 { animation: none; } }
</style>
<defs>
<radialGradient id="mist-grad-a"><stop offset="0" class="mist-a"/><stop offset="1" class="mist-a" stop-opacity="0"/></radialGradient>
<radialGradient id="mist-grad-b"><stop offset="0" class="mist-b"/><stop offset="1" class="mist-b" stop-opacity="0"/></radialGradient>
</defs>
<rect class="mist-ground" x="-200" y="-200" width="2000" height="1400"/>
<g class="drift-1"><ellipse cx="180" cy="160" rx="520" ry="420" fill="url(#mist-grad-a)"/></g>
<g class="drift-2"><ellipse cx="1450" cy="860" rx="560" ry="440" fill="url(#mist-grad-b)"/></g>
</svg>`

const LOOK: ThemeSetArgs = {
  colors: palette.theme,
  backdrop: { scene: SCENE_NAME, glass: { blur: 20, opacity: 0.72 } },   // no tint: see above
}

// Optional: message styles. Leave STYLE out to keep the app's own rows.
const STYLE: ThemeStyle = {
  Heading: { fontWeight: 'semibold' },          // a message rule draws headings at body weight without it
  UserMessage: { backgroundColor: 'surface-2', radius: 16, paddingX: 16, paddingY: 10 },
  AssistantMessage: { backgroundColor: 'surface-1', radius: 16, padding: 16 },
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const unpainted = palette.problems.find((line) => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) {
      $.ui.log(`Theme not set: ${unpainted}`, { to: 'debug' })
      return next(e)
    }
    try {
      await $.theme.set({ ...LOOK, style: STYLE })
    } catch (error) {
      $.ui.log(String(error), { to: 'debug' })      // a build without `style` refuses the whole set
      try { await $.theme.set(LOOK) } catch (again) { $.ui.log(String(again), { to: 'debug' }) }
    }
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    if (e.props.plugin !== PLUGIN || e.props.scene !== SCENE_NAME) return next(e)
    const { Svg } = $.ui.resolve(e)
    return <Svg source={SCENE} alt="Soft mist drifting slowly in the corners" />
  })
}
```

The palette and the scene are placeholders: choose hues and a subject for what was asked, then keep the shape. In the first sessions run on this page, all 3 themes kept the placeholder palette within a few units. A theme needs no `types/index.d.ts` unless it keeps state. This skeleton, with and without `STYLE`, passes `mod-check` (validate, colors, look, types) on Claude Code 2.1.341, and the Desktop preview draws it with no diagnostic.

## Message styles

`style` restyles the person's bubble, each run of a reply and tool rows; `look.md` has every field. What is known here:

- A color name such as `surface-1` follows light and dark; a raw color does not (DOC, `look.md`). Over a backdrop a text `color` needs a near-solid `backgroundColor` under it, or the app draws that rule in its own colors (DOC, `look.md`).
- **Give `Heading` its weight back.** With an `AssistantMessage` rule and no `Heading` rule, the preview draws a reply's heading at body weight; `Heading: { fontWeight: 'semibold' }` draws it as the app does without a style (HARNESS, Desktop 18.57950's own style code in the preview; not seen in the app). Reviewers of the second benchmark batch faulted themes whose heading lost its weight.
- In blind reviews of preview pictures, themes with a filled bubble and a reply card scored above the app's own glass bubble in one review and below it in another; screenshots of the app matched the preview for both kinds. Whether either looks more native is UNVERIFIED. Ask the person.

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors (the palette counts as theme input), look and types in one call. Do not run them again by hand.
2. `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --shots <dir>`, without `--crop`, so the picture keeps the backdrop. It prints `diagnostics <mode>: none` or the codes; look at `<dir>/preview.png` once. A refused style rule shows as `THEME_STYLE_CONTRAST_REFUSAL`, a dropped tint as `GLASS_TINT_UNSUITED`.
