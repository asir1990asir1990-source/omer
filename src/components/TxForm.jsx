import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Modal, Field, Err, Money, PersonSelect, PriceField } from './ui'
import { DebtCreate, DebtPayment } from './DebtForms'
import { fxPlan, convertAmount, parseAmount, todayStr, validateTxInput, rateLabel, KIND_LABEL } from '../lib/finance'

const TYPES = [
  ['expense', 'مصروف'], ['income', 'دخل'], ['transfer', 'تحويل بين حساباتي'],
  ['loan_received', 'قرض مستلم (استدنت)'], ['loan_given', 'قرض ممنوح (أقرضت)'],
  ['debt_repay', 'سداد دين علينا'], ['debt_collect', 'استلام دفعة من دين لنا'],
]

// ---------- دخل / مصروف / تحويل ----------
function BasicFields({ kind, initial, onClose, onSaved }) {
  const s = useStore()
  const editing = Boolean(initial?.id)
  const cid = useRef(crypto.randomUUID()); const lock = useRef(false)
  const last = localStorage.getItem('ff_last_acc')
  const [f, setF] = useState(() => ({
    amount: initial?.amount ?? '', description: initial?.description ?? '', category_id: initial?.category_id ?? '',
    account_id: initial?.account_id || s.visibleAccounts.find(a => a.id === last)?.id || s.visibleAccounts[0]?.id || '',
    to_account_id: initial?.to_account_id || '', to_amount: initial?.to_amount != null && initial.to_amount !== initial.amount ? String(initial.to_amount) : '',
    fx_price: initial?.fx_price ? String(initial.fx_price) : '', person_id: initial?.person_id ?? s.person,
    occurred_on: initial?.occurred_on || todayStr(), notes: initial?.notes ?? '',
  }))
  const [toTouched, setToTouched] = useState(Boolean(initial?.fx_price))
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const from = s.accounts.find(a => a.id === f.account_id), to = s.accounts.find(a => a.id === f.to_account_id)
  const cross = kind === 'transfer' && from && to && from.currency !== to.currency
  const plan = cross ? fxPlan(from.currency, to.currency) : null
  const [priceFor, setPriceFor] = useState(null)
  useEffect(() => {
    const c = plan?.code || null
    if (c !== priceFor) { setPriceFor(c); if (!(editing && priceFor === null && f.fx_price)) set('fx_price', c && s.rates[c] ? String(s.rates[c]) : '') }
  }, [plan?.code]) // eslint-disable-line
  useEffect(() => {
    if (!cross || plan.unsupported || toTouched) return
    const p = parseAmount(f.fx_price), a = parseAmount(f.amount)
    set('to_amount', p > 0 && a > 0 ? String(convertAmount(plan, a, p, to.currency).toNumber()) : '')
  }, [f.amount, f.fx_price, f.account_id, f.to_account_id]) // eslint-disable-line
  const isMain = kind === 'income' || kind === 'expense'
  const cats = s.categories.filter(c => c.kind === kind && (c.is_active || c.id === f.category_id))
  const accs = s.accounts.filter(a => !a.is_hidden || a.id === f.account_id || a.id === f.to_account_id)

  async function submit(e) {
    e.preventDefault(); if (lock.current) return; setErr('')
    const amount = parseAmount(f.amount)
    const v = validateTxInput({ kind, amount, account_id: f.account_id, to_account_id: f.to_account_id, to_amount: parseAmount(f.to_amount), fx_price: parseAmount(f.fx_price) }, { accounts: s.accounts })
    if (v) return setErr(v)
    if (kind !== 'income' && from && amount > s.calc.bal[from.id] && !confirm(`رصيد «${from.name}» أقل من المبلغ. سيصبح الرصيد سالباً. متابعة؟`)) return
    const row = {
      kind, amount, occurred_on: f.occurred_on, account_id: f.account_id,
      to_account_id: kind === 'transfer' ? f.to_account_id : null,
      to_amount: kind === 'transfer' ? (cross ? parseAmount(f.to_amount) : amount) : null,
      fx_price: cross ? parseAmount(f.fx_price) : null, fx_unit: cross ? plan.code : null,
      category_id: isMain ? (f.category_id || null) : null,
      description: f.description || null, notes: f.notes || null, person_id: f.person_id || null,
    }
    lock.current = true; setBusy(true)
    try {
      const res = await s.saveTx(editing ? row : { ...row, client_id: cid.current }, editing ? initial.id : undefined)
      localStorage.setItem('ff_last_acc', f.account_id); s.setCurrentPerson(f.person_id)
      s.toast(res.queued ? 'حُفظت على الجهاز وستُرسل عند عودة الاتصال' : 'تم الحفظ ✓'); onSaved?.(row); onClose()
    } catch (e2) { setErr(e2.message || 'تعذّر الحفظ'); lock.current = false } finally { setBusy(false) }
  }
  async function del() {
    if (!confirm('حذف هذه العملية؟ سيُعاد احتساب الرصيد والتقارير تلقائياً، ويبقى الحذف مسجلاً في سجل النشاط.')) return
    setBusy(true)
    try { await s.removeTx(initial); s.toast('تم الحذف'); onClose() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const btn = kind === 'income' ? 'btn-green' : kind === 'expense' ? 'btn-red' : 'btn-dark'
  const optLabel = a => `${a.name} — ${a.currency}`
  return (
    <form onSubmit={submit} className="form">
      <div className="amount-wrap">
        <input className="amount-in" inputMode="decimal" autoFocus={!editing} placeholder="0.00" value={f.amount} onChange={e => set('amount', e.target.value)} aria-label="المبلغ" />
        <span className="amount-cur">{from?.currency || ''}</span>
      </div>
      {kind !== 'transfer' && <Field label="الوصف"><input value={f.description} onChange={e => set('description', e.target.value)} placeholder={kind === 'expense' ? 'مثال: خضار وفواكه' : 'مثال: راتب'} /></Field>}
      {isMain && (
        <div className="field"><span>التصنيف</span>
          <div className="chips">{cats.map(c => <button type="button" key={c.id} className={`chip ${f.category_id === c.id ? 'on' : ''}`} onClick={() => set('category_id', f.category_id === c.id ? '' : c.id)}>{c.icon} {c.name}</button>)}</div>
        </div>
      )}
      <div className="grid2">
        <Field label={kind === 'transfer' ? 'من حساب' : kind === 'income' ? 'أُودع في حساب' : 'خرج من حساب'}>
          <select value={f.account_id} onChange={e => set('account_id', e.target.value)}>{accs.map(a => <option key={a.id} value={a.id}>{optLabel(a)}</option>)}</select>
        </Field>
        {kind === 'transfer'
          ? <Field label="إلى حساب"><select value={f.to_account_id} onChange={e => { set('to_account_id', e.target.value); setToTouched(false) }}><option value="">اختر…</option>{accs.filter(a => a.id !== f.account_id).map(a => <option key={a.id} value={a.id}>{optLabel(a)}</option>)}</select></Field>
          : <Field label="التاريخ"><input type="date" value={f.occurred_on} onChange={e => set('occurred_on', e.target.value)} /></Field>}
      </div>
      {cross && !plan.unsupported && <>
        <PriceField code={plan.code} label={`سعر التحويل المعتمد — ${rateLabel(plan.code)}`} value={f.fx_price} onChange={v => { set('fx_price', v); setToTouched(false) }} />
        <Field label={`المبلغ المستلم (${to.currency})`}><input inputMode="decimal" value={f.to_amount} onChange={e => { set('to_amount', e.target.value); setToTouched(true) }} /></Field>
      </>}
      {cross && plan.unsupported && <Err text="التحويل المباشر بين هاتين العملتين غير مدعوم: مرّ عبر حساب بالليرة." />}
      {kind === 'transfer' && <div className="grid2"><Field label="التاريخ"><input type="date" value={f.occurred_on} onChange={e => set('occurred_on', e.target.value)} /></Field><PersonSelect value={f.person_id} onChange={v => set('person_id', v)} /></div>}
      {kind !== 'transfer' && <PersonSelect value={f.person_id} onChange={v => set('person_id', v)} />}
      <Field label="ملاحظات (اختياري)"><input value={f.notes} onChange={e => set('notes', e.target.value)} /></Field>
      {kind === 'transfer' && <p className="muted small">التحويل بين حساباتك ليس دخلاً ولا مصروفاً ولا يدخل في إحصائياتهما.</p>}
      {editing && <p className="muted small">أُضيفت {new Date(initial.created_at).toLocaleString('ar-u-nu-latn')}{initial.updated_at && initial.updated_at !== initial.created_at ? ` · آخر تعديل ${new Date(initial.updated_at).toLocaleString('ar-u-nu-latn')}` : ''}</p>}
      <Err text={err} />
      <div className="row-end">
        {editing && <button type="button" className="btn btn-ghost danger" onClick={del} disabled={busy}>حذف</button>}
        <button className={`btn ${btn}`} disabled={busy}>{busy ? '…' : 'حفظ'}</button>
      </div>
    </form>
  )
}

// ---------- تعديل محدود لحركة القرض (المبلغ ثابت) ----------
function LoanEdit({ initial, onClose }) {
  const s = useStore()
  const [date, setDate] = useState(initial.occurred_on); const [p, setP] = useState(initial.person_id || s.person); const [notes, setNotes] = useState(initial.notes || '')
  const [err, setErr] = useState('')
  async function submit(e) { e.preventDefault(); try { await s.saveTx({ occurred_on: date, person_id: p || null, notes: notes || null }, initial.id); s.toast('تم الحفظ ✓'); onClose() } catch (e2) { setErr(e2.message) } }
  return (
    <form onSubmit={submit} className="form">
      <div className="info">{KIND_LABEL[initial.kind]}: <Money v={initial.amount} cur={initial.currency} /> — مبلغ القرض ثابت. لتصحيحه أو إلغائه ألغِ الدين من صفحة الديون وأنشئه من جديد؛ فيُلغى معه كل ما يرتبط به.</div>
      <div className="grid2"><Field label="التاريخ"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field><PersonSelect value={p} onChange={setP} /></div>
      <Field label="ملاحظات"><input value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <Err text={err} />
      <div className="row-end"><button type="button" className="btn btn-ghost" onClick={() => { location.hash = 'debts'; onClose() }}>فتح صفحة الديون</button><button className="btn btn-dark">حفظ</button></div>
    </form>
  )
}

export default function TxForm({ kind: k0, initial, onClose, onSaved }) {
  const editing = Boolean(initial?.id)
  const [kind, setKind] = useState(initial?.kind || k0)
  const title = editing ? `تعديل: ${KIND_LABEL[kind] || ''}` : 'عملية جديدة'
  return (
    <Modal title={title} onClose={onClose}>
      {!editing && (
        <div className="type-chips" role="tablist">
          {TYPES.map(([k, l]) => <button key={k} type="button" className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{l}</button>)}
        </div>
      )}
      {['income', 'expense', 'transfer'].includes(kind) && <BasicFields key={kind} kind={kind} initial={initial} onClose={onClose} onSaved={onSaved} />}
      {['loan_received', 'loan_given'].includes(kind) && (editing ? <LoanEdit initial={initial} onClose={onClose} /> : <DebtCreate key={kind} kind={kind} onClose={onClose} />)}
      {['debt_repay', 'debt_collect'].includes(kind) && <DebtPayment key={kind} kind={kind} initial={initial} onClose={onClose} onSaved={onSaved} />}
      {['adjust_in', 'adjust_out'].includes(kind) && <p className="muted">التسويات تُسجَّل من صفحة الحسابات.</p>}
    </Modal>
  )
}
