// Generates two sample bank statement PDFs with made-up transfers, for trying out the import.
// The PDFs only reproduce the text layout the parser expects - they are not real bank documents.
//
// Usage (in server/):  npm run demo:statements
const fs = require('fs')
const path = require('path')

// Polish letters are not in the standard PDF font encoding, so we map them to free byte codes.
const POLISH_GLYPHS = {
    'ą': 'aogonek', 'ć': 'cacute', 'ę': 'eogonek', 'ł': 'lslash', 'ń': 'nacute',
    'ś': 'sacute', 'ź': 'zacute', 'ż': 'zdotaccent', 'Ą': 'Aogonek', 'Ć': 'Cacute',
    'Ę': 'Eogonek', 'Ł': 'Lslash', 'Ń': 'Nacute', 'Ś': 'Sacute', 'Ź': 'Zacute', 'Ż': 'Zdotaccent'
}
const FIRST_CUSTOM_CODE = 128
const customCodes = Object.fromEntries(Object.keys(POLISH_GLYPHS).map((ch, i) => [ch, FIRST_CUSTOM_CODE + i]))
const latin1Codes = { 'ó': 0xf3, 'Ó': 0xd3 }

const encodeText = (text) => {
    const bytes = []
    for (const ch of text) {
        const code = customCodes[ch] ?? latin1Codes[ch] ?? ch.charCodeAt(0)
        if (code > 255) throw new Error(`Unsupported character: ${ch}`)
        if (ch === '(' || ch === ')' || ch === '\\') bytes.push(0x5c)
        bytes.push(code)
    }
    return Buffer.from(bytes).toString('latin1')
}

const LINES_PER_PAGE = 52
const LINE_HEIGHT = 14

// Takes blocks of lines (header, then one block per transfer) and never splits a block between pages.
const buildPdf = (blocks) => {
    const pages = [[]]
    for (const block of blocks) {
        if (pages.at(-1).length + block.length > LINES_PER_PAGE) pages.push([])
        pages.at(-1).push(...block)
    }

    const objects = []
    const add = (body) => { objects.push(body); return objects.length }

    const differences = Object.values(POLISH_GLYPHS).map((name) => `/${name}`).join(' ')
    const fontId = add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [${FIRST_CUSTOM_CODE} ${differences}] >> >>`)
    const pagesId = add(null) // filled in once the page ids are known

    const pageIds = pages.map((pageLines, pageIndex) => {
        const footer = `Strona ${pageIndex + 1}/${pages.length}`
        const text = [...pageLines, '', footer]
            .map((line) => `(${encodeText(line)}) Tj T*`)
            .join('\n')
        const stream = `BT /F1 10 Tf ${LINE_HEIGHT} TL 50 800 Td\n${text}\nET`
        const contentId = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`)
        return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`)
    })

    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
    const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`)

    let pdf = '%PDF-1.4\n'
    const offsets = objects.map((body, i) => {
        const offset = Buffer.byteLength(pdf, 'latin1')
        pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
        return offset
    })
    const xrefOffset = Buffer.byteLength(pdf, 'latin1')
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`

    return Buffer.from(pdf, 'latin1')
}

const formatMoney = (amount) => {
    const [whole, cents] = amount.toFixed(2).split('.')
    return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${cents} PLN`
}

const RECIPIENT = ['Na rachunek: 99 9999 9999 9999 9999 9999 9999', 'FIRMA DEMO SP. Z O.O.']

