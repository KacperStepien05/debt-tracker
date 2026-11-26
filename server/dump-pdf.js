// Narzedzie diagnostyczne: wypisuje surowy tekst z PDF-a tak, jak widzi go parser.
// Uzycie (w folderze server/):  node dump-pdf.js "C:\sciezka\do\wyciagu.pdf" > wynik.txt
const fs = require('fs')
const { PDFParse } = require('pdf-parse')

const file = process.argv[2]

if (!file) {
    console.error('Podaj sciezke do PDF-a: node dump-pdf.js "C:\\sciezka\\wyciag.pdf"')
    process.exit(1)
}

new PDFParse({ data: fs.readFileSync(file) })
    .getText()
    .then((result) => {
        result.text.split('\n').forEach((line, i) => console.log(`${i}\t${line}`))
    })
    .catch((err) => {
        console.error('Nie udalo sie odczytac PDF-a:', err.message)
        process.exit(1)
    })
