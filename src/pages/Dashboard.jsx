import { useState } from 'react'
import { useStore } from '../lib/store'
import { periodRange, summarize, filterTx, unitSym, KARATS } from '../lib/finance'
import { Money, Amt, Card, Seg, Bars } from '../components/ui'
import { TxList } from '../components/TxList'

const unitName = k => k.startsWith('GOLD') ? { unit: 'GOLD', karat: k.slice(4) } : { unit: k }
function UnitList({ obj }) {
  const e = Object.entries(obj)
  if (!e.length) return <span className="muted">لا شيء</span>
  return <span className="unit-list">{e.map(([k, v]) => { const u = unitName(k); return <Amt key={k} v={v} unit={u.unit} karat={u.karat} /> })}</span>
}

export default function Dashboard({ go }) {
  const s = useStore(); const c = s.calc
  const [per, setPer] = useState('month')
  const r = periodRange(per, 0)
  const m = summarize(filterTx(s.txs, s.accounts, { range: r, currency: s.base, kinds: ['income', 'expense'] }))
  const cats = Object.entries(m.cat).map(([id, v]) => ({ label: id === 'none' ? 'بدون تصنيف' : s.catOf(id)?.name, icon: s.catOf(id)?.icon, value: v })).sort((a, b) => b.value - a.value).slice(0, 4)
  const missing = c.missing.map(x => x === 'USD' ? 'الدولار' : x === 'EUR' ? 'اليورو' : x.startsWith('G') ? `ذهب عيار ${x.slice(1)}` : x)
  const accs = s.visibleAccounts

  return (
    <div className="stack">
      {s.alerts.length > 0 && <div className="alerts">{s.alerts.slice(0, 5).map((a, i) => <button key={i} className={`alert ${a.tone}`} onClick={() => go(a.go)}>{a.text}</button>)}</div>}
      {missing.length > 0 && <button className="alert warn" onClick={() => go('settings')}>أسعار غير محدّدة ({missing.join('، ')}): لذلك لا تدخل في المكافئ بالليرة. حدّدها من الإعدادات.</button>}

      {/* 1) الأموال الفعلية — الحسابات فقط */}
      <section className="hero">
        <span>الموجود فعلياً في الحسابات</span>
        <Money v={c.funds} className="hero-num" />
        <small>مكافئ بالليرة · الحسابات فقط، بلا ديون</small>
        {Object.keys(c.perCur).length > 0 && <div className="hero-cur">{Object.entries(c.perCur).map(([k, v]) => <Money key={k} v={v} cur={k} />)}</div>}
      </section>

      {/* 2) الديون: منفصلة */}
      <div className="grid2">
        <button className="card debt-card us" onClick={() => go('debts')}>
          <small>لنا عند الآخرين</small><Money v={c.receivables} tone="pos" className="big" />
          <UnitList obj={c.owedByUnit.us} />
        </button>
        <button className="card debt-card we" onClick={() => go('debts')}>
          <small>علينا للآخرين</small><Money v={c.payables} tone="neg" className="big" />
          <UnitList obj={c.owedByUnit.we} />
        </button>
      </div>

      {/* 3) الصافي والمتبقي — كل معادلة بمكوّناتها */}
      <Card title="الوضع المالي بعد الديون">
        <div className="eq">
          <div><small>الأموال الفعلية</small><Money v={c.funds} /></div><b>+</b>
          <div><small>لنا</small><Money v={c.receivables} tone="pos" /></div><b>−</b>
          <div><small>علينا</small><Money v={c.payables} tone="neg" /></div><b>=</b>
          <div className="res"><small>صافي الوضع المالي</small><Money v={c.net} tone="auto" /></div>
        </div>
        <div className="eq line2">
          <div><small>الأموال الفعلية</small><Money v={c.funds} /></div><b>−</b>
          <div><small>علينا</small><Money v={c.payables} tone="neg" /></div><b>=</b>
          <div className="res"><small>المتبقي بعد سداد ما علينا</small><Money v={c.afterDebts} tone="auto" /></div>
        </div>
        <small className="muted">ديوننا على الآخرين لا تُعدّ أموالاً متاحة قبل تحصيلها، ولا تغيّر أرصدة الحسابات.</small>
      </Card>

      {/* 4) الدخل والمصروف للفترة */}
      <Card title="الدخل والمصروف" action={<button className="link" onClick={() => go('cashflow')}>التفاصيل</button>}>
        <Seg value={per} onChange={setPer} options={[['day', 'اليوم'], ['week', 'الأسبوع'], ['month', 'الشهر']]} />
        <p className="muted small">{r.label}</p>
        <div className="grid3">
          <div><small className="muted">الدخل</small><div><Money v={m.income} tone="pos" /></div></div>
          <div><small className="muted">المصروف</small><div><Money v={m.expense} tone="neg" /></div></div>
          <div><small className="muted">الفرق</small><div><Money v={m.net} tone="auto" /></div></div>
        </div>
        {cats.length > 0 && <Bars rows={cats} />}
        <small className="muted">لا تشمل التحويلات والقروض وسداد الديون.</small>
      </Card>

      {/* 5) ملخص الحسابات */}
      <Card title="الحسابات" action={<button className="link" onClick={() => go('accounts')}>إدارة</button>}>
        {accs.length === 0 ? <p className="muted">أضف أول حساب من صفحة الحسابات.</p> : (
          <div className="kv">{accs.map(a => <span key={a.id} style={{ display: 'contents' }}><span>{a.name}</span><Money v={c.bal[a.id]} cur={a.currency} tone={c.bal[a.id] < 0 ? 'neg' : ''} /></span>)}</div>
        )}
      </Card>

      <Card title="آخر العمليات" action={<button className="link" onClick={() => go('ledger')}>عرض الكل</button>}>
        <TxList txs={s.txs.slice(0, 6)} onEdit={t => t._pending ? s.toast('بانتظار المزامنة') : s.openTx(t.kind, t)} empty="لا توجد عمليات بعد." />
      </Card>
    </div>
  )
}
