// Loads preview pages in a headless Chromium-family browser with a fresh profile, waits for each page to finish,
// and saves a PNG of each. Loopback URLs only. The browser is closed and its profile deleted afterwards.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CANDIDATES = {
  win32: ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].flatMap((p) => [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, p))),
  darwin: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
  linux: ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
}

/** The browser to run: PREVIEW_BROWSER, else the first installed Edge, Chrome or Chromium. */
export function findBrowser() {
  if (process.env.PREVIEW_BROWSER) return process.env.PREVIEW_BROWSER
  const hit = (CANDIDATES[process.platform] ?? []).find((p) => fs.existsSync(p))
  if (!hit) throw new Error('No Edge, Chrome or Chromium found; set PREVIEW_BROWSER to a Chromium-family browser')
  return hit
}

// Pauses every animation in one document and its shadow roots at `ms`, then reads the clocks back. SMIL: each <svg>'s
// pauseAnimations and setCurrentTime. CSS and Web Animations: getAnimations, pause, currentTime; one that follows a
// scroll has no clock, refuses a time, and stays where the scroll left it. It reports each animated attribute's value as
// drawn, and whether reduced motion matches in that document.
const SEEK = (ms) => `(() => {
  const roots = [document], out = { svg: [], css: [], smil: [], reduced: matchMedia('(prefers-reduced-motion: reduce)').matches }
  for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot)
  for (const root of roots) {
    for (const svg of root.querySelectorAll('svg')) { if (svg.ownerSVGElement) continue; svg.pauseAnimations(); svg.setCurrentTime(${ms} / 1000); out.svg.push(svg.getCurrentTime() * 1000) }
    for (const a of root.getAnimations()) { if (a.timeline && !(a.timeline instanceof DocumentTimeline)) continue; a.pause(); a.currentTime = ${ms}; out.css.push(Number(a.currentTime)) }
    for (const an of root.querySelectorAll('animate, animateTransform, animateMotion, set')) {
      const name = an.getAttribute('attributeName'), el = an.targetElement
      out.smil.push({ id: el?.id || null, attribute: name, value: (el && name && el[name]?.animVal?.value) ?? null })
    }
  }
  return out
})()`
const SETTLE = 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))'
/** Waits until a page is done or has given the promise that tells when it is: a busy computer can run its script late. */
const hasStarted = (ms) => `new Promise((ok) => {
  const late = setTimeout(() => { clearInterval(again); ok(false) }, ${ms})
  const look = () => { if (window.__done || window.__donePromise) { clearInterval(again); clearTimeout(late); ok(true) } }
  const again = setInterval(look, 25)
  look()
})`
const DONE = 'window.__done ? window.__report?.failed ?? "ok" : window.__donePromise'
/** The browser's error code for a call to a page or a frame that is gone. */
const NO_SESSION = -32001
const TRY_AGAIN = 'If this computer is busy, run it again in a moment'
/**
 * The bands a whole-document shot is taken in, top to bottom, each at most `max` px tall. A single capture taller than
 * the GPU's largest texture (16,384 px on many) repeats the top of the page, so a tall document is taken in bands.
 */
export function slices(height, max = 4096) {
  const out = []
  for (let y = 0; y < height; y += max) out.push({ y, height: Math.min(max, height - y) })
  return out.length ? out : [{ y: 0, height }]
}
// A process that did not start has no pid and never says it exited.
const waitExit = (proc, ms = 500) => !proc.pid || proc.exitCode !== null || proc.signalCode !== null ? Promise.resolve() : new Promise((ok) => { const t = setTimeout(ok, ms); proc.once('exit', () => { clearTimeout(t); ok() }) })

const running = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code !== 'ESRCH' } }

/**
 * Stops a child process with what it started, without waiting until it has ended. On Windows a plain kill stops only
 * that process and leaves the processes it started, so taskkill takes the whole tree. Elsewhere `group` kills the process
 * group of a child spawned detached, which holds what it started unless a process left the group; without it only the
 * child is killed. A child that has exited or is no longer running is left alone, as its PID may already name another
 * process; so taskkill, which ends the child last (OBS), is stopped once the child is over. On a busy computer it can
 * take over a minute to end (OBS), so nothing waits for it, nor stays running for it: when this process ends first,
 * Windows ends its children with it (OBS). A child that is still there after 3 s, or when taskkill does not start, is
 * ended alone, and what it started may stay.
 */
