import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { Field, Err, Amt, Money, PersonSelect, PriceField } from './ui'
import { fxPlan, convertAmount, convertBack, parseAmount, todayStr, unitLabel, rateLabel, validateTxInput, KARATS, num } from '../lib/finance'

const UNITS = [['TRY', 'ليرة تركية TRY'], ['USD', 'دولار USD'], ['GOLD', 'ذهب']]

// ---------- قرض مستلم / قرض ممنوح: إنشاء دين + حركة الحساب معاً ----------
export function DebtCreate({ kind, onClose }) {
  const s = useStore()
  const given = kind === 'loan_given'
  const cid = useRef(crypto.randomUUID()); const lock = useRef(false)
  const last = localStorage.getItem('ff_last_acc')
  const [f, setF] = useState({ person_name: '', unit: 'TRY', karat: 21, principal: '', date: todayStr(), due: '', notes: '', account: s.visibleAccounts.find(a => a.id === last)?.id || s.visibleAccounts[0]?.id || '', price: '', ref: '', person_id: s.person })
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const acc = s.accounts.find(a => a.id === f.account)
  const noMove = f.account === '__none'
  const principal = parseAmount(f.principal)
  const plan = acc ? fxPlan(acc.currency, f.unit, f.karat) : null
  const code = plan?.code || (f.unit !== 'TRY' ? (f.unit === 'GOLD' ? 'G' + f.karat : f.unit) : null)
  const [priceFor, setPriceFor] = useState(null)
  useEffect(() => {      // السعر الافتراضي يتبع رمز التحويل الحالي (دولار/ذهب عيار…)، ويُستبدل فقط عند تغيّر الرمز
    const c = plan?.code || null
    if (c !== priceFor) { setPriceFor(c); set('price', c && s.rates[c] ? String(s.rates[c]) : '') }
  }, [plan?.code]) // eslint-disable-line
  const price = parseAmount(f.price)
  const cash = acc ? (plan.same ? principal : plan.unsupported || !(price > 0) ? 0 : convertBack(plan, principal, price, acc.currency).toNumber()) : 0
  const names = [...new Set(s.debts.map(d => d.person_name))]

  async function submit(e) {
    e.preventDefault(); if (lock.current) return; setErr('')
    if (!f.person_name.trim()) return setErr('اكتب اسم الشخص أو الجهة')
    if (!(principal > 0)) return setErr('أدخل مبلغاً أكبر من صفر')
    if (!f.account) return setErr(given ? 'اختر الحساب الذي خرج منه المال' : 'اختر الحساب الذي دخلت إليه الأموال')
    if (acc && plan.unsupported) return setErr('لا يمكن ربط هذه العملة مباشرة بهذا الحساب: اختر حساباً بالليرة أو بنفس العملة')
    if (acc && !plan.same && !(price > 0)) return setErr('أدخل سعر التحويل المعتمد')
    if (given && acc && cash > s.calc.bal[acc.id]) { if (!confirm(`رصيد «${acc.name}» أقل من المبلغ. هل تريد المتابعة؟ سيصبح الرصيد سالباً.`)) return }
    lock.current = true; setBusy(true)
    try {
      const refPrice = acc && !plan.same ? price : (f.unit !== 'TRY' ? (parseAmount(f.ref) || s.rates[code] || null) : null)
      await s.createDebt({
        client_id: cid.current, direction: given ? 'owed_to_us' : 'we_owe', person: f.person_name, unit: f.unit, karat: f.unit === 'GOLD' ? Number(f.karat) : null,
        principal, date: f.date, due: f.due, notes: f.notes, ref_price: refPrice,
        account: acc ? acc.id : null, cash: acc ? cash : null, fx_price: acc && !plan.same ? price : null, person_id: f.person_id,
      })
      if (acc) localStorage.setItem('ff_last_acc', acc.id)
      s.setCurrentPerson(f.person_id)
      s.toast(given ? 'سُجّل القرض الممنوح ✓' : 'سُجّلت الاستدانة وأُضيف المبلغ إلى الحساب ✓'); onClose()
    } catch (e2) { setErr(e2.message || 'تعذّر الحفظ'); lock.current = false } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="form">
      <p className="muted small">{given ? 'أقرضتَ شخصاً مبلغاً: ينقص الحساب ويزيد المستحق لنا، ولا يُحسب مصروفاً.' : 'استدنتَ من شخص: يزيد الحساب ويزيد ما علينا، ولا يُحسب دخلاً.'}</p>
      <Field label={given ? 'اسم المدين' : 'اسم الدائن'}><input required autoFocus list="ppl" value={f.person_name} onChange={e => set('person_name', e.target.value)} /><datalist id="ppl">{names.map(n => <option key={n} value={n} />)}</datalist></Field>
      <div className="grid2">
        <Field label="وحدة الدين"><select value={f.unit} onChange={e => set('unit', e.target.value)}>{UNITS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        {f.unit === 'GOLD' ? <Field label="العيار"><select value={f.karat} onChange={e => set('karat', e.target.value)}>{KARATS.map(k => <option key={k} value={k}>{k}</option>)}</select></Field> : <span />}
      </div>
      <Field label={f.unit === 'GOLD' ? 'الوزن (غرام)' : 'المبلغ الأصلي'}><input className="big-in" inputMode="decimal" value={f.principal} onChange={e => set('principal', e.target.value)} placeholder="0" /></Field>
      <Field label={given ? 'من أي حساب خرج المال؟' : 'إلى أي حساب دخلت الأموال المستدانة؟'}>
        <select value={f.account} onChange={e => set('account', e.target.value)}>
          {s.visibleAccounts.map(a => <option key={a.id} value={a.id}>{a.name} — {a.currency}</option>)}
          <option value="__none">بدون حركة نقدية (دين قائم مسبقاً / ذهب عيني)</option>
        </select>
      </Field>
      {acc && plan.unsupported && <Err text="هذه العملة لا تُربط مباشرة بهذا الحساب: اختر حساباً بالليرة أو بنفس عملة الدين." />}
      {acc && plan.code && <>
        <PriceField code={plan.code} label={`سعر التحويل المعتمد — ${rateLabel(plan.code)}`} value={f.price} onChange={v => set('price', v)} />
        <div className="info">{given ? 'يخرج من الحساب' : 'يدخل إلى الحساب'}: <Money v={cash} cur={acc.currency} /> مقابل <Amt v={principal} unit={f.unit} karat={f.karat} /></div>
      </>}
      {(noMove || (acc && plan.same)) && f.unit !== 'TRY' && (
        <Field label={`سعر مرجعي بالليرة (اختياري) — ${rateLabel(code)}`}><input inputMode="decimal" value={f.ref} onChange={e => set('ref', e.target.value)} placeholder={s.rates[code] ? String(s.rates[code]) : ''} /></Field>
      )}
      {acc && <p className="muted small">رصيد «{acc.name}» الآن: <Money v={s.calc.bal[acc.id]} cur={acc.currency} /> ← بعد العملية: <Money v={num(s.calc.bal[acc.id] + (given ? -cash : cash), acc.currency)} cur={acc.currency} /></p>}
      <div className="grid2">
        <Field label="تاريخ الدين"><input type="date" value={f.date} onChange={e => set('date', e.target.value)} /></Field>
        <Field label="تاريخ السداد المتوقع"><input type="date" value={f.due} onChange={e => set('due', e.target.value)} /></Field>
      </div>
      <PersonSelect value={f.person_id} onChange={v => set('person_id', v)} />
      <Field label="ملاحظات (اختياري)"><input value={f.notes} onChange={e => set('notes', e.target.value)} /></Field>
      <Err text={err} />
      <div className="row-end"><button className={`btn ${given ? 'btn-dark' : 'btn-green'}`} disabled={busy}>{busy ? '…' : 'حفظ'}</button></div>
    </form>
  )
}

// ---------- سداد دين علينا / استلام دفعة من دين لنا ----------
export function DebtPayment({ kind, initial, onClose, onSaved }) {
  const s = useStore()
  const editing = Boolean(initial?.id)
  const collect = kind === 'debt_collect'
  const cid = useRef(crypto.randomUUID()); const lock = useRef(false)
  const last = localStorage.getItem('ff_last_acc')
  const dir = collect ? 'owed_to_us' : 'we_owe'
  const open = s.debts.filter(d => d.direction === dir && (s.calc.di[d.id]?.remaining > 0 || d.id === initial?.debt_id))
  const [debtId, setDebtId] = useState(initial?.debt_id || open[0]?.id || '')
  const [accId, setAccId] = useState(editing ? (initial.account_id || '__kind') : (s.visibleAccounts.find(a => a.id === last)?.id || s.visibleAccounts[0]?.id || ''))
  const [cash, setCash] = useState(editing ? String(initial.amount) : '')
  const [price, setPrice] = useState(editing && initial.fx_price ? String(initial.fx_price) : '')
  const [override, setOverride] = useState(null)
  const [date, setDate] = useState(initial?.occurred_on || todayStr())
  const [personId, setPersonId] = useState(initial?.person_id || s.person)
  const [notes, setNotes] = useState(initial?.notes || '')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)

  const debt = s.debts.find(d => d.id === debtId); const info = debt ? s.calc.di[debt.id] : null
  const inKind = accId === '__kind'
  const acc = s.accounts.find(a => a.id === accId)
  const plan = acc && info ? fxPlan(acc.currency, info.unit, info.karat) : null
  const [priceFor, setPriceFor] = useState(null)
  useEffect(() => {
    const c = plan?.code || null
    if (c !== priceFor) { setPriceFor(c); if (!(editing && priceFor === null && price)) setPrice(c && s.rates[c] ? String(s.rates[c]) : '') }
  }, [plan?.code]) // eslint-disable-line
  const cashN = parseAmount(cash), priceN = parseAmount(price)
  const debtAmount = !info ? 0 : inKind ? cashN : override != null ? override : !acc ? 0 : plan.same ? cashN : plan.unsupported || !(priceN > 0) ? 0 : convertAmount(plan, cashN, priceN, info.unit).toNumber()
  const origSettle = editing ? Number(initial.debt_amount ?? initial.amount) : 0
  const remaining = info ? num(info.remaining + origSettle, info.unit) : 0

  function settleAll() {
    if (!info) return
    if (inKind || plan?.same) { setCash(String(remaining)); setOverride(null); return }
    if (!(priceN > 0)) return setErr('أدخل سعر التحويل أولاً')
    setCash(String(convertBack(plan, remaining, priceN, acc.currency).toNumber())); setOverride(remaining); setErr('')
  }
  async function submit(e) {
    e.preventDefault(); if (lock.current) return; setErr('')
    const input = { kind, debt_id: debtId, account_id: inKind ? null : accId, in_kind: inKind, amount: inKind ? debtAmount : cashN, debt_amount: debtAmount, fx_price: priceN, editingAmount: origSettle }
    const v = validateTxInput(input, { accounts: s.accounts, debtInfoMap: s.calc.di })
    if (v) return setErr(v)
    if (!collect && acc && !inKind && cashN > s.calc.bal[acc.id] && !confirm(`رصيد «${acc.name}» أقل من المبلغ. سيصبح الرصيد سالباً. متابعة؟`)) return
    const row = {
      kind, amount: inKind ? debtAmount : cashN, occurred_on: date, account_id: inKind ? null : accId, debt_id: debtId, debt_amount: debtAmount,
      fx_price: !inKind && plan && !plan.same ? priceN : null, fx_unit: !inKind && plan && !plan.same ? plan.code : null,
      description: `${collect ? 'استلام من' : 'سداد إلى'} ${debt.person_name}`, notes: notes || null, person_id: personId || null,
    }
    lock.current = true; setBusy(true)
    try {
      const res = await s.saveTx(editing ? row : { ...row, client_id: cid.current }, editing ? initial.id : undefined)
      if (acc) localStorage.setItem('ff_last_acc', acc.id)
      s.setCurrentPerson(personId)
      s.toast(res.queued ? 'حُفظت على الجهاز وستُرسل عند عودة الاتصال' : 'تم تسجيل الدفعة ✓'); onSaved?.(row); onClose()
    } catch (e2) { setErr(e2.message || 'تعذّر الحفظ'); lock.current = false } finally { setBusy(false) }
  }
  async function del() {
    if (!confirm('حذف هذه الدفعة؟ سيعود مبلغها إلى المتبقي من الدين ويُعاد الرصيد تلقائياً.')) return
    try { await s.removeTx(initial); s.toast('تم الحذف'); onClose() } catch (e) { setErr(e.message) }
  }
  if (!editing && open.length === 0) return <p className="muted">لا توجد ديون {collect ? 'مستحقة لنا' : 'علينا'} مفتوحة.</p>
  const afterRem = info ? num(remaining - debtAmount, info.unit) : 0
  return (
    <form onSubmit={submit} className="form">
      <Field label="الدين">
        <select value={debtId} disabled={editing || Boolean(initial?.debt_id)} onChange={e => { setDebtId(e.target.value); setOverride(null) }}>
          {open.map(d => <option key={d.id} value={d.id}>{d.person_name} — المتبقي {s.calc.di[d.id].remaining} {d.unit === 'GOLD' ? `غ عيار ${d.karat}` : d.unit}</option>)}
        </select>
      </Field>
      {info && <div className="info">أصل الدين <Amt v={info.principal} unit={info.unit} karat={info.karat} /> · المتبقي الآن <Amt v={remaining} unit={info.unit} karat={info.karat} /></div>}
      <Field label={collect ? 'إلى أي حساب استلمت المبلغ؟' : 'من أي حساب دفعت؟'}>
        <select value={accId} onChange={e => { setAccId(e.target.value); setOverride(null) }}>
          {s.accounts.filter(a => !a.is_hidden || a.id === accId).map(a => <option key={a.id} value={a.id}>{a.name} — {a.currency}</option>)}
          {info?.unit === 'GOLD' && <option value="__kind">تسوية عينية بالذهب (بدون حساب)</option>}
        </select>
      </Field>
      {plan?.unsupported && <Err text="لا يمكن تسوية هذا الدين من هذا الحساب مباشرة: حوّل أولاً إلى حساب بالليرة أو بنفس العملة." />}
      <Field label={inKind ? `الوزن المسوّى (غرام عيار ${info?.karat})` : `المبلغ ${collect ? 'المستلم' : 'المدفوع'}${acc ? ` (${acc.currency})` : ''}`}>
        <input className="big-in" inputMode="decimal" autoFocus value={cash} onChange={e => { setCash(e.target.value); setOverride(null) }} placeholder="0" />
      </Field>
      {plan?.code && <PriceField code={plan.code} label={`سعر التحويل المعتمد — ${rateLabel(plan.code)}`} value={price} onChange={v => { setPrice(v); setOverride(null) }} />}
      {info && <div className="info">يُسوّي من الدين: <Amt v={debtAmount} unit={info.unit} karat={info.karat} /> ← المتبقي بعدها <Amt v={afterRem} unit={info.unit} karat={info.karat} tone={afterRem < 0 ? 'neg' : ''} /></div>}
      <button type="button" className="link" onClick={settleAll}>تسوية المتبقي كاملاً</button>
      <div className="grid2">
        <Field label="التاريخ"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <PersonSelect value={personId} onChange={setPersonId} />
      </div>
      <Field label="ملاحظات (اختياري)"><input value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      <Err text={err} />
      <div className="row-end">
        {editing && <button type="button" className="btn btn-ghost danger" onClick={del} disabled={busy}>حذف</button>}
        <button className={`btn ${collect ? 'btn-green' : 'btn-red'}`} disabled={busy}>{busy ? '…' : 'حفظ الدفعة'}</button>
      </div>
    </form>
  )
}
