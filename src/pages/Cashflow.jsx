import { useState } from 'react'
import { useStore } from '../lib/store'
import { periodRange, previousRange, filterTx, summarize, dailyExpense, nonCashflow, KIND_LABEL, num, CURRENCIES } from '../lib/finance'
import { Money, Card, Seg, Bars, Donut, Empty, PALETTE } from '../components/ui'
import { TxList } from '../components/TxList'

const dayName = d => new Date(d + 'T12:00:00').toLocaleDateString('ar-u-nu-latn', { weekday: 'long' })
const pct = (a, b) => b ? Math.round((a - b) / b * 100) : null

function Delta({ cur, prev, bad }) {
  const p = pct(cur, prev)
  if (p === null) return <small className="muted">لا مقارنة</small>
  const up = p > 0
  return <small className={up === bad ? 'neg' : 'pos'}>{up ? '▲' : '▼'} {Math.abs(p)}% عن السابقة</small>
}

export default function Cashflow() {
  const s = useStore()
  const [type, setType] = useState('month'); const [off, setOff] = useState(0); const [custom, setCustom] = useState({ from: '', to: '' })
  const [kindSel, setKindSel] = useState('all'); const [cat, setCat] = useState(''); const [acc, setAcc] = useState(''); const [person, setPerson] = useState('')
  const [cur, setCur] = useState(s.base); const [showOther, setShowOther] = useState(false)
  const currencies = [...new Set(s.accounts.map(a => a.currency))]
  const r = periodRange(type, off, custom)
  const prev = previousRange(type, off, custom)
  const kinds = kindSel === 'all' ? ['income', 'expense'] : [kindSel]
  const base = { currency: cur, category: cat, account: acc, person }
  const inP = filterTx(s.txs, s.accounts, { ...base, range: r, kinds })
  const m = summarize(filterTx(s.txs, s.accounts, { ...base, range: r, kinds: ['income', 'expense'] }))
  const mp = summarize(filterTx(s.txs, s.accounts, { ...base, range: prev, kinds: ['income', 'expense'] }))
  const catRows = Object.entries(m.cat).map(([id, v]) => {
    const c = s.catOf(id); const budget = Number(c?.monthly_budget) || 0
    return { id, label: id === 'none' ? 'بدون تصنيف' : c?.name, icon: c?.icon, value: v, sub: type === 'month' && budget ? `الميزانية ${Math.round(budget)} — ${Math.round(v / budget * 100)}%` : '', subTone: budget && v >= budget ? 'neg' : '', onClick: () => setCat(cat === id ? '' : id) }
  }).sort((a, b) => b.value - a.value)
  const days = type === 'week' ? dailyExpense(inP.filter(t => t.kind === 'expense'), r) : null
  const other = nonCashflow(filterTx(s.txs, s.accounts, { range: r, account: acc, person }), s.accounts)
  const otherList = filterTx(s.txs, s.accounts, { range: r, account: acc, person }).filter(t => !['income', 'expense'].includes(t.kind))
  const cats = s.categories.filter(c => kindSel === 'income' ? c.kind === 'income' : kindSel === 'expense' ? c.kind === 'expense' : true)
  const sym = cur

  return (
    <div className="stack">
      <div className="page-h">
        <h2>الدخل والمصروفات</h2>
        <div className="btn-row"><button className="btn btn-green" onClick={() => s.openTx('income')}>+ دخل</button><button className="btn btn-red" onClick={() => s.openTx('expense')}>− مصروف</button></div>
      </div>
      <Seg value={type} onChange={v => { setType(v); setOff(0) }} options={[['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري'], ['custom', 'مخصص']]} />
      {type === 'custom'
        ? <div className="grid2"><input type="date" value={custom.from} onChange={e => setCustom({ ...custom, from: e.target.value })} aria-label="من" /><input type="date" value={custom.to} onChange={e => setCustom({ ...custom, to: e.target.value })} aria-label="إلى" /></div>
        : <div className="month-nav"><button className="icon-btn" onClick={() => setOff(off - 1)} aria-label="السابق">›</button><b>{r.label}</b><button className="icon-btn" onClick={() => setOff(Math.min(0, off + 1))} disabled={off === 0} aria-label="التالي">‹</button></div>}
      {type === 'week' && <p className="muted small center">الأسبوع من الاثنين إلى الأحد: {r.from} → {r.to}</p>}

      <details className="filters">
        <summary>تصفية {(cat || acc || person || cur !== s.base) && <em className="tag warn">مفعّلة</em>}</summary>
        <div className="form">
          <div className="grid2">
            <select value={cat} onChange={e => setCat(e.target.value)}><option value="">كل التصنيفات</option>{cats.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select>
            <select value={acc} onChange={e => setAcc(e.target.value)}><option value="">كل الحسابات</option>{s.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </div>
          <div className="grid2">
            <select value={person} onChange={e => setPerson(e.target.value)}><option value="">كل الأشخاص</option>{s.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="none">غير محدد</option></select>
            <select value={cur} onChange={e => setCur(e.target.value)}>{(currencies.length ? currencies : CURRENCIES.slice(0, 1)).map(c => <option key={c}>{c}</option>)}</select>
          </div>
          <button type="button" className="link" onClick={() => { setCat(''); setAcc(''); setPerson(''); setCur(s.base) }}>مسح التصفية</button>
        </div>
      </details>

      <div className="grid3 summary">
        <Card><small className="muted">المصروف</small><div><Money v={m.expense} cur={sym} tone="neg" className="big" /></div><Delta cur={m.expense} prev={mp.expense} bad /></Card>
        <Card><small className="muted">الدخل</small><div><Money v={m.income} cur={sym} tone="pos" className="big" /></div><Delta cur={m.income} prev={mp.income} bad={false} /></Card>
        <Card><small className="muted">{m.net >= 0 ? 'الفائض' : 'العجز'}</small><div><Money v={m.net} cur={sym} tone="auto" className="big" /></div><small className="muted">السابقة: <Money v={mp.net} cur={sym} /></small></Card>
      </div>
      <p className="muted small">مقارنة بـ {prev.label}. لا تشمل التحويلات والقروض وسداد الديون.</p>

      {type === 'week' && days && (
        <Card title="المصروف حسب الأيام">
          <Bars rows={days.map((d, i) => ({ label: dayName(d.date), sub: d.date, value: d.value, color: 'var(--red)' }))} />
        </Card>
      )}
      {catRows.length > 0 && (
        <Card title={type === 'month' ? 'أكثر التصنيفات استهلاكاً' : 'حسب التصنيف'}>
          <div className="split">
            <Donut data={catRows.slice(0, 6).map((x, i) => ({ ...x, color: PALETTE[i] }))} center={<><small>المصروف</small><b><Money v={m.expense} cur={sym} /></b></>} />
            <Bars rows={catRows.slice(0, 8)} />
          </div>
          <small className="muted">اضغط تصنيفاً لتصفية القائمة.</small>
        </Card>
      )}

      <Card title="العمليات" action={<Seg value={kindSel} onChange={setKindSel} options={[['all', 'الكل'], ['expense', 'مصروف'], ['income', 'دخل']]} />}>
        <TxList txs={inP} onEdit={t => t._pending ? s.toast('بانتظار المزامنة') : s.openTx(t.kind, t)} empty="لا توجد عمليات في هذه الفترة" />
      </Card>

      {otherList.length > 0 && (
        <Card title="حركات تؤثر على الأرصدة ولا تدخل في الدخل والمصروف">
          {Object.entries(other).map(([c, o]) => (
            <div className="kv" key={c}>
              {o.transfer > 0 && <><span>تحويلات بين الحسابات ({c})</span><Money v={o.transfer} cur={c} /></>}
              {o.loan_received > 0 && <><span>قروض مستلمة</span><Money v={o.loan_received} cur={c} tone="pos" /></>}
              {o.loan_given > 0 && <><span>قروض ممنوحة</span><Money v={o.loan_given} cur={c} tone="neg" /></>}
              {o.debt_repay > 0 && <><span>سداد ديون علينا</span><Money v={o.debt_repay} cur={c} tone="neg" /></>}
              {o.debt_collect > 0 && <><span>استلام دفعات ديون لنا</span><Money v={o.debt_collect} cur={c} tone="pos" /></>}
              {o.adjust !== 0 && <><span>تسويات</span><Money v={o.adjust} cur={c} tone="auto" /></>}
            </div>
          ))}
          <button className="link" onClick={() => setShowOther(!showOther)}>{showOther ? 'إخفاء' : 'عرض'} الحركات ({otherList.length})</button>
          {showOther && <TxList txs={otherList} onEdit={t => t._pending ? s.toast('بانتظار المزامنة') : s.openTx(t.kind, t)} />}
        </Card>
      )}
    </div>
  )
}
