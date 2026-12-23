// Read-only reader for Electron's asar archive format, stdlib only, and the whole-or-nothing writes its copies need.
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/** Default safety caps for reading untrusted or corrupt asar archives. */
export const ASAR_LIMITS = {
  maxHeaderBytes: 64 * 1024 * 1024,
  maxFileBytes: 256 * 1024 * 1024,
  maxTotalBytes: 1024 * 1024 * 1024,
  maxFiles: 50000,
  maxDepth: 64,
}

const CHUNK_BYTES = 1024 * 1024

function readExact(fd, buf, length, position, label) {
  let done = 0
  while (done < length) {
    const n = fs.readSync(fd, buf, done, length - done, position + done)
    if (n <= 0) throw new Error(`asar archive truncated while reading ${label}`)
    done += n
  }
}

/**
 * One line that names what an archive holds: its size and the hash of its header, where the app keeps the name, the size
 * and a SHA-256 of every file (OBS, Claude Desktop 19.39161.7). A date says less: two builds can carry the same one.
 */
export function asarMark(archive) {
  const fd = fs.openSync(archive, 'r')
  try {
    const { size } = fs.fstatSync(fd), head = Buffer.alloc(Math.min(size, 16))
    readExact(fd, head, head.length, 0, 'header')
    const length = size < 16 ? size : Math.min(size, 16 + head.readUInt32LE(12), 16 + ASAR_LIMITS.maxHeaderBytes)
    const header = Buffer.alloc(length)
    readExact(fd, header, length, 0, 'header')
    return `${size} bytes, header ${createHash('sha256').update(header).digest('hex')}`
  } finally { fs.closeSync(fd) }
}

/**
 * The Git work tree a folder lies in, or null. It looks for `.git` itself, so a computer with no Git, or a repository Git
 * will not answer for, gives the same reply. A folder that does not exist yet counts as the nearest one that does.
 */
export function gitTreeOf(dir) {
  let at = path.resolve(dir)
  while (!fs.existsSync(at)) {
    const up = path.dirname(at)
    if (up === at) throw new Error(`${at} does not exist`)
    at = up
  }
  for (at = fs.realpathSync(at); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, '.git'))) return at
    if (path.dirname(at) === at) return null
  }
}

function parseNonNegInt(raw) {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0 ? raw : NaN
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    const n = Number(raw)
    return Number.isSafeInteger(n) ? n : NaN
  }
  return NaN
}

const freshName = (target) => `${target}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`

