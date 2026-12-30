// Draws the input tree in its site, and the input theme, with the installed Desktop's own functions:
//   tree        -> the engine's DOM builder, in Pane, rail Pane, AbovePrompt band, SessionMode footer or transcript row
//   colors      -> applyTheme on <html>, as the app's theme component does
//   stillGround -> the sites chunk's ThemeGround parser and SVG/CSS ground layer
//   glass       -> the sites chunk's glass setter on .dframe-root, as the Backdrop layer does
//   backdrop    -> the engine builder with the backdrop site's CSS and shaper, in the layer the app creates
//   style       -> the ThemeStyle chunk's validator and 3:1 contrast/variable builder on the transcript region
// Then it measures what was drawn, runs layout/contrast/wire checks, and saves the report.
import { settleRows, unanswered } from './answers.mjs'
import { clientsIn, styleInk, svgsIn, undrawnClients, undrawnLeaves, undrawnPictures } from './leaves.mjs'

const IS_BROWSER = typeof window !== 'undefined' && typeof document !== 'undefined'
let resolveDone, q = null, frameNo = null, itemNo = null, placeNo = null, input = null, user = null, root = null, mode = 'light'
if (IS_BROWSER) {
  window.__donePromise = new Promise((ok) => { resolveDone = ok })
  q = new URLSearchParams(location.search)
  frameNo = q.get('frame'); itemNo = q.get('item'); placeNo = q.get('place')
  // A request to this computer itself can fail when it is busy (OBS). The page is done then too, and says what failed.
  input = await fetch(frameNo !== null ? `/__input.json?frame=${frameNo}` : itemNo !== null ? `/__input.json?item=${itemNo}` : placeNo !== null ? `/__input.json?place=${placeNo}` : '/__input.json').then((r) => r.json()).catch((e) => { resolveDone(`the page could not read what to draw: ${e}`); throw e })
  user = input.settings
  root = document.documentElement
  mode = q.get('mode') ?? user?.mode ?? 'light'
  root.setAttribute('data-mode', mode)
  if (user?.contrast === 'more') root.setAttribute('data-cds-contrast', 'more')
  if (user?.locale) root.lang = user.locale
  // As the app does (CODE, 6.28899): data-cds-windows on a Windows user agent, and the desktop app's default interface
  // font "system" (the web's default is anthropic-sans, which ?font=anthropic gives).
  if (/windows/i.test(navigator.userAgent)) root.setAttribute('data-cds-windows', '')
  if ((q.get('font') ?? (user && user.font !== 'system' ? 'anthropic' : 'system')) === 'system') { root.setAttribute('data-font', 'system'); root.setAttribute('data-system-font', '') }
}

const B = (props, ...children) => ({ type: 'Box', props, children })
const T = (props, ...children) => ({ type: 'Text', props, children })
const press = { press: { plugin: 'preview', handle: 1 } }
// Without a tree or a mod (except on --site theme): a test mod with a heading, Buttons, an Input, and a card with a meter.
const sample = B({ flexDirection: 'column', gap: 'sm' },
  T({ size: 'heading', weight: 'semibold' }, 'Test mod'),
  T({ dimColor: true }, 'Default, primary and plain buttons, an input and a meter card.'),
  B({ flexDirection: 'row', columnGap: 1 }, { type: 'Button', props: { key: 'a', label: 'Default' }, ...press }, { type: 'Button', props: { key: 'b', label: 'Primary', variant: 'primary' }, ...press }, { type: 'Button', props: { key: 'c', label: 'Plain', plain: true }, ...press }),
  { type: 'Input', props: { key: 'i', placeholder: 'Filter', value: '', submitLabel: 'Apply' }, ...press },
  B({ borderStyle: 'round', paddingX: 1, flexDirection: 'column', gap: 'xs' }, T({}, 'Usage'), B({ width: '100%', height: 0.3, borderStyle: 'round', borderColor: 'rate_limit_empty', padding: 0, overflow: 'hidden' }, B({ width: '60%', height: '100%', backgroundColor: 'rate_limit_fill' }))))

const report = IS_BROWSER ? {
  mode, site: input.site,
  tree: input.site === 'theme' && !input.tree ? 'theme-specimen' : input.tree ? 'input' : input.live ? 'none' : 'sample',
  theme: input.theme ? 'input' : user?.palette ? 'user palette' : 'none',
  steps: [], diagnostics: [],
  ...(input.live && { live: input.live }),
} : null
const cs = (el) => getComputedStyle(el)
const box = (el) => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10 } }

// Converts any computed CSS color (rgb, rgba, color(srgb ...), etc.) to [r, g, b, alpha 0..1] via a 1x1 canvas.
let colorCtx = null
function rgbaOf(cssColor) {
  if (!cssColor || cssColor === 'transparent' || cssColor === 'rgba(0, 0, 0, 0)') return [0, 0, 0, 0]
  colorCtx ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  colorCtx.clearRect(0, 0, 1, 1)
  colorCtx.fillStyle = cssColor
  colorCtx.fillRect(0, 0, 1, 1)
  const d = colorCtx.getImageData(0, 0, 1, 1).data
  return [d[0], d[1], d[2], Math.round((d[3] / 255) * 1000) / 1000]
}
// Chromium computes a token written in relative color syntax (Desktop's own fill-ghost-hover is `hsl(from … / 5%)`) as
// `color(srgb r g b / a)`, which Desktop's style parser does not read: every ground check then fails and each rule is
// refused. The same color as rgba() parses, as Desktop's own literals do.
function literalColor(css) {
  const m = /^color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([-\d.e]+))?\)$/.exec(css)
  return m ? `rgba(${[m[1], m[2], m[3]].map((x) => Math.round(Math.min(1, Math.max(0, Number(x))) * 255)).join(', ')}, ${m[4] ?? 1})` : css
}
const blendOver = (fg, bg) => {
  const a = fg[3] + bg[3] * (1 - fg[3])
  if (a <= 0) return [0, 0, 0, 0]
  return [0, 1, 2].map((i) => Math.round((fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a)).concat(a)
}
const lum = ([r, g, b]) => [r, g, b].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }).reduce((acc, c, i) => acc + c * [0.2126, 0.7152, 0.0722][i], 0)
const contrastRatio = (c1, c2) => { const l1 = lum(c1), l2 = lum(c2); return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100 }

function effectiveBgOf(el) {
  const chain = []
  let cur = el
  while (cur) {
    if (cur.nodeType === 1) {
      const c = rgbaOf(cs(cur).backgroundColor)
      if (c[3] > 0) chain.push(c)
      if (c[3] >= 0.999) break
    }
    cur = cur.parentElement ?? cur.getRootNode?.()?.host ?? null
  }
  if (!chain.length || chain.at(-1)[3] < 0.999) chain.push(rgbaOf(cs(document.body).backgroundColor))
  return chain.reduceRight((bg, fg) => blendOver(fg, bg), [0, 0, 0, 1])
}

function withWireHandles(node) {
  if (!node || typeof node !== 'object') return node
  const needsPress = ['Button', 'Input', 'Select'].includes(node.type) && !node.press
  const needsClient = node.type === 'Client' && !node.client
  const next = {
    ...node,
    ...(needsPress && { press: { plugin: 'preview', handle: 1 }, props: { key: 'preview-key', ...node.props } }),
    ...(needsClient && { client: { plugin: 'preview' } }),
    ...(Array.isArray(node.children) && { children: node.children.map(withWireHandles) }),
  }
  return next
}

function collectDegraded(orig, parsed, out = []) {
  if (!orig || typeof orig !== 'object' || !parsed || typeof parsed !== 'object') return out
  if (orig.type && orig.type !== 'fragment' && orig.type !== 'Shader' && parsed.type === 'fragment') {
    out.push({ type: orig.type, key: orig.props?.key ?? null })
    return out
  }
  const oc = Array.isArray(orig.children) ? orig.children : [], pc = Array.isArray(parsed.children) ? parsed.children : []
  for (let i = 0; i < Math.min(oc.length, pc.length); i++) collectDegraded(oc[i], pc[i], out)
  return out
}

/**
 * Desktop's ui_render wire check, run on the tree as a mod sends it. The installed Desktop's own validator decides what
 * it accepts (CODE 18.19841.1: whole-tree bounds, the tags it allows, per-node schema degradation); the size limits
 * counted here are the ones read in 6.28899.6, kept as figures and as the only check when no validator was found.
 */
function checkWireTree(tree, parseRender, fromCli, props = {}) {
  const raw = JSON.stringify(tree)
  const stack = [{ value: tree, depth: 0, nesting: 0, isChild: true }]
  let nodes = 0, maxDepth = 0, maxNesting = 0
  for (let cur = stack.pop(); cur !== undefined; cur = stack.pop()) {
    const r = cur.value, isObj = typeof r === 'object' && r !== null
    const isElem = isObj && 'type' in r, isText = cur.isChild && typeof r === 'string'
    const depth = isElem ? cur.depth + 1 : cur.depth, nesting = isObj ? cur.nesting + 1 : cur.nesting
    if (isElem || isText) {
      nodes += 1 + (r?.type === 'Select' ? (r.props?.options?.length ?? 0) : r?.type === 'Markdown' ? (r.props?.pressableLinks?.length ?? 0) : 0)
    }
    if (depth > maxDepth) maxDepth = depth
    if (nesting > maxNesting) maxNesting = nesting
    // A string counts as a node only in a `children` array; a Select's options and a Markdown's links are counted above.
    if (isObj) { const arr = Array.isArray(r); for (const [k, v] of Object.entries(r)) stack.push({ value: v, depth, nesting, isChild: arr && cur.inChildren, inChildren: arr ? cur.inChildren : k === 'children' }) }
  }
  const limitsOk = raw.length < 262144 && nodes < 2000 && maxDepth < 32 && maxNesting <= 66
  if (!parseRender) return { chars: raw.length, nodes, depth: maxDepth, nesting: maxNesting, limitsOk }
  const candidate = fromCli ? tree : withWireHandles(tree)
  // Desktop calls it with rewritten:true and hooked:true. Confirmed only on 18.19841.1: it reads neither beyond the
  // schema's two booleans; another build may. It also bounds the answer's props (`pt`, chunk c5539b346: at most
  // 2,280,000 written, depth 99), so a transcript row passes the props it draws with; other sites pass none.
  const checked = parseRender({ tree: candidate, props, rewritten: true, hooked: true })
  const degraded = checked ? collectDegraded(candidate, checked.tree) : []
  return { chars: raw.length, nodes, depth: maxDepth, nesting: maxNesting, limitsOk, accepted: checked !== null, degraded, parsedTree: checked?.tree ?? null }
}

