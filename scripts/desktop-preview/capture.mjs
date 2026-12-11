// Loads preview pages in a headless Chromium-family browser with a fresh profile, waits for each page to finish,
// and saves a PNG of each. Loopback URLs only. The browser is closed and its profile deleted afterwards.
import { spawn, execFileSync } from 'node:child_process'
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
// pauseAnimations and setCurrentTime. CSS and Web Animations: getAnimations, pause, currentTime. It reports each
// animated attribute's value as drawn, and whether reduced motion matches in that document.
const SEEK = (ms) => `(() => {
  const roots = [document], out = { svg: [], css: [], smil: [], reduced: matchMedia('(prefers-reduced-motion: reduce)').matches }
  for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot)
  for (const root of roots) {
    for (const svg of root.querySelectorAll('svg')) { if (svg.ownerSVGElement) continue; svg.pauseAnimations(); svg.setCurrentTime(${ms} / 1000); out.svg.push(svg.getCurrentTime() * 1000) }
    for (const a of root.getAnimations()) { a.pause(); a.currentTime = ${ms}; out.css.push(Number(a.currentTime)) }
    for (const an of root.querySelectorAll('animate, animateTransform, animateMotion, set')) {
      const name = an.getAttribute('attributeName'), el = an.targetElement
      out.smil.push({ id: el?.id || null, attribute: name, value: (el && name && el[name]?.animVal?.value) ?? null })
    }
  }
  return out
})()`
const SETTLE = 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))'
const WAIT_DONE = 'window.__done ? (window.__report?.failed ?? "ok") : (window.__donePromise ?? new Promise(r => { const t = setInterval(() => { if (window.__done) { clearInterval(t); r(window.__report?.failed ?? "ok") } }, 25); setTimeout(() => { clearInterval(t); r("timeout") }, 30000) }))'
/**
 * The bands a whole-document shot is taken in, top to bottom, each at most `max` px tall. A single capture taller than
 * the GPU's largest texture (16,384 px on many) repeats the top of the page, so a tall document is taken in bands.
 */
export function slices(height, max = 4096) {
  const out = []
  for (let y = 0; y < height; y += max) out.push({ y, height: Math.min(max, height - y) })
  return out.length ? out : [{ y: 0, height }]
}
const waitExit = (proc, ms = 500) => proc.exitCode !== null || proc.signalCode !== null ? Promise.resolve() : new Promise((ok) => { const t = setTimeout(ok, ms); t.unref?.(); proc.once('exit', () => { clearTimeout(t); ok() }) })

const running = (pid) => { try { process.kill(pid, 0); return true } catch (e) { return e.code !== 'ESRCH' } }

/**
 * Stops a child process with what it started. On Windows a plain kill stops only that process and leaves the processes
 * it started, so taskkill takes the whole tree. Elsewhere `group` kills the process group of a child spawned detached,
 * which holds what it started unless a process left the group; without it only the child is killed. A child that has
 * exited or is no longer running is left alone, as its PID may already name another process.
 */