export function killTree(proc, group = false) {
  const isOver = () => !proc.pid || proc.exitCode !== null || proc.signalCode !== null
  if (isOver() || !running(proc.pid)) return
  if (process.platform !== 'win32') { try { group ? process.kill(-proc.pid, 'SIGKILL') : proc.kill('SIGKILL') } catch {} return }
  const endAlone = () => { if (!isOver()) try { process.kill(proc.pid, 'SIGKILL') } catch {} }
  try {
    const killer = spawn('taskkill', ['/T', '/F', '/PID', String(proc.pid)], { stdio: 'ignore', windowsHide: true }).on('error', endAlone)
    killer.unref()
    proc.once('exit', () => killer.kill())
  } catch { endAlone() }
  setTimeout(endAlone, 3000).unref()
}

/** Lets this process end while `proc`, or a process it started, still runs and holds its pipes. */
export function letGo(proc) {
  for (const pipe of proc.stdio ?? []) pipe?.destroy()
  proc.unref()
}

let tempRoot = null

/**
 * A new folder `<prefix>XXXXXX` in this process's own temp folder, `mod-kit-preview-<pid>-XXXXXX` in the system temp
 * folder, which is removed when this process exits. A process stopped outright (SIGKILL, TerminateProcess) removes
 * nothing, so making that folder first deletes each folder of this layout whose process is no longer running. A folder
 * whose process runs or cannot be checked, any other name, and anything that is not a plain folder stay.
 */
export function tempDir(prefix) {
  if (!tempRoot) {
    const tmp = os.tmpdir()
    for (const name of fs.readdirSync(tmp)) {
      const pid = Number(/^mod-kit-preview-(\d+)-[A-Za-z0-9]{6}$/.exec(name)?.[1])
      if (!pid || pid === process.pid || running(pid)) continue
      try { if (fs.lstatSync(path.join(tmp, name)).isDirectory()) fs.rmSync(path.join(tmp, name), { recursive: true, force: true }) } catch {}
    }
    tempRoot = fs.mkdtempSync(path.join(tmp, `mod-kit-preview-${process.pid}-`))
    process.once('exit', () => { try { fs.rmSync(tempRoot, { recursive: true, force: true }) } catch {} })
  }
  fs.mkdirSync(tempRoot, { recursive: true })
  return fs.mkdtempSync(path.join(tempRoot, prefix))
}

/**
 * Stops the browser with every process it started and deletes its profile, in about 5 s at most: the pictures are saved
 * by now, and Windows sometimes takes a minute to end a browser. One asked to close over DevTools exits by itself in
 * about 0.2 s; after 1 s it is killed. A browser still ending then no longer holds this process open, and a profile
 * still in use stays in this process's temp folder, which the next run deletes.
 */
export async function stopBrowser(proc, profile) {
  const end = Date.now() + 5000
  await waitExit(proc, 1000)
  killTree(proc)
  await waitExit(proc, Math.max(0, end - Date.now()))
  proc.unref?.()
  await removeDir(profile, Math.max(0, end - Date.now()))
}

/**
 * Deletes a folder, trying again every 100 ms for up to `ms` while Windows reports it busy; never throws. Its own
 * retries, as fs.rmSync's give up at once when the folder itself is busy, such as a process's working folder.
 */
export async function removeDir(dir, ms) {
  for (const end = Date.now() + ms; ;) {
    try { return fs.rmSync(dir, { recursive: true, force: true }) } catch { if (Date.now() > end) return }
    await new Promise((ok) => setTimeout(ok, 100))
  }
}

/**
 * Starts the headless browser on `profile`, with its stderr written to `errLog`, a file in that profile. Never a pipe:
 * on Windows a process the browser starts can inherit the pipe, and this process then sometimes never exits after the
 * browser is gone. The browser writes its DevTools port to the profile's DevToolsActivePort. Left alone, it gives a page
 * behind another the lowest priority Windows has, and on a busy computer such a page stopped for minutes (OBS). It also
 * keeps a sandboxed frame in a process of its own, and the picture then showed a moment that the frame had left (OBS): it
 * asks only the page to paint anew. In one process they are painted together.
 */
