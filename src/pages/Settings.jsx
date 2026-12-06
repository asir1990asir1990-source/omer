import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore, fetchAll } from '../lib/store'
import { downloadJSON, RATE_CODES, rateLabel, parseAmount } from '../lib/finance'
import { loadDemo } from '../lib/demo'
import { Card, Field, Err } from '../components/ui'

const TBL_ORDER = ['categories', 'people', 'accounts', 'debts', 'recurring_items', 'gold_holdings', 'charity_plans', 'transactions', 'rate_history']
const ACT = { INSERT: 'إضافة', UPDATE: 'تعديل', DELETE: 'حذف' }
const TN = { transactions: 'عملية', accounts: 'حساب', debts: 'دين', gold_holdings: 'ذهب', recurring_items: 'التزام', categories: 'تصنيف' }

function People() {
  const s = useStore(); const [name, setName] = useState('')
  async function add(e) { e.preventDefault(); if (!name.trim()) return; try { await s.db.insert('people', { name: name.trim(), sort: s.people.length + 1 }, 'people'); setName('') } catch (e2) { s.toast(/duplicate|unique/i.test(e2.message) ? 'الاسم موجود' : e2.message) } }
  return (
    <Card title="من يقوم بالعمليات">
      <p className="muted small">تظهر هذه الأسماء كخيار «من قام بالعملية» في كل عملية. يمكنك تعديل الاسم أو إضافة شخص أو إيقافه.</p>
      {s.people.map(p => (
        <div className="plan" key={p.id}>
          <input className="inl" defaultValue={p.name} onBlur={e => { const v = e.target.value.trim(); if (v && v !== p.name) s.db.update('people', p.id, { name: v }, 'people').catch(er => s.toast(er.message)) }} />
          <button className="link" onClick={() => s.db.update('people', p.id, { is_active: !p.is_active }, 'people')}>{p.is_active ? 'إيقاف' : 'تفعيل'}</button>
        </div>))}
      <form className="inline-form" onSubmit={add}><input placeholder="إضافة شخص" value={name} onChange={e => setName(e.target.value)} /><button className="btn btn-dark small">إضافة</button></form>
      <Field label="أنا على هذا الجهاز"><select value={s.person} onChange={e => s.setCurrentPerson(e.target.value)}>{s.activePeople.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <small className="muted">يُختار تلقائياً كمنفّذ للعمليات الجديدة على هذا الجهاز، ويمكن تغييره في كل عملية.</small>
    </Card>)
}

function Rates() {
  const s = useStore(); const [v, setV] = useState({}); const [hist, setHist] = useState(false)
  async function save(code) {
    const n = parseAmount(v[code]); if (!(n > 0)) return s.toast('أدخل سعراً أكبر من صفر')
    try { await s.setRate(code, n); setV(p => ({ ...p, [code]: '' })); s.toast('حُدّث السعر ✓') } catch (e) { s.toast(e.message) }
  }
  return (
    <Card title="أسعار الصرف والذهب">
      <p className="muted small">تُستخدم للمكافئ بالليرة فقط. كل تحديث يُحفظ في السجل، وكل عملية تحتفظ بالسعر الذي سُجّلت به، فلا تتغير الحسابات التاريخية.</p>
      {RATE_CODES.map(c => (
        <div className="plan" key={c}>
          <div><b>{rateLabel(c)}</b><br /><small className="muted">{s.rates[c] ? `الحالي: ${s.rates[c]} — ${new Date(s.ratesAt[c]).toLocaleString('ar-u-nu-latn')}` : 'غير محدد'}</small></div>
          <div className="inline-form"><input inputMode="decimal" placeholder="سعر جديد" value={v[c] ?? ''} onChange={e => setV(p => ({ ...p, [c]: e.target.value }))} /><button className="btn btn-dark small" onClick={() => save(c)}>تحديث</button></div>
        </div>))}
      <button className="link" onClick={() => setHist(!hist)}>{hist ? 'إخفاء' : 'عرض'} سجل الأسعار</button>
      {hist && <div className="log">{s.rateHistory.slice(0, 40).map(r => <div key={r.id}>{rateLabel(r.code)}: <b className="num" dir="ltr">{Number(r.rate)}</b> <small className="muted">{new Date(r.set_at).toLocaleString('ar-u-nu-latn')}</small></div>)}</div>}
    </Card>)
}

function Categories() {
  const s = useStore(); const [name, setName] = useState(''); const [kind, setKind] = useState('expense')
  async function add(e) { e.preventDefault(); if (!name.trim()) return; try { await s.db.insert('categories', { name: name.trim(), kind, sort: 99 }, 'categories'); setName('') } catch (e2) { s.toast(e2.message) } }
  const row = c => (
    <div className="plan" key={c.id}>
      <input className="inl" defaultValue={c.name} onBlur={e => e.target.value.trim() && e.target.value !== c.name && s.db.update('categories', c.id, { name: e.target.value.trim() }, 'categories')} />
      {c.kind === 'expense' && <input className="inl sm" inputMode="decimal" placeholder="ميزانية شهرية" defaultValue={c.monthly_budget ?? ''} onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== (c.monthly_budget == null ? null : Number(c.monthly_budget))) s.db.update('categories', c.id, { monthly_budget: v }, 'categories') }} />}
      <button className="link" onClick={() => s.db.update('categories', c.id, { is_active: !c.is_active }, 'categories')}>{c.is_active ? 'إيقاف' : 'تفعيل'}</button>
    </div>)
  return (
    <Card title="التصنيفات والميزانيات">
      <form className="inline-form" onSubmit={add}>
        <select value={kind} onChange={e => setKind(e.target.value)}><option value="expense">مصروف</option><option value="income">دخل</option></select>
        <input placeholder="تصنيف جديد" value={name} onChange={e => setName(e.target.value)} /><button className="btn btn-dark small">إضافة</button>
      </form>
      <h4 className="sub-h">المصروفات</h4>{s.categories.filter(c => c.kind === 'expense').map(row)}
      <h4 className="sub-h">الدخل</h4>{s.categories.filter(c => c.kind === 'income').map(row)}
    </Card>)
}