export function killTree(proc, group = false) {
  if (!proc.pid || proc.exitCode !== null || proc.signalCode !== null || !running(proc.pid)) return
  try { process.platform === 'win32' ? execFileSync('taskkill', ['/T', '/F', '/PID', String(proc.pid)], { stdio: 'ignore' }) : group ? process.kill(-proc.pid, 'SIGKILL') : proc.kill('SIGKILL') } catch {}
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
 * Stops the browser with every process it started and deletes its profile. On Windows the browser takes up to about
 * 1.5 s to exit after taskkill and holds the profile until then, so this waits up to 10 s for the exit and retries the
 * delete for 5 s more, which also outlasts a process that still holds the profile after the browser is gone.
 */
export async function stopBrowser(proc, profile) {
  killTree(proc)
  await waitExit(proc, 10000)
  await removeDir(profile, 5000)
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
 * browser is gone. The browser writes its DevTools port to the profile's DevToolsActivePort.
 */
export function launchBrowser(profile, width, height, browserArgs = []) {
  const errLog = path.join(profile, 'browser-stderr.log')
  const fd = fs.openSync(errLog, 'w')
  try {
    const proc = spawn(findBrowser(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--force-device-scale-factor=1', `--window-size=${width},${height}`, '--hide-scrollbars', ...browserArgs, 'about:blank'], { stdio: ['ignore', 'ignore', fd] })
    return { proc, errLog }
  } finally {
    fs.closeSync(fd)
  }
}

/**
 * Saves one PNG per entry of `shots` ({ url, name, svgTime?, hover?, crop?, full? }) into `outDir` at width × height CSS
 * px, scale 1; a shot with `full` takes the whole document, past the window's height too, in bands of `slices`: one `<name>.png`, or
 * `<name>-1.png`, `<name>-2.png`, … listed in the result's `slices` (its `file` and `sha256` are the first band's). prefers-reduced-motion is set explicitly, `reduce` with `reducedMotion`. A shot with `svgTime` has every
 * animation of the page and of each frame it holds paused at that time; the shot fails when a clock reads back another
 * time. Independent shots run up to `concurrency` pages in parallel unless `serial` is true (real-clock GPU `--measure`).
 * With `retryTimeouts` a shot that reports `timeout` is taken once more, as a cold first page can be: that is a page
 * that sets no `__donePromise` and is not done within 30 s, since a page that sets one is awaited without a limit.
 */
export async function capture(shots, outDir, width, height, { reducedMotion = false, browserArgs = [], serial = false, concurrency = 4, hover = null, crop = null, retryTimeouts = false } = {}) {
  for (const { url } of shots) if (!/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) throw new Error(`loopback only: ${url}`)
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
      proc.on('exit', (code, signal) => { if (code !== 0) no(new Error(`browser exited with ${code ?? signal} before DevTools started: ${tail()}`)) })
      timer = setTimeout(() => no(new Error(`no DevTools URL within 60 s: ${tail()}`)), 60000)
    }).finally(() => { clearTimeout(timer); clearInterval(poll) })
    ws = new WebSocket(wsUrl)
    await new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', no) })
    let id = 0
    const pending = new Map()
    const children = new Map() // page session -> the sessions of its out-of-process frames, such as sandboxed iframes
    ws.addEventListener('message', (m) => {
      const j = JSON.parse(m.data)
      if (j.id && pending.has(j.id)) { pending.get(j.id)(j); pending.delete(j.id) }
      if (j.method === 'Target.attachedToTarget' && children.has(j.sessionId)) children.get(j.sessionId).push(j.params.sessionId)
    })
    // A browser that dies mid-run closes the connection: every call still waiting, and every later one, fails, so the
    // run reaches its cleanup instead of waiting forever and being killed with its profile left behind.
    ws.addEventListener('close', () => { for (const answer of pending.values()) answer({ error: { message: 'the browser closed DevTools' } }); pending.clear() })
    const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
      if (ws.readyState !== WebSocket.OPEN) return no(new Error(`${method}: the browser closed DevTools`))
      const i = ++id; pending.set(i, (j) => (j.error ? no(new Error(`${method}: ${j.error.message}`)) : ok(j.result))); ws.send(JSON.stringify({ id: i, method, params, sessionId }))
    })
    const motion = { features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] }
    // Runs an expression in an isolated world of one frame: it reaches a frame whose sandbox bars scripts.
    const inFrame = async (s, frameId, expression) => {
      const { executionContextId } = await send('Page.createIsolatedWorld', { frameId, worldName: 'preview-clock' }, s)
      const r = await send('Runtime.evaluate', { contextId: executionContextId, expression, awaitPromise: true, returnByValue: true }, s)
      if (r.exceptionDetails) throw new Error(`in frame: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
      return r.result.value
    }
    const takeOne = async (shotSpec, idx) => {
      const { url, name, mode, t, svgTime } = shotSpec
      const hoverAsk = shotSpec.hover ?? hover
      const cropAsk = shotSpec.crop ?? crop
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
      children.set(sessionId, [])
      try {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId)
        await send('Emulation.setEmulatedMedia', motion, sessionId)
        await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId)
        await send('Page.navigate', { url }, sessionId)
        const done = await send('Runtime.evaluate', { expression: WAIT_DONE, awaitPromise: true, returnByValue: true }, sessionId)
        await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))', awaitPromise: true }, sessionId)
        let status = done.result.value
        let hovered
        if (hoverAsk) {
          await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId).catch(() => {})
          const hit = (await send('Runtime.evaluate', { expression: `window.__hoverTarget?.(${JSON.stringify(hoverAsk)}) ?? null`, returnByValue: true }, sessionId)).result.value
          if (!hit?.found) status = status === 'ok' ? `hover target "${hoverAsk}" not found` : status
          else {
            await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hit.x, y: hit.y, button: 'none' }, sessionId)
            // --cds-dur-fast is 60 ms; 80 ms plus two frames settles button hover fills and lifted popovers.
            await send('Runtime.evaluate', { expression: 'new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),reducedMotion?10:80))'.replace('reducedMotion', String(reducedMotion)), awaitPromise: true }, sessionId)
            hovered = (await send('Runtime.evaluate', { expression: 'window.__remeasure?.() ?? null', awaitPromise: true, returnByValue: true }, sessionId)).result.value ?? hit
          }
        }
        let seek
        if (svgTime !== undefined) {
          // Every iframe the page drew must be attached before its clock can be set.
          const frames = (await send('Runtime.evaluate', { expression: 'window.__report?.iframes ?? 0', returnByValue: true }, sessionId)).result.value
          for (let i = 0; i < 50 && children.get(sessionId).length < frames; i++) await new Promise((ok) => setTimeout(ok, 25))
          const sessions = [sessionId, ...children.get(sessionId)]
          for (const s of sessions.slice(1)) await send('Emulation.setEmulatedMedia', motion, s)
          // Every document: each session's frames, in-process child frames included.
          const docs = []
          const walk = (n) => [n.frame.id, ...(n.childFrames ?? []).flatMap(walk)]
          for (const s of sessions) for (const frameId of walk((await send('Page.getFrameTree', {}, s)).frameTree)) docs.push({ s, frameId })
          seek = []
          for (const d of docs) seek.push(await inFrame(d.s, d.frameId, SEEK(svgTime)))
          for (const d of docs) await inFrame(d.s, d.frameId, SETTLE)
          const off = seek.flatMap((d) => [...d.svg, ...d.css]).filter((v) => Math.abs(v - svgTime) > 0.5)
          if (docs.length - 1 < frames) status = `only ${docs.length - 1} of ${frames} frames reached`
          else if (off.length) status = `clock reads ${off.join(', ')} ms, not ${svgTime}`
          else if (seek.some((d) => d.reduced !== reducedMotion)) status = 'reduced motion did not reach every frame'
        }
        let clip = { x: 0, y: 0, width, height, scale: 1 }
        if (cropAsk !== null && cropAsk !== false) {
          const pad = typeof cropAsk === 'number' ? cropAsk : 24
          const box = (await send('Runtime.evaluate', { expression: `window.__cropClip?.(${pad}) ?? null`, returnByValue: true }, sessionId)).result.value
          if (box && box.width > 0 && box.height > 0) clip = { ...box, scale: 1 }
        }
        let bands = [{ name, clip }]
        if (shotSpec.full) {
          const doc = (await send('Runtime.evaluate', { expression: '({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })', returnByValue: true }, sessionId)).result.value
          const parts = slices(doc.height)
          bands = parts.map((b, k) => ({ name: parts.length > 1 ? `${name}-${k + 1}` : name, clip: { x: 0, y: b.y, width: doc.width, height: b.height, scale: 1 } }))
        }
        const saved = []
        for (const b of bands) {
          const shot = await send('Page.captureScreenshot', { format: 'png', clip: b.clip, ...(shotSpec.full && { captureBeyondViewport: true }) }, sessionId)
          const file = path.join(outDir, `${b.name}.png`)
          const png = Buffer.from(shot.data, 'base64')
          fs.writeFileSync(file, png)
          saved.push({ file, sha256: createHash('sha256').update(png).digest('hex') })
        }
        results[idx] = { ...saved[0], mode, t, svgTime, status, ...(saved.length > 1 && { slices: saved }), ...(seek && { seek }), ...(hovered && { hovered }), ...(cropAsk !== null && cropAsk !== false && { clip }) }
      } finally {
        await send('Target.closeTarget', { targetId }).catch(() => {})
        children.delete(sessionId)
      }
    }
    try {
      const limit = serial ? 1 : Math.max(1, Math.min(shots.length, concurrency))
      let cursor = 0
      await Promise.all(Array.from({ length: limit }, async () => {
        while (cursor < shots.length) {
          const i = cursor++
          await takeOne(shots[i], i)
          if (retryTimeouts && results[i].status === 'timeout') await takeOne(shots[i], i)
        }
      }))
    } finally {
      try { await send('Browser.close') } catch {}
    }
  } finally {
    ws?.close()
    await stopBrowser(proc, profile)
  }
  return results
}