const buildStatement = (transfers, { withBalance }) => {
    const total = transfers.reduce((sum, t) => sum + t.amount, 0)
    let balance = 10000

    const header = [
        'DOKUMENT TESTOWY - DANE FIKCYJNE',
        'HISTORIA RACHUNKU',
        'Okres: od dnia do dnia 2026-11-01 2026-11-30',
        `Wpływy Liczba operacji: ${transfers.length} Suma wpływów: +${formatMoney(total)}`,
        'Zestawienie operacji',
        withBalance ? 'Data Opis Kwota Saldo po operacji' : 'Data Opis Kwota'
    ]

    const transferBlocks = transfers.map((t) => {
        balance += t.amount
        return [
            'Data operacji', t.date, 'Data księgowania', t.date, 'UZNANIE',
            `Z rachunku: ${t.account}`, ...t.sender,
            ...RECIPIENT,
            `Tytuł: ${t.title[0]}`, ...t.title.slice(1),
            withBalance ? `${formatMoney(t.amount)} ${formatMoney(balance)}` : formatMoney(t.amount)
        ]
    })
    return [header, ...transferBlocks]
}

// Each transfer shows a different matching case, using the people created by `npm run demo`.
const standardTransfers = [
    { // matched by the reference number in the title
        date: '2026-11-03', account: '11 1111 1111 1111 1111 1111 1101', amount: 500,
        sender: ['ANNA NOWAK', 'UL. OGRODOWA 12 00-001 WARSZAWA'],
        title: ['Wpłata KN/J/1/0101/2026/SPP']
    },
    { // matched by name
        date: '2026-11-05', account: '11 1111 1111 1111 1111 1111 1102', amount: 500,
        sender: ['PIOTR WIŚNIEWSKI', 'UL. LIPOWA 3 60-101 POZNAŃ'],
        title: ['rata za listopad']
    },
    { // two people called Jan Kowalski - resolved by the address in the sender data
        date: '2026-11-07', account: '11 1111 1111 1111 1111 1111 1103', amount: 250,
        sender: ['JAN KOWALSKI', 'UL. DŁUGA 5 31-147 KRAKÓW'],
        title: ['spłata zadłużenia']
    },
    { // Jan Kowalski again, but without an address - ambiguous, goes to the unmatched list
        date: '2026-11-10', account: '11 1111 1111 1111 1111 1111 1104', amount: 100,
        sender: ['JAN KOWALSKI'],
        title: ['wpłata']
    },
    { // nobody with this name - unmatched
        date: '2026-11-12', account: '11 1111 1111 1111 1111 1111 1105', amount: 80,
        sender: ['MAREK TESTOWY', 'UL. POLNA 7 80-001 GDAŃSK'],
        title: ['zwrot']
    },
    { // title wrapped over two lines, matched by an auto-generated "no contract" number
        date: '2026-11-14', account: '11 1111 1111 1111 1111 1111 1106', amount: 1200,
        sender: ['KATARZYNA WÓJCIK', 'UL. KWIATOWA 8 50-001 WROCŁAW'],
        title: ['SPP/BU/1 spłata częściowa', 'za październik i listopad 2026']
    }
]

// Second layout: the amount line also contains the balance after the transaction.
const balanceTransfers = [
    {
        date: '2026-11-18', account: '11 1111 1111 1111 1111 1111 1107', amount: 300,
        sender: ['MAGDALENA LEWANDOWSKA', 'UL. SŁONECZNA 21 90-001 ŁÓDŹ'],
        title: ['rata 2/6']
    },
    {
        date: '2026-11-20', account: '11 1111 1111 1111 1111 1111 1108', amount: 150,
        sender: ['EWA ZIELIŃSKA'],
        title: ['KN/A/1/0107/2026/SPP']
    },
    {
        date: '2026-11-24', account: '11 1111 1111 1111 1111 1111 1109', amount: 1000,
        sender: ['TOMASZ KAMIŃSKI', 'UL. LEŚNA 4 70-001 SZCZECIN'],
        title: ['część długu']
    }
]

const outDir = path.join(__dirname, 'statements')
fs.mkdirSync(outDir, { recursive: true })

const files = [
    ['statement-standard.pdf', buildStatement(standardTransfers, { withBalance: false })],
    ['statement-with-balance.pdf', buildStatement(balanceTransfers, { withBalance: true })]
]
for (const [name, blocks] of files) {
    fs.writeFileSync(path.join(outDir, name), buildPdf(blocks))
    console.log(`Created demo/statements/${name}`)
}
