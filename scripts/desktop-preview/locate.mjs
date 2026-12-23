// Finds, by stable strings, the pieces of the installed Desktop renderer that the preview calls, and writes copies of
// the two chunks that hold them with one export line appended. Every name is read from the user's own bundle at run
// time, so a new build with new minified names still works while the strings hold.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeWhole } from './asar.mjs'

const ID = '[\\w$]+'
const read = (f) => fs.readFileSync(f, 'utf8')
export const LOCATOR_HASH = createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex').slice(0, 16)

const missing = (key, file) => new Error(`anchor "${key}" not found in ${file}; this Desktop build changed the code the preview reads`)

/** One anchor: a regex whose groups are the wanted names, and where it matched (chunk and offset, for a CODE label). */
function find(file, src, key, re, groups) {
  const m = new RegExp(re, 's').exec(src)
  if (!m) throw missing(key, file)
  return Object.fromEntries(groups.map((g, i) => [g, { value: m[i + 1], file, offset: m.index }]))
}

/** Pane className: a plain string through 18.19841, or a template literal branching on full placement in 18.35363+. */
function findPaneClass(file, src) {
  const plain = new RegExp(`component:"Pane",instanceId:[^}]*?className:"([^"]+)"\\}`, 's').exec(src)
  if (plain) return { paneClass: { value: plain[1], file, offset: plain.index } }
  const tpl = new RegExp(`(${ID})=\\\`([^\\\`$]*)\\$\\{([^?]+)\\?"([^"]*)":"([^"]*)"\\}([^\\\`$]*)\\\`[^;]{0,240}?component:"Pane",instanceId:[^}]*?className:\\1\\}`, 's').exec(src)
  if (tpl) {
    const side = /!==\s*["']full["']/.test(tpl[3]) ? tpl[4] : tpl[5]
    return { paneClass: { value: `${tpl[2]}${side}${tpl[6]}`.replace(/\s+/g, ' ').trim(), file, offset: tpl.index } }
  }
  throw missing('paneClass', file)
}

/**
 * The class of the element that holds a mod's drawing: one string in the element from 19.56994, and through 19.39161 the
 * name of a list of pieces. Any other form is refused, as part of a class would draw a mod wrong without a word.
 */
function findSiteClass(file, src) {
  const at = new RegExp(`"data-engine-site-drawn":${ID},className:(?:("[^"]+")|(${ID}))(?=[,}])`).exec(src)
  const lists = at?.[2] ? [...src.matchAll(new RegExp(`(?<![\\w$.])${at[2].replaceAll('$', '\\$')}=\\[("[^"]*"(?:,"[^"]*")*)\\](?:\\.join\\(" "\\))?(?=[,;}])`, 'g'))] : []
  const pieces = at?.[1] ?? (lists.length === 1 ? lists[0][1] : null)
  if (!pieces) throw missing('siteClass', file)
  return { siteClass: { value: JSON.parse(`[${pieces}]`).join(' '), file, offset: at.index } }
}

/** Optional anchor: present on verified Desktop builds, omitted on minimal synthetic test bundles. */
function opt(file, src, re, groups) {
  const m = new RegExp(re, 's').exec(src)
  return m ? Object.fromEntries(groups.map((g, i) => [g, { value: m[i + 1], file, offset: m.index }])) : {}
}

/**
 * --measure: a copy of the worker, beside it, with one listener appended. In the worker's own module scope it reads the
 * player the worker holds and answers preview-metrics with that player's fields. The worker ignores a kind it does not
 * know. The player's name is read where the worker creates it; a build without that anchor gives metrics: null.
 */
function playerCopy(bundle, worker) {
  const src = read(path.join(bundle, worker))
  const m = new RegExp(`(${ID})===null&&\\(\\1=new ${ID}\\(${ID}\\.canvas,`).exec(src)
  if (!m) return { metrics: null, metricsMissing: `anchor "shader-player" not found in ${worker}` }
  const p = m[1], file = worker.replace(/shader-worker-[\w-]+\.js$/, '__preview-shader-worker.js')
  const pick = ['frame', 'time', 'gpuMs', 'quality', 'calm', 'held', 'slowMs', 'late', 'stopped'].map((k) => `${k}:${p}.${k}`).join(',')
  writeWhole(path.join(bundle, file), `${src}\nself.addEventListener("message",e=>{e.data?.kind==="preview-metrics"&&self.postMessage({preview:"metrics",player:${p}?{${pick},timer:!!${p}.timer}:null})});\n`)
  return { metrics: file, player: p }
}

/** Optional ThemeStyle chunk: its validator and contrast/variable builder, so theme previews check 3:1 rules too. */
function styleCopy(v1, firstJs) {
  const styleFile = firstJs('ThemeStyle', 'style may hold at most')
  if (!styleFile) return null
  const src = read(path.join(v1, styleFile))
  const found = {
    ...opt(styleFile, src, `function (${ID})\\(e\\)\\{try\\{if\\(!${ID}\\(e\\)\\)throw new ${ID}\\(\`style may hold at most`, ['parseStyle']),
    ...opt(styleFile, src, `function (${ID})\\(e,t\\)\\{let n=new Map,r=\\[\\],i=\\(e,t\\)=>\\{for\\(let\\[r,i\\]of Object\\.entries\\(t\\)\\)i!==void 0&&n\\.set\\(\`--engine-`, ['buildStyle']),
  }
  if (!found.parseStyle || !found.buildStyle) return null
  writeWhole(path.join(v1, '__preview-theme-style.js'), `${src}\nexport{${found.parseStyle.value} as __parseStyle,${found.buildStyle.value} as __buildStyle};\n`)
  return { styleFile, patched: '/assets/v1/__preview-theme-style.js', parseStyle: found.parseStyle.value, buildStyle: found.buildStyle.value }
}

/**
 * Optional wire-tree validator chunk: Desktop's exact ui_render schema, bounds check and per-node degradation.
 * Its parseRender({tree, props, rewritten, hooked}) returns the parsed render or null. Older builds test the tree
 * inline; 18.19841 binds it to a local first, then runs the schema's safeParse; 18.57950 adds a second parameter,
 * `(e,t=!1)`, and sets a flag from it before the safeParse (it lets an Input be secret; every Desktop caller passes
 * false or nothing, as the preview does). `wireMissing` says why it is absent.
 */
function wireCopy(v1, firstJs) {
  const wireFile = firstJs('pressableLinks', 'client_modules', '262144')
  if (!wireFile) return { wire: null, wireMissing: 'no chunk holds "pressableLinks", "client_modules" and "262144"' }
  const src = read(path.join(v1, wireFile))
  const tree = 'typeof e=="object"&&e&&"tree"in e\\?e\\.tree:void 0'
  const found = opt(wireFile, src, `function (${ID})\\(e(?:,${ID}=!1)?\\)\\{(?:if\\(!${ID}\\(${tree}\\)\\)return null|let ${ID}=${tree};if\\([^;]*\\)return null;(?:${ID}\\.${ID}=${ID};)?let ${ID}=${ID}\\.safeParse\\(e\\))`, ['parseRender'])
  if (!found.parseRender) return { wire: null, wireMissing: `anchor "parseRender" not found in ${wireFile}` }
  writeWhole(path.join(v1, '__preview-wire.js'), `${src}\nexport{${found.parseRender.value} as __parseRender};\n`)
  return { wire: { wireFile, patched: '/assets/v1/__preview-wire.js', parseRender: found.parseRender.value }, wireMissing: null }
}

/** The ThemeGround parser. 19.9903 declares its fields with `var`, not `let`. */
const GROUND = `function (${ID})\\(e\\)\\{if\\(!${ID}\\(e\\)\\|\\|${ID}\\(e\\.scene\\)\\|\\|${ID}\\(e\\.glass\\)\\)return null;(?:let|var)\\{color:`

/**
 * Optional ground chunk: through 18.57950 the ThemeGround parser sits in the sites chunk; 19.9903 left it in the chunk
 * that held ENGINE_MOUNTS. Then that chunk gets its own copy with the parser exported.
 */
function groundCopy(v1, jsFiles, readJs) {
  for (const f of jsFiles) {
    const src = readJs(f)
    if (!src.includes('(e.glass))return null;')) continue
    const m = new RegExp(GROUND, 's').exec(src)
    if (!m) continue
    writeWhole(path.join(v1, '__preview-ground.js'), `${src}\nexport{${m[1]} as __stillGround};\n`)
    return { groundFile: f, patched: '/assets/v1/__preview-ground.js', stillGround: m[1] }
  }
  return null
}

export function locate(bundle) {
  const v1 = path.join(bundle, 'assets', 'v1')
  const entries = fs.readdirSync(v1)
  const jsFiles = entries.filter((f) => f.endsWith('.js') && !f.startsWith('__preview'))
  const jsCache = new Map()
  const readJs = (f) => { if (!jsCache.has(f)) jsCache.set(f, read(path.join(v1, f))); return jsCache.get(f) }
  const firstJs = (...needles) => jsFiles.find((f) => { const s = readJs(f); return needles.every((n) => s.includes(n)) })
  const engineFile = firstJs('data-engine-row', 'liftsHoverCards', 'surfaceCss')
  // The chunk with the glass and backdrop sites. Through 18.57950 it also held ENGINE_MOUNTS; 19.9903 moved that out.
  const sitesFile = firstJs('data-engine-backdrop-unseen', 'data-engine-glass')
  // Older builds throw "applyTheme needs a document" without a target; 18.19841 defaults the target to the document.
  const themeFile = firstJs('applyTheme needs a document') ?? firstJs('applyTheme: target has to be an element')
  if (!engineFile || !sitesFile || !themeFile) throw new Error(`chunks not found: engine ${engineFile}, sites ${sitesFile}, theme ${themeFile}`)
  const E = readJs(engineFile), S = readJs(sitesFile), T = readJs(themeFile)
  const n = {
    ...find(engineFile, E, 'attach', `(${ID})\\(e\\.host,e\\.surfaceCss\\)`, ['attach']),
    ...find(engineFile, E, 'build', `(${ID})\\(e\\.host,${ID},\\{handlers:`, ['build']),
    ...findSiteClass(engineFile, E),
    ...find(engineFile, E, 'holderStyle', `(${ID})=\\{display:"block",minWidth:0\\}`, ['holderStyle']),
    ...find(engineFile, E, 'hostClass', `"data-plugin-drawn":${ID},\\.\\.\\.${ID},className:"([^"]+)"`, ['hostClass']),
    ...find(engineFile, E, 'defaultShaper', `shapeTree:(${ID}),[^}]*\\}=e,${ID}=\\1===void 0\\?(${ID}):\\1`, ['_p', 'defaultShaper']),
    ...find(engineFile, E, 'band', `e\\.shapeTree\\?\\?(${ID});return.{0,300}?component:"AbovePrompt".{0,200}?className:(${ID}),surfaceCss:(${ID})`, ['bandShaper', 'bandClass', 'bandCss']),
    ...findPaneClass(engineFile, E),
    ...find(sitesFile, S, 'glass', `function (${ID})\\(e,t,n\\)\\{let r=${ID}\\(e,"data-engine-glass"\\)`, ['glass']),
    ...find(sitesFile, S, 'backdropSite', `,(${ID})=\\{surfaceCss:${ID},shapeTree:${ID}\\(${ID}\\)\\}(?:,${ID}=\\{type:"Box",children:\\[\\]\\})?;function ${ID}\\(e\\)\\{return\\{matchMedia`, ['backdropSite']),
    ...find(sitesFile, S, 'backdropLayer', `function (${ID})\\(e\\)\\{let t=e\\.createElement\\("div"\\);return t\\.setAttribute\\("aria-hidden","true"\\),t\\.setAttribute\\("inert",""\\)`, ['backdropLayer']),
    ...find(sitesFile, S, 'backdropMark', `function (${ID})\\(e,t\\)\\{e\\.toggleAttribute\\("data-engine-backdrop-unseen"`, ['backdropMark']),
    ...find(sitesFile, S, 'backdropOn', `function (${ID})\\(e\\)\\{let t=${ID}\\(e,"data-engine-backdrop-on"\\)`, ['backdropOn']),
    ...find(themeFile, T, 'applyTheme', `function (${ID})\\(${ID},${ID}=\\{\\}\\)\\{(?:if\\(${ID}\\.target===void 0&&typeof document>"u"\\)|(?:${ID}\\.target;)?let ${ID}=${ID}\\.target\\?\\?document\\.documentElement;if\\(typeof ${ID}\\?\\.getRootNode!="function"\\))`, ['applyThemeLocal']),
  }
  delete n._p
  const local = n.applyThemeLocal.value.replace(/\$/g, '\\$')
  // `export{ie as Qe}`, or from 18.57950 the bare local name, `export{ie,rP}`.
  const alias = new RegExp(`export\\{(?:[^}]*,)?${local}(?: as (${ID}))?(?=[,}])`).exec(T)
  if (!alias) throw missing('applyTheme export', themeFile)
  n.applyTheme = { value: alias[1] ?? n.applyThemeLocal.value, file: themeFile, offset: alias.index }
  const extraE = {
    ...opt(engineFile, E, `,\\s*(${ID})=\\{surfaceCss:(${ID}),shapeTree:(${ID})\\};function ${ID}\\([^)]*\\)\\{(?:let|var) [^;]*scrollWidth>[^;]*clientWidth.{0,300}?component:"SessionMode"`, ['footerSite', 'footerCss', 'footerShaper']),
  }
  const bdEsc = n.backdropSite.value.replace(/\$/g, '\\$')
  const extraS = {
    ...opt(sitesFile, S, `var (${ID})=\\{surfaceCss:${ID},shapeTree:${ID}\\(${ID}\\)\\},${bdEsc}=\\{surfaceCss:`, ['backdropMovingSite']),
    // How Desktop plays a mod's own scene: the markup of a tree that moves, in one color mode, with the app's letters and
    // text color, at one size.
    ...opt(sitesFile, S, `function (${ID})\\(e\\)\\{let t=${ID}\\(e\\)\\?void 0:${ID}\\(e\\),n=t===void 0\\?null:${ID}\\(t\\);return n\\?\\.isMoving===!0\\?n\\.markup:null\\}`, ['playedScene']),
    ...opt(sitesFile, S, `let ${ID}=(${ID})\\(e\\)\\(\\),${ID}=(${ID})\\(t,${ID}\\);return ${ID}\\(\\{image:e,box:l,markup:${ID}===null\\?${ID}:(${ID})\\(`, ['sceneInk', 'sceneInMode', 'sceneWithInk']),
    ...opt(sitesFile, S, `let e=(${ID})\\((${ID})\\(r,${ID},${ID}\\)\\);if\\(e===null\\)throw`, ['playableScene', 'sceneAtSize']),
    ...opt(sitesFile, S, GROUND, ['stillGround']),
  }
  const ground = extraS.stillGround ? null : groundCopy(v1, jsFiles, readJs)
  // The engine and sites chunks get an appended export line; the class names stay as data.
  const patch = (src, names) => `${src}\nexport{${[...new Set(names)].map((x) => `${x} as __${x}`).join(',')}};\n`
  writeWhole(path.join(v1, '__preview-engine.js'), patch(E, [...['attach', 'build', 'holderStyle', 'defaultShaper', 'bandShaper', 'bandClass', 'bandCss'].map((k) => n[k].value), ...Object.values(extraE).map((x) => x.value)]))
  writeWhole(path.join(v1, '__preview-sites.js'), patch(S, [...['glass', 'backdropSite', 'backdropLayer', 'backdropMark', 'backdropOn'].map((k) => n[k].value), ...Object.values(extraS).map((x) => x.value)]))
  // Stylesheets: those index.html loads, then each other one that styles the engine, the glass or ThemeStyle.
  const index = read(path.join(bundle, 'index.html'))
  const linked = [...index.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1])
  const extra = entries.filter((f) => f.endsWith('.css')).filter((f) => { const s = read(path.join(v1, f)); return s.includes('epitaxy-fence') || s.includes('engine-glass-opacity') || s.includes('data-engine-style') }).map((f) => `/assets/v1/${f}`)
  // The Shader player: the module worker the PointerBackdrop chunk starts. Optional, as only --shader needs it.
  const backdropFile = firstJs('/assets/shader-worker-', 'PointerBackdrop')
  const worker = backdropFile && /"(\/assets\/shader-worker-[\w-]+\.js)"/.exec(readJs(backdropFile))?.[1]
  const shader = worker && fs.existsSync(path.join(bundle, worker)) ? { backdropFile, worker, ...playerCopy(bundle, worker) } : null
  const themeStyle = styleCopy(v1, firstJs)
  const { wire, wireMissing } = wireCopy(v1, firstJs)
  const extraNames = Object.fromEntries(Object.entries({ ...extraE, ...extraS }).map(([k, v]) => [k, v.value]))
  const out = { locatorHash: LOCATOR_HASH, engineFile, sitesFile, themeFile, sheets: [...new Set([...linked, ...extra])], names: n, extra: extraNames, ground, shader, themeStyle, wire, wireMissing }
  writeWhole(path.join(bundle, '__preview-names.json'), JSON.stringify(out, null, 1))
  return out
}
