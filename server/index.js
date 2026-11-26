const express = require('express')
const cors = require('cors')
const crypto = require('crypto')
const Database = require('better-sqlite3')
const path = require('path')
const fs = require('fs')
const multer = require('multer')
const { PDFParse } = require('pdf-parse')


const uploadStatement = multer({ storage: multer.memoryStorage() })

const dataDir = process.env.DB_DATA_DIR || path.join(__dirname, 'data')
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })

const contractsDir = path.join(dataDir, 'umowy')
if (!fs.existsSync(contractsDir)) fs.mkdirSync(contractsDir)

const upload = multer({
  storage: multer.diskStorage({
    destination: contractsDir,
    filename: (req, file, cb) => cb(null, `${req.params.id}.pdf`)
  })
})  

const db = new Database(path.join(dataDir, 'debts.db'))
db.pragma('foreign_keys = ON')
// Ustawienia bezpieczne dla bazy na dysku sieciowym: klasyczny dziennik (bez WAL, ktory
// na udzialach sieciowych jest zawodny), pelna synchronizacja zapisu, dluzsze czekanie na blokade.
db.pragma('journal_mode = DELETE')
db.pragma('synchronous = FULL')
db.pragma('busy_timeout = 10000')

const app = express()

app.use(cors({ origin: 'http://localhost:5173' }))
app.use(express.json())

if (process.env.SERVE_CLIENT) {
    app.use(express.static(path.join(__dirname, '..', 'client', 'dist')))
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

app.use('/uzytkownicy/:id', (req, res, next) => {
    if (!UUID_PATTERN.test(req.params.id)) {
        return res.status(400).json({ message: 'Nieprawidlowy identyfikator' })
    }
    next()
})


const PAYMENT_STATUSES = ['w_terminie', 'zalega_windykacja', 'czarna_lista', 'raty', 'raty_harmonogram']
const CONTRACT_TYPES = ['jednorazowa', 'abonament', 'bez_umowy']

app.post('/uzytkownicy', (req, res) => {
    const { fullName } = req.body
    const referenceNumber = (req.body.referenceNumber ?? '').trim()
    const address = (req.body.address ?? '').trim()
    const phone = (req.body.phone ?? '').trim()
    const email = (req.body.email ?? '').trim()
    const paymentStatus = req.body.paymentStatus ?? 'w_terminie'
    const contractType = req.body.contractType ?? 'bez_umowy'
    const id = crypto.randomUUID()

    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
        return res.status(400).json({ message: 'Nieprawidlowy status platnosci' })
    }
    if (!CONTRACT_TYPES.includes(contractType)) {
        return res.status(400).json({ message: 'Nieprawidlowy rodzaj umowy' })
    }

    // "Kwota nalezna" nie jest juz wpisywana recznie - liczy sie jako suma pozycji z Naleznosci
    // (kolumna amount_due zostaje w bazie z historycznych wzgledow, ale GET /uzytkownicy jej juz nie czyta).
    db.prepare('INSERT INTO uzytkownicy (id, full_name, reference_number, amount_due, address, phone, email, payment_status, contract_type) VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)')
    .run(id, fullName, referenceNumber, address, phone, email, paymentStatus, contractType)

    res.status(201).json({ id, fullName, referenceNumber, amountDue: 0, address, phone, email, paymentStatus, contractType })
})

app.get('/uzytkownicy', (req, res) => {
    const uzytkownicy = db.prepare(`SELECT u.id, u.full_name AS fullName, u.reference_number AS referenceNumber,
        COALESCE((SELECT SUM(amount) FROM naleznosci WHERE person_id = u.id), 0) AS amountDue,
        u.address AS address, u.phone AS phone, u.email AS email, u.notes AS notes,
        u.payment_status AS paymentStatus, u.contract_type AS contractType,
        COALESCE(SUM(t.amount), 0) AS amountPaid
        FROM uzytkownicy u LEFT JOIN tranzakcje t ON t.person_id = u.id GROUP BY u.id`).all()

    const withContracts = uzytkownicy.map((person) => ({
        ...person,
        hasContract: fs.existsSync(path.join(contractsDir, `${person.id}.pdf`))
    }))

    res.json(withContracts)
})


