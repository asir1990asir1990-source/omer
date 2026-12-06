import { useEffect, useRef, useState } from 'react'
import { supabase, configured } from './lib/supabase'
import { StoreProvider, useStore } from './lib/store'
import Auth from './pages/Auth'
import Dashboard from './pages/Dashboard'
import Accounts from './pages/Accounts'
import Cashflow from './pages/Cashflow'
import Gold from './pages/Gold'
import Debts from './pages/Debts'
import Recurring from './pages/Recurring'
import Charity from './pages/Charity'
import Reports from './pages/Reports'
import Ledger from './pages/Ledger'
import Settings from './pages/Settings'
import TxForm from './components/TxForm'

const NAV = [
  ['home', 'الرئيسية', '🏠'], ['accounts', 'الحسابات', '🏦'], ['cashflow', 'الدخل والمصروفات', '↕️'], ['debts', 'الديون', '🤝'],
  ['gold', 'الذهب', '🪙'], ['reports', 'التقارير', '📊'], ['recurring', 'الالتزامات', '🗓️'], ['charity', 'الصدقات', '🤲'],
  ['ledger', 'سجل العمليات', '📒'], ['settings', 'الإعدادات', '⚙️'],
]
const MOBILE = ['home', 'accounts', 'cashflow', 'debts']

const Splash = ({ text = 'جارٍ التحميل…' }) => <div className="auth"><p className="muted">{text}</p></div>

function Setup() {
  return <div className="auth"><div className="auth-card form"><h1>إعداد مطلوب</h1><p>لم يتم ضبط متغيرات Supabase. أضف في Vercel (أو ملف <code>.env</code>):</p><pre dir="ltr">VITE_SUPABASE_URL=…{'\n'}VITE_SUPABASE_ANON_KEY=…</pre></div></div>
}

function SyncBadge() {
  const s = useStore()
  const failed = s.pending.filter(p => p.error).length, wait = s.pending.length - failed
  if (s.online && !wait && !failed) return null
  return (
    <div className={`sync ${failed ? 'bad' : ''}`}>
      {!s.online && <span>⚠️ لا يوجد اتصال — ما تضيفونه يُحفظ على الجهاز</span>}
      {wait > 0 && <span>⏳ {wait} بانتظار المزامنة</span>}
      {failed > 0 && <button onClick={() => confirm('حذف العمليات المرفوضة من الطابور؟') && s.discardFailed()}>تعذّرت مزامنة {failed} — إزالة</button>}
    </div>
  )
}

function Shell() {
  const s = useStore()
  const [page, setPage] = useState(location.hash.slice(1) || 'home')
  const [more, setMore] = useState(false)
  useEffect(() => { const h = () => { setPage(location.hash.slice(1) || 'home'); window.scrollTo(0, 0) }; window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h) }, [])
  const go = p => { location.hash = p; setMore(false) }

  if (s.loading) return <Splash />
  if (s.error) return <div className="auth"><div className="auth-card form"><h1>تعذّر التحميل</h1><p className="err">{s.error}</p><p className="muted small">تأكد من تطبيق ملفات migrations (001 ثم 002 ثم 003) في Supabase.</p><button className="btn btn-green" onClick={() => location.reload()}>إعادة المحاولة</button></div></div>

  const View = { home: <Dashboard go={go} />, accounts: <Accounts />, cashflow: <Cashflow />, debts: <Debts />, gold: <Gold />, reports: <Reports />, recurring: <Recurring />, charity: <Charity />, ledger: <Ledger />, settings: <Settings /> }[page] || <Dashboard go={go} />
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><span className="logo-mark sm">₺</span><div><b>{s.household?.name}</b><small>{s.personName(s.person)}</small></div></div>
        <nav>{NAV.map(([k, l, i]) => <button key={k} className={page === k ? 'on' : ''} onClick={() => go(k)}><span>{i}</span>{l}</button>)}</nav>
      </aside>
      <main className="main">
        <SyncBadge />
        <div className="quick-desktop noprint">
          <button className="btn btn-green" onClick={() => s.openTx('income')}>+ دخل</button>
          <button className="btn btn-red" onClick={() => s.openTx('expense')}>− مصروف</button>
          <button className="btn btn-dark" onClick={() => s.openTx('transfer')}>⇄ أخرى</button>
        </div>
        {View}
      </main>
      <div className="fabbar noprint">
        <button className="btn btn-green" onClick={() => s.openTx('income')}>+ دخل</button>
        <button className="btn btn-red" onClick={() => s.openTx('expense')}>− مصروف</button>
      </div>
      <nav className="bottom noprint">
        {MOBILE.map(k => { const [, l, i] = NAV.find(n => n[0] === k); return <button key={k} className={page === k ? 'on' : ''} onClick={() => go(k)}><span>{i}</span>{l}</button> })}
        <button className={more || !MOBILE.includes(page) ? 'on' : ''} onClick={() => setMore(!more)}><span>☰</span>المزيد</button>
      </nav>
      {more && <div className="more" onClick={() => setMore(false)}><div className="more-grid" onClick={e => e.stopPropagation()}>{NAV.filter(n => !MOBILE.includes(n[0])).map(([k, l, i]) => <button key={k} onClick={() => go(k)}><span>{i}</span>{l}</button>)}</div></div>}
      {s.dialog && <TxForm kind={s.dialog.kind} initial={s.dialog.initial} onSaved={s.dialog.onSaved} onClose={s.closeDialog} />}
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [expired, setExpired] = useState(false)
  const had = useRef(false)
  useEffect(() => {
    if (!configured) return
    // الجلسة محفوظة في الجهاز وتتجدد تلقائياً؛ لا تظهر شاشة الدخول ما دامت صالحة
    supabase.auth.getSession().then(({ data }) => { had.current = Boolean(data.session); setSession(data.session) })
    const { data } = supabase.auth.onAuthStateChange((event, sess) => {
      if (event === 'SIGNED_OUT' && had.current && !sessionStorage.getItem('ff_manual_out')) setExpired(true)
      if (event === 'SIGNED_IN') { sessionStorage.removeItem('ff_manual_out'); setExpired(false) }
      had.current = Boolean(sess)
      setSession(sess)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  if (!configured) return <Setup />
  if (session === undefined) return <Splash />
  if (!session) return <Auth expired={expired} />
  return <StoreProvider key={session.user.id} session={session}><Shell /></StoreProvider>
}
