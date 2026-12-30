# Start here: a theme

What a theme of colors and a soft backdrop needs beyond the bundled `plugin-authoring` skill's `look.md`, taken from [themes.md](themes.md) and the measurements it cites. Read `look.md` and its `examples/look.ts` first: they hold the API, `makeColors`, the scene rules and `style`. Open themes.md only for a `Shader`, sound, a scene rebuilt from the session, or a theme that stores choices. When the installed types disagree with this page, the types win.

## What the host does

- **One set names the whole theme.** Send `colors`, `backdrop` and any `style` in one `$.theme.set` from `session.start`; a later set replaces it (DOC, `look.md`). `isDrawn: false` there is not a failure: the terminal draws no look, and a window that attaches later gets the theme that stands (DOC, `theme-examples`; themes.md, Setting the theme).
- **`Backdrop` is asked on `desktop` and `mobile`.** Pass on any other surface, and any ask whose `e.props.plugin` or `e.props.scene` is not yours. Answer at once, from a source built once (themes.md, Drawing the backdrop).
- **The glass frosts the chat column.** The scene shows sharp only in the side margins, so keep its subject at the edges and away from the middle and the foot (DOC, `look.md`; themes.md, Recipes). A glass with no `tint` takes the panel color of the mode showing. A `tint` is one raw color: Desktop drops one under relative luminance 0.179 in light mode or above it in dark mode (`GLASS_TINT_UNSUITED`; CODE, renderer), so a theme for both modes gives none (themes.md, Light, dark and layout).
- **Under glass, links take the text color** (CODE, renderer). No palette changes that; only `glass: false` does.
- **A scene has limits.** Under 131,072 characters once Desktop has written it out again, which can nearly double what you sent: stay under 110,000, or 55,000 with many short tags. At most 256 patterns, masks, clip paths and markers in one `Svg`. Pure vector, every `id` with a hyphen, `href` only as `#some-id`, and a `prefers-reduced-motion: reduce` rule that stops every animation on a finished picture (DOC, MOD; themes.md, Drawing the backdrop, Motion across redraws).
- **A theme never blocks the session.** Catch around the set, log with `{ to: 'debug' }`, and return `next(e)` (themes.md, Staying out of the way).

## Skeleton (`theme-examples`, `look.md`, a Mod Kit theme matched on Desktop)

Copy `make-colors.js` and `make-colors.d.ts` from `plugin-authoring` into `hooks/`, as `look.md` says, and leave them as they are.

```tsx
import type { Register, ThemeSetArgs, ThemeStyle } from 'claude-code'
import { makeColors } from './make-colors.js'

const PLUGIN = 'my-theme'                       // the name in plugin.json
const SCENE_NAME = 'corner-scene'               // a hyphen, like every id in the scene

// Each `#......` is a hole: take the color from the subject asked for. makeColors throws while one is left, so the mod
// does not load. In each mode `page` is the darkest surface, `ink` the strongest text and `muted` the faintest, about
// 5:1 on the page.
const LIGHT = { page: '#......', ink: '#......', muted: '#......' }
const DARK = { page: '#......', ink: '#......', muted: '#......' }
const ROLES = { accent: '#......', danger: '#......', success: '#......', warning: '#......', pro: '#......' }

const anchors = (m: typeof LIGHT) => ({ gray: { anchors: { 'surface-0': m.page, 'text-primary': m.ink, 'text-muted': m.muted } } })
const palette = makeColors({ label: 'My theme', roles: ROLES, light: anchors(LIGHT), dark: anchors(DARK) })   // label: the name people see

// One scene for both modes: it reads the mode itself. The two glows only show where a subject can sit: draw yours there.
const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<style>
.ground { fill: ${LIGHT.page}; } .near { stop-color: ${ROLES.accent}; } .far { stop-color: ${ROLES.pro}; }
.drift-1 { animation: drift-one 70s ease-in-out infinite alternate; }
.drift-2 { animation: drift-two 90s ease-in-out infinite alternate; }
@keyframes drift-one { to { transform: translate(60px, 40px); } }
@keyframes drift-two { to { transform: translate(-70px, 30px); } }
@media (prefers-color-scheme: dark) { .ground { fill: ${DARK.page}; } }
@media (prefers-reduced-motion: reduce) { .drift-1, .drift-2 { animation: none; } }
</style>
<defs>
<radialGradient id="glow-near"><stop offset="0" class="near" stop-opacity=".3"/><stop offset="1" class="near" stop-opacity="0"/></radialGradient>
<radialGradient id="glow-far"><stop offset="0" class="far" stop-opacity=".3"/><stop offset="1" class="far" stop-opacity="0"/></radialGradient>
</defs>
<rect class="ground" x="-200" y="-200" width="2000" height="1400"/>
<g class="drift-1"><ellipse cx="180" cy="160" rx="520" ry="420" fill="url(#glow-near)"/></g>
<g class="drift-2"><ellipse cx="1450" cy="860" rx="560" ry="440" fill="url(#glow-far)"/></g>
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
    return <Svg source={SCENE} alt="Two soft glows drifting in the corners" />
  })
}
```

The holes are there on purpose: this page once showed a finished palette, and all 3 themes of the first sessions run on it kept those colors within a few units. `makeColors` fills in the anchors you leave out: add `surface-1`, `surface-2`, `surface-3` or `text-secondary` when the one it chose misses the look, and keep `text-muted`, since without it the app refused a test palette for faint placeholder text. Fix every `problems` line that starts `Desktop won't paint this theme`; the preview prints the first one. The others still paint. A theme needs no `types/index.d.ts` unless it keeps state. Filled in, this skeleton passes `mod-check` and draws with no diagnostic (Claude Code 2.1.354, Desktop 19.39161.7).

## Message styles

`style` restyles the person's bubble, each run of a reply and tool rows; `look.md` has every field. What is known here:

- A color name such as `surface-1` follows light and dark; a raw color does not (DOC, `look.md`). Over a backdrop a text `color` needs a near-solid `backgroundColor` under it, or the app draws that rule in its own colors (DOC, `look.md`).
- **Give `Heading` its weight back.** With an `AssistantMessage` rule and no `Heading` rule, the preview draws a reply's heading at body weight; `Heading: { fontWeight: 'semibold' }` draws it as the app does without a style (HARNESS, Desktop 18.57950's own style code in the preview; not seen in the app). Reviewers of the second benchmark batch faulted themes whose heading lost its weight.
- In blind reviews of preview pictures, themes with a filled bubble and a reply card scored above the app's own glass bubble in one review and below it in another; screenshots of the app matched the preview for both kinds. Whether either looks more native is UNVERIFIED. Ask the person.

## Check and look

1. `node "<plugin root>/scripts/mod-check.mjs" --json <mod>`: validate, your tests, colors (the palette counts as theme input), look and types in one call. Do not run them again by hand.
2. `node "<plugin root>/scripts/desktop-preview/preview.mjs" --plugin <mod> --cwd . --shots <dir>` draws a sample conversation over the theme. Look at `<dir>/preview.png` (light beside dark), fix what is wrong, and draw it again. A refused style rule shows as `THEME_STYLE_CONTRAST_REFUSAL`, a dropped tint as `GLASS_TINT_UNSUITED`, a scene close to a limit as `SCENE_NEAR_LIMIT`.