app.delete('/uzytkownicy/:id', (req, res) => {
    db.prepare('DELETE FROM uzytkownicy WHERE id = ?').run(req.params.id)

    const contractPath = path.join(contractsDir, `${req.params.id}.pdf`)
    if (fs.existsSync(contractPath)) fs.unlinkSync(contractPath)

    res.status(204).json({message: "Pomyslnie usunieto uzytkownika"})
})

app.put('/uzytkownicy/:id', (req, res) => {
    const id = req.params.id
    const current = db.prepare('SELECT full_name, reference_number, amount_due, address, phone, email, notes, payment_status, contract_type FROM uzytkownicy WHERE id = ?').get(id)

    // Pola pominiete w body (np. popup notatek wysyla tylko `notes`) zostaja bez zmian.
    const fullName = req.body.fullName ?? current.full_name
    const referenceNumber = req.body.referenceNumber ?? current.reference_number
    const amountDue = req.body.amountDue ?? current.amount_due
    const address = req.body.address ?? current.address
    const phone = req.body.phone ?? current.phone
    const email = req.body.email ?? current.email
    const notes = req.body.notes ?? current.notes
    const paymentStatus = req.body.paymentStatus ?? current.payment_status
    const contractType = req.body.contractType ?? current.contract_type

    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
        return res.status(400).json({ message: 'Nieprawidlowy status platnosci' })
    }
    if (!CONTRACT_TYPES.includes(contractType)) {
        return res.status(400).json({ message: 'Nieprawidlowy rodzaj umowy' })
    }

    db.prepare('UPDATE uzytkownicy SET full_name = ?, reference_number = ?, amount_due = ?, address = ?, phone = ?, email = ?, notes = ?, payment_status = ?, contract_type = ? WHERE id = ?')
    .run(fullName, referenceNumber, amountDue, address, phone, email, notes, paymentStatus, contractType, id)

    res.status(200).json({ id, fullName, referenceNumber, amountDue, address, phone, email, notes, paymentStatus, contractType })
})


// Numer referencyjny dla osob bez formalnej umowy (format SPP/BU/<kolejny numer>, numer tylko rosnie)
app.get('/kolejny-numer-bez-umowy', (req, res) => {
    const row = db.prepare('SELECT wartosc FROM liczniki WHERE klucz = ?').get('bez_umowy')
    const next = (row ? row.wartosc : 0) + 1

    db.prepare('INSERT INTO liczniki (klucz, wartosc) VALUES (?, ?) ON CONFLICT(klucz) DO UPDATE SET wartosc = ?')
    .run('bez_umowy', next, next)

    res.json({ referenceNumber: `SPP/BU/${next}` })
})




app.post('/uzytkownicy/:id/tranzakcje', (req, res) => {
    const personId = req.params.id
    const { date, amount } = req.body
    const description = (req.body.description ?? '').trim()

    const result = db.prepare('INSERT INTO tranzakcje (person_id, date, amount, description) VALUES (?, ?, ?, ?)')
    .run(personId, date, amount, description)

    res.status(201).json({ id: result.lastInsertRowid, personId, date, amount, description })
})


app.get('/uzytkownicy/:id/tranzakcje', (req, res) => {
    const personId = req.params.id

    const result = db.prepare('SELECT * from tranzakcje WHERE person_id = ? ORDER BY date ASC, id ASC').all(personId)

    res.json(result)
})

app.delete('/tranzakcje/:id', (req, res) => {
    db.prepare('DELETE FROM tranzakcje WHERE id = ?').run(req.params.id)
    res.status(204).send({message: "Pomyslnie usunieto tranzakcje"})
})


