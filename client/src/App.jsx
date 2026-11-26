import { useState, useEffect, Fragment } from 'react'

function formatPLN(amount) {
  return `${Number(amount).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} zł`
}

const PAYMENT_STATUSES = [
  { value: 'w_terminie', label: 'W terminie', className: 'border-emerald-600/50 bg-emerald-50 text-emerald-800' },
  { value: 'zalega_windykacja', label: 'Zalega - windykacja', className: 'border-red-600/50 bg-red-50 text-red-800' },
  { value: 'czarna_lista', label: 'Czarna lista', className: 'border-black bg-black text-white' },
  { value: 'raty', label: 'Raty', className: 'border-yellow-500 bg-yellow-200 text-yellow-900' },
  { value: 'raty_harmonogram', label: 'Raty - harmonogram', className: 'border-yellow-600 bg-yellow-300 text-yellow-950' }
]

const CONTRACT_TYPES = [
  { value: 'jednorazowa', label: 'Jednorazowa' },
  { value: 'abonament', label: 'Abonament' },
  { value: 'bez_umowy', label: 'Bez umowy' }
]

function App() {
  // ARRAY FOR ALL PEOPLE IN FORM
  const [people, setPeople] = useState([])

  // DATA FOR SETTING UP FORM
  const [fullName, setFullName] = useState("")
  const [referenceNumber, setReferenceNumber] = useState("")
  const [address, setAddress] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [contractType, setContractType] = useState("bez_umowy")

  const [expandedId, setExpandedId] = useState(null)
  const [contractMenuId, setContractMenuId] = useState(null)

  // ON SUBMITING FORM
const fetchPeople = () => {
  return fetch('http://localhost:3000/uzytkownicy')
    .then((res) => res.json())
    .then((data) => setPeople(data))
}

useEffect(() => {
  fetchPeople()
}, [])

const handleSubmit = async (e) => {
  e.preventDefault()

  // Numer referencyjny jest opcjonalny. Jesli zostal pusty, a rodzaj umowy to "Bez umowy"
  // (np. dlatego, ze to wartosc domyslna i nikt nie dotknal listy rozwijanej), dogenerowujemy
  // go dopiero teraz - tak samo jak przy recznym wybraniu tej opcji w liscie.
  let finalReferenceNumber = referenceNumber
  if (!finalReferenceNumber.trim() && contractType === 'bez_umowy') {
    const res = await fetch('http://localhost:3000/kolejny-numer-bez-umowy')
    const data = await res.json()
    finalReferenceNumber = data.referenceNumber
  }

  await fetch('http://localhost:3000/uzytkownicy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName, referenceNumber: finalReferenceNumber, address, phone, email, contractType })
  })

  await fetchPeople()

  setFullName("")
  setReferenceNumber("")
  setAddress("")
  setPhone("")
  setEmail("")
  setContractType("bez_umowy")
}


// Przy wyborze rodzaju umowy "Bez umowy" (tylko w formularzu dodawania nowej osoby) serwer generuje
// kolejny wewnetrzny numer w formacie SPP/BU/<x> i wstawia go od razu do pola Numer referencyjny.
const handleContractTypeSelect = async (value) => {
  setContractType(value)

  if (value === 'bez_umowy') {
    const res = await fetch('http://localhost:3000/kolejny-numer-bez-umowy')
    const data = await res.json()
    setReferenceNumber(data.referenceNumber)
  }
}


// FUNCTION FOR DELETING ROW
  const handleDelete = async (id, name) => {
    if (!window.confirm(`Usunąć osobę: ${name}? Wraz z nią usunięte zostaną wszystkie jej przelewy i umowa. Tej operacji nie można cofnąć.`)) return

    await fetch(`http://localhost:3000/uzytkownicy/${id}`, { method: 'DELETE' })
    await fetchPeople()
  }



// VARIABLES TO EDIT SELECTED ROW
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({ fullName: '', referenceNumber: '', address: '', phone: '', email: '' })


