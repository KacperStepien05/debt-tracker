// Starts the backend on a fresh demo database filled with made-up people, charges and payments.
// The demo data lives in server/demo-data/ and is recreated on every run, real data is never touched.
//
// Usage (in server/):  npm run demo   - then start the client as usual (cd client && npm run dev)
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const dataDir = path.join(__dirname, '..', 'demo-data')
fs.rmSync(dataDir, { recursive: true, force: true })
process.env.DB_DATA_DIR = dataDir

// Loading the server creates the database schema and starts the API.
require('../index.js')

const Database = require('better-sqlite3')
const db = new Database(path.join(dataDir, 'debts.db'))
db.pragma('foreign_keys = ON')

const people = [
    {
        fullName: 'Anna Nowak', referenceNumber: 'KN/J/1/0101/2026/SPP',
        address: 'ul. Ogrodowa 12, 00-001 Warszawa', phone: '501 234 567', email: 'anna.nowak@example.com',
        paymentStatus: 'w_terminie', contractType: 'jednorazowa',
        charges: [['01.09.2026', 3000, 'usługa jednorazowa']],
        payments: [['15.09.2026', 1000, 'wpłata w kasie']]
    },
    {
        fullName: 'Piotr Wiśniewski', referenceNumber: 'KN/A/1/0102/2026/SPP',
        address: 'ul. Lipowa 3, 60-101 Poznań', phone: '602 345 678', email: 'p.wisniewski@example.com',
        paymentStatus: 'raty', contractType: 'abonament',
        charges: [
            ['01.08.2026', 500, 'abonament sierpień 2026'],
            ['01.09.2026', 500, 'abonament wrzesień 2026'],
            ['01.10.2026', 500, 'abonament październik 2026'],
            ['01.11.2026', 500, 'abonament listopad 2026']
        ],
        payments: [['05.08.2026', 500, ''], ['05.09.2026', 500, ''], ['06.10.2026', 500, '']]
    },
    {
        fullName: 'Katarzyna Wójcik', referenceNumber: 'SPP/BU/1',
        address: 'ul. Kwiatowa 8, 50-001 Wrocław', phone: '703 456 789', email: '',
        paymentStatus: 'zalega_windykacja', contractType: 'bez_umowy',
        notes: 'Kontakt telefoniczny 05.11 - obiecała wpłatę do połowy miesiąca.',
        charges: [['10.07.2026', 2500, 'zaległość z rozliczenia']],
        payments: []
    },
    {
        fullName: 'Tomasz Kamiński', referenceNumber: 'KN/J/1/0104/2026/SPP',
        address: 'ul. Leśna 4, 70-001 Szczecin', phone: '', email: 't.kaminski@example.com',
        paymentStatus: 'czarna_lista', contractType: 'jednorazowa',
        notes: 'Brak kontaktu od trzech miesięcy.',
        charges: [['15.05.2026', 4000, 'usługa jednorazowa']],
        payments: []
    },
    {
        fullName: 'Magdalena Lewandowska', referenceNumber: 'KN/A/1/0105/2026/SPP',
        address: 'ul. Słoneczna 21, 90-001 Łódź', phone: '804 567 890', email: 'm.lewandowska@example.com',
        paymentStatus: 'raty_harmonogram', contractType: 'abonament',
        charges: [['01.10.2026', 1800, '6 rat po 300 zł']],
        payments: [['20.10.2026', 300, 'rata 1/6']]
    },
    {
        fullName: 'Jan Kowalski', referenceNumber: 'KN/J/1/0106/2026/SPP',
        address: 'ul. Marszałkowska 10, 00-002 Warszawa', phone: '505 111 222', email: 'jan.kowalski@example.com',
        paymentStatus: 'w_terminie', contractType: 'jednorazowa',
        charges: [['01.06.2026', 1200, 'usługa jednorazowa']],
        payments: [['10.06.2026', 1200, 'całość']]
    },
    {
        fullName: 'Jan Kowalski', referenceNumber: 'SPP/BU/2',
        address: 'ul. Długa 5, 31-147 Kraków', phone: '606 333 444', email: '',
        paymentStatus: 'zalega_windykacja', contractType: 'bez_umowy',
        notes: 'Inna osoba niż Jan Kowalski z Warszawy.',
        charges: [['01.09.2026', 900, '']],
        payments: []
    },
    {
        fullName: 'Ewa Zielińska', referenceNumber: 'KN/A/1/0107/2026/SPP',
        address: '', phone: '', email: 'ewa.zielinska@example.com',
        paymentStatus: 'w_terminie', contractType: 'abonament',
        charges: [['01.10.2026', 150, 'abonament październik 2026'], ['01.11.2026', 150, 'abonament listopad 2026']],
        payments: [['03.10.2026', 150, '']]
    }
]

const insertPerson = db.prepare(`INSERT INTO uzytkownicy
    (id, full_name, reference_number, amount_due, address, phone, email, notes, payment_status, contract_type)
    VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`)
const insertCharge = db.prepare('INSERT INTO naleznosci (person_id, date, amount, description) VALUES (?, ?, ?, ?)')
const insertPayment = db.prepare('INSERT INTO tranzakcje (person_id, date, amount, description) VALUES (?, ?, ?, ?)')

db.transaction(() => {
    for (const p of people) {
        const id = crypto.randomUUID()
        insertPerson.run(id, p.fullName, p.referenceNumber, p.address, p.phone, p.email, p.notes ?? '', p.paymentStatus, p.contractType)
        p.charges.forEach(([date, amount, description]) => insertCharge.run(id, date, amount, description))
        p.payments.forEach(([date, amount, description]) => insertPayment.run(id, date, amount, description))
    }
    // Two "no contract" numbers are used above, so the next generated one is SPP/BU/3.
    db.prepare("INSERT INTO liczniki (klucz, wartosc) VALUES ('bez_umowy', 2)").run()
})()
db.close()

console.log(`Demo data loaded: ${people.length} people (${dataDir})`)
console.log('Sample statements to import: server/demo/statements/')