// Naleznosci - zaplanowane/naliczone obciazenia osoby (odrebne od "tranzakcje", ktore sa wplatami)
app.post('/uzytkownicy/:id/naleznosci', (req, res) => {
    const personId = req.params.id
    const { date, amount } = req.body
    const description = (req.body.description ?? '').trim()

    const result = db.prepare('INSERT INTO naleznosci (person_id, date, amount, description) VALUES (?, ?, ?, ?)')
    .run(personId, date, amount, description)

    res.status(201).json({ id: result.lastInsertRowid, personId, date, amount, description })
})

app.get('/uzytkownicy/:id/naleznosci', (req, res) => {
    const personId = req.params.id

    const result = db.prepare('SELECT * from naleznosci WHERE person_id = ? ORDER BY date ASC, id ASC').all(personId)

    res.json(result)
})

app.delete('/naleznosci/:id', (req, res) => {
    db.prepare('DELETE FROM naleznosci WHERE id = ?').run(req.params.id)
    res.status(204).send({message: "Pomyslnie usunieto naleznosc"})
})





app.post('/uzytkownicy/:id/umowa', upload.single('umowa'), (req, res) => {
    res.status(201).json({ message: 'Umowa zapisana' })
})

app.get('/uzytkownicy/:id/umowa', (req, res) => {
    const filePath = path.join(contractsDir, `${req.params.id}.pdf`)

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Brak umowy dla tej osoby' })
    }

    if (req.query.download) {
        res.download(filePath)
    } else {
        res.sendFile(filePath)
    }
})

app.delete('/uzytkownicy/:id/umowa', (req, res) => {
    const filePath = path.join(contractsDir, `${req.params.id}.pdf`)

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ message: 'Brak umowy dla tej osoby' })
    }

    fs.unlinkSync(filePath)
    res.status(204).send()
})




app.post('/wyciagi', uploadStatement.single('wyciag'), async (req, res) => {
    const parser = new PDFParse({ data: req.file.buffer })
    const result = await parser.getText()

    const transactions = partOfTransaction(result)
    const people = db.prepare('SELECT * FROM uzytkownicy').all()

    const unmatched = []
    let matchedCount = 0
    let duplicateCount = 0

    const alreadyImported = db.prepare(
        'SELECT 1 FROM tranzakcje WHERE source_hash = ? UNION ALL SELECT 1 FROM niedopasowane_przelewy WHERE source_hash = ?'
    )
    const insertMatched = db.prepare('INSERT INTO tranzakcje (person_id, date, amount, source_hash) VALUES (?, ?, ?, ?)')
    const insertUnmatched = db.prepare('INSERT INTO niedopasowane_przelewy (date, sender_info, title, amount, candidates, source_hash) VALUES (?, ?, ?, ?, ?, ?)')

    const occurrences = new Map()

    const importAll = db.transaction(() => {
        for (const transaction of transactions) {
            const base = [transaction.date, normalize(transaction.senderInfo), normalize(transaction.title), transaction.amount].join('|')
            const occurrence = occurrences.get(base) || 0
            occurrences.set(base, occurrence + 1)
            const hash = crypto.createHash('sha256').update(`${base}|${occurrence}`).digest('hex')

            if (alreadyImported.get(hash, hash)) {
                duplicateCount++
                continue
            }

            // Nie rozpoznano kwoty albo kwota nie jest dodatnia (np. zmieniony uklad kolumn w PDF):
            // nie ksiegujemy jako wplaty, tylko oddajemy do recznego sprawdzenia.
            if (!(transaction.amount > 0)) {
                const flagged = { ...transaction, title: `[SPRAWDŹ KWOTĘ] ${transaction.title}`, amount: Number.isFinite(transaction.amount) ? transaction.amount : 0 }
                insertUnmatched.run(flagged.date, flagged.senderInfo, flagged.title, flagged.amount, '', hash)
                unmatched.push(flagged)
                continue
            }

            const { match, candidates } = matchPerson(transaction, people)

            if (match) {
                insertMatched.run(match.id, transaction.date, transaction.amount, hash)
                matchedCount++
            } else {
                const candidateNames = candidates.map((p) => `${p.full_name} (${p.reference_number})`).join(', ')
                insertUnmatched.run(transaction.date, transaction.senderInfo, transaction.title, transaction.amount, candidateNames, hash)
                unmatched.push(transaction)
            }
        }
    })
    importAll()

    res.json({ matchedCount, unmatched, duplicateCount })
})

