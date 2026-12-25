import React, { useMemo, useState } from 'react';
import { formatCurrency } from '../utils/formatters';
import AnimatedNumber from '../components/AnimatedNumber';

const STORAGE_KEY = 'jat-pos-utang-records';

function loadRecords() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

export default function UtangTrackerPage() {
  const [records, setRecords] = useState(loadRecords);
  const [isAdding, setIsAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ name: '', phone: '', amount: '', dueDate: '', note: '' });
  const [payingId, setPayingId] = useState(null);
  const [paymentAmount, setPaymentAmount] = useState('');

  const saveRecords = (nextRecords) => {
    setRecords(nextRecords);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextRecords));
  };

  const outstanding = useMemo(
    () => records.filter((record) => record.status !== 'PAID'),
    [records],
  );
  const totalOutstanding = outstanding.reduce((sum, record) => sum + Number(record.amount || 0), 0);
  const visibleRecords = records.filter((record) => {
    const query = search.trim().toLowerCase();
    return !query || `${record.name} ${record.phone} ${record.note}`.toLowerCase().includes(query);
  });

  const updateForm = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const addRecord = (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.name.trim() || !Number.isFinite(amount) || amount <= 0) return;
    saveRecords([{
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: form.name.trim(),
      phone: form.phone.trim(),
      amount,
      dueDate: form.dueDate,
      note: form.note.trim(),
      status: 'OPEN',
      createdAt: new Date().toISOString(),
    }, ...records]);
    setForm({ name: '', phone: '', amount: '', dueDate: '', note: '' });
    setIsAdding(false);
  };

  const markPaid = (id) => saveRecords(records.map((record) => record.id === id ? { ...record, status: 'PAID', paidAt: new Date().toISOString() } : record));
  const payPartially = (id) => {
    const payment = Number(paymentAmount);
    const record = records.find((item) => item.id === id);
    const balance = Number(record?.amount || 0);
    if (!record || !Number.isFinite(payment) || payment <= 0) return;

    const remaining = Math.max(0, Math.round((balance - payment) * 100) / 100);
    saveRecords(records.map((item) => item.id === id
      ? remaining === 0
        ? { ...item, status: 'PAID', paidAt: new Date().toISOString() }
        : { ...item, amount: remaining, status: 'OPEN', updatedAt: new Date().toISOString() }
      : item));
    setPayingId(null);
    setPaymentAmount('');
  };
  const removeRecord = (id) => saveRecords(records.filter((record) => record.id !== id));

  return (
    <section className="utang-page" aria-label="Utang tracker">
      <div className="utang-page-header">
        <div>
          <span className="utang-eyebrow">CUSTOMER CREDIT</span>
          <h1>Utang Tracker</h1>
          <p>Keep track of unpaid customer balances.</p>
        </div>
        <button type="button" className="utang-add-button" onClick={() => setIsAdding((open) => !open)}>
          {isAdding ? 'Close' : '+ Add Utang'}
        </button>
      </div>

      <div className="utang-summary-card">
        <span>Total outstanding</span>
        <AnimatedNumber as="strong" value={totalOutstanding} pageKey="utang" format={formatCurrency} />
        <small>{outstanding.length} unpaid account{outstanding.length === 1 ? '' : 's'}</small>
      </div>

      {isAdding && (
        <form className="utang-form" onSubmit={addRecord}>
          <h2>Add customer utang</h2>
          <input name="name" value={form.name} onChange={updateForm} placeholder="Customer name" required />
          <input name="phone" value={form.phone} onChange={updateForm} placeholder="Phone number (optional)" inputMode="tel" />
          <input name="amount" value={form.amount} onChange={updateForm} placeholder="Amount" type="number" min="0.01" step="0.01" required />
          <input name="dueDate" value={form.dueDate} onChange={updateForm} type="date" aria-label="Due date" />
          <input name="note" value={form.note} onChange={updateForm} placeholder="Note (optional)" />
          <button type="submit">Save Utang</button>
        </form>
      )}

      <div className="utang-list-header">
        <h2>Customer balances</h2>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer" aria-label="Search customer utang" />
      </div>

      <div className="utang-list">
        {visibleRecords.length === 0 ? (
          <div className="utang-empty">No utang records yet. Add a customer balance to begin.</div>
        ) : visibleRecords.map((record) => (
          <article className={`utang-record ${record.status === 'PAID' ? 'is-paid' : ''}`} key={record.id}>
            <div className="utang-record-main">
              <strong>{record.name}</strong>
              <small>{record.phone || 'No phone number'}{record.dueDate ? ` · Due ${record.dueDate}` : ''}</small>
              {record.note && <p>{record.note}</p>}
            </div>
            <div className="utang-record-side">
              {record.status !== 'PAID' && <small className="utang-balance-label">Remaining</small>}
              <b>{formatCurrency(record.amount)}</b>
              <div className="utang-payment-actions">
              {record.status === 'PAID' ? <span className="utang-paid-label">PAID</span> : (
                <>
                  <button type="button" className="utang-settle-button" onClick={() => markPaid(record.id)}>Mark paid</button>
                  {payingId === record.id ? (
                    <form className="utang-partial-form" onSubmit={(event) => { event.preventDefault(); payPartially(record.id); }}>
                      <label htmlFor={`partial-payment-${record.id}`}>Payment amount</label>
                      <div>
                      <input
                        id={`partial-payment-${record.id}`}
                        type="number"
                        min="0.01"
                        max={record.amount}
                        step="0.01"
                        value={paymentAmount}
                        onChange={(event) => setPaymentAmount(event.target.value)}
                        placeholder="0.00"
                        aria-label={`Partial payment for ${record.name}`}
                        autoFocus
                        required
                      />
                      <button type="submit">Apply</button>
                      </div>
                      <button type="button" className="utang-cancel-payment" onClick={() => { setPayingId(null); setPaymentAmount(''); }}>Cancel</button>
                    </form>
                  ) : (
                    <button type="button" className="utang-partial-button" onClick={() => { setPayingId(record.id); setPaymentAmount(''); }}>Pay part</button>
                  )}
                </>
              )}
              </div>
              <button type="button" className="utang-delete" onClick={() => removeRecord(record.id)} aria-label={`Delete ${record.name}`}>×</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