/**
 * The report's wire entry and the diagnostics for one check; `missing` is why no validator ran, or null when one did,
 * and `refusedShows` says what the screen shows when Desktop refuses the tree.
 */
function wireVerdict(wireInfo, missing, refusedShows = 'the site clears on screen') {
  const { chars, nodes, depth, nesting, limitsOk, accepted, degraded } = wireInfo
  const wire = missing ? { ...wireInfo, unavailable: missing } : wireInfo
  const counts = `${chars}/262144 chars, ${nodes}/2000 nodes, depth ${depth}/32, nesting ${nesting}/66`
  const diags = []
  if (accepted === false && limitsOk) {
    diags.push({ code: 'WIRE_TREE_REFUSED', severity: 'error', message: `Desktop's wire validator refused the whole tree, though it is within the 6.28899.6 size limits (${counts}); check for a div, span or b node (18.19841 refuses them), a node object used twice, a tree deeper than its own bound, or a node whose type or children are malformed; ${refusedShows}` })
  } else if (!limitsOk) {
    diags.push(accepted === true
      ? { code: 'TREE_LIMIT_EXCEEDED', severity: 'warn', message: `The tree is past the whole-tree limits read in Desktop 6.28899.6 (${counts}); the installed Desktop's validator accepted it` }
      : accepted === false
        ? { code: 'TREE_LIMIT_EXCEEDED', severity: 'error', message: `Desktop refused the whole wire tree (${counts}); ${refusedShows}` }
        : { code: 'TREE_LIMIT_EXCEEDED', severity: 'error', message: `The tree is past the whole-tree limits read in Desktop 6.28899.6 (${counts}); no validator ran, so only the 6.28899.6 limits were counted, and whether the installed Desktop draws it is unknown` })
  }
  if (accepted === true && degraded?.length) {
    diags.push({ code: 'WIRE_NODE_DEGRADED', severity: 'error', message: `Desktop does not draw ${degraded.map((d) => d.key ? `${d.type}(${d.key})` : d.type).join(', ')}: its wire schema turned each into a plain group (check its props against the element's schema: on 18.19841 an Svg or Client takes no unlisted prop and no children, and a Select at most 500 options)`, degraded })
  }
  return { wire, diags }
}

/** The tree the site draws: none when the validator refused it, as Desktop clears the site; else what it handed back. */
function treeToDraw(rawTree, checked) {
  if (checked.accepted === false) return null
  return checked.parsedTree ?? rawTree
}

const measure = (sr) => {
  if (!sr) return { buttons: [], inputs: [], selects: [], svgs: [], links: [], hoverCards: [], texts: [], font: cs(document.body).fontFamily.slice(0, 80) }
  const openPops = [...document.querySelectorAll('[popover]')].filter((p) => p.matches(':popover-open'))
  return {
    buttons: [...sr.querySelectorAll('button')].map((b) => ({ key: b.getAttribute('data-press-key') ?? null, text: b.textContent.trim().slice(0, 40), ...box(b), bg: cs(b).backgroundColor, color: cs(b).color })),
    inputs: [...sr.querySelectorAll('input, textarea')].map((i) => ({ key: i.closest('[data-engine-input]')?.getAttribute('data-press-key') ?? i.getAttribute('aria-label') ?? null, ...box(i), bg: cs(i).backgroundColor, shadow: cs(i).boxShadow })),
    selects: [...sr.querySelectorAll('[data-engine-select]')].map((s) => ({ text: s.textContent.trim().slice(0, 40), ...box(s) })),
    svgs: [...sr.querySelectorAll('img[src^="data:image/svg+xml"], iframe[sandbox], svg')].filter((el) => !el.ownerSVGElement).map((el) => ({ tag: el.tagName.toLowerCase(), alt: el.getAttribute('alt') ?? null, ...box(el) })),
    links: [...sr.querySelectorAll('a, [data-engine-link]')].map((a) => ({ text: a.textContent.trim().slice(0, 40), href: a.getAttribute('href') ?? null, ...box(a), color: cs(a).color })),
    hoverCards: [
      ...[...sr.querySelectorAll('[data-hover-card], [data-hover-box] > [data-hover-card-box]')].map((c) => ({ lifted: c.hasAttribute('popover'), open: c.hasAttribute('popover') ? c.matches(':popover-open') : cs(c).display !== 'none', ...box(c), bg: cs(c).backgroundColor })),
      ...openPops.filter((p) => !sr.contains(p)).map((p) => ({ lifted: true, open: true, ...box(p), bg: cs(p).backgroundColor })),
    ],
    texts: [...sr.querySelectorAll('span')].filter((s) => s.children.length === 0 && s.textContent.trim()).slice(0, 40).map((s) => {
      const bg = effectiveBgOf(s), fg = blendOver(rgbaOf(cs(s).color), bg)
      return { text: s.textContent.trim().slice(0, 60), ...box(s), fontSize: cs(s).fontSize, weight: cs(s).fontWeight, color: cs(s).color, contrast: contrastRatio(fg, bg) }
    }),
    font: cs(sr.host).fontFamily.slice(0, 80),
  }
}

/** Deterministic DOM diagnostics for agents: catches traps that static source checks miss. */
function diagnose(sr, region, liftsHoverCards, baseDiags) {
  const out = [...baseDiags]
  const add = (code, severity, message, extra = {}) => out.push({ code, severity, message, ...extra })
  if (!sr || !region) return out
  const regBox = box(region)
  // 1. Touching sibling buttons on the same row (Trap #1, Rule 3).
  const byParent = new Map()
  for (const b of sr.querySelectorAll('button')) {
    const r = box(b)
    if (r.w <= 0 || r.h <= 0) continue
    const list = byParent.get(b.parentElement) ?? []
    list.push({ el: b, ...r, label: b.textContent.trim().slice(0, 30) })
    byParent.set(b.parentElement, list)
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.x - b.x)
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i]
      const gap = Math.round((b.x - (a.x + a.w)) * 10) / 10
      if (Math.abs(a.y - b.y) < 6 && gap >= -1 && gap < 2) {
        add('TOUCHING_BUTTONS', 'warn', `Buttons "${a.label}" and "${b.label}" sit ${gap} px apart; give the Box that holds them columnGap={1}`, { gap })
      }
    }
  }
  // 2. Horizontal overflow past the site region or un-truncated overflow (Rule 8, Trap #18).
  if (regBox.w > 0) {
    for (const el of sr.querySelectorAll('button, input, textarea, [data-engine-select], span, img, iframe')) {
      const r = box(el)
      if (r.w <= 0 || r.h <= 0 || cs(el).position === 'fixed') continue
      const spill = Math.round((r.x + r.w - (regBox.x + regBox.w)) * 10) / 10
      if (spill > 2) {
        add('HORIZONTAL_OVERFLOW', 'warn', `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30) || el.getAttribute('placeholder') || ''}" extends ${spill} px past the ${input.site} width (${regBox.w} px); wrap truncating content in <Box flexGrow={1} minWidth={0}>`, { spill })
        break
      }
    }
  }
  // 3. Accidental auto-mono grid from multi-space runs (Trap #27).
  for (const s of sr.querySelectorAll('span')) {
    if (s.closest('code, pre') || !/\s{2,}/.test(s.textContent)) continue
    if (/mono|consolas|courier/i.test(cs(s).fontFamily)) {
      add('ACCIDENTAL_MONO_GRID', 'info', `Text "${s.textContent.trim().slice(0, 40)}" triggered Desktop's multi-space auto-mono grid rule, which also forces sibling lines into monospace`)
      break
    }
  }
  // 4. Hover-card traps: transparent card in dock pane (Trap #40) or unlifted card in band/rail (Trap #5).
  for (const hb of sr.querySelectorAll('[data-hover-box]')) {
    for (const child of hb.children) {
      const st = cs(child)
      // CODE 18.19841.1: the engine marks a card (absolute, display none, hover display flex) with data-hover-card-box, at rest
      // and open; an absolute child without it, such as a meter track, is no card.
      const isCard = child.hasAttribute('data-hover-card-box')
      if (!liftsHoverCards && isCard && rgbaOf(st.backgroundColor)[3] === 0) {
        add('TRANSPARENT_PANE_HOVER_CARD', 'warn', 'Hover card in a dock pane has a transparent background, so underlying rows bleed through; set backgroundColor="composerSidebarBackground" and key every row')
      }
      if (liftsHoverCards && isCard && !child.hasAttribute('popover') && !child.hasAttribute('data-hover-card')) {
        add('UNLIFTED_HOVER_CARD', 'warn', `Hover card in ${input.site} was not lifted to a native popover (check for hover.scope, which breaks lifting on band and rail)`)
      }
    }
  }
  // 5. Zero-size interactive or visual elements.
  for (const el of sr.querySelectorAll('img, iframe, button, input, textarea, [data-engine-select]')) {
    if (cs(el).display === 'none') continue
    const r = box(el)
    if (r.w === 0 || r.h === 0) add('ZERO_SIZE_ELEMENT', 'warn', `${el.tagName.toLowerCase()} rendered at ${r.w}x${r.h} px`)
  }
  // 6. Low text contrast (< 2.5 for dim/caption, < 3.0 for primary text).
  for (const s of sr.querySelectorAll('span')) {
    if (s.children.length > 0 || !s.textContent.trim() || cs(s).display === 'none' || Number(cs(s).opacity) < 0.2) continue
    const r = box(s)
    if (r.w <= 0 || r.h <= 0) continue
    const bg = effectiveBgOf(s), fg = blendOver(rgbaOf(cs(s).color), bg), ratio = contrastRatio(fg, bg)
    const isDim = s.hasAttribute('data-dim') || parseFloat(cs(s).fontSize) <= 12.5
    if (ratio < (isDim ? 2.5 : 3.0)) {
      add('LOW_CONTRAST_TEXT', 'warn', `Text "${s.textContent.trim().slice(0, 35)}" has contrast ${ratio}:1 against its background`, { contrast: ratio })
      break
    }
  }
  return out
}

