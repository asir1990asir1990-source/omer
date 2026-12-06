import { useState } from 'react'
import { useStore } from '../lib/store'
import { daysUntil, toTRY, unitLabel, num } from '../lib/finance'
import { Money, Amt, Card, Modal, Empty, Seg } from '../components/ui'

const key = d => (d.unit === 'GOLD' ? `GOLD${d.karat}` : d.unit)

export default function Debts() {
  const s = useStore(); const di = s.calc.di
  const [tab, setTab] = useState('we_owe'); const [open, setOpen] = useState(null); const [showDone, setShowDone] = useState(false)
  const given = tab === 'owed_to_us'
  const list = s.debts.filter(d => d.direction === tab)
  const active = list.filter(d => di[d.id].remaining > 0), done = list.filter(d => di[d.id].remaining <= 0)
  const by = given ? s.calc.owedByUnit.us : s.calc.owedByUnit.we
  const tryTotal = given ? s.calc.receivables : s.calc.payables

  function pay(d) { s.openTx(given ? 'debt_collect' : 'debt_repay', { debt_id: d.id }) }
  async function cancel(d) {
    const n = di[d.id].payments.length
    if (!confirm(`إلغاء دين «${d.person_name}» نهائياً من القوائم؟\nسيُلغى معه قرضه و${n} دفعة، وتعود أرصدة الحسابات كأن الدين لم يكن. يبقى الإلغاء مسجلاً في سجل النشاط.`)) return
    try { await s.cancelDebt(d.id); setOpen(null); s.toast('أُلغي الدين وحركاته') } catch (e) { s.toast(e.message) }
  }
  const card = d => {
    const x = di[d.id]; const pct = x.principal ? Math.min(100, x.paid / x.principal * 100) : 0
    const dd = d.due_date ? daysUntil(d.due_date) : null
    const tv = toTRY(x.remaining, x.unit, x.karat, s.rates)
    return (
      <Card key={d.id}>
        <div className="acc-top"><b>{d.person_name}</b>{dd != null && x.remaining > 0 && <small className={dd < 0 ? 'neg' : 'muted'}>{dd < 0 ? `متأخر ${-dd} يوم` : dd === 0 ? 'يستحق اليوم' : `بعد ${dd} يوم`}</small>}</div>
        <Amt v={x.remaining} unit={x.unit} karat={x.karat} tone={x.remaining <= 0 ? '' : given ? 'pos' : 'neg'} className="acc-bal" />
        {x.unit !== 'TRY' && <small className="muted">{tv ? <>≈ <Money v={num(tv)} /> بسعر اليوم</> : 'حدّد السعر في الإعدادات لعرض المكافئ بالليرة'}</small>}
        <div className="bar-track"><div className="bar-fill" style={{ width: pct + '%', background: 'var(--green)' }} /></div>
        <small className="muted">الأصل <Amt v={x.principal} unit={x.unit} karat={x.karat} /> · المسدّد <Amt v={x.paid} unit={x.unit} karat={x.karat} /> · {d.debt_date}</small>
        {d.notes && <small className="muted">{d.notes}</small>}
        <div className="btn-row small">
          {x.remaining > 0 && <button className="btn btn-dark small" onClick={() => pay(d)}>{given ? 'استلام دفعة' : 'سداد دفعة'}</button>}
          <button className="link" onClick={() => setOpen(d)}>التفاصيل والدفعات ({x.payments.length})</button>
        </div>
      </Card>
    )
  }
  const detail = open && di[open.id]
  return (
    <div className="stack">
      <div className="page-h"><h2>الديون</h2><button className="btn btn-green" onClick={() => s.openTx(given ? 'loan_given' : 'loan_received')}>+ {given ? 'قرض ممنوح' : 'دين علينا'}</button></div>
      <Seg value={tab} onChange={setTab} options={[['we_owe', 'علينا للآخرين'], ['owed_to_us', 'لنا عند الآخرين']]} />
      <Card>
        <small className="muted">{given ? 'إجمالي المستحق لنا' : 'إجمالي المستحق علينا'} (مكافئ بالليرة)</small>
        <div><Money v={tryTotal} tone={given ? 'pos' : 'neg'} className="big" /></div>
        <div className="unit-list">{Object.entries(by).map(([k, v]) => <Amt key={k} v={v} unit={k.startsWith('GOLD') ? 'GOLD' : k} karat={k.startsWith('GOLD') ? k.slice(4) : null} />)}</div>
        {s.calc.missing.length > 0 && <small className="neg">سعر غير محدّد: {s.calc.missing.join('، ')} — لا يدخل في المكافئ.</small>}
        <small className="muted">{given ? 'هذه ديون مستحقة وليست أموالاً متاحة قبل تحصيلها.' : 'هذه التزامات لا تغيّر أرصدة حساباتك حتى تسدّدها.'}</small>
      </Card>
      {list.length === 0 && <Empty text="لا توجد ديون في هذا القسم" />}
      <div className="grid-cards">{active.map(card)}</div>
      {done.length > 0 && <button className="link" onClick={() => setShowDone(!showDone)}>{showDone ? 'إخفاء' : 'عرض'} المسدّدة بالكامل ({done.length})</button>}
      {showDone && <div className="grid-cards dim">{done.map(card)}</div>}

      {open && detail && (
        <Modal wide title={`دين ${open.person_name}`} onClose={() => setOpen(null)}>
          <div className="kv">
            <span>النوع</span><b>{open.direction === 'owed_to_us' ? 'دين لنا' : 'دين علينا'}</b>
            <span>الوحدة</span><b>{unitLabel(open.unit, open.karat)}</b>
            <span>أصل الدين</span><Amt v={detail.principal} unit={open.unit} karat={open.karat} />
            <span>المسدّد</span><Amt v={detail.paid} unit={open.unit} karat={open.karat} />
            <span>المتبقي</span><Amt v={detail.remaining} unit={open.unit} karat={open.karat} tone={open.direction === 'owed_to_us' ? 'pos' : 'neg'} />
            {open.ref_price && <><span>السعر المرجعي عند التسجيل</span><Money v={open.ref_price} /></>}
            <span>التاريخ</span><b>{open.debt_date}</b>
            {open.due_date && <><span>السداد المتوقع</span><b>{open.due_date}</b></>}
          </div>
          <h4 className="sub-h">سجل الحركات</h4>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>التاريخ</th><th>الحساب</th><th>المبلغ الفعلي</th><th>المسوّى من الدين</th><th>السعر</th></tr></thead>
              <tbody>
                {[detail.loan, ...detail.payments.slice().sort((a, b) => a.occurred_on.localeCompare(b.occurred_on))].filter(Boolean).map(t => (
                  <tr key={t.id} onClick={() => { setOpen(null); !t._pending && s.openTx(t.kind, t) }}>
                    <td>{t.occurred_on}<br /><small className="muted">{t.kind === 'loan_given' || t.kind === 'loan_received' ? 'القرض الأصلي' : 'دفعة'}</small></td>
                    <td>{s.accName(t.account_id)}</td>
                    <td>{t.account_id ? <Money v={t.amount} cur={s.accounts.find(a => a.id === t.account_id)?.currency} /> : '—'}</td>
                    <td><Amt v={t.debt_amount ?? t.amount} unit={open.unit} karat={open.karat} /></td>
                    <td>{t.fx_price ? <span className="num" dir="ltr">{Number(t.fx_price)}</span> : '—'}</td>
                  </tr>
                ))}
                {!detail.loan && detail.payments.length === 0 && <tr><td colSpan="5" className="muted">لا توجد حركات</td></tr>}
              </tbody>
            </table>
          </div>
          <small className="muted">الأسعار المسجّلة ثابتة تاريخياً: تغيير السعر الحالي لا يغيّر الدفعات السابقة.</small>
          <div className="row-end">
            <button className="btn btn-ghost danger" onClick={() => cancel(open)}>إلغاء الدين</button>
            {detail.remaining > 0 && <button className="btn btn-dark" onClick={() => { setOpen(null); pay(open) }}>{open.direction === 'owed_to_us' ? 'استلام دفعة' : 'سداد دفعة'}</button>}
          </div>
        </Modal>
      )}
    </div>
  )
}
