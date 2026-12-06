import { useState } from 'react'
import { useStore } from '../lib/store'
import { periodRange, summarize, filterTx, savingsSeries, downloadCSV, KIND_LABEL, txCur } from '../lib/finance'
import { Money, Card, Bars, Donut, Line, Seg, Modal, PALETTE } from '../components/ui'
import { TxList } from '../components/TxList'

export default function Reports() {
  const s = useStore()
  const [type, setType] = useState('month'); const [custom, setCustom] = useState({ from: '', to: '' }); const [drill, setDrill] = useState(null)
  const [cur, setCur] = useState(s.base)
  const currencies = [...new Set(s.accounts.map(a => a.currency))]
  const r = periodRange(type, 0, custom)
  const all = filterTx(s.txs, s.accounts, { range: r })
  const cash = filterTx(s.txs, s.accounts, { range: r, currency: cur, kinds: ['income', 'expense'] })
  const m = summarize(cash)
  const catRows = Object.entries(m.cat).map(([id, v]) => ({ id, label: id === 'none' ? 'بدون تصنيف' : s.catOf(id)?.name, icon: s.catOf(id)?.icon, value: v })).sort((a, b) => b.value - a.value)
  const open = (title, fn) => setDrill({ title, list: cash.filter(fn) })
  const series = savingsSeries(s.accounts, s.txs, s.gold, s.base)
  const people = [...s.people.map(p => [p.id, p.name]), ['none', 'غير محدد']].filter(([id]) => m.byPerson[id])

  function exportCsv() {
    const head = ['التاريخ', 'النوع', 'الوصف', 'التصنيف', 'الحساب', 'إلى حساب', 'المبلغ', 'العملة', 'المبلغ المستلم', 'المسوّى من الدين', 'سعر التحويل', 'من قام بالعملية', 'ملاحظات']
    const rows = all.slice().reverse().map(t => [t.occurred_on, KIND_LABEL[t.kind], t.description, s.catOf(t.category_id)?.name, s.accName(t.account_id), t.to_account_id ? s.accName(t.to_account_id) : '', t.amount, txCur(t, s.accounts), t.to_amount ?? '', t.debt_amount ?? '', t.fx_price ?? '', s.personName(t.person_id), t.notes])
    downloadCSV(`تقرير_${r.from}_${r.to}.csv`, [head, ...rows])
  }
  const cmp = (title, key, kind) => (
    <Card title={title}>
      <Bars rows={people.map(([id, name], i) => ({ label: name, value: m.byPerson[id][key], color: PALETTE[i % PALETTE.length], onClick: () => open(`${title} — ${name}`, t => t.kind === kind && (t.person_id || 'none') === id) }))} />
    </Card>
  )
  return (
    <div className="stack printable">
      <div className="page-h noprint"><h2>التقارير</h2>
        <div className="btn-row"><button className="btn btn-dark small" onClick={exportCsv}>تصدير Excel/CSV</button><button className="btn btn-dark small" onClick={() => window.print()}>طباعة / PDF</button></div>
      </div>
      <div className="noprint"><Seg value={type} onChange={setType} options={[['day', 'اليوم'], ['week', 'الأسبوع'], ['month', 'الشهر'], ['year', 'السنة'], ['custom', 'مخصص']]} /></div>
      {type === 'custom' && <div className="grid2 noprint"><input type="date" value={custom.from} onChange={e => setCustom({ ...custom, from: e.target.value })} /><input type="date" value={custom.to} onChange={e => setCustom({ ...custom, to: e.target.value })} /></div>}
      <div className="btn-row"><p className="muted">الفترة: {r.from} → {r.to}</p>{currencies.length > 1 && <select className="inl sm noprint" value={cur} onChange={e => setCur(e.target.value)}>{currencies.map(c => <option key={c}>{c}</option>)}</select>}</div>
      <div className="grid3 summary">
        <Card><small className="muted">الدخل</small><div><Money v={m.income} cur={cur} tone="pos" className="big" /></div></Card>
        <Card><small className="muted">المصروفات</small><div><Money v={m.expense} cur={cur} tone="neg" className="big" /></div></Card>
        <Card><small className="muted">{m.net >= 0 ? 'الفائض' : 'العجز'}</small><div><Money v={m.net} cur={cur} tone="auto" className="big" /></div></Card>
      </div>
      <small className="muted">الدخل والمصروف الاعتياديان فقط: بلا تحويلات ولا قروض ولا سداد ديون ولا تسويات.</small>
      <div className="grid-cards">{people.length > 0 && cmp('الدخل حسب الشخص', 'income', 'income')}{people.length > 0 && cmp('المصروف حسب من قام به', 'expense', 'expense')}</div>
      <Card title="توزيع المصروفات حسب التصنيف">
        {catRows.length === 0 ? <p className="muted">لا توجد مصروفات في هذه الفترة</p> : (
          <div className="split">
            <Donut data={catRows.slice(0, 8).map((x, i) => ({ ...x, color: PALETTE[i] }))} center={<><small>المجموع</small><b><Money v={m.expense} cur={cur} /></b></>} />
            <Bars rows={catRows.map(x => ({ ...x, onClick: () => open(x.label, t => t.kind === 'expense' && (t.category_id || 'none') === x.id) }))} />
          </div>)}
      </Card>
      <Card title="تطور المدخرات بالليرة (سيولة + ذهب بسعر الشراء)"><Line values={series.map(x => x.value)} labels={series.map(x => x.label)} /></Card>
      {drill && <Modal wide title={drill.title} onClose={() => setDrill(null)}><TxList txs={drill.list} onEdit={t => { setDrill(null); !t._pending && s.openTx(t.kind, t) }} /></Modal>}
    </div>
  )
}