// --measure: the player's fields, sampled on the real clock, as the report's shader.runtime.
const r2 = (v) => Math.round(v * 100) / 100
function runtime(samples, stops, sh, s) {
  const first = samples[0], last = samples.at(-1), span = (k) => samples.map((x) => x[k])
  const timed = samples.filter((x) => x.timer && x.gpuMs > 0).map((x) => x.gpuMs)
  const sharp = span('quality').map((q) => r2(q * s.stage.ratio))
  let rests = 0, firstRestFrame = null
  samples.forEach((x, i) => { if (x.calm > 90 && !(i > 0 && samples[i - 1].calm > 90)) { rests++; firstRestFrame ??= x.frame } })
  return {
    clock: 'real', windowMs: sh.measure, samples: samples.length,
    msPerFrame: timed.length ? { mean: r2(timed.reduce((a, b) => a + b, 0) / timed.length), max: r2(Math.max(...timed)) } : null,
    ...(!timed.length && { msPerFrameMissing: !samples.length ? 'the player gave no sample: it stopped or never drew' : samples.some((x) => x.timer) ? 'the GPU timer gave no reading' : 'no GPU timer (EXT_disjoint_timer_query_webgl2) in this browser' }),
    fps: first && last.time > first.time ? Math.round(((last.frame - first.frame) / (last.time - first.time)) * 10) / 10 : null,
    fpsWall: first && last.at > first.at ? Math.round(((last.frame - first.frame) / (last.at - first.at)) * 10000) / 10 : null,
    frames: last?.frame ?? 0,
    sharpness: { first: sharp[0] ?? null, last: sharp.at(-1) ?? null, min: sharp.length ? Math.min(...sharp) : null, max: sharp.length ? Math.max(...sharp) : null },
    rests, firstRestFrame,
    restarts: { count: 0, reimplemented: false, note: 'this page sends one start and no values, so the player is never restarted or cleared; restarts and cooldowns live in the app\'s driver, which this page does not reproduce' },
    stops,
    last: last ?? null,
    renderer: s.gpu, desktop: s.desktop, cli: s.cli, stage: s.stage,
    control: sh.control,
  }
}

/** Builds a still-ground SVG when ThemeGround holds a vector drawing (sitesFile `fa`). */
function buildGroundSvg(drawing) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('class', 'absolute inset-0 size-full')
  const { width: w, height: h, paths, tile } = drawing
  const scale = tile ? Math.sqrt((tile.width / w) * (tile.height / h)) : 1
  const makePaths = (parent) => {
    for (const p of paths) {
      const el = document.createElementNS(ns, 'path')
      el.setAttribute('d', p.d)
      if (p.strokeWidth === undefined) { el.setAttribute('fill', p.color); el.setAttribute('fill-rule', 'evenodd') }
      else { el.setAttribute('fill', 'none'); el.setAttribute('stroke', p.color); el.setAttribute('stroke-width', String(p.strokeWidth / scale)); el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round'); if (!tile) el.setAttribute('vector-effect', 'non-scaling-stroke') }
      parent.appendChild(el)
    }
  }
  if (!tile) {
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('preserveAspectRatio', 'none'); makePaths(svg)
  } else {
    const defs = document.createElementNS(ns, 'defs'), pat = document.createElementNS(ns, 'pattern'), rect = document.createElementNS(ns, 'rect')
    pat.setAttribute('id', 'preview-ground-pattern'); pat.setAttribute('width', String(tile.width)); pat.setAttribute('height', String(tile.height))
    pat.setAttribute('patternUnits', 'userSpaceOnUse'); pat.setAttribute('viewBox', `0 0 ${w} ${h}`); pat.setAttribute('preserveAspectRatio', 'none')
    makePaths(pat); defs.appendChild(pat)
    rect.setAttribute('width', '100%'); rect.setAttribute('height', '100%'); rect.setAttribute('fill', 'url(#preview-ground-pattern)')
    svg.append(defs, rect)
  }
  return svg
}

/**
 * What a person reaches only by scrolling is in no picture: how much of a drawing that is, in its place's own scroller,
 * past `end`, where the picture ends, and in a scroller the mod draws. `site` names the places whose own scroller a taller
 * window opens. A window shorter than the app's own can also push a place past its top.
 */
function moreBelow(sr, region, site, end = innerHeight) {
  const out = [], add = (message, extra) => out.push({ code: 'MORE_BELOW', severity: 'info', message, ...extra })
  const above = Math.ceil(-region.getBoundingClientRect().top)
  if (above > 0) out.push({ code: 'CUT_AT_TOP', severity: 'error', message: `this window is too short for this place: ${above} px of it are above the picture; --size ${innerWidth}x${innerHeight + above + 24} makes room`, above })
  const scrolled = (el) => (/auto|scroll/.test(cs(el).overflowY) ? el.scrollHeight - el.clientHeight : 0)
  const past = Math.ceil(Math.min(region.getBoundingClientRect().bottom, sr.host.getBoundingClientRect().bottom) - end)
  let below = past
  for (let el = sr.host; el && el !== region.parentElement; el = el.parentElement) below = Math.max(below, scrolled(el))
  if (below > 1) {
    const need = site === 'tool' ? Math.ceil(region.scrollHeight / 0.7) + 1 : innerHeight + below + 40
    const how = below === past || ['pane', 'message', 'tool'].includes(site) ? `; --size ${innerWidth}x${Math.min(8192, need)} shows ${need > 8192 ? 'more of it' : 'it all'}` : ''
    add(`${below} px of this drawing are below what the picture shows, where a person scrolls to them${how}`, { below })
  }
  const inner = Math.max(0, ...[...sr.querySelectorAll('*')].map(scrolled))
  if (inner > 1) add(`a part of this drawing that scrolls on its own holds ${inner} px more than the picture shows`, { inner })
  return out
}

/**
 * Desktop holds the drawing of a pane and of the band to whole text rows of the room its frame gives, and the rest is
 * reached by scrolling: its own code writes this height, so no stylesheet has it (CODE 19.39161, chunk c2719cf1b).
 */
function capRows(frameEl, scroller) {
  const probe = document.createElement('span')
  probe.style.cssText = 'position:absolute;visibility:hidden;width:1ch;height:1lh;padding:0;border:0'
  scroller.appendChild(probe)
  const row = probe.getBoundingClientRect().height || 16
  probe.remove()
  const { maxHeight, paddingTop, paddingBottom } = cs(frameEl), limit = parseFloat(maxHeight)
  const room = (Number.isFinite(limit) ? limit : frameEl.clientHeight) - (parseFloat(paddingTop) || 0) - (parseFloat(paddingBottom) || 0)
  scroller.style.maxHeight = `${Math.max(1, Math.floor(Math.max(0, room) / row)) * row}px`
}

/** Sample native conversation rows for --site theme, using Desktop's own data-cds and data-engine-styled hooks. */
function buildThemeSpecimen(column) {
  const wrap = document.createElement('div')
  wrap.className = 'preview-specimen'
  wrap.innerHTML = `
    <div class="preview-user-row" data-engine-styled="user"><div data-cds="UserMessage"><div class="cds-user-message-body preview-user-bubble bg-[var(--cds-bg-user-message)]">Review the palette contrast, glass blur and code block colors in both modes.</div></div></div>
    <div data-engine-styled="tool"><div data-cds="ToolUse" class="preview-tool-row">Read 3 files · 12 ms</div></div>
    <div data-engine-styled="reply"><div data-cds="Prose" class="preview-prose">
      <h3>Theme preview specimen</h3>
      <p>Body text sits over the surface or glass veil, with <span style="color:var(--cds-text-secondary)">secondary notes</span>, <span style="color:var(--cds-text-muted)">muted hints</span>, and an <a href="https://example.com">inline documentation link</a>.</p>
      <div class="epitaxy-fence preview-fence" data-code-text="export const ready = true">export const ready = true // surface-1 code block</div>
    </div></div>`
  column.appendChild(wrap)
  return wrap
}

// Desktop's row frames, copied as data: the one a reply takes, with no limit to its height, and the one of a tool's row,
// its result and a group of them, at most 70vh tall (CODE 19.39161, chunks c2719cf1b and c95e4d2cf).
const ROW_FRAME = { contain: 'paint', 'min-width': '0', overflow: 'var(--engine-message-overflow, auto)', 'overflow-clip-margin': 'var(--engine-site-bleed, 0px)' }
const CODE_TAB_FRAME = { contain: 'paint', 'max-height': '70vh', 'min-width': '0', 'overflow-y': 'auto', 'overflow-x': 'hidden', 'padding-inline': '1px', 'margin-inline': '-1px', '--engine-site-bleed': '1px' }
const FRAME_70VH = new Set(['ToolUse', 'ToolResult', 'ToolGroup'])
const FRAME_INK_ONLY = new Set(['ToolResult', 'ToolGroup'])

/** Whether a Link's child draws text, as Desktop 18.19841's `Ks` (chunk c2719cf1b): a non-blank string, or a Text, span or b holding one. */
function linkInk(node) {
  if (typeof node === 'string') return node.trim() !== ''
  return ['Text', 'span', 'b'].includes(node?.type) && (node.children ?? []).some(linkInk)
}

/** Whether a tree draws anything, as Desktop 18.19841's `$s` (chunk c2719cf1b), with `Qs` as styleInk and `Ks` as linkInk. */
function hasInk(node) {
  if (typeof node === 'string') return node.trim() !== ''
  if (!node || typeof node !== 'object') return false
  switch (node.type) {
    case 'Button': case 'Input': case 'Select': case 'Svg': case 'Client': case 'Code': return true
    case 'Markdown': return String(node.props?.text ?? '').trim() !== ''
    case 'engine': return false
    case 'Link': return node.children?.length ? node.children.some(linkInk) : String(node.props?.label ?? node.props?.href ?? '').trim() !== ''
    case 'fragment': return (node.children ?? []).some(hasInk)
    default: return styleInk(node) || (node.children ?? []).some(hasInk)
  }
}

/** The ref of the first `engine` node in a tree, where Desktop draws the native row, or null, as 18.19841's `ui` (chunk c2719cf1b). */
function engineRef(node) {
  if (!node || typeof node !== 'object' || ['Button', 'Input', 'Select', 'Code', 'Markdown', 'Svg', 'Client', 'Link'].includes(node.type)) return null
  if (node.type === 'engine') return node.ref ?? 0
  for (const c of node.children ?? []) { const r = engineRef(c); if (r !== null) return r }
  return null
}