function Backup() {
  const s = useStore(); const [busy, setBusy] = useState(false)
  async function exportAll() {
    setBusy(true)
    try {
      const data = {}
      for (const t of TBL_ORDER) data[t] = await fetchAll(t)
      downloadJSON(`family-finance-backup-${new Date().toISOString().slice(0, 10)}.json`, { app: 'family-finance', version: 2, exported_at: new Date().toISOString(), data })
    } catch (e) { s.toast(e.message) } finally { setBusy(false) }
  }
  async function restore(e) {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return
    try {
      const j = JSON.parse(await file.text())
      if (j.app !== 'family-finance') throw new Error('ملف غير صالح')
      if (!confirm('سيتم دمج بيانات النسخة (إضافة/تحديث بحسب المعرّف) فوق البيانات الحالية. متابعة؟')) return
      setBusy(true)
      for (const t of TBL_ORDER) {
        const rows = (j.data[t] || []).map(r => ({ ...r, household_id: s.household.id, ...(r.created_by ? { created_by: s.uid } : {}), ...(t === 'transactions' ? { updated_by: null } : {}), ...(t === 'rate_history' ? { set_by: s.uid } : {}) }))
        for (let i = 0; i < rows.length; i += 400) {
          const { error } = await supabase.from(t).upsert(rows.slice(i, i + 400), { onConflict: 'id', ignoreDuplicates: t === 'rate_history' })
          if (error) throw new Error(`${t}: ${error.message}`)
        }
      }
      await s.loadAll(); s.toast('تمت الاستعادة ✓')
    } catch (e2) { s.toast('فشلت الاستعادة: ' + e2.message) } finally { setBusy(false) }
  }
  return (
    <Card title="النسخ الاحتياطي">
      <p className="muted">نسخة كاملة بصيغة JSON (تشمل المحذوف ناعماً وسجل الأسعار). احتفظ بها دورياً، وخاصة قبل أي تحديث.</p>
      <div className="btn-row"><button className="btn btn-dark" disabled={busy} onClick={exportAll}>تنزيل نسخة احتياطية</button>
        <label className="btn btn-ghost">استعادة من ملف<input type="file" accept="application/json" hidden onChange={restore} /></label></div>
    </Card>)
}

