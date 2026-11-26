const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')

const STALE_MS = 45000
const HEARTBEAT_MS = 10000
const LOCK_NAME = '.lock.json'

function createSession() {
  return {
    sessionId: crypto.randomUUID(),
    user: os.userInfo().username,
    host: os.hostname(),
    pid: process.pid,
    startedAt: new Date().toISOString()
  }
}

function readLock(lockPath) {
  try {
    return JSON.parse(fs.readFileSync(lockPath, 'utf8'))
  } catch {
    return null
  }
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

// Czas wedlug serwera plikow (mtime swiezo zapisanego pliku), zeby roznice zegarow
// miedzy komputerami nie psuly oceny, czy blokada jest jeszcze aktualna.
function fileServerNow(dir, sessionId) {
  const probe = path.join(dir, `.clock-${sessionId}`)
  try {
    fs.writeFileSync(probe, '')
    return fs.statSync(probe).mtimeMs
  } catch {
    return Date.now()
  } finally {
    try { fs.unlinkSync(probe) } catch { /* ignoruj */ }
  }
}

function tryAcquire(dir, session) {
  const lockPath = path.join(dir, LOCK_NAME)
  const body = JSON.stringify(session)

  try {
    fs.writeFileSync(lockPath, body, { flag: 'wx' })
    return { ok: true }
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }

  const holder = readLock(lockPath)
  let ageMs = Infinity
  try {
    ageMs = fileServerNow(dir, session.sessionId) - fs.statSync(lockPath).mtimeMs
  } catch { /* blokada zniknela w miedzyczasie - sprobujemy przejac */ }

  const ownCrashedSession = holder
    && holder.host === session.host
    && holder.user === session.user
    && !pidAlive(holder.pid)

  if (ageMs > STALE_MS || ownCrashedSession) {
    try { fs.unlinkSync(lockPath) } catch { /* ktos mogl juz usunac */ }
    try {
      fs.writeFileSync(lockPath, body, { flag: 'wx' })
      return { ok: true, tookOver: true }
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
    }
    return { ok: false, holder: readLock(lockPath), ageMs: 0 }
  }

  return { ok: false, holder, ageMs }
}

// Odswieza blokade (zapis do pliku tymczasowego + rename, zeby nikt nie zobaczyl
// polowicznie zapisanej blokady). Gdy blokade przejal ktos inny - wola onLost.
function startHeartbeat(dir, session, onLost, intervalMs = HEARTBEAT_MS) {
  const lockPath = path.join(dir, LOCK_NAME)
  let missing = 0

  const timer = setInterval(() => {
    const current = readLock(lockPath)

    if (!current) {
      missing += 1
      if (missing >= 3) {
        clearInterval(timer)
        onLost(null)
      }
      return
    }
    missing = 0

    if (current.sessionId !== session.sessionId) {
      clearInterval(timer)
      onLost(current)
      return
    }

    const tmp = `${lockPath}.${session.sessionId}.tmp`
    try {
      fs.writeFileSync(tmp, JSON.stringify(current))
      fs.renameSync(tmp, lockPath)
    } catch {
      try { fs.unlinkSync(tmp) } catch { /* ignoruj */ }
    }
  }, intervalMs)

  return () => clearInterval(timer)
}

function release(dir, session) {
  const lockPath = path.join(dir, LOCK_NAME)
  const current = readLock(lockPath)
  if (current && current.sessionId === session.sessionId) {
    try { fs.unlinkSync(lockPath) } catch { /* ignoruj */ }
  }
}

module.exports = { STALE_MS, HEARTBEAT_MS, createSession, tryAcquire, startHeartbeat, release }