export function launchBrowser(profile, width, height, browserArgs = []) {
  const errLog = path.join(profile, 'browser-stderr.log')
  const fd = fs.openSync(errLog, 'w')
  try {
    const proc = spawn(findBrowser(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--force-device-scale-factor=1', `--window-size=${width},${height}`, '--disable-renderer-backgrounding', '--disable-features=IsolateSandboxedIframes', '--hide-scrollbars', ...browserArgs, 'about:blank'], { stdio: ['ignore', 'ignore', fd] })
    return { proc, errLog }
  } finally {
    fs.closeSync(fd)
  }
}

/**
 * Saves one PNG per entry of `shots` ({ url, name, svgTime?, hover?, crop?, full?, width? }) into `outDir` at width ×
 * height CSS px, scale 1, or at the shot's own `width`; a shot with `full` takes the whole document, past the window's height too, in bands of `slices`: one `<name>.png`, or
 * `<name>-1.png`, `<name>-2.png`, … listed in the result's `slices` (its `file` and `sha256` are the first band's). prefers-reduced-motion is set explicitly, `reduce` with `reducedMotion`. A shot with `svgTime` has every
 * animation of the page and of each frame it holds paused at that time; the shot fails when a clock reads back another
 * time. Independent shots run up to `concurrency` pages in parallel unless `serial` is true (real-clock GPU `--measure`).
 * A page that sets no `__donePromise` and is not done within `limits.start` ms, as a cold first one can be, is opened
 * once more, and then its status says `timeout`. A page that sets one has `limits.done` ms to finish from then on. The
 * browser has `limits.answer[0]` ms for any other call. When one gets no answer, as when Edge opens a page that never
 * starts, or an error, as when the page or a frame in it is gone, the shot is taken again on a new page with the next,
 * longer limit; so it is when a frame is gone once the picture is taken. A frame has as long to come and to paint; a page
 * that lacks one, or something that the browser could not load, is opened once more, and then its status says so. After
 * the last limit the run fails, so no shot is opened more often than there are limits.
 * `next` gets the results and gives the shots to take after them in the same browser, such as a page that shows them;
 * theirs follow in the list returned.
 */
export async function capture(shots, outDir, width, height, { reducedMotion = false, browserArgs = [], serial = false, concurrency = 4, hover = null, crop = null, next = null, limits = {} } = {}) {
  limits = { answer: [10000, 30000, 60000], start: 30000, done: 300000, ...limits }
  const loopbackOnly = (list) => { for (const { url } of list) if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) throw new Error(`loopback only: ${url}`) }
  loopbackOnly(shots)
  fs.mkdirSync(outDir, { recursive: true })
  const profile = tempDir('mod-kit-preview-browser-')
  const { proc, errLog } = launchBrowser(profile, width, height, browserArgs)
  const results = new Array(shots.length)
  let ws
  try {
    // A cold start on a CI runner takes close to 20 s, so the wait is 60 s.
    let timer, poll
    const wsUrl = await new Promise((ok, no) => {
      const tail = () => { try { return fs.readFileSync(errLog, 'utf8').trim().slice(-400) } catch { return '' } }
      // Edge 158 on Windows hands the run to a process it starts and exits 0; that process writes the port to the profile.
      poll = setInterval(() => { try { const [port, at] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n').map((s) => s.trim()); if (port && at) ok(`ws://127.0.0.1:${port}${at}`) } catch {} }, 100)
      proc.on('error', (e) => no(new Error(`the browser did not start: ${e.message}`)))
      proc.on('exit', (code, signal) => { if (code !== 0) no(new Error(`browser exited with ${code ?? signal} before DevTools started: ${tail()}`)) })
      timer = setTimeout(() => no(new Error(`no DevTools URL within 60 s. ${TRY_AGAIN}: ${tail()}`)), 60000)
    }).finally(() => { clearTimeout(timer); clearInterval(poll) })
    ws = new WebSocket(wsUrl)
    await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', no) })
    let id = 0
    const pending = new Map()
    const children = new Map() // page session -> the sessions of its frames that the browser keeps in another process now
    const lost = new Map() // page session -> what the browser could not load, with its error: a request to this computer itself can fail (OBS)
    ws.addEventListener('message', (m) => {
      const j = JSON.parse(m.data)
      if (j.id && pending.has(j.id)) { pending.get(j.id)(j); pending.delete(j.id) }
      if (j.method === 'Target.attachedToTarget') children.get(j.sessionId)?.add(j.params.sessionId)
      if (j.method === 'Target.detachedFromTarget') children.get(j.sessionId)?.delete(j.params.sessionId)
      if (j.method === 'Log.entryAdded') {
        const { source, text, url = '' } = j.params.entry, error = source === 'network' && /net::ERR_\w+/.exec(text)
        // The browser also asks for an icon on its own, which is no part of the page.
        if (error && url.startsWith('http://127.0.0.1:') && !url.endsWith('/favicon.ico')) lost.get(j.sessionId)?.push(`${new URL(url).pathname} (${error[0]})`)
      }
    })
    // A browser that dies mid-run closes the connection: every call still waiting, and every later one, fails, so the
    // run reaches its cleanup instead of waiting forever and being killed with its profile left behind.
    ws.addEventListener('close', () => { for (const answer of pending.values()) answer({ error: { message: 'the browser closed DevTools' } }); pending.clear() })
    const send = (method, params = {}, sessionId, ms = limits.answer.at(-1)) => new Promise((ok, no) => {
      if (ws.readyState !== WebSocket.OPEN) return no(new Error(`${method}: the browser closed DevTools`))
      const i = ++id
      // The connection keeps this process alive, not the clock of a call nobody waits for any more.
      const late = setTimeout(() => { pending.delete(i); no(Object.assign(new Error(`${method}: the browser gave no answer within ${ms / 1000} s. ${TRY_AGAIN}`), { isStuck: true })) }, ms).unref()
      pending.set(i, (j) => {
        clearTimeout(late)
        if (!j.error) return ok(j.result)
        no(Object.assign(new Error(`${method}: ${j.error.code === NO_SESSION ? 'the browser closed this page, or an interactive picture in it' : j.error.message}`), { isBroken: true }))
      })
      ws.send(JSON.stringify({ id: i, method, params, sessionId }))
    })
    const motion = { features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] }
    // Runs an expression in an isolated world of one frame: it reaches a frame whose sandbox bars scripts.
    const inFrame = async (ask, s, frameId, expression) => {
      const { executionContextId } = await ask('Page.createIsolatedWorld', { frameId, worldName: 'preview-clock' }, s)
      const r = await ask('Runtime.evaluate', { contextId: executionContextId, expression, awaitPromise: true, returnByValue: true }, s)
      if (r.exceptionDetails) throw new Error(`in frame: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
      return r.result.value
    }
    // Every document of a page: the frames of each of its sessions, in-process ones included.
    const documents = async (ask, sessionId) => {
      const walk = (n) => [n.frame.id, ...(n.childFrames ?? []).flatMap(walk)]
      const inSession = async (s) => walk((await ask('Page.getFrameTree', {}, s)).frameTree).map((frameId) => ({ s, frameId }))
      return (await Promise.all([sessionId, ...children.get(sessionId)].map(inSession))).flat()
    }
    const takeOne = async (shotSpec, idx, isNext, ms, isFinal) => {
      const { url, name, mode, t, svgTime, width: wide = width } = shotSpec
      const hoverAsk = shotSpec.hover ?? (isNext ? null : hover)
      const cropAsk = shotSpec.crop ?? crop
      const ask = (method, params, s) => send(method, params, s, ms)
      const { targetId } = await ask('Target.createTarget', { url: 'about:blank' })
      const { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true })
      children.set(sessionId, new Set())
      lost.set(sessionId, [])
      try {
        await ask('Emulation.setDeviceMetricsOverride', { width: wide, height, deviceScaleFactor: 1, mobile: false }, sessionId)
        // Several pages are taken at once, and one behind another would get no frames and a clock that hardly moves.
        await ask('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId)
        await ask('Emulation.setEmulatedMedia', motion, sessionId)
        await ask('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId)
        await ask('Log.enable', {}, sessionId)
        const { errorText } = await ask('Page.navigate', { url }, sessionId)
        if (errorText) lost.get(sessionId).push(`${new URL(url).pathname} (${errorText})`)
        const wait = async (expression, most) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId, most)).result.value
        let status
        const cameLate = (what) => {
          const files = lost.get(sessionId), more = files.length - 3
          if (files.length) what = `the browser could not load ${files.slice(0, 3).join(', ')}${more > 0 ? ` and ${more} more` : ''}. ${TRY_AGAIN}`
          if (!isFinal) throw Object.assign(new Error(what), { isLate: true })
          status = what
        }
        if (!errorText && await wait(hasStarted(limits.start), limits.start + ms)) status = await wait(DONE, limits.done).catch((e) => {
          throw e.isStuck ? new Error(`${name}: the page did not finish drawing within ${limits.done / 1000} s`) : e
        })
        else cameLate('timeout')
        await ask('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))', awaitPromise: true }, sessionId)
        let hovered
        if (hoverAsk) {
          const hit = (await ask('Runtime.evaluate', { expression: `window.__hoverTarget?.(${JSON.stringify(hoverAsk)}) ?? null`, returnByValue: true }, sessionId)).result.value
          if (!hit?.found) status = status === 'ok' ? `hover target "${hoverAsk}" not found; ${hit?.has?.length ? `this drawing has: ${hit.has.join(', ')}` : 'nothing here reacts to the pointer'}` : status
          else {
            await ask('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hit.x, y: hit.y, button: 'none' }, sessionId)
            // --cds-dur-fast is 60 ms; 80 ms plus two frames settles button hover fills and lifted popovers.
            await ask('Runtime.evaluate', { expression: 'new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),reducedMotion?10:80))'.replace('reducedMotion', String(reducedMotion)), awaitPromise: true }, sessionId)
            const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression: 'window.__remeasure?.() ?? null', awaitPromise: true, returnByValue: true }, sessionId)
            if (exceptionDetails && status === 'ok') status = `the drawing under the pointer was not measured: ${(exceptionDetails.exception?.description ?? exceptionDetails.text).split('\n')[0]}`
            hovered = exceptionDetails ? hit : result.value ?? hit
          }
        }
        if (lost.get(sessionId).length) cameLate()
        let seek
        // Every iframe the page drew is a document of its own. One in a process of its own must be attached before its clock
        // can be set, and one that was out of sight paints later than the page, so a picture taken without waiting for it
        // can hold an empty place instead.
        const frames = (await ask('Runtime.evaluate', { expression: 'window.__report?.iframes ?? 0', returnByValue: true }, sessionId)).result.value
        let docs = []
        if (frames || svgTime !== undefined) {
          for (const end = Date.now() + ms; ; await new Promise((ok) => setTimeout(ok, 25))) {
            docs = await documents(ask, sessionId)
            if (docs.length > frames || Date.now() > end) break
          }
          for (const s of children.get(sessionId)) await ask('Emulation.setEmulatedMedia', motion, s)
          if (docs.length - 1 < frames && status === 'ok') cameLate(`only ${docs.length - 1} of ${frames} frames reached`)
        }
        if (svgTime !== undefined) {
          seek = []
          for (const d of docs) seek.push(await inFrame(ask, d.s, d.frameId, SEEK(svgTime)))
        }
        // Waits for the page and each iframe in sight to paint. One out of sight paints nothing until it is shown, and its
        // sandbox bars a clock of its own, so the wait is over once as many documents have painted as can.
        const settle = async () => {
          if (!docs.length) return
          const inSight = (await ask('Runtime.evaluate', { expression: 'window.__framesInSight?.() ?? window.__report?.iframes ?? 0', awaitPromise: true, returnByValue: true }, sessionId)).result.value
          let painted = 0
          const isDone = await new Promise((ok, no) => {
            const late = setTimeout(ok, ms, false)
            for (const d of docs) inFrame(ask, d.s, d.frameId, SETTLE).then(() => { if (++painted > inSight) { clearTimeout(late); ok(true) } }, no)
          })
          if (!isDone && status === 'ok') cameLate(`${inSight + 1 - painted} of ${inSight} interactive pictures were not painted within ${ms / 1000} s`)
        }
        await settle()
        if (seek && status === 'ok') {
          const off = seek.flatMap((d) => [...d.svg, ...d.css]).filter((v) => Math.abs(v - svgTime) > 0.5)
          if (off.length) status = `clock reads ${off.join(', ')} ms, not ${svgTime}`
          else if (seek.some((d) => d.reduced !== reducedMotion)) status = 'reduced motion did not reach every frame'
        }
        let clip = { x: 0, y: 0, width: wide, height, scale: 1 }
        if (cropAsk !== null && cropAsk !== false) {
          const pad = typeof cropAsk === 'number' ? cropAsk : 24
          const box = (await ask('Runtime.evaluate', { expression: `window.__cropClip?.(${pad}) ?? null`, returnByValue: true }, sessionId)).result.value
          if (box && box.width > 0 && box.height > 0) clip = { ...box, scale: 1 }
        }
        let bands = [{ name, clip }]
        if (shotSpec.full) {
          const doc = (await ask('Runtime.evaluate', { expression: '({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })', returnByValue: true }, sessionId)).result.value
          // An iframe out of sight paints nothing, so with one on the page a band is as tall as the window, which goes to it.
          const parts = slices(doc.height, frames ? height : undefined)
          bands = parts.map((b, k) => ({ name: parts.length > 1 ? `${name}-${k + 1}` : name, clip: { x: 0, y: b.y, width: doc.width, height: b.height, scale: 1 } }))
        }
        const saved = []
        for (const b of bands) {
          if (frames && b.clip.y > 0 && shotSpec.full) {
            await ask('Runtime.evaluate', { expression: `scrollTo(0, ${b.clip.y})` }, sessionId)
            await settle()
          }
          const isPastWindow = b.clip.x + b.clip.width > wide || b.clip.y + b.clip.height > height
          const shot = await ask('Page.captureScreenshot', { format: 'png', clip: b.clip, ...((shotSpec.full || isPastWindow) && { captureBeyondViewport: true }) }, sessionId)
          // A frame that went away after it had painted left an empty place in this picture.
          const left = docs.length ? (await documents(ask, sessionId)).map((d) => d.frameId) : []
          if (docs.some((d) => !left.includes(d.frameId))) throw Object.assign(new Error(`${name}: an interactive picture went away while it was taken`), { isBroken: true })
          const file = path.join(outDir, `${b.name}.png`)
          const png = Buffer.from(shot.data, 'base64')
          fs.writeFileSync(file, png)
          saved.push({ file, sha256: createHash('sha256').update(png).digest('hex') })
        }
        results[idx] = { ...saved[0], mode, t, svgTime, status, ...(saved.length > 1 && { slices: saved }), ...(seek && { seek }), ...(hovered && { hovered }), ...(cropAsk !== null && cropAsk !== false && { clip }) }
      } finally {
        await send('Target.closeTarget', { targetId }, undefined, 2000).catch(() => {})
        children.delete(sessionId)
        lost.delete(sessionId)
      }
    }
    const take = async (spec, idx, isNext) => {
      let wasLate = false, before = ''
      for (const [k, ms] of limits.answer.entries()) {
        const isLast = k === limits.answer.length - 1
        try { return await takeOne(spec, idx, isNext, ms, isLast || wasLate) } catch (e) {
          if (isLast || !(e.isStuck || e.isBroken || e.isLate)) { if (e.isStuck) e.message += before; throw e }
          wasLate ||= e.isLate
          if (e.isBroken) before = `. Before that, ${e.message}`
        }
      }
    }
    const takeAll = async (list, first = 0) => {
      const limit = serial ? 1 : Math.max(1, Math.min(list.length, concurrency))
      let cursor = 0
      await Promise.all(Array.from({ length: limit }, async () => {
        while (cursor < list.length) {
          const i = cursor++
          await take(list[i], first + i, first > 0)
        }
      }))
    }
    try {
      await takeAll(shots)
      const after = next ? next(results.slice()) : []
      loopbackOnly(after)
      if (after.length) await takeAll(after, shots.length)
    } finally {
      try { await send('Browser.close', {}, undefined, 2000) } catch {}
    }
  } finally {
    ws?.close()
    await stopBrowser(proc, profile)
  }
  return results
}
