# Debt Tracker

A desktop app for tracking debts and repayments, built as a real project for a small business.

The business was matching incoming bank transfers to people by hand, reading through PDF bank statements line by line. This app keeps a register of debtors and lets you import a bank statement PDF: it reads the transfers and assigns each one to the right person automatically, so the remaining balance of everyone is always up to date.

It works fully offline (Electron + local SQLite database). The user interface is in Polish, because that's who uses it.

> **Status: test version, in active development.** The app is currently being tested by the business, so you may still run into some bugs. I keep adding features and fixes based on their feedback.

## Screenshots

All data in the screenshots is made up (see [Try it with demo data](#try-it-with-demo-data)).

**Debtor register**
![Main table with the form for adding a person](docs/screenshots/main-table.jpg)

**Charges and payments of one person**
![Expanded row with the list of charges and payments](docs/screenshots/charges-and-payments.jpg)

**Notes**
![Notes popup](docs/screenshots/notes.jpg)

## Features

- **Debtor register** - name, reference number, address, phone, email, payment status, contract type and notes for each person
- **Charges and payments** - every person has a list of charges and a list of payments; the amount due and the remaining balance are calculated from them automatically
- **Bank statement import** - upload a PDF statement and transfers are matched to people by reference number, then by name or address
- **Unmatched transfers** - if a transfer matches nobody (or more than one person) the app doesn't guess, it puts it on a list to check manually and shows possible candidates
- **No duplicates** - importing the same statement twice doesn't add the same transfers again
- **Contracts** - upload a PDF contract for each person, preview or download it later
- **Auto-generated numbers** - people without a contract get an internal reference number (`SPP/BU/1`, `SPP/BU/2`, ...)
- **Filtering and sorting** in the main table
- **Automatic backups** of the database on every start and exit
- **Shared network folder mode** - a few people can use the same data from a network drive, one at a time

## Tech stack

- **Electron** - desktop app, packaged with electron-builder
- **React** + **Vite** + **Tailwind CSS** - frontend
- **Node.js** + **Express** - backend (REST API)
- **SQLite** (better-sqlite3) - database
- **pdf-parse** - reading text from bank statement PDFs

## Challenges and what I learned

This was my biggest project so far and most of the interesting problems were not the ones I expected.

- **Parsing PDFs is messy.** A PDF doesn't contain a table, only lines of text. Transfer titles can wrap onto several lines, page breaks cut transactions in half, and it turned out the bank also exports a second layout with an extra "balance" column, which broke my first parser. I rewrote it to find the amount line with a regular expression instead of relying on fixed positions, and I wrote a small tool (`server/dump-pdf.js`) that prints the raw text of a PDF so I could see what the parser actually gets.
- **Matching transfers safely.** My first idea was "find the name in the transfer title". Then I found real cases like two people with the same name, or titles with a short reference number that accidentally matched something else. I ended up with a step-by-step approach (reference number first, then name/address, then narrowing by address) and a rule that the app never guesses between two candidates.
- **Importing the same file twice.** Users will do it, so each transfer gets a SHA-256 fingerprint and duplicates are skipped.
- **Database changes without losing data.** Once the app was in use I couldn't just delete the database when I added a new column, so new columns are added on startup with `ALTER TABLE` and existing data stays untouched.
- **Packaging native modules.** `better-sqlite3` has to be compiled for Electron, the native module doesn't load from inside an asar archive, and the first build showed a white window because of relative paths. Getting a working installer took more time than some features.
- **Several users, no server.** The business wanted to use the app from a shared network drive before they have a real server. I made a simple file lock with a heartbeat: one person works at a time, others see who is using it, and the lock expires on its own if someone's computer crashes.

## What's next

The app is still evolving with feedback from the people testing it. Things I plan to work on:

- Split `App.jsx` into smaller components (it grew a lot)
- Add automated tests, especially for the PDF parser and transfer matching
- Move to a real multi-user server instead of the shared folder lock
- Code signing, so Windows and macOS stop showing security warnings
- TypeScript

## Running the project

You need Node.js (LTS). To build the Windows installer you also need Visual Studio Build Tools with C++ (to compile `better-sqlite3`).

Install dependencies:

```bash
npm install
cd client && npm install
cd ../server && npm install
```

Run in development (in a browser):

```bash
cd server && npm run dev    # API on http://localhost:3000
cd client && npm run dev    # app on http://localhost:5173
```

Or in the Electron window: start the client as above and run `npm start` in the root folder (Electron starts the backend itself, so don't run the server separately).

Build the app:

```bash
npm run dist
```

The installer and a portable `.exe` are created in the `release/` folder. A macOS `.dmg` has to be built on a Mac.

## Try it with demo data

The repository contains made-up demo data, so you can see the app working without any real records:

```bash
cd server && npm run demo   # starts the API on a fresh demo database with 8 fictional people
cd client && npm run dev    # open http://localhost:5173
```

Then click **Dodaj wyciąg (PDF)** and import the sample statements from `server/demo/statements/`. They are generated by `npm run demo:statements` and each transfer shows a different case:

- matched by reference number, by name, and by a "no contract" number in a title that wraps onto two lines
- two people named Jan Kowalski: one transfer is resolved by the sender's address, the other one is ambiguous and goes to the unmatched list with both candidates
- a transfer from someone who is not in the database
- a second statement in the layout with the extra "balance" column
- importing the same file again adds nothing (duplicates are skipped)

The demo database is recreated every time you run `npm run demo`.

## Project structure

```
├── main.js          Electron: data folder, single-user lock, starting the backend, window
├── dataLock.js      file lock for the shared folder mode
├── client/          React frontend
└── server/
    ├── index.js     API, PDF parser, transfer matching, backups
    ├── dump-pdf.js  helper that prints the raw text of a PDF
    └── demo/        demo database and sample statement generator
```

## Data and privacy

The app works with personal data, so no real data is in this repository - databases, PDF files and data folders are excluded in `.gitignore`. All names, addresses and bank statements in `server/demo/` are made up.

## License

Copyright (c) 2026 Kacper Stępień. All rights reserved. The code is shared here as part of my portfolio - see [LICENSE](LICENSE).
