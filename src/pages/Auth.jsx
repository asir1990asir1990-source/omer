import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Field, Err } from '../components/ui'

const ar = m => /Invalid login/i.test(m) ? 'البريد أو كلمة المرور غير صحيحة' : /not confirmed/i.test(m) ? 'أكّد بريد الحساب من الرسالة التي وصلت إليه أولاً' : /fetch|network/i.test(m) ? 'لا يوجد اتصال بالإنترنت' : m

// دخول بسيط للحساب المشترك. الجلسة تُحفظ على الجهاز وتُجدَّد تلقائياً، فلا تظهر هذه الشاشة إلا عند أول دخول أو انتهاء الجلسة.
export default function Auth({ expired }) {
  const [email, setEmail] = useState(localStorage.getItem('ff_email') || ''); const [pw, setPw] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw }); if (error) throw error
      localStorage.setItem('ff_email', email.trim())
    } catch (e2) { setErr(ar(e2.message)) } finally { setBusy(false) }
  }
  return (
    <div className="auth">
      <form className="auth-card form" onSubmit={submit}>
        <div className="logo-mark" aria-hidden="true">₺</div>
        <h1>مالية العائلة</h1>
        {expired ? <div className="alert warn">انتهت الجلسة. سجّل الدخول مرة أخرى.</div> : <p className="muted">سجّل الدخول مرة واحدة على هذا الجهاز، وسيبقى مفتوحاً.</p>}
        <Field label="البريد الإلكتروني"><input type="email" required autoComplete="username" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} /></Field>
        <Field label="كلمة المرور"><input type="password" required autoComplete="current-password" dir="ltr" value={pw} onChange={e => setPw(e.target.value)} /></Field>
        <Err text={err} />
        <button className="btn btn-green block" disabled={busy}>{busy ? '…' : 'دخول'}</button>
      </form>
    </div>
  )
}