app.get('/niedopasowane', (req, res) => {
    const rows = db.prepare('SELECT id, date, sender_info AS senderInfo, title, amount, candidates FROM niedopasowane_przelewy ORDER BY id DESC').all()
    res.json(rows)
})

app.delete('/niedopasowane/:id', (req, res) => {
    db.prepare('DELETE FROM niedopasowane_przelewy WHERE id = ?').run(req.params.id)
    res.status(204).send()
})



const partOfTransaction = (data) => {
    const lines = data.text.split('\n').map(line => line.trim())
    const startIndexes = lines.map((line, i) => line === 'Data operacji' ? i : null)
    .filter(i => i !== null)
    const chunks = startIndexes.map((start, i) => {
        const end = startIndexes[i + 1] || lines.length
        return lines.slice(start, end)
    })
    // Linia z kwota: "300,00 PLN" albo (wyciag z kolumna "Saldo po operacji")
    // "600,00 PLN 12 345,67 PLN" - kwota operacji, potem saldo. Liczy sie pierwsza kwota.
    const MONEY = '[+-]?\\d[\\d\\s]*,\\d{2}\\s*PLN'
    const AMOUNT_LINE_PATTERN = new RegExp(`^(${MONEY})(?:\\s+${MONEY})*$`)

    return chunks.map((chunk) => {
        const date = chunk[1]

        const zIndex = chunk.findIndex(line => line.startsWith('Z rachunku:'))
        const naIndex = chunk.findIndex(line => line.startsWith('Na rachunek:'))
        const titleIndex = chunk.findIndex(line => line.startsWith('Tytuł:'))
        const amountIndex = chunk.findIndex((line, i) => i > titleIndex && AMOUNT_LINE_PATTERN.test(line))

        const senderInfo = chunk.slice(zIndex + 1, naIndex).join(' ')
        const title = titleIndex === -1
            ? ''
            : chunk
                .slice(titleIndex, amountIndex === -1 ? undefined : amountIndex)
                .join(' ')
                .replace('Tytuł:', '')
                .trim()

        // null = nie rozpoznano kwoty (import oznaczy taki przelew do recznego sprawdzenia)
        const amountMatch = amountIndex === -1 ? null : chunk[amountIndex].match(AMOUNT_LINE_PATTERN)
        const amount = amountMatch
            ? Number(amountMatch[1].replace('PLN', '').replace(/\s/g, '').replace(',', '.'))
            : null

        return { date, senderInfo, title, amount }
    })
}


const POLISH_DIACRITICS = {
    'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n',
    'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z'
}

const normalize = (str) => str
    .toLowerCase()
    .replace(/[ąćęłńóśźż]/g, (char) => POLISH_DIACRITICS[char])
    .replace(/[^a-z0-9]/gi, '')

// Klucz krotszy niz 4 znaki po normalizacji (np. "A1", albo adres "-" -> "") moglby pasowac
// przypadkiem do dowolnego przelewu, wiec takiego klucza nie uzywamy do dopasowania.
const MIN_KEY_LENGTH = 4
const contains = (text, key) => key.length >= MIN_KEY_LENGTH && text.includes(key)