function Activity() {
  const s = useStore(); const [rows, setRows] = useState(null)
  useEffect(() => { supabase.from('audit_log').select('*').order('changed_at', { ascending: false }).limit(60).then(({ data }) => setRows(data || [])) }, [])
  const label = r => { const d = r.new_data || r.old_data || {}; return d.description || d.name || d.person_name || (d.amount ? d.amount : '') }
  const who = r => { const d = r.new_data || r.old_data || {}; return d.person_id ? s.personName(d.person_id) : '' }
  return (
    <Card title="سجل النشاط">
      {!rows ? <p className="muted">…</p> : rows.length === 0 ? <p className="muted">لا نشاط بعد</p> : (
        <div className="log">{rows.map(r => {
          const soft = r.action === 'UPDATE' && r.new_data?.deleted_at && !r.old_data?.deleted_at
          return <div key={r.id}>{soft ? 'حذف' : ACT[r.action]} {TN[r.table_name]} <em>{String(label(r))}</em> {who(r) && <small>({who(r)})</small>} <small className="muted">{new Date(r.changed_at).toLocaleString('ar-u-nu-latn')}</small></div>
        })}</div>)}
    </Card>)
}

export default function Settings() {
  const s = useStore()
  const [hhName, setHh] = useState(s.household.name)
  const [pw, setPw] = useState(''); const [pwErr, setPwErr] = useState(''); const [busy, setBusy] = useState(false)
  const hasDemo = s.accounts.some(a => a.is_demo) || s.txs.some(t => t.is_demo)

  async function saveName() {
    const { error } = await supabase.from('households').update({ name: hhName.trim() }).eq('id', s.household.id)
    s.toast(error ? error.message : 'تم الحفظ ✓'); s.loadAll()
  }
  async function changePw(e) {
    e.preventDefault(); setPwErr('')
    const { error } = await supabase.auth.updateUser({ password: pw }); if (error) return setPwErr(error.message)
    setPw(''); s.toast('تم تغيير كلمة المرور ✓')
  }
  async function demo(on) {
    setBusy(true)
    try {
      if (on) await loadDemo(s); else { if (!confirm('حذف كل البيانات التجريبية فقط؟ بياناتكم الحقيقية لا تتأثر.')) return; const { error } = await supabase.rpc('clear_demo_data'); if (error) throw error }
      await s.loadAll(); s.toast(on ? 'حُمّلت بيانات تجريبية' : 'حُذفت البيانات التجريبية')
    } catch (e) { s.toast(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="stack">
      <div className="page-h"><h2>الإعدادات</h2></div>
      <People />
      <Rates />
      <Categories />
      <Card title="العائلة">
        <div className="inline-form"><input value={hhName} onChange={e => setHh(e.target.value)} /><button className="btn btn-green small" onClick={saveName}>حفظ</button></div>
        <small className="muted">العملة الأساسية: {s.base}</small>
      </Card>
      <Backup />
      <Card title="بيانات تجريبية">
        <p className="muted">للتجربة فقط. حذفها لا يمس بياناتكم الحقيقية.</p>
        <div className="btn-row"><button className="btn btn-ghost" disabled={busy || (s.accounts.length > 0 && !hasDemo)} onClick={() => demo(true)}>تحميل بيانات تجريبية</button>{hasDemo && <button className="btn btn-ghost danger" disabled={busy} onClick={() => demo(false)}>حذف البيانات التجريبية</button>}</div>
      </Card>
      <Card title="الحساب">
        <form className="inline-form" onSubmit={changePw}><input type="password" minLength={6} required dir="ltr" autoComplete="new-password" placeholder="كلمة مرور جديدة" value={pw} onChange={e => setPw(e.target.value)} /><button className="btn btn-dark small">تغيير</button></form><Err text={pwErr} />
        <button className="btn btn-ghost danger block" onClick={() => { if (confirm('تسجيل الخروج من هذا الجهاز؟ ستحتاج لإدخال كلمة المرور مجدداً.')) { sessionStorage.setItem('ff_manual_out', '1'); supabase.auth.signOut() } }}>تسجيل الخروج من هذا الجهاز</button>
      </Card>
      <Activity />
    </div>
  )
}