/**
 * A plain stand-in for a native row: Desktop's row components need the app's providers, so the preview cannot mount
 * them. Text goes in by textContent. A withheld row shows "…", as Desktop re-renders the row with that text; a
 * ToolGroup is never withheld, as Desktop 18.19841's group footer (`Fw`, chunk c2719cf1b) has no such state, so its
 * stand-in ignores `withheld`.
 */
function standIn(kind, props, text, withheld) {
  const el = document.createElement('div')
  el.setAttribute('data-preview-stand-in', kind)
  const line = (cls, body) => { const d = document.createElement('div'); d.className = cls; d.textContent = body; return d }
  const short = (v, n) => { const s = typeof v === 'string' ? v : JSON.stringify(v) ?? ''; return s.length > n ? `${s.slice(0, n)}…` : s }
  if (kind === 'UserMessage') { el.className = 'preview-user-row'; el.appendChild(line('preview-user-bubble', withheld ? '…' : String(props?.text ?? ''))) }
  else if (kind === 'AssistantMessage') { el.className = 'preview-prose'; el.textContent = withheld ? '…' : String(props?.text ?? '') }
  else if (kind === 'ToolUse') {
    const first = props?.input && typeof props.input === 'object' ? Object.values(props.input).find((v) => typeof v === 'string') : null
    el.appendChild(line('preview-tool-row', withheld ? '…' : `${props?.tool ?? 'Tool'}${first ? ` ${short(first, 80)}` : ''}${props?.isErrored ? ' · failed' : ''}`))
  } else if (kind === 'ToolResult') el.appendChild(line('preview-tool-result', withheld ? '…' : short(props?.output ?? '', 300)))
  else if (kind === 'ToolGroup') { const calls = props?.calls ?? []; el.appendChild(line('preview-tool-row', `${calls.length} tool calls: ${[...new Set(calls.map((c) => c.tool))].join(', ')}`)) }
  else el.appendChild(line('preview-note', kind === 'compaction' ? 'Conversation compacted' : kind === 'hookNotice' ? `Hook ${text ?? ''}` : kind === 'queued' ? `Queued: ${text ?? ''}` : String(text ?? '')))
  return el
}

/** A native row's wrapper as Desktop 18.19841 writes it (chunk c2719cf1b): display contents, so it draws no box. */
function rowWrapper(attr, value, child) {
  const w = document.createElement('div')
  w.setAttribute(attr, value)
  w.style.display = 'contents'
  w.appendChild(child)
  return w
}

/** Loads every bundle stylesheet in reverse prepend order and returns any hrefs that failed to load. */
async function loadStylesheets(sheets, doc = document) {
  const failed = []
  await Promise.all([...sheets].reverse().map((href) => new Promise((ok) => {
    const l = doc.createElement('link')
    l.rel = 'stylesheet'
    l.href = href
    l.onload = () => ok()
    l.onerror = () => { failed.push(href); ok() }
    doc.head.prepend(l)
  })))
  return failed
}

// What Desktop writes to its console as it draws: it tells only there why it refuses an Svg, and each reason once.
const said = []
if (IS_BROWSER) {
  const warn = console.warn
  console.warn = (...words) => { said.push(words.filter((w) => typeof w === 'string').join(' ').replace(/^\[\w+\] /, '')); warn.apply(console, words) }
}

/** The sources of a tree's Svgs. */
const svgSources = (tree) => svgsIn(tree).map((n) => String(n.props?.source ?? ''))

/** A scene as a Backdrop site shapes it, and what Desktop said about it: which limit an Svg is past. */
function sceneShape(site, tree) {
  const before = said.length, shaped = site.shapeTree(tree)
  return { shaped, said: said.slice(before).join('; ') }
}

/**
 * How near a scene that Desktop draws is to being left out, or null: from 85% of what one Svg may hold. The length is that
 * of the markup as Desktop has written it out again; the pieces are counted in the source, with Desktop's own pattern.
 */
function nearLimit(given, written) {
  const longest = written.reduce((best, s, i) => (s.length > written[best].length ? i : best), 0)
  const pieces = Math.max(...given.map((s) => s.match(/[<:](?:pattern|mask|clipPath|marker)\b/gi)?.length ?? 0))
  const near = [
    [written[longest].length, 131_072, `chars once Desktop has written it out again (the mod sent ${given[longest].length.toLocaleString('en-US')})`],
    [pieces, 256, 'patterns, masks, clip paths and markers'],
  ].filter(([n, limit]) => n >= limit * 0.85).map(([n, limit, what]) => `${n.toLocaleString('en-US')} of ${limit.toLocaleString('en-US')} ${what}`)
  return near.length ? `Desktop still draws this scene, and leaves it out past a limit it is near: ${near.join('; ')}` : null
}

/** A scene as Desktop's player shows it: in one color mode, with the app's letters and text color, as big as its layer. */
function playedMarkup(markup, layer, S) {
  const [inMode, ink, withInk, atSize, playable] = ['sceneInMode', 'sceneInk', 'sceneWithInk', 'sceneAtSize', 'playableScene'].map((k) => S(k))
  if (!inMode || !ink || !withInk || !atSize || !playable) return null
  return playable(atSize(withInk(inMode(markup, mode), ink(layer)()), layer.clientWidth, layer.clientHeight))?.markup ?? null
}

/**
 * Why Desktop never moves a scene that has motion in it, or null. It plays one Svg alone, made of the elements,
 * attributes and CSS on its own list, and tells nobody about another. Its own judge is asked here about each piece.
 */
function heldStill(tree, { S, markup, allowMotion }) {
  const sources = svgSources(tree), playable = S('playableScene')
  if (!sources.some((s) => /animation[\w-]*\s*:|<(?:\w+:)?(?:animate(?:Motion|Transform)?|set)[\s/>]/i.test(s))) return null
  const moving = JSON.stringify(S('backdropMovingSite')?.shapeTree(tree) ?? null)
  if (sources.every((s) => moving.includes(JSON.stringify(s)))) return null // one of Desktop's own scenes, which its site moves
  if (markup !== null || !playable) return allowMotion ? 'these frames show the still copy of a scene that has motion: the preview could not play it as this Desktop build does' : null
  const judged = sources.map((s) => playable(s)), never = (why) => `Desktop draws this scene but never moves it: its player ${why}`
  if (judged.every((j) => j && !j.isMoving)) return null // only its words tell of a motion
  if (sources.length > 1 || judged[0]) return never('takes a tree of one Svg alone')
  const doc = new DOMParser().parseFromString(sources[0], 'image/svg+xml')
  if (doc.querySelector('parsererror')) return never('takes well-formed XML alone')
  if ([...doc.childNodes].some((n) => n !== doc.documentElement && !(n instanceof Comment))) return never('takes nothing beside the <svg>, such as a doctype')
  const takes = (el) => playable(`<svg xmlns="http://www.w3.org/2000/svg">${new XMLSerializer().serializeToString(el)}</svg>`) !== null
  for (const el of doc.querySelectorAll('*')) {
    const only = (change) => { const one = doc.createElementNS(el.namespaceURI, el.localName); change(one); return one }
    if (!takes(only(() => {}))) return never(`does not take <${el.localName}>`)
    const attribute = [...el.attributes].find((a) => !takes(only((one) => one.setAttributeNode(a.cloneNode()))))
    if (attribute) return never(`does not take ${attribute.name}="${attribute.value.slice(0, 80)}" on <${el.localName}>`)
    const rule = el.localName === 'style' && el.textContent.split(/(?<=[;{}])/).find((text) => !takes(only((one) => { one.textContent = text })))
    if (rule) return never(`does not take this in its <style>: ${rule.trim().slice(0, 80)}`)
  }
  return never('takes only the elements, attributes and CSS on its own list')
}

const saveName = () => `${frameNo !== null ? `frame-${frameNo.padStart(4, '0')}` : itemNo !== null ? `tree-${itemNo.padStart(4, '0')}` : placeNo !== null ? q.get('as') : 'preview'}-${mode}`
let hostRef = null, regionRef = null, liftsRef = false, leavesRef = [], paneHeadRef = null, treeRef = null
const rowHosts = [], rowBoxes = []
// Every drawing on the page, and which of their iframes have loaded: that is told once, to whoever listens by then.
const drawings = [], loadedFrames = new Set()
const clients = []
const baseDiags = []