const matchPerson = (transaction, people) => {
    const normalizedTitle = normalize(transaction.title)
    const normalizedSender = normalize(transaction.senderInfo)

    const byReference = people.filter((person) =>
        contains(normalizedTitle, normalize(person.reference_number))
    )
    if (byReference.length === 1) return { match: byReference[0], candidates: [] }
    if (byReference.length > 1) return { match: null, candidates: byReference }

    const byNameOrAddress = people.filter((person) => {
        const normalizedName = normalize(person.full_name)
        const normalizedAddress = normalize(person.address)

        return contains(normalizedTitle, normalizedName)
            || contains(normalizedSender, normalizedName)
            || contains(normalizedSender, normalizedAddress)
    })
    if (byNameOrAddress.length === 1) return { match: byNameOrAddress[0], candidates: [] }

    if (byNameOrAddress.length > 1) {
        const narrowedByAddress = byNameOrAddress.filter((person) =>
            contains(normalizedSender, normalize(person.address))
        )
        if (narrowedByAddress.length === 1) return { match: narrowedByAddress[0], candidates: [] }

        return { match: null, candidates: byNameOrAddress }
    }

    return { match: null, candidates: [] }
}



db.exec(`CREATE TABLE IF NOT EXISTS uzytkownicy (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        reference_number TEXT NOT NULL,
        amount_due REAL NOT NULL,
        address TEXT NOT NULL
    )`)

try {
    db.exec(`ALTER TABLE uzytkownicy ADD COLUMN notes TEXT DEFAULT ''`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

try {
    db.exec(`ALTER TABLE uzytkownicy ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'w_terminie'`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

try {
    db.exec(`ALTER TABLE uzytkownicy ADD COLUMN contract_type TEXT NOT NULL DEFAULT 'bez_umowy'`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

try {
    db.exec(`ALTER TABLE uzytkownicy ADD COLUMN phone TEXT DEFAULT ''`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

try {
    db.exec(`ALTER TABLE uzytkownicy ADD COLUMN email TEXT DEFAULT ''`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

db.exec(`CREATE TABLE IF NOT EXISTS tranzakcje (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_id TEXT NOT NULL REFERENCES uzytkownicy(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        amount REAL NOT NULL
    )`)

try {
    db.exec(`ALTER TABLE tranzakcje ADD COLUMN description TEXT DEFAULT ''`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

db.exec(`CREATE TABLE IF NOT EXISTS naleznosci (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_id TEXT NOT NULL REFERENCES uzytkownicy(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        description TEXT DEFAULT ''
    )`)

db.exec(`CREATE TABLE IF NOT EXISTS liczniki (
        klucz TEXT PRIMARY KEY,
        wartosc INTEGER NOT NULL DEFAULT 0
    )`)

db.exec(`CREATE TABLE IF NOT EXISTS niedopasowane_przelewy (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        sender_info TEXT NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL
    )`)

try {
    db.exec(`ALTER TABLE niedopasowane_przelewy ADD COLUMN candidates TEXT`)
} catch (err) {
    // kolumna juz istnieje z poprzedniego uruchomienia - ignorujemy
}

for (const table of ['tranzakcje', 'niedopasowane_przelewy']) {
    try {
        db.exec(`ALTER TABLE ${table} ADD COLUMN source_hash TEXT`)
    } catch (err) {
        // kolumna juz istnieje - ignorujemy
    }
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_source_hash ON ${table}(source_hash)`)
}

const backupsDir = path.join(dataDir, 'backups')
fs.mkdirSync(backupsDir, { recursive: true })

const MAX_BACKUPS = 30

// Synchroniczna kopia calej bazy (VACUUM INTO) - dzieki temu mozna ja zrobic tez przy zamykaniu appki.
const backupNow = () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const target = path.join(backupsDir, `debts-${stamp}.db`)
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`)

    const files = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.db')).sort()
    files.slice(0, -MAX_BACKUPS).forEach((f) => fs.unlinkSync(path.join(backupsDir, f)))
}

try {
    backupNow()
} catch (err) {
    console.error('Blad kopii zapasowej:', err)
}

module.exports = { backupNow, partOfTransaction, matchPerson }





const PORT = process.env.PORT || 3000
app.listen(PORT, '127.0.0.1', () => console.log(`Server running on http://localhost:${PORT}`))