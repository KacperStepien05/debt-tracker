const { app, BrowserWindow, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')
const dataLock = require('./dataLock')

let backendProcess = null
let mainWindow = null
let server = null
let lockHandle = null
let quitting = false

// Folder z danymi (baza, umowy, kopie). "shared" = folder wspolny (np. dysk sieciowy),
// wtedy obowiazuje blokada jednego uzytkownika na raz.
function resolveDataDir() {
  if (process.env.DEBT_TRACKER_DATA_DIR) {
    return { dir: path.resolve(process.env.DEBT_TRACKER_DATA_DIR), shared: true }
  }
  // Wersja przenośna (portable): dane leza obok pliku .exe, np. na dysku sieciowym.
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return { dir: path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'DebtTrackerData'), shared: true }
  }
  return { dir: path.join(app.getPath('userData'), 'data'), shared: false }
}

function releaseLock() {
  if (lockHandle) {
    lockHandle.stop()
    dataLock.release(lockHandle.dir, lockHandle.session)
    lockHandle = null
  }
}

// Zwraca true, gdy mamy blokade i mozna otworzyc baze; false, gdy uzytkownik zrezygnowal.
function acquireLockOrGiveUp(dir) {
  fs.mkdirSync(dir, { recursive: true })
  const session = dataLock.createSession()

  for (;;) {
    const result = dataLock.tryAcquire(dir, session)
    if (result.ok) break

    const holder = result.holder || {}
    const seconds = Math.max(0, Math.round((result.ageMs || 0) / 1000))
    const choice = dialog.showMessageBoxSync({
      type: 'warning',
      title: 'Debt Tracker',
      message: 'Aplikacja jest teraz używana przez inną osobę',
      detail:
        `Aktualnie pracuje: ${holder.user || '?'} (komputer: ${holder.host || '?'})\n` +
        `Ostatni sygnał sprzed ${seconds} s.\n\n` +
        'Poczekaj, aż ta osoba zamknie aplikację, i spróbuj ponownie. ' +
        `Jeśli jej komputer się zawiesił, blokada wygaśnie sama po ${dataLock.STALE_MS / 1000} s bez sygnału.`,
      buttons: ['Spróbuj ponownie', 'Zamknij'],
      defaultId: 0,
      cancelId: 1
    })

    if (choice === 1) return false
  }

  const stop = dataLock.startHeartbeat(dir, session, () => {
    dialog.showErrorBox(
      'Debt Tracker',
      'Utracono blokadę bazy (długa przerwa w dostępie do dysku sieciowego lub inna osoba przejęła bazę).\n\n' +
      'Aplikacja zostanie zamknięta, żeby nie uszkodzić danych.'
    )
    app.exit(1)
  })

  lockHandle = { dir, session, stop }
  return true
}

function startBackend() {
  if (app.isPackaged) {
    const { dir, shared } = resolveDataDir()

    if (shared && !acquireLockOrGiveUp(dir)) {
      return false
    }

    process.env.DB_DATA_DIR = dir
    process.env.SERVE_CLIENT = '1'

    // Spakowana appka: backend biegnie w tym samym procesie co Electron
    // (ma wbudowany Node), więc appka nie wymaga osobnej instalacji Node.js
    // na komputerze użytkownika.
    server = require(path.join(__dirname, 'server', 'index.js'))
  } else {
    // Dev: prościej i bez ryzyka niezgodności ABI - odpalamy systemowym
    // Node.js, który deweloper i tak ma zainstalowany.
    backendProcess = spawn('node', [path.join(__dirname, 'server', 'index.js')], {
      stdio: 'inherit'
    })
  }

  return true
}

function stopBackend() {
  if (backendProcess) {
    backendProcess.kill()
    backendProcess = null
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800
  })
  // Tabela ma duzo kolumn - domyslnie otwieramy okno zmaksymalizowane.
  mainWindow.maximize()

  if (app.isPackaged) {
    // Front serwowany przez własny backend (ten sam origin co API, bez CORS).
    const url = 'http://localhost:3000'
    mainWindow.webContents.on('did-fail-load', () => {
      setTimeout(() => mainWindow.loadURL(url), 300)
    })
    mainWindow.loadURL(url)
  } else {
    mainWindow.loadURL('http://localhost:5173')
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  // Ta sama appka jest już uruchomiona na tym komputerze.
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    if (!startBackend()) {
      app.exit(0)
      return
    }

    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      }
    })
  })
}

app.on('window-all-closed', () => {
  // Na Macu tez konczymy po zamknieciu okna - inaczej blokada wspolnego folderu
  // zostalaby zajeta az do Cmd+Q.
  app.quit()
})

app.on('before-quit', () => {
  if (!quitting) {
    quitting = true
    try {
      if (server) server.backupNow()
    } catch (err) {
      console.error('Blad kopii zapasowej przy zamykaniu:', err)
    }
  }
  stopBackend()
})

app.on('will-quit', releaseLock)
process.on('exit', releaseLock)