if (IS_BROWSER) {
try {
  const info = await (await fetch('/__preview-names.json')).json()
  const N = Object.fromEntries(Object.entries(info.names).map(([k, v]) => [k, v.value]))
  const X = info.extra ?? {}
  report.build = { engine: info.engineFile, sites: info.sitesFile, theme: info.themeFile }
  const failedSheets = await loadStylesheets(info.sheets)
  if (failedSheets.length) {
    report.failedSheets = failedSheets
    baseDiags.push({ code: 'STYLESHEET_LOAD_FAILED', severity: 'error', message: `Failed to load ${failedSheets.length} Desktop stylesheet${failedSheets.length > 1 ? 's' : ''}: ${failedSheets.join(', ')}`, sheets: failedSheets })
  }
  const [Eng, Sites, Theme, StyleMod, WireMod] = await Promise.all([
    import('/assets/v1/__preview-engine.js'),
    import('/assets/v1/__preview-sites.js'),
    import(`/assets/v1/${info.themeFile}`),
    info.themeStyle?.patched ? import(info.themeStyle.patched) : Promise.resolve(null),
    info.wire?.patched ? import(info.wire.patched) : Promise.resolve(null),
  ])
  // 19.9903+: the ThemeGround parser lives outside the sites chunk, in its own patched copy.
  const GroundMod = info.ground?.patched ? await import(info.ground.patched) : null
  const E = (k) => Eng[`__${N[k] ?? X[k]}`]
  const S = (k) => (k === 'stillGround' && GroundMod ? GroundMod.__stillGround : Sites[`__${N[k] ?? X[k]}`])
  const handlers = { press() {}, input() {}, select() {} }
  const attach = (host, css) => {
    E('attach')(host, css)
    host.shadowRoot.addEventListener('load', (e) => loadedFrames.add(e.target), true)
    drawings.push(host)
  }
  // The pictures of a drawing that show their alt text alone: Desktop's builder makes no image where it refuses the source,
  // and the browser refuses what it cannot decode.
  const broken = new Set()
  const refusedPictures = (tree, sr) => {
    const image = 'img[src^="data:image/svg+xml"], iframe[sandbox=""]', svgs = svgsIn(tree), shown = [...sr.querySelectorAll(image)]
    const isRefused = (node) => {
      const alone = document.createElement('div')
      E('attach')(alone, '')
      E('build')(alone, node, { handlers, clients: null, liftsHoverCards: false })
      return !alone.shadowRoot.querySelector(image)
    }
    const why = ({ props }) => {
      const fault = props.isInteractive ? null : new DOMParser().parseFromString(String(props.source), 'image/svg+xml').querySelector('parsererror div')
      return fault ? `Its XML is broken: ${fault.textContent.trim()}` : said.find((s) => /alt text instead of its drawing/.test(s))?.replace(/^.*? instead of its drawing\. /, '') ?? 'Desktop refuses its source'
    }
    return [
      ...(shown.length < svgs.length ? svgs.filter(isRefused) : []).map((node) => ({ type: 'Svg', alt: node.props.alt ?? '', why: why(node) })),
      ...shown.filter((el) => broken.has(el)).map((el) => ({ type: 'Svg', alt: el.alt, why: 'Its root is not <svg xmlns="http://www.w3.org/2000/svg">' })),
      ...[...sr.querySelectorAll('[data-engine-image]')].filter((el) => !el.querySelector('img')).map((el) => ({ type: 'Image', alt: el.textContent, why: 'Desktop takes a PNG only as Claude Code writes it anew: draw the mod itself, with --plugin' })),
    ]
  }
  const frame = document.querySelector('.dframe-root'), ground = document.querySelector('.dframe-content')
  const column = document.getElementById('column')

  // The theme: the input's colors, else the palette this computer's Desktop keeps for the active mod theme.
  const theme = input.theme ?? {}
  const colors = theme.colors ?? (input.theme ? null : user?.palette)
  if (colors) { Theme[N.applyTheme](colors, { target: root }); report.steps.push('colors') }

  // Still ground: { color }, { gradient } or { vector } with no scene hook.
  if (theme.backdrop && !theme.backdrop.scene && !theme.backdropTree && !input.shader) {
    const parseGround = S('stillGround')
    const g = parseGround ? parseGround(theme.backdrop) : null
    if (!g) {
      baseDiags.push({ code: 'INVALID_STILL_GROUND', severity: 'error', message: 'backdrop holds a value outside ThemeGround ({ color }, { gradient } or { vector }), so Desktop draws no ground' })
    } else {
      const div = document.createElement('div')
      div.setAttribute('aria-hidden', 'true'); div.setAttribute('inert', '')
      div.setAttribute('data-engine-backdrop', ''); div.setAttribute('data-engine-still-ground', '')
      div.className = 'pointer-events-none absolute inset-0 -z-20 overflow-hidden'
      Object.assign(div.style, g.style)
      if (g.drawing) div.appendChild(buildGroundSvg(g.drawing))
      ground.prepend(div)
      S('backdropOn')(frame)
      report.steps.push('still-ground')
    }
  }

  if (theme.backdrop && theme.backdropTree && !input.shader) {
    const allowMotion = frameNo !== null && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const site = (allowMotion && S('backdropMovingSite')) || S('backdropSite')
    const given = svgSources(theme.backdropTree), { shaped, said } = sceneShape(site, theme.backdropTree)
    const markup = S('playedScene')?.(theme.backdropTree) ?? null
    if (given.length) {
      const chars = given.reduce((n, s) => n + s.length, 0), accepted = svgSources(shaped).length === given.length
      report.backdrop = { chars, accepted }
      // The still copy has a limit of its own, so a scene can play and still be missing wherever nothing may move.
      const what = markup === null ? `leaves out ${given.length > 1 ? 'an Svg of the Backdrop' : 'the Backdrop Svg'}` : 'draws the Backdrop Svg only while it moves, and leaves it out with reduced motion'
      if (!accepted) baseDiags.push({ code: 'BACKDROP_SCENE_REFUSED', severity: 'error', message: `Desktop ${what} (${chars} chars). ${said || 'It takes one whole <svg>, of at most 131,072 chars once Desktop has spelled out every tag and color'}` })
      const near = accepted ? nearLimit(given, svgSources(shaped)) : null
      if (near) baseDiags.push({ code: 'SCENE_NEAR_LIMIT', severity: 'warn', message: near })
    }
    const layer = S('backdropLayer')(document)
    ground.prepend(layer)
    S('backdropMark')(layer, theme.backdrop.scene)
    const played = allowMotion && markup !== null ? playedMarkup(markup, layer, S) : null
    if (report.backdrop?.accepted && played === null) {
      const why = heldStill(theme.backdropTree, { S, markup, allowMotion })
      if (why) baseDiags.push({ code: 'SCENE_HELD_STILL', severity: 'warn', message: why })
    }
    const holder = document.createElement('div'); holder.className = 'absolute inset-0'
    const host = document.createElement('div'); host.className = 'absolute inset-0'; host.setAttribute('data-plugin-drawn', 'Backdrop'); host.setAttribute('data-engine-swaps-once-loaded', '')
    layer.appendChild(holder)
    if (played !== null) {
      // Desktop plays a mod's own scene as an image of the whole layer, and hides the still copy that the site draws.
      const img = document.createElement('img')
      img.className = 'absolute inset-0 size-full max-w-none'; img.alt = ''
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(played.toWellFormed())}`
      holder.appendChild(img)
    } else {
      holder.appendChild(host)
      attach(host, site.surfaceCss)
      E('build')(host, shaped, { handlers, clients: null, liftsHoverCards: false })
    }
    if (theme.backdrop.glass) { S('glass')(frame, theme.backdrop.glass, mode); report.steps.push('glass') }
    S('backdropOn')(frame)
    report.steps.push('backdrop')
  }

  // The Shader, in the app's own worker, driven with the messages the PointerBackdrop chunk sends.
  if (input.shader) {
    const sh = input.shader
    report.shader = { worker: sh.worker, desktop: sh.desktop, cli: sh.cli, driver: `preview page after PointerBackdrop, not the app${sh.click ? '; one pointer, from --click' : ''}${sh.measure ? "; a copy of the app's worker with one preview-metrics listener appended, from --measure" : ''}`, messages: [], sizes: [], size: null, sharpness: null, frost: null }
    const click = sh.click && (report.shader.click = { ...sh.click, cell: null, pressedAt: null, liftedAt: null, samples: [] })
    let afterClick = 0
    const gl = document.createElement('canvas').getContext('webgl2'), dbg = gl?.getExtension('WEBGL_debug_renderer_info')
    report.shader.gpu = gl ? gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'no WebGL2'
    const layer = S('backdropLayer')(document)
    ground.prepend(layer)
    S('backdropMark')(layer, theme.backdrop?.scene ?? 'shader')
    const holder = document.createElement('div'); holder.className = 'absolute inset-0'
    const img = document.createElement('img'); img.alt = ''; img.className = 'absolute inset-0 size-full bg-surface-1 opacity-0'
    const canvas = document.createElement('canvas'); canvas.className = 'absolute inset-0 size-full opacity-0'
    holder.append(img, canvas); layer.appendChild(holder)
    if (theme.backdrop?.glass) { S('glass')(frame, theme.backdrop.glass, mode); report.steps.push('glass') }
    S('backdropOn')(frame)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sh.svg)}`
    await img.decode().catch(() => {})
    const t0 = performance.now(), at = () => Math.round(performance.now() - t0)
    const w = new Worker(sh.frames ? '/__preview-shader-clock.js' : sh.worker, { type: 'module', name: 'backdrop' })
    const STOPS = ['refused', 'unfit', 'flash', 'slow', 'lost']
    let drawn = false, readbacks = 0, reply = null, tick = 0, drawnTick = null
    const ask = (msg) => new Promise((ok, no) => { reply = (d) => (d.preview === 'error' ? no(new Error(d.error)) : ok(d)); w.postMessage(msg) })
    const stepFrames = async () => {
      const fps = sh.ir.fps ?? 60, want = new Set(sh.frames), last = Math.max(...sh.frames)
      let naps = 0
      report.shader.frames = []
      report.shader.driver += '; frames stepped by shader-clock.js: fixed clock, fixed noise, no GPU timer'
      for (tick = 1; drawnTick === null || tick - drawnTick <= last; tick++) {
        if (drawnTick === null && tick > 600) throw new Error('no frame drawn within 600 frame requests')
        const r = await ask({ kind: 'preview-frame', at: (tick * 1000) / fps })
        if (drawnTick !== null && tick > drawnTick && r.waited) naps++
        const n = drawnTick === null ? null : tick - drawnTick
        if (n === null || !want.has(n)) continue
        const s = await ask({ kind: 'preview-save' })
        const name = `shader-${mode}-${String(n).padStart(4, '0')}`
        await fetch(`/__save?name=${name}&ext=png`, { method: 'POST', body: s.png })
        report.shader.frames.push({ n, t: Math.round((n * 1e6) / fps) / 1000, naps, file: `${name}.png`, size: s.size, pixel: s.pixel })
      }
      return 'drawn'
    }
    const samples = [], stops = []
    let poll = null
    const measured = (ok) => {
      poll = setInterval(() => w.postMessage({ kind: 'preview-metrics' }), 100)
      setTimeout(() => ok('drawn'), sh.measure)
    }
    report.shader.status = await new Promise((ok) => {
      setTimeout(() => ok('timeout'), sh.frames ? 25000 : sh.measure ? sh.measure + 8000 : Math.max(15000, click ? click.t + click.hold + 10000 : 0))
      w.addEventListener('error', (e) => { report.shader.messages.push({ at: at(), error: e.message || 'worker error' }); ok('lost') })
      w.addEventListener('message', ({ data: d }) => {
        if (d?.preview === 'metrics') { if (d.player) samples.push({ at: at(), ...d.player }); return }
        if (d?.preview) { reply?.(d); return }
        if (sh.frames && d === 'drawn' && drawnTick === null) drawnTick = tick
        if (sh.frames && d === 'fit' && !report.shader.frames) stepFrames().then(ok, (e) => { report.shader.messages.push({ at: at(), error: e.message }); ok('frames failed') })
        if (sh.frames && d instanceof ImageData) return
        if (d instanceof ImageData) {
          if (drawn && ++readbacks === 3) {
            const sum = [0, 0, 0, 0]
            for (let i = 0; i < d.data.length; i++) sum[i % 4] += d.data[i]
            report.shader.frost = { width: d.width, height: d.height, mean: sum.map((v) => Math.round((v / (d.data.length / 4)) * 100) / 100) }
            if (!click && !sh.measure) ok('drawn')
          }
          if (click && drawn && afterClick < 3) {
            const [cx, cy] = click.cell = [Math.min(d.width - 1, Math.floor((click.x / report.shader.stage.width) * d.width)), Math.min(d.height - 1, Math.floor((click.y / report.shader.stage.height) * d.height))]
            const i = (cy * d.width + cx) * 4
            const phase = click.pressedAt === null ? 'before' : click.liftedAt === null ? 'hold' : 'after'
            click.samples.push({ at: at(), phase, rgba: [...d.data.slice(i, i + 4)] })
            if (phase === 'after' && ++afterClick >= 3 && report.shader.frost) ok('drawn')
          }
          return
        }
        report.shader.messages.push({ at: at(), msg: d })
        if (Array.isArray(d)) {
          report.shader.sizes.push(d); report.shader.size = d
          report.shader.sharpness = Math.round((d[0] / report.shader.stage.width) * 100) / 100
          const c = new OffscreenCanvas(Math.ceil(d[0]), Math.ceil(d[1])), cx = c.getContext('2d')
          cx.fillStyle = cs(img).backgroundColor; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(img, 0, 0, c.width, c.height)
          const picture = c.transferToImageBitmap()
          w.postMessage({ kind: 'underlay', picture, isMoving: false }, [picture])
        } else if (d === 'drawn') { drawn = true; canvas.style.opacity = '1'; if (sh.measure && !poll) measured(ok) }
        else if (STOPS.includes(d) || (d && typeof d === 'object')) { if (typeof d === 'string') stops.push(d); ok(typeof d === 'string' ? d : 'stopped') }
      })
      const off = canvas.transferControlToOffscreen(), b = img.getBoundingClientRect()
      report.shader.stage = { width: b.width, height: b.height, ratio: Math.min(devicePixelRatio, 2) }
      w.postMessage({ kind: 'start', canvas: off, shader: { ir: sh.ir, values: sh.values }, gpu: undefined, carried: undefined, isFrosted: true }, [off])
      w.postMessage({ kind: 'stage', stage: { ...report.shader.stage, isPictured: img.complete, composer: undefined, veils: [] } })
      w.postMessage({ kind: 'pause', isPaused: false })
      if (click) {
        if (click.x > b.width || click.y > b.height) { report.shader.messages.push({ at: at(), error: `--click ${click.x},${click.y} is outside the ${b.width}x${b.height} stage` }); ok('click outside the stage'); return }
        const point = (x, y, isPressed) => w.postMessage({ kind: 'point', id: 1, x, y, isPressed, isOverApp: false })
        setTimeout(() => {
          point(click.x, click.y, true); click.pressedAt = at()
          setTimeout(() => { point(click.upX, click.upY, true); point(click.upX, click.upY, false); w.postMessage({ kind: 'lift', id: 1 }); click.liftedAt = at() }, click.hold)
        }, Math.max(0, click.t - at()))
      }
    })
    clearInterval(poll)
    if (sh.measure) report.shader.runtime = runtime(samples, stops, sh, report.shader)
    report.steps.push('shader')
    if (report.shader.status !== 'drawn' && !(sh.measure && ['flash', 'slow', 'lost', 'unfit'].includes(report.shader.status))) throw new Error(`shader: ${report.shader.status}`)
  }

  if (frame.hasAttribute('data-engine-glass-unsuited')) {
    baseDiags.push({ code: 'GLASS_TINT_UNSUITED', severity: 'warn', message: `Desktop dropped glass.tint "${theme.backdrop?.glass?.tint}" in ${mode} mode because its luminance does not fit ${mode} (light needs >= 0.179, dark <= 0.179)` })
  }

  // ThemeStyle & message colors: validate with Desktop's own parser and apply variables to the transcript column.
  const msgInputs = colors?.inputs?.[mode] ?? {}
  const msgColors = Object.fromEntries(['bg-user-message', 'text-user-message', 'bg-assistant-message', 'text-assistant-message'].filter((k) => /^#[0-9a-f]{6}$/i.test(msgInputs[k] ?? '')).map((k) => [k, msgInputs[k]]))
  for (const [k, v] of Object.entries(msgColors)) column.style.setProperty(`--cds-${k}`, v)
  if ((theme.style || Object.keys(msgColors).length) && StyleMod) {
    const parsed = theme.style ? StyleMod.__parseStyle(theme.style) : {}
    if (typeof parsed === 'string') {
      report.themeStyle = { valid: false, error: parsed }
      baseDiags.push({ code: 'THEME_STYLE_INVALID', severity: 'error', message: `Desktop refused theme.style: ${parsed}` })
    } else {
      const probe = document.createElement('span'); probe.style.display = 'none'; root.appendChild(probe)
      const literalOf = (tokName) => { probe.style.color = `var(--cds-${tokName})`; return literalColor(cs(probe).color) }
      const isOverBackdrop = frame.hasAttribute('data-engine-backdrop-on')
      const build = (style, messageColors) => StyleMod.__buildStyle(style, {
        messageColors, literalOf, fontNames: new Map(), keepsOwnFont: false,
        isForOtherMode: Boolean(theme.overrideColorScheme && theme.overrideColorScheme !== mode),
        isOverBackdrop,
      })
      const built = build(parsed, msgColors)
      // Desktop's builder says only that some rule was refused. Building each rule alone names the ones refused on
      // their own; when none is, building without each rule names the ones a combination needs.
      // The message colors are tried alone first, and each rule alone without them, so neither is blamed for the other.
      const without = (k) => Object.fromEntries(Object.entries(parsed).filter(([j]) => j !== k))
      const alone = !built.hasRefusal ? [] : [
        ...(Object.keys(msgColors).length && build({}, msgColors).hasRefusal ? ['message colors'] : []),
        ...Object.keys(parsed).filter((k) => build({ [k]: parsed[k] }, {}).hasRefusal),
      ]
      const refused = !built.hasRefusal ? [] : alone.length ? alone : [
        ...Object.keys(parsed).filter((k) => !build(without(k), msgColors).hasRefusal),
        ...(Object.keys(msgColors).length && !build(parsed, {}).hasRefusal ? ['message colors'] : []),
      ]
      probe.remove()
      built.variables.forEach((val, key) => column.style.setProperty(key, val))
      column.setAttribute('data-engine-style', built.marks)
      report.steps.push('style')
      report.themeStyle = { valid: true, marks: built.marks, isTilted: built.isTilted, contrastRefusal: built.hasRefusal, ...(built.hasRefusal && { refused }) }
      if (built.hasRefusal) baseDiags.push({ code: 'THEME_STYLE_CONTRAST_REFUSAL', severity: 'warn', message: `Desktop falls back to its own text color for ${refused.length ? refused.join(', ') : 'a theme.style rule (only a combination of rules trips it)'}: the color stays under 3:1 contrast against what lies behind it in ${mode} mode${isOverBackdrop ? ', and over a backdrop Desktop judges it against its frosted-glass grounds, not the app surfaces' : ''}` })
    }
  }

  // Site mounting: theme specimen when --site theme has no mod tree; otherwise Pane, rail, band, footer or transcript row.
  const wireMissing = WireMod?.__parseRender ? null : (info.wireMissing ?? 'the wire copy exports no __parseRender')
  if (input.site === 'theme' && !input.tree) {
    if (wireMissing) report.wire = { unavailable: wireMissing }
    const specimen = buildThemeSpecimen(column)
    regionRef = specimen
  } else if (input.site === 'transcript') {
    // Each row in order: a drawn row in Desktop's frame and the engine's own builder, the others as plain stand-ins in
    // Desktop's display-contents wrappers. The page grows with the rows, so a whole-document shot holds every one.
    // The panel's surface reaches the window's bottom as the frame's does, so no page ground shows below the last row.
    const panel = document.getElementById('panel')
    for (const el of [frame, ground, panel, column]) { el.style.height = 'auto'; el.style.overflow = 'visible' }
    for (const el of [frame, ground, panel]) el.style.minHeight = '100vh'
    panel.style.position = 'relative'
    const list = document.createElement('div')
    list.className = 'preview-transcript'
    column.appendChild(list)
    report.tree = 'transcript rows'
    report.rows = []
    if (wireMissing) report.wire = { unavailable: wireMissing }
    // Desktop's store takes a tree its wire validator refuses as no answer (CODE 18.19841, chunk c5539b346), so each
    // answered tree, a native one included, is checked first and the rows are settled with those answers gone.
    const rows = settleRows((input.rows ?? []).map((row) => {
      if (row.answered !== true || row.tree === undefined) return row
      const checked = checkWireTree(row.tree, WireMod?.__parseRender, true, row.props)
      return treeToDraw(row.tree, checked) === null ? { ...unanswered(row, 'wire refused'), checked } : { ...row, checked }
    }))
    for (const row of rows) {
      const kind = row.component ?? row.native
      const entry = { n: row.n, ...(row.component ? { component: row.component } : { native: row.native }), requestId: row.requestId, state: row.state, ...(row.unanswered && { unanswered: row.unanswered }) }
      let shown = null
      if (row.checked) {
        const { parsedTree, ...wireInfo } = row.checked
        const verdict = wireVerdict(wireInfo, wireMissing, `Desktop gets no answer for the row, which shows ${row.state}`)
        entry.wire = verdict.wire
        baseDiags.push(...verdict.diags.map((d) => ({ ...d, message: `row ${row.n}: ${d.message}` })))
      }
      if (row.state === 'drawn') {
        if (kind === 'ToolGroup') list.appendChild(rowWrapper('data-engine-native', kind, standIn(kind, row.props)))
        const tree = treeToDraw(row.tree, row.checked)
        const ref = engineRef(tree), ink = hasInk(tree)
        const hidden = kind === 'ToolGroup' ? !ink : FRAME_INK_ONLY.has(kind) && ref !== null && !ink
        const frameEl = document.createElement('div')
        for (const [k, v] of Object.entries(FRAME_70VH.has(kind) ? CODE_TAB_FRAME : ROW_FRAME)) frameEl.style.setProperty(k, v)
        if (hidden) frameEl.style.display = 'none'
        frameEl.setAttribute('data-engine-row-instance', row.requestId)
        const host = document.createElement('div')
        host.setAttribute('data-plugin-drawn', kind)
        frameEl.appendChild(host)
        list.appendChild(frameEl)
        attach(host, '')
        clients.push(...clientsIn(tree))
        const drawn = E('defaultShaper')(tree)
        leavesRef.push(...E('build')(host, drawn, { handlers, clients: null, liftsHoverCards: false }))
        // The native row goes where the tree's engine node sits; with the frame hidden, it stays a native row.
        if (ref !== null && kind !== 'ToolGroup') {
          if (hidden) list.appendChild(rowWrapper('data-engine-native', kind, shown = standIn(kind, row.props)))
          else { const slot = document.createElement('div'); slot.setAttribute('data-engine-slot', ''); slot.setAttribute('slot', `engine-${ref}`); slot.appendChild(standIn(kind, row.props)); host.appendChild(slot) }
        }
        entry.frame = hidden ? 'hidden' : 'shown'
        entry.engineSlot = ref !== null
        rowHosts.push({ n: row.n, host, tree: drawn, frameEl: hidden ? null : frameEl })
        if (!hidden) shown = frameEl
      } else if (row.state === 'withheld') {
        list.appendChild(rowWrapper('data-engine-withheld', '', shown = standIn(kind, row.props, row.text, true)))
      } else {
        list.appendChild(rowWrapper('data-engine-native', kind, shown = standIn(kind, row.props, row.text)))
      }
      rowBoxes.push([entry, shown])
      report.rows.push(entry)
    }
    regionRef = list
  } else {
    // The sample stands in only when nothing was named: a mod, or a frame, that draws nothing must not get a picture of
    // something else.
    const rawTree = input.tree ?? (input.live || input.blank ? { type: 'Box', props: {}, children: [] } : sample)
    const checked = checkWireTree(rawTree, WireMod?.__parseRender, input.wireSource === 'cli')
    const { parsedTree, ...wireInfo } = checked
    const verdict = wireVerdict(wireInfo, wireMissing)
    report.wire = verdict.wire
    baseDiags.push(...verdict.diags)
    const tree = treeToDraw(rawTree, checked)

    const site = input.site
    const isBand = site === 'band', isRail = site === 'rail', isFooter = site === 'footer', isRow = site === 'message' || site === 'tool'
    liftsRef = isBand || isRail
    const compName = isBand ? 'AbovePrompt' : isFooter ? 'SessionMode' : site === 'message' ? 'AssistantMessage' : site === 'tool' ? 'ToolUse' : 'Pane'
    const regionCls = isBand ? E('bandClass') : isRail ? 'w-full px-sm py-1' : isFooter ? 'inline-flex items-center text-body text-secondary' : isRow ? 'w-full' : N.paneClass
    const region = document.createElement('div'); region.className = `min-h-0 min-w-0 text-body text-primary ${regionCls}`
    if (isRail) region.style.maxHeight = 'calc(var(--engine-rail-rows, 12) * 1lh + var(--spacing, 4px) * 2)'
    if (isRow) for (const [k, v] of Object.entries({ flex: 'none', ...(FRAME_70VH.has(compName) ? CODE_TAB_FRAME : ROW_FRAME) })) region.style.setProperty(k, v)
    const scroll = document.createElement('div'); scroll.setAttribute('data-engine-site', compName); scroll.setAttribute('data-engine-site-drawn', 'true'); scroll.className = N.siteClass
    const mid = document.createElement('div'); Object.assign(mid.style, E('holderStyle'))
    const host = document.createElement('div'); host.setAttribute('data-plugin-drawn', compName); host.className = N.hostClass
    mid.appendChild(host); scroll.appendChild(mid); region.appendChild(scroll)

    if (isBand) {
      const holderB = document.createElement('div'); holderB.style.cssText = 'position:absolute;left:50%;bottom:96px;width:768px;max-width:calc(100% - 48px);transform:translateX(-50%)'
      holderB.appendChild(region); document.getElementById('panel').appendChild(holderB)
    } else if (isRail) {
      const rail = document.getElementById('rail'); rail.style.display = 'block'; rail.style.setProperty('--engine-rail-rows', '12')
      rail.setAttribute('data-engine-rail-pane', 'preview-rail'); rail.appendChild(region)
    } else if (isFooter) {
      const bar = document.getElementById('footer-bar'); bar.style.display = 'flex'
      const label = document.createElement('span'); label.style.cssText = 'color:var(--cds-text-muted);font-size:13px'; label.textContent = 'Claude Sonnet'
      const strip = document.createElement('span'); strip.setAttribute('data-engine-footer-strip', ''); strip.className = 'flex min-w-0 items-center gap-sm'
      strip.appendChild(region); bar.append(strip, label)
    } else {
      // The host's head over a dock pane, as a plain stand-in from measured screens (OBS 5.11492, light and
      // dark, native-screens.md): 44 px to a hairline, the pane's title in primary ink at 14 px, 20 px in, and a close
      // X at the right. Drawn only when the live session names the shown pane's title.
      const title = site === 'pane' && input.live?.panes?.find((p) => p.id === input.live.shownPaneId)?.title
      if (title) {
        const head = document.createElement('div')
        head.setAttribute('data-preview-pane-head', '')
        head.style.cssText = `display:flex;align-items:center;justify-content:space-between;box-sizing:border-box;height:44px;padding:0 13px 0 20px;border-bottom:1px solid ${mode === 'dark' ? '#353535' : '#e0e0e0'};font-size:14px;line-height:20px;color:var(--cds-text-primary)`
        const name = document.createElement('span'); name.textContent = title
        const close = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        close.setAttribute('viewBox', '0 0 16 16'); close.setAttribute('width', '16'); close.setAttribute('height', '16')
        close.innerHTML = '<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/>'
        close.style.color = 'var(--cds-text-secondary)'
        head.append(name, close)
        column.appendChild(head)
        paneHeadRef = head
      }
      column.appendChild(region)
    }
    const surfaceCss = isBand ? E('bandCss') : isFooter ? (E('footerCss') ?? '') : ''
    const shaper = isBand ? E('bandShaper') : isFooter ? (E('footerShaper') ?? E('defaultShaper')) : E('defaultShaper')
    attach(host, surfaceCss)
    treeRef = tree ? shaper(tree) : null
    clients.push(...clientsIn(treeRef))
    leavesRef = treeRef ? E('build')(host, treeRef, { handlers, clients: null, liftsHoverCards: liftsRef }) : []
    if (!tree) report.drawn = 'nothing: Desktop\'s wire validator refused the tree, so the site is empty'
    if (!isRow && !isFooter) capRows(region, scroll)
    hostRef = host; regionRef = region
  }

  const tok = (n) => cs(root).getPropertyValue(n).trim()
  report.tokens = Object.fromEntries(['--cds-surface-0', '--cds-surface-1', '--cds-surface-2', '--cds-text-primary', '--cds-text-secondary', '--cds-page-bg'].map((n) => [n, tok(n)]))
  report.frame = { glass: frame.hasAttribute('data-engine-glass'), glassUnsuited: frame.hasAttribute('data-engine-glass-unsuited'), backdropOn: frame.hasAttribute('data-engine-backdrop-on') }
  const panel = document.getElementById('panel'), veil = getComputedStyle(panel, '::before'), frost = getComputedStyle(panel, '::after')
  report.veil = { tint: veil.backgroundColor, fade: veil.maskImage === 'none' ? 'none' : 'gradient', blur: frost.backdropFilter, blurBand: frost.maskImage === 'none' ? 'none' : 'gradient' }

  // Desktop loads an interactive Svg's iframe lazily, and one far below the window never: each is asked for now and
  // awaited, or the picture would hold an empty place where the app shows a drawing.
  const frames = drawings.flatMap((h) => [...h.shadowRoot.querySelectorAll('iframe')])
  const loaded = await Promise.all(frames.map((f) => new Promise((ok) => {
    if (loadedFrames.has(f)) return ok(true)
    f.addEventListener('load', () => ok(true), { once: true })
    setTimeout(ok, 10000, false)
    f.loading = 'eager'
  })))
  report.iframes = frames.length
  if (loaded.includes(false)) baseDiags.push({ code: 'SVG_NOT_LOADED', severity: 'error', message: `${loaded.filter((x) => !x).length} interactive Svg did not load within 10 s, so its place in the PNG is empty` })

  // Event-driven layout settle: trigger font fetches by forcing layout, await fonts + shadow images, then two paint frames.
  regionRef?.getBoundingClientRect()
  await document.fonts.ready
  await Promise.all([...document.fonts].filter((f) => f.status === 'loading').map((f) => f.loaded.catch(() => {})))
  // Desktop loads a PNG far below the window only when a person scrolls near it: each picture is asked for now, and awaited.
  await Promise.all([...drawings.flatMap((h) => [...h.shadowRoot.querySelectorAll('img')]), ...ground.querySelectorAll('img')].map((i) => {
    i.loading = 'eager'
    return i.decode().catch(() => broken.add(i))
  }))
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
  for (const [entry, el] of rowBoxes) entry.box = el ? box(el) : null
  for (const { n, host, tree, frameEl } of [...rowHosts, { host: hostRef, tree: treeRef, frameEl: hostRef }]) if (frameEl) {
    baseDiags.push(...undrawnPictures(refusedPictures(tree, host.shadowRoot)).map((d) => (n === undefined ? d : { ...d, message: `row ${n}: ${d.message}` })))
  }
  for (const { n, host, frameEl } of rowHosts) if (frameEl) baseDiags.push(...diagnose(host.shadowRoot, frameEl, false, moreBelow(host.shadowRoot, frameEl, 'tool', Infinity)).map((d) => ({ ...d, message: `row ${n}: ${d.message}` })))

  if (regionRef && !hostRef) {
    // Specimen contrast & link-under-glass check for --site theme.
    const link = regionRef.querySelector('a'), prose = regionRef.querySelector('[data-cds="Prose"]'), bubble = regionRef.querySelector('.preview-user-bubble')
    if (prose && link && bubble) {
      const proseBg = effectiveBgOf(prose), proseFg = blendOver(rgbaOf(cs(prose).color), proseBg)
      const bubbleBg = effectiveBgOf(bubble), bubbleFg = blendOver(rgbaOf(cs(bubble).color), bubbleBg)
      report.specimen = {
        proseColor: cs(prose).color, linkColor: cs(link).color, linkMatchesProse: cs(link).color === cs(prose).color,
        proseContrast: contrastRatio(proseFg, proseBg), userBubbleBg: cs(bubble).backgroundColor, userContrast: contrastRatio(bubbleFg, bubbleBg),
      }
      if (report.specimen.proseContrast < 3) baseDiags.push({ code: 'LOW_CONTRAST_TEXT', severity: 'warn', message: `Assistant prose contrast is ${report.specimen.proseContrast}:1 over the theme surface/glass` })
      if (report.specimen.userContrast < 3) baseDiags.push({ code: 'LOW_CONTRAST_TEXT', severity: 'warn', message: `User message contrast is ${report.specimen.userContrast}:1` })
    }
  }

  Object.assign(report, measure(hostRef?.shadowRoot))
  report.region = regionRef ? { ...box(regionRef), bg: cs(regionRef).backgroundColor, radius: cs(regionRef).borderRadius } : null
  baseDiags.push(...[undrawnLeaves(leavesRef), undrawnClients(clients)].filter(Boolean))
  if (hostRef?.shadowRoot) baseDiags.push(...moreBelow(hostRef.shadowRoot, regionRef, input.site))
  report.diagnostics = diagnose(hostRef?.shadowRoot, regionRef, liftsRef, baseDiags)

  if (frameNo !== null) {
    // An Svg without isInteractive is an <img>, whose clock no script can pause. For a frame, each one is redrawn as a
    // sandboxed frame of the same box, size and color scheme that holds the image's own document, which the capture can
    // pause. Not the app's own path, so its policy keeps it to what an <img> shows: what the source itself holds, and
    // nothing it names outside.
    report.t = input.t; report.svgTime = input.svgTime
    const roots = [document]
    for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot)
    const loads = []
    report.redrawnImages = 0
    for (const rootEl of roots) for (const img of rootEl.querySelectorAll('img[src^="data:image/svg+xml"]')) {
      if (broken.has(img)) continue // it has no clock, and shows the alt text here too
      const b = img.getBoundingClientRect(), st = cs(img)
      const frameEl = document.createElement('iframe')
      frameEl.setAttribute('sandbox', '')
      frameEl.style.cssText = img.style.cssText
      Object.assign(frameEl.style, { display: st.display === 'inline' ? 'inline-block' : st.display, width: `${b.width}px`, height: `${b.height}px`, border: '0', margin: st.margin, flex: st.flex, alignSelf: st.alignSelf, verticalAlign: st.verticalAlign, colorScheme: st.colorScheme })
      frameEl.setAttribute('csp', "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline' data:")
      frameEl.src = documentOf(img, b, st.colorScheme)
      loads.push(new Promise((ok) => { frameEl.onload = ok })) // no limit of its own: an empty frame is no picture
      img.replaceWith(frameEl)
      report.redrawnImages++
    }
    await Promise.all(loads)
    report.iframes = roots.reduce((n, r) => n + r.querySelectorAll('iframe').length, 0)
  }
  report.page = { dpr: devicePixelRatio, userAgent: navigator.userAgent, fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`) }
} catch (e) {
  if (baseDiags.length && !report.diagnostics.length) report.diagnostics = [...baseDiags]
  report.failed = String(e?.stack ?? e).slice(0, 800)
}

/**
 * The document that an Svg's <img> holds, as the address of a frame that shows it as the image does. An image gives the
 * drawing its whole box, whatever size the source names, and without a viewBox scales it from that size, where a
 * percentage or no size means the box. It starts in black and in the light scheme, and has no place for a page inside it.
 */
function documentOf(img, box, scheme) {
  const doc = new DOMParser().parseFromString(decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1)), 'image/svg+xml'), svg = doc.documentElement
  if (svg.viewBox.baseVal.width === 0) {
    const size = ({ baseVal: length }, whole, natural) => length.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE ? whole * length.valueInSpecifiedUnits / 100 : length.value || natural || whole
    svg.setAttribute('viewBox', `0 0 ${size(svg.width, box.width, img.naturalWidth)} ${size(svg.height, box.height, img.naturalHeight)}`)
    svg.setAttribute('preserveAspectRatio', 'none')
  }
  if (!svg.hasAttribute('color')) svg.setAttribute('color', '#000')
  for (const page of doc.querySelectorAll('iframe')) page.replaceWith(doc.createElementNS('http://www.w3.org/2000/svg', 'metadata'))
  // A root with another color scheme than its frame gets an opaque ground, so it takes the frame's, and what is in it keeps
  // the source's own.
  const rules = new CSSStyleSheet()
  rules.replaceSync([...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n'))
  const own = svg.style.colorScheme || [...rules.cssRules].findLast((r) => r.style?.colorScheme && svg.matches(r.selectorText))?.style.colorScheme || 'normal'
  const css = `:root{width:${box.width}px!important;height:${box.height}px!important;box-sizing:content-box!important;color-scheme:${scheme}!important}:where(:root)>*{color-scheme:${own}}`
  doc.insertBefore(doc.createProcessingInstruction('xml-stylesheet', `href="data:text/css,${encodeURIComponent(css)}"`), doc.firstChild)
  return `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(doc))}`
}

/** The keys of a drawing's keyed Boxes, in the order the engine builds and numbers them: each parent before its children. */
function hoverBoxKeys(node, out = []) {
  if (node?.type === 'Box' && typeof node.props?.key === 'string' && node.props.key !== '') out.push(node.props.key)
  for (const c of Array.isArray(node?.children) ? node.children : []) hoverBoxKeys(c, out)
  return out
}

// Hooks for capture.mjs: locate a hover target, re-measure after pointer hover, and compute a tight site crop clip.
window.__hoverTarget = (query) => {
  const sr = hostRef?.shadowRoot
  if (!sr) return { found: false, has: [] }
  // The engine marks a keyed Box by its place in the drawing (b0, b1, ...), so a Box's own key is looked up there.
  const boxes = hoverBoxKeys(treeRef)
  const candidates = [
    sr.querySelector(`[data-press-key=${CSS.escape(query)}]`),
    boxes.includes(query) ? sr.querySelector(`[data-hover-box="b${boxes.indexOf(query)}"]`) : null,
    ...[...sr.querySelectorAll('[data-hover-anchor], [data-hover-box], button, [data-engine-select], a')].filter((el) => el.textContent.trim() === query || el.textContent.trim().includes(query)),
  ].filter(Boolean)
  let el = candidates[0] ?? null
  if (!el) { try { el = sr.querySelector(query) } catch {} }
  if (!el) {
    const cards = boxes.filter((_, i) => sr.querySelector(`[data-hover-box="b${i}"] > [data-hover-card-box], [data-hover-card="b${i}"]`))
    const buttons = [...sr.querySelectorAll('button')].map((b) => b.getAttribute('data-press-key') ?? b.textContent.trim())
    return { found: false, has: [...new Set([...cards, ...buttons])].slice(0, 12) }
  }
  const b = el.getBoundingClientRect()
  if (el.focus) el.focus({ preventScroll: true })
  return { found: true, x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), tag: el.tagName.toLowerCase(), text: el.textContent.trim().slice(0, 40) }
}

window.__remeasure = async () => {
  if (!hostRef?.shadowRoot) return null
  Object.assign(report, measure(hostRef.shadowRoot))
  report.diagnostics = diagnose(hostRef.shadowRoot, regionRef, liftsRef, baseDiags)
  document.getElementById('out').textContent = JSON.stringify(report, null, 1)
  await fetch(`/__save?name=${saveName()}`, { method: 'POST', body: JSON.stringify(report, null, 1) })
  return { hoverCards: report.hoverCards, buttons: report.buttons }
}

// Whether an element leaves ink of its own: its text, a picture or a control, or a painted box.
const paints = (el) => {
  if (el.matches('svg, img, canvas, iframe, input, textarea, select, button, hr') || [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return true
  const s = cs(el)
  return rgbaOf(s.backgroundColor)[3] > 0 || ['Top', 'Right', 'Bottom', 'Left'].some((k) => parseFloat(s[`border${k}Width`]) > 0 && rgbaOf(s[`border${k}Color`])[3] > 0)
}

/** How many iframes of the drawings are in sight now: the browser paints no other. */
window.__framesInSight = () => new Promise((ok) => {
  const frames = drawings.flatMap((h) => [...h.shadowRoot.querySelectorAll('iframe')])
  if (!frames.length) return ok(0)
  const seen = new IntersectionObserver((all) => { seen.disconnect(); ok(all.filter((x) => x.isIntersecting && x.intersectionRatio > 0).length) })
  for (const f of frames) seen.observe(f)
})

window.__cropClip = (pad = 24) => {
  const base = (input.site === 'footer' ? document.getElementById('footer-bar') : input.site === 'rail' ? document.getElementById('rail') : regionRef)
  if (!base) return null
  const whole = base.getBoundingClientRect()
  // A pane is as tall as the window: its picture ends at the last thing drawn in it, not at the empty rest.
  const inked = input.site === 'pane' && hostRef?.shadowRoot ? [...hostRef.shadowRoot.querySelectorAll('*')].filter((el) => paints(el)).map((el) => el.getBoundingClientRect().bottom) : []
  const end = inked.length ? Math.min(whole.bottom, Math.max(...inked)) : whole.bottom
  const boxes = [{ left: whole.left, top: whole.top, right: whole.right, bottom: end }, ...(paneHeadRef ? [paneHeadRef.getBoundingClientRect()] : [])]
  for (const p of document.querySelectorAll('[popover]')) if (p.matches(':popover-open')) boxes.push(p.getBoundingClientRect())
  if (hostRef?.shadowRoot) for (const c of hostRef.shadowRoot.querySelectorAll('[data-hover-box] > [data-hover-card-box]')) if (cs(c).display !== 'none') boxes.push(c.getBoundingClientRect())
  const left = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.left)) - pad))
  const top = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.top)) - pad))
  const right = Math.min(innerWidth, Math.ceil(Math.max(...boxes.map((b) => b.right)) + pad))
  const bottom = Math.min(innerHeight, Math.ceil(Math.max(...boxes.map((b) => b.bottom)) + pad))
  return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) }
}

document.getElementById('out').textContent = JSON.stringify(report, null, 1)
window.__report = report
await fetch(`/__save?name=${saveName()}`, { method: 'POST', body: JSON.stringify(report, null, 1) }).catch((e) => { report.failed ??= `the report was not saved: ${e}` })
window.__done = true
resolveDone(report.failed ?? 'ok')
}

export { withWireHandles, collectDegraded, checkWireTree, wireVerdict, treeToDraw, heldStill, literalColor, linkInk, styleInk, hasInk, engineRef, loadStylesheets }