// FUNCTION FOR SAVING EDITED ROW
  const handleSave = async () => {
    await fetch(`http://localhost:3000/uzytkownicy/${editingId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editForm)
    })

    await fetchPeople()
    setEditingId(null)
  }


// FUNCTION FOR CHANGING PAYMENT STATUS (saves immediately, PUT sends only this field)
  const handleStatusChange = async (id, newStatus) => {
    await fetch(`http://localhost:3000/uzytkownicy/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentStatus: newStatus })
    })

    await fetchPeople()
  }


// FUNCTION FOR CHANGING CONTRACT TYPE (saves immediately, PUT sends only this field)
  const handleContractTypeChange = async (id, newType) => {
    await fetch(`http://localhost:3000/uzytkownicy/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contractType: newType })
    })

    await fetchPeople()
  }


// VARIABLES + FUNCTION FOR ADDING A TRANSACTION TO EXPANDED PERSON
  const [transactions, setTransactions] = useState([])

  const fetchTransactions = (personId) => {
    return fetch(`http://localhost:3000/uzytkownicy/${personId}/tranzakcje`)
      .then((res) => res.json())
      .then((data) => setTransactions(data))
  }

  useEffect(() => {
    if (expandedId) {
      fetchTransactions(expandedId)
    }
  }, [expandedId])


  const [newTransaction, setNewTransaction] = useState({ date: '', amount: '', description: '' })

  const handleAddTransaction = async (personId) => {
    if (!newTransaction.date || !newTransaction.amount) return

    await fetch(`http://localhost:3000/uzytkownicy/${personId}/tranzakcje`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newTransaction)
    })

    await fetchTransactions(personId)
    await fetchPeople()
    setNewTransaction({ date: '', amount: '', description: '' })
  }


  const handleDeleteTransaction = async (transactionId, transactionLabel) => {
    if (!window.confirm(`Usunąć przelew: ${transactionLabel}? Tej operacji nie można cofnąć.`)) return

    await fetch(`http://localhost:3000/tranzakcje/${transactionId}`, { method: 'DELETE' })
    await fetchTransactions(expandedId)
    await fetchPeople()
  }


  // VARIABLES + FUNCTION FOR ADDING A NALEZNOSC (charge) TO EXPANDED PERSON
  const [charges, setCharges] = useState([])

  const fetchCharges = (personId) => {
    return fetch(`http://localhost:3000/uzytkownicy/${personId}/naleznosci`)
      .then((res) => res.json())
      .then((data) => setCharges(data))
  }

  useEffect(() => {
    if (expandedId) {
      fetchCharges(expandedId)
    }
  }, [expandedId])

  const [newCharge, setNewCharge] = useState({ date: '', amount: '', description: '' })

  const handleAddCharge = async (personId) => {
    if (!newCharge.date || !newCharge.amount) return

    await fetch(`http://localhost:3000/uzytkownicy/${personId}/naleznosci`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newCharge)
    })

    await fetchCharges(personId)
    await fetchPeople() // Kwota nalezna liczy sie z sumy naleznosci - trzeba odswiezyc liste osob
    setNewCharge({ date: '', amount: '', description: '' })
  }

  const handleDeleteCharge = async (chargeId, chargeLabel) => {
    if (!window.confirm(`Usunąć należność: ${chargeLabel}? Tej operacji nie można cofnąć.`)) return

    await fetch(`http://localhost:3000/naleznosci/${chargeId}`, { method: 'DELETE' })
    await fetchCharges(expandedId)
    await fetchPeople()
  }

  const handleUploadContract = async (personId, file) => {
    const formData = new FormData()
    formData.append('umowa', file)

    await fetch(`http://localhost:3000/uzytkownicy/${personId}/umowa`, {
      method: 'POST',
      body: formData
    })

    await fetchPeople()
  }

  const handleDeleteContract = async (personId, personName) => {
    if (!window.confirm(`Usunąć umowę przypisaną do: ${personName}? Tej operacji nie można cofnąć.`)) return

    await fetch(`http://localhost:3000/uzytkownicy/${personId}/umowa`, { method: 'DELETE' })
    await fetchPeople()
  }

  // POPUP Z NOTATKAMI OSOBY
  const [notesPerson, setNotesPerson] = useState(null)
  const [notesDraft, setNotesDraft] = useState('')

  const openNotes = (person) => {
    setNotesPerson(person)
    setNotesDraft(person.notes || '')
  }

  const handleSaveNotes = async () => {
    await fetch(`http://localhost:3000/uzytkownicy/${notesPerson.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: notesDraft })
    })
    await fetchPeople()
    setNotesPerson(null)
  }

  const [statementResult, setStatementResult] = useState(null)
  const [uploadingStatement, setUploadingStatement] = useState(false)

  const [unmatchedTransactions, setUnmatchedTransactions] = useState([])

  const fetchUnmatched = () => {
    return fetch('http://localhost:3000/niedopasowane')
      .then((res) => res.json())
      .then((data) => setUnmatchedTransactions(data))
  }

  useEffect(() => {
    fetchUnmatched()
  }, [])

  const handleDeleteUnmatched = async (id, label) => {
    if (!window.confirm(`Usunąć niedopasowany przelew: ${label}? Tej operacji nie można cofnąć.`)) return

    await fetch(`http://localhost:3000/niedopasowane/${id}`, { method: 'DELETE' })
    await fetchUnmatched()
  }

  const handleUploadStatement = async (file) => {
    setUploadingStatement(true)
    setStatementResult(null)

    const formData = new FormData()
    formData.append('wyciag', file)

    const res = await fetch('http://localhost:3000/wyciagi', {
      method: 'POST',
      body: formData
    })
    const data = await res.json()

    setStatementResult(data)
    setUploadingStatement(false)
    await fetchPeople()
    await fetchUnmatched()
  }

    
  const [nameFilter, setNameFilter] = useState('')
  const [showNameFilter, setShowNameFilter] = useState(false)

  const [refFilter, setRefFilter] = useState('')
  const [showRefFilter, setShowRefFilter] = useState(false)

  const [addressFilter, setAddressFilter] = useState('')
  const [showAddressFilter, setShowAddressFilter] = useState(false)

  const [phoneFilter, setPhoneFilter] = useState('')
  const [showPhoneFilter, setShowPhoneFilter] = useState(false)

  const [emailFilter, setEmailFilter] = useState('')
  const [showEmailFilter, setShowEmailFilter] = useState(false)

  const [statusFilter, setStatusFilter] = useState('')
  const [showStatusFilter, setShowStatusFilter] = useState(false)

  const [contractTypeFilter, setContractTypeFilter] = useState('')
  const [showContractTypeFilter, setShowContractTypeFilter] = useState(false)

  const [sortConfig, setSortConfig] = useState({ column: null, direction: 'asc' })

  const handleSort = (column) => {
    setSortConfig((prev) =>
      prev.column === column
        ? { column, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { column, direction: 'asc' }
    )
  }

  const visiblePeople = people
    .filter((person) =>
      person.fullName.toLowerCase().includes(nameFilter.toLowerCase()) &&
      person.referenceNumber.toLowerCase().includes(refFilter.toLowerCase()) &&
      person.address.toLowerCase().includes(addressFilter.toLowerCase()) &&
      (person.phone || '').toLowerCase().includes(phoneFilter.toLowerCase()) &&
      (person.email || '').toLowerCase().includes(emailFilter.toLowerCase()) &&
      (statusFilter === '' || person.paymentStatus === statusFilter) &&
      (contractTypeFilter === '' || person.contractType === contractTypeFilter)
    )
    .sort((a, b) => {
      if (!sortConfig.column) return 0
      const getValue = (p) => sortConfig.column === 'remaining' ? p.amountDue - p.amountPaid : p[sortConfig.column]
      const diff = getValue(a) - getValue(b)
      return sortConfig.direction === 'asc' ? diff : -diff
    })

  const inputClass = "rounded-md border border-parchment bg-cream px-3 py-2 text-sm text-navy-deep placeholder:text-navy-deep/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30"
  const editInputClass = "w-full rounded border border-gold/60 bg-white px-2 py-1 text-sm text-navy-deep focus:outline-none focus:ring-1 focus:ring-gold"




  return (
    <div className="min-h-screen bg-cream px-6 py-10">
      <div className="mx-auto max-w-[1700px]">
        <h1 className="mb-8 border-b-2 border-gold pb-4 font-serif text-3xl font-semibold tracking-tight text-navy-blue">
          Rozliczenie Wierzytelności
        </h1>

        <form
          onSubmit={handleSubmit}
          className="mb-8 grid grid-cols-1 gap-4 rounded-lg border border-parchment bg-white p-6 shadow-sm sm:grid-cols-3 sm:items-end"
        >
          <div className="flex flex-col gap-1">
            <label htmlFor="fullName" className="text-sm font-medium text-navy-blue">
              Imię i nazwisko
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              id='fullName'
              required
              placeholder='Jan Kowalski'
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="referenceNumber" className="text-sm font-medium text-navy-deep">
              Numer referencyjny (opcjonalnie)
            </label>
            <input
              type="text"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              id='referenceNumber'
              placeholder='KRA/142/2026/AZ - lub zostaw puste przy "Bez umowy"'
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="address" className="text-sm font-medium text-navy-deep">
              Adres (opcjonalnie)
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              id='address'
              placeholder='Przykładowa 5, 00-000 Warszawa'
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="phone" className="text-sm font-medium text-navy-deep">
              Telefon (opcjonalnie)
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              id='phone'
              placeholder='600 123 456'
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="email" className="text-sm font-medium text-navy-deep">
              Email (opcjonalnie)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              id='email'
              placeholder='jan.kowalski@example.com'
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="contractType" className="text-sm font-medium text-navy-deep">
              Rodzaj umowy
            </label>
            <select
              value={contractType}
              onChange={(e) => handleContractTypeSelect(e.target.value)}
              id='contractType'
              className={inputClass}
            >
              {CONTRACT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="rounded-md bg-navy px-5 py-2 text-sm font-medium text-cream transition hover:bg-navy-deep sm:col-span-3 sm:w-fit sm:justify-self-end"
          >
            Dodaj osobę
          </button>
        </form>

        <div className="mb-6">
          <label className="inline-block cursor-pointer rounded-md border border-gold px-4 py-2 text-sm font-medium text-navy-deep transition hover:bg-gold/10">
            {uploadingStatement ? 'Przetwarzanie wyciągu…' : 'Dodaj wyciąg (PDF)'}
            <input
              type="file"
              accept="application/pdf"
              disabled={uploadingStatement}
              onChange={(e) => e.target.files[0] && handleUploadStatement(e.target.files[0])}
              className="hidden"
            />
          </label>

          {statementResult && (
            <p className="mt-3 text-sm font-medium text-emerald-700">
              Dopasowane przelewy: {statementResult.matchedCount}
            </p>
          )}

          {statementResult && statementResult.duplicateCount > 0 && (
            <p className="mt-1 text-sm font-medium text-amber-700">
              Pominięte (już zaimportowane wcześniej): {statementResult.duplicateCount}
            </p>
          )}

          {unmatchedTransactions.length > 0 && (
            <div className="mt-3 rounded-lg border border-parchment bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-deep/60">
                Niedopasowane przelewy ({unmatchedTransactions.length}) - do ręcznego przejrzenia
              </p>
              <ul className="mt-1 divide-y divide-parchment text-xs text-navy-deep/70">
                {unmatchedTransactions.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3 py-1.5">
                    <span>
                      {t.date} - {formatPLN(t.amount)} - <span className="italic">{t.title}</span>
                      <br />
                      <span className="text-navy-deep/50">Nadawca: {t.senderInfo}</span>
                      {t.candidates && (
                        <>
                          <br />
                          <span className="font-medium text-amber-700">Możliwi kandydaci: {t.candidates}</span>
                        </>
                      )}
                    </span>
                    <button
                      onClick={() => handleDeleteUnmatched(t.id, `${t.date} - ${formatPLN(t.amount)} - ${t.title}`)}
                      className="shrink-0 rounded px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      Usuń
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-parchment shadow-sm">
          <table className="w-full min-w-[1400px] border-collapse text-sm">
            <thead className="bg-navy text-cream">
              <tr>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">Akcje</th>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Osoba
                    <button onClick={() => setShowNameFilter(!showNameFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showNameFilter && (
                    <input
                      type="text"
                      value={nameFilter}
                      onChange={(e) => setNameFilter(e.target.value)}
                      placeholder="Szukaj..."
                      className="mt-1 w-full rounded border border-parchment px-2 py-1 text-xs font-normal text-white"
                    />
                  )}
                </th>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Numer referencyjny
                    <button onClick={() => setShowRefFilter(!showRefFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showRefFilter && (
                    <input
                      type="text"
                      value={refFilter}
                      onChange={(e) => setRefFilter(e.target.value)}
                      placeholder="Szukaj..."
                      className="mt-1 w-full rounded border border-parchment px-2 py-1 text-xs font-normal text-white"
                    />
                  )}
                </th>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Adres
                    <button onClick={() => setShowAddressFilter(!showAddressFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showAddressFilter && (
                    <input
                      type="text"
                      value={addressFilter}
                      onChange={(e) => setAddressFilter(e.target.value)}
                      placeholder="Szukaj..."
                      className="mt-1 w-full rounded border border-parchment px-2 py-1 text-xs font-normal text-white"
                    />
                  )}
                </th>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Telefon
                    <button onClick={() => setShowPhoneFilter(!showPhoneFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showPhoneFilter && (
                    <input
                      type="text"
                      value={phoneFilter}
                      onChange={(e) => setPhoneFilter(e.target.value)}
                      placeholder="Szukaj..."
                      className="mt-1 w-full rounded border border-parchment px-2 py-1 text-xs font-normal text-white"
                    />
                  )}
                </th>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Email
                    <button onClick={() => setShowEmailFilter(!showEmailFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showEmailFilter && (
                    <input
                      type="text"
                      value={emailFilter}
                      onChange={(e) => setEmailFilter(e.target.value)}
                      placeholder="Szukaj..."
                      className="mt-1 w-full rounded border border-parchment px-2 py-1 text-xs font-normal text-white"
                    />
                  )}
                </th>
                <th scope="col" className="px-4 py-3 text-center font-serif font-medium">
                  <button onClick={() => handleSort('amountDue')} className="flex w-full items-center justify-center gap-1.5">
                    Kwota należna
                    <span className="text-base leading-none">
                      {sortConfig.column === 'amountDue' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </button>
                </th>
                <th scope='col' className="px-4 py-3 text-center font-serif font-medium">
                  <button onClick={() => handleSort('remaining')} className="flex w-full items-center justify-center gap-1.5">
                    Pozostało do zapłaty
                    <span className="text-base leading-none">
                      {sortConfig.column === 'remaining' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '⇅'}
                    </span>
                  </button>
                </th>
                <th scope='col' className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Status płatności
                    <button onClick={() => setShowStatusFilter(!showStatusFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showStatusFilter && (
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="mt-1 w-full rounded border border-parchment bg-white px-2 py-1 text-xs font-normal text-navy-deep"
                    >
                      <option value="">Wszystkie</option>
                      {PAYMENT_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                  )}
                </th>
                <th scope='col' className="px-4 py-3 text-center font-serif font-medium">
                  <div className="flex items-center justify-center gap-1.5">
                    Rodzaj umowy
                    <button onClick={() => setShowContractTypeFilter(!showContractTypeFilter)} className="text-base leading-none">▾</button>
                  </div>
                  {showContractTypeFilter && (
                    <select
                      value={contractTypeFilter}
                      onChange={(e) => setContractTypeFilter(e.target.value)}
                      className="mt-1 w-full rounded border border-parchment bg-white px-2 py-1 text-xs font-normal text-navy-deep"
                    >
                      <option value="">Wszystkie</option>
                      {CONTRACT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  )}
                </th>
                <th scope='col' className="px-4 py-3 text-center font-serif font-medium">Transakcje</th>
                <th scope='col' className="px-4 py-3 text-center font-serif font-medium">Umowa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment bg-white">
              {visiblePeople.map((person) => {
                const remaining = Math.round((person.amountDue - person.amountPaid) * 100) / 100
                return (
                  <Fragment key={person.id}>
                  <tr className="align-top hover:bg-cream/70">
                    <td className="whitespace-nowrap px-4 py-3 text-center">
                      <button
                        onClick={() => handleDelete(person.id, person.fullName)}
                        className="mr-2 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        Usuń
                      </button>
                      {editingId === person.id
                        ? (
                          <>
                            <button
                              onClick={handleSave}
                              className="mr-2 rounded px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                            >
                              Zapisz
                            </button>
                            <button
                              onClick={() => setEditingId(null)}
                              className="rounded px-2 py-1 text-xs font-medium text-navy-deep/60 hover:bg-parchment"
                            >
                              Anuluj
                            </button>
                          </>
                        )
                        : (
                          <button
                            onClick={() => {
                              setEditingId(person.id)
                              setEditForm({ fullName: person.fullName, referenceNumber: person.referenceNumber, address: person.address, phone: person.phone, email: person.email })
                            }}
                            className="rounded px-2 py-1 text-xs font-medium text-navy hover:bg-navy/5"
                          >
                            Edytuj
                          </button>
                        )
                      }
                      <button
                        onClick={() => openNotes(person)}
                        className={`ml-2 rounded px-2 py-1 text-xs font-medium hover:bg-gold/10 ${person.notes ? 'border border-gold text-navy-deep' : 'text-navy-deep/60'}`}
                      >
                        Notatki
                      </button>
                    </td>
                    <th scope='row' className="px-4 py-3 text-center font-medium text-navy-deep">
                      {editingId === person.id
                        ? <input value={editForm.fullName} onChange={(e) => setEditForm({...editForm, fullName: e.target.value})} className={editInputClass} />
                        : person.fullName
                      }
                    </th>
                    <td className="px-4 py-3 text-center text-navy-deep/80">
                      {editingId === person.id
                        ? <input value={editForm.referenceNumber} onChange={(e) => setEditForm({...editForm, referenceNumber: e.target.value})} className={editInputClass} />
                        : person.referenceNumber
                      }
                    </td>
                    <td className="px-4 py-3 text-center text-navy-deep/80">
                      {editingId === person.id
                        ? <input value={editForm.address} onChange={(e) => setEditForm({...editForm, address: e.target.value})} className={editInputClass} />
                        : (person.address || '-')
                      }
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-center text-navy-deep/80">
                      {editingId === person.id
                        ? <input value={editForm.phone} onChange={(e) => setEditForm({...editForm, phone: e.target.value})} className={editInputClass} />
                        : (person.phone || '-')
                      }
                    </td>
                    <td className="px-4 py-3 text-center text-navy-deep/80">
                      {editingId === person.id
                        ? <input value={editForm.email} onChange={(e) => setEditForm({...editForm, email: e.target.value})} className={editInputClass} />
                        : (person.email || '-')
                      }
                    </td>
                    <td className="px-4 py-3 text-center text-navy-deep/80" title="Liczy się automatycznie z sumy pozycji w Należnościach">
                      {formatPLN(person.amountDue)}
                    </td>
                    <td className={`px-4 py-3 text-center font-medium ${remaining <= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                      {formatPLN(remaining)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <select
                        value={person.paymentStatus}
                        onChange={(e) => handleStatusChange(person.id, e.target.value)}
                        className={`rounded border px-2 py-1 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-gold ${(PAYMENT_STATUSES.find((s) => s.value === person.paymentStatus) || PAYMENT_STATUSES[0]).className}`}
                      >
                        {PAYMENT_STATUSES.map((s) => (
                          <option key={s.value} value={s.value} className="bg-white text-navy-deep">{s.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <select
                        value={person.contractType}
                        onChange={(e) => handleContractTypeChange(person.id, e.target.value)}
                        className="rounded border border-parchment bg-cream px-2 py-1 text-xs font-medium text-navy-deep focus:outline-none focus:ring-1 focus:ring-gold"
                      >
                        {CONTRACT_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => setExpandedId(expandedId === person.id ? null : person.id)}
                        className="rounded border border-gold px-2 py-1 text-xs font-medium text-navy-deep hover:bg-gold/10"
                      >
                        {expandedId === person.id ? "Zwiń" : "Rozwiń"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          onClick={() => setContractMenuId(contractMenuId === person.id ? null : person.id)}
                          className={`rounded border px-2 py-1 text-xs font-medium transition hover:bg-gold/10 ${person.hasContract ? 'border-gold text-navy-deep' : 'border-parchment text-navy-deep/60'}`}
                        >
                          Funkcje umowy
                        </button>

                        {contractMenuId === person.id && (
                          <div className="flex flex-wrap justify-center gap-2">
                            <label className="cursor-pointer rounded border border-parchment px-2 py-1 text-xs font-medium text-navy-deep transition hover:bg-cream">
                              {person.hasContract ? 'Zmień PDF' : 'Wgraj PDF'}
                              <input
                                type="file"
                                accept="application/pdf"
                                onChange={(e) => e.target.files[0] && handleUploadContract(person.id, e.target.files[0])}
                                className="hidden"
                              />
                            </label>
                            {person.hasContract && (
                              <>
                                <a
                                  href={`http://localhost:3000/uzytkownicy/${person.id}/umowa`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded border border-gold px-2 py-1 text-xs font-medium text-navy-deep hover:bg-gold/10"
                                >
                                  Podgląd
                                </a>
                                <a
                                  href={`http://localhost:3000/uzytkownicy/${person.id}/umowa?download=1`}
                                  className="rounded border border-navy/20 px-2 py-1 text-xs font-medium text-navy-deep hover:bg-navy/5"
                                >
                                  Pobierz
                                </a>
                                <button
                                  onClick={() => handleDeleteContract(person.id, person.fullName)}
                                  className="rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                >
                                  Usuń
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expandedId === person.id && (
                    <tr className="bg-cream/60">
                      <td colSpan={12} className="px-6 py-4">
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          <div className="rounded-lg border border-parchment bg-white p-4 text-left shadow-sm">
                            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-deep/60">
                              Należności - {person.fullName}
                            </h3>
                            <p className="mb-3 text-xs text-navy-deep/50">Dodaj nową należność</p>
                            <div className="flex flex-wrap items-end gap-2 border-b border-parchment pb-3">
                              <div className="flex flex-col gap-1">
                                <label className="text-[11px] font-medium text-navy-deep/60">Data</label>
                                <input
                                  type="text"
                                  placeholder="12.03.2026"
                                  value={newCharge.date}
                                  onChange={(e) => setNewCharge({...newCharge, date: e.target.value})}
                                  className="w-28 rounded border border-parchment bg-white px-2 py-1 text-xs text-navy-deep focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="text-[11px] font-medium text-navy-deep/60">Kwota</label>
                                <input
                                  type="number"
                                  placeholder="1000,00"
                                  value={newCharge.amount}
                                  onChange={(e) => setNewCharge({...newCharge, amount: e.target.value})}
                                  className="w-24 rounded border border-parchment bg-white px-2 py-1 text-xs text-navy-deep focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="text-[11px] font-medium text-navy-deep/60">Opis (opcjonalnie)</label>
                                <input
                                  type="text"
                                  placeholder="np. czynsz marzec 2026"
                                  value={newCharge.description}
                                  onChange={(e) => setNewCharge({...newCharge, description: e.target.value})}
                                  className="w-48 rounded border border-parchment bg-white px-2 py-1 text-xs text-navy-deep focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
                                />
                              </div>
                              <button
                                onClick={() => handleAddCharge(person.id)}
                                className="rounded bg-navy px-3 py-1.5 text-xs font-medium text-cream hover:bg-navy-deep"
                              >
                                Dodaj należność
                              </button>
                            </div>
                            <h4 className="mb-1 mt-3 text-xs font-semibold text-navy-deep">Lista należności</h4>
                            {charges.length === 0
                              ? <p className="text-xs italic text-navy-deep/50">Brak należności</p>
                              : (
                                <ul className="divide-y divide-parchment text-sm">
                                  {charges.map((charge) => (
                                    <li key={charge.id} className="flex items-center justify-between py-1.5">
                                      <span className="text-navy-deep/80">
                                        {charge.date} - {formatPLN(charge.amount)}
                                        {charge.description && <span className="italic"> - {charge.description}</span>}
                                      </span>
                                      <button
                                        onClick={() => handleDeleteCharge(charge.id, `${charge.date} - ${formatPLN(charge.amount)}`)}
                                        className="rounded px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                                      >
                                        Usuń
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )
                            }
                          </div>

                          <div className="rounded-lg border border-parchment bg-white p-4 text-left shadow-sm">
                            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-deep/60">
                              Przelewy - {person.fullName}
                            </h3>
                            <p className="mb-3 text-xs text-navy-deep/50">Dodaj nowy przelew</p>
                            <div className="flex flex-wrap items-end gap-2 border-b border-parchment pb-3">
                              <div className="flex flex-col gap-1">
                                <label className="text-[11px] font-medium text-navy-deep/60">Data</label>
                                <input
                                  type="text"
                                  placeholder="12.03.2026"
                                  value={newTransaction.date}
                                  onChange={(e) => setNewTransaction({...newTransaction, date: e.target.value})}
                                  className="w-28 rounded border border-parchment bg-white px-2 py-1 text-xs text-navy-deep focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="text-[11px] font-medium text-navy-deep/60">Kwota</label>
                                <input
                                  type="number"
                                  placeholder="500"
                                  value={newTransaction.amount}
                                  onChange={(e) => setNewTransaction({...newTransaction, amount: e.target.value})}
                                  className="w-24 rounded border border-parchment bg-white px-2 py-1 text-xs text-navy-deep focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="text-[11px] font-medium text-navy-deep/60">Opis (opcjonalnie)</label>
                                <input
                                  type="text"
                                  placeholder="np. przelew z banku"
                                  value={newTransaction.description}
                                  onChange={(e) => setNewTransaction({...newTransaction, description: e.target.value})}
                                  className="w-48 rounded border border-parchment bg-white px-2 py-1 text-xs text-navy-deep focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold"
                                />
                              </div>
                              <button
                                onClick={() => handleAddTransaction(person.id)}
                                className="rounded bg-navy px-3 py-1.5 text-xs font-medium text-cream hover:bg-navy-deep"
                              >
                                Dodaj przelew
                              </button>
                            </div>
                            <h4 className="mb-1 mt-3 text-xs font-semibold text-navy-deep">Lista przelewów</h4>
                            {transactions.length === 0
                              ? <p className="text-xs italic text-navy-deep/50">Brak przelewów</p>
                              : (
                                <ul className="divide-y divide-parchment text-sm">
                                  {transactions.map((transaction) => (
                                    <li key={transaction.id} className="flex items-center justify-between py-1.5">
                                      <span className="text-navy-deep/80">
                                        {transaction.date} - {formatPLN(transaction.amount)}
                                        {transaction.description && <span className="italic"> - {transaction.description}</span>}
                                      </span>
                                      <button
                                        onClick={() => handleDeleteTransaction(transaction.id, `${transaction.date} - ${formatPLN(transaction.amount)}`)}
                                        className="rounded px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                                      >
                                        Usuń
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )
                            }
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {notesPerson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/40 px-4">
          <div className="w-full max-w-md rounded-lg border border-parchment bg-white p-5 shadow-lg">
            <h3 className="mb-3 font-serif text-lg font-semibold text-navy-deep">
              Notatki - {notesPerson.fullName}
            </h3>
            <textarea
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              rows={6}
              placeholder="Wpisz notatkę widoczną tylko w tej appce..."
              className="w-full rounded-md border border-parchment bg-cream px-3 py-2 text-sm text-navy-deep placeholder:text-navy-deep/40 focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/30"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setNotesPerson(null)}
                className="rounded px-3 py-1.5 text-sm font-medium text-navy-deep/60 hover:bg-parchment"
              >
                Anuluj
              </button>
              <button
                onClick={handleSaveNotes}
                className="rounded-md bg-navy px-4 py-1.5 text-sm font-medium text-cream hover:bg-navy-deep"
              >
                Zapisz
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