/** Renames, trying again for up to 2 s: Windows refuses while another process, such as a virus scan, has a file open. */
function renameSoon(from, to, isDone = () => false) {
  for (const end = Date.now() + 2000; ;) {
    try { return fs.renameSync(from, to) } catch (e) {
      if (isDone()) return
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || Date.now() > end) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
}

/**
 * Writes a file whole or not at all: beside it under another name, then renamed over it, so neither a reader nor the
 * next run meets half of one.
 */
export function writeWhole(file, data) {
  const fresh = freshName(file)
  try {
    fs.writeFileSync(fresh, data)
    renameSoon(fresh, file)
  } finally {
    fs.rmSync(fresh, { force: true })
  }
}

/**
 * Extracts `archive` into `dir` whole or not at all, `isWhole` telling a complete copy. A copy another run finished
 * meanwhile stays, and one that a stopped run left half-made is replaced.
 */
export function extractWhole(archive, dir, isWhole, extract = extractAsar) {
  const fresh = freshName(dir)
  try {
    fs.mkdirSync(fresh, { recursive: true })
    extract(archive, fresh)
    if (!isWhole(fresh)) throw new Error(`${archive} does not hold the files the preview needs`)
    if (fs.existsSync(dir) && !isWhole(dir)) fs.rmSync(dir, { recursive: true, force: true })
    renameSoon(fresh, dir, () => isWhole(dir))
  } finally {
    fs.rmSync(fresh, { recursive: true, force: true })
  }
}

/** Copies every packed file of `archive` into `outDir`. Unpacked and symlink entries are skipped. */
export function extractAsar(archive, outDir, limits = {}) {
  const cap = { ...ASAR_LIMITS, ...limits }
  const fd = fs.openSync(archive, 'r')
  try {
    const archiveSize = fs.fstatSync(fd).size
    if (archiveSize < 16) throw new Error(`asar header truncated: ${archiveSize} bytes`)
    const head = Buffer.alloc(16)
    readExact(fd, head, 16, 0, 'header')
    const headerSize = head.readUInt32LE(4)
    const strLen = head.readUInt32LE(12)
    const base = 8 + headerSize
    if (headerSize < 8 || strLen === 0 || 16 + strLen > base || base > archiveSize) {
      throw new Error(`invalid asar header bounds: headerSize=${headerSize}, strLen=${strLen}, archiveSize=${archiveSize}`)
    }
    if (strLen > cap.maxHeaderBytes) {
      throw new Error(`asar header exceeds limit: ${strLen} > ${cap.maxHeaderBytes} bytes`)
    }
    const json = Buffer.alloc(strLen)
    readExact(fd, json, strLen, 16, 'header JSON')
    let tree
    try { tree = JSON.parse(json.toString('utf8')) } catch (e) { throw new Error(`invalid asar header JSON: ${e.message}`) }
    if (!tree || typeof tree !== 'object' || Array.isArray(tree)) throw new Error('invalid asar header root')
    const root = path.resolve(outDir)
    let count = 0
    let totalBytes = 0
    let chunk = null
    const walk = (node, prefix, depth) => {
      if (depth > cap.maxDepth) throw new Error(`asar directory depth exceeds limit (${cap.maxDepth}): ${prefix}`)
      if (!node || typeof node !== 'object') return
      for (const [name, entry] of Object.entries(node.files ?? {})) {
        if (!name || name.includes('\0')) throw new Error(`invalid asar entry name: ${JSON.stringify(name)}`)
        if (!entry || typeof entry !== 'object') throw new Error(`invalid asar entry: ${prefix ? `${prefix}/${name}` : name}`)
        const rel = prefix ? `${prefix}/${name}` : name
        if (entry.files) { walk(entry, rel, depth + 1); continue }
        if (entry.unpacked || entry.link !== undefined) continue
        if (count + 1 > cap.maxFiles) throw new Error(`asar entry count exceeds limit (${cap.maxFiles})`)
        const out = path.resolve(root, rel)
        if (!out.startsWith(root + path.sep)) throw new Error(`asar entry escapes the output folder: ${rel}`)
        const size = entry.size === undefined ? 0 : parseNonNegInt(entry.size)
        const offset = size === 0 && entry.offset === undefined ? 0 : parseNonNegInt(entry.offset)
        if (!Number.isSafeInteger(size) || !Number.isSafeInteger(offset)) {
          throw new Error(`invalid asar entry bounds for ${rel}: size=${entry.size}, offset=${entry.offset}`)
        }
        if (size > cap.maxFileBytes) throw new Error(`asar entry exceeds file size limit (${cap.maxFileBytes} bytes): ${rel} (${size} bytes)`)
        if (totalBytes + size > cap.maxTotalBytes) throw new Error(`asar extracted size exceeds limit (${cap.maxTotalBytes} bytes)`)
        const start = base + offset
        const end = start + size
        if (!Number.isSafeInteger(end) || end > archiveSize) {
          throw new Error(`asar entry out of bounds: ${rel} (offset ${offset}, size ${size}, archive ${archiveSize})`)
        }
        fs.mkdirSync(path.dirname(out), { recursive: true })
        if (size <= CHUNK_BYTES) {
          const buf = Buffer.allocUnsafe(size)
          if (size > 0) readExact(fd, buf, size, start, rel)
          fs.writeFileSync(out, buf)
        } else {
          chunk ??= Buffer.allocUnsafe(CHUNK_BYTES)
          const outFd = fs.openSync(out, 'w')
          try {
            let written = 0
            while (written < size) {
              const n = Math.min(CHUNK_BYTES, size - written)
              readExact(fd, chunk, n, start + written, rel)
              fs.writeSync(outFd, chunk, 0, n)
              written += n
            }
          } finally {
            fs.closeSync(outFd)
          }
        }
        totalBytes += size
        count++
      }
    }
    walk(tree, '', 0)
    return count
  } finally {
    fs.closeSync(fd)
  }
}
