// =====================================================================
// كل الحسابات المالية في مكان واحد، بحساب عشري دقيق (decimal.js).
// لا أرقام مخزّنة قابلة للانحراف: كل شيء يُشتق من سجل الحركات.
// الأرقام تُرجَع كـ number فقط عند العرض (بعد التقريب حسب الوحدة).
// =====================================================================
import Decimal from 'decimal.js'
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export const D = v => new Decimal(v === null || v === undefined || v === '' ? 0 : String(v))
const DP = { TRY: 2, USD: 2, EUR: 2, GOLD: 3 }       // منازل التقريب لكل وحدة
export const dpOf = unit => DP[unit] ?? 2
export const round = (v, unit = 'TRY') => D(v).toDecimalPlaces(dpOf(unit), Decimal.ROUND_HALF_UP)
export const num = (v, unit = 'TRY') => round(v, unit).toNumber()

export const IN = ['income', 'loan_received', 'debt_collect', 'adjust_in']
export const OUT = ['expense', 'loan_given', 'debt_repay', 'adjust_out']
export const KIND_LABEL = {
  income: 'دخل', expense: 'مصروف', transfer: 'تحويل بين الحسابات',
  loan_received: 'قرض مستلم', loan_given: 'قرض ممنوح',
  debt_repay: 'سداد دين علينا', debt_collect: 'استلام دفعة من دين لنا',
  adjust_in: 'تسوية (زيادة)', adjust_out: 'تسوية (نقص)',
}
export const ACC_TYPES = { cash: 'نقد', bank: 'حساب بنكي', wallet: 'محفظة إلكترونية', other: 'أخرى' }
export const FREQ = { daily: 'يومي', weekly: 'أسبوعي', monthly: 'شهري', yearly: 'سنوي', custom: 'مخصص' }
export const CURRENCIES = ['TRY', 'USD', 'EUR']
export const KARATS = [24, 22, 21, 18]
export const RATE_CODES = ['USD', 'EUR', 'G24', 'G22', 'G21', 'G18']
export const rateLabel = c => c === 'USD' ? 'الدولار (ليرة لكل 1$)' : c === 'EUR' ? 'اليورو (ليرة لكل 1€)' : `ذهب عيار ${c.slice(1)} (ليرة لكل غرام)`
export const unitLabel = (unit, karat) => unit === 'GOLD' ? `غرام ذهب عيار ${karat}` : unit === 'TRY' ? 'ليرة' : unit === 'USD' ? 'دولار' : 'يورو'
export const unitSym = unit => ({ TRY: '₺', USD: '$', EUR: '€', GOLD: 'غ' }[unit] || unit)

const iso = d => d.toLocaleDateString('sv-SE')

// ---------- التواريخ ----------
export const todayStr = () => iso(new Date())
export const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d) }
export const daysUntil = s => Math.round((new Date(s + 'T12:00:00') - new Date(todayStr() + 'T12:00:00')) / 864e5)
export function addFreq(s, freq, custom = 30) {
  const d = new Date(s + 'T12:00:00')
  if (freq === 'daily') d.setDate(d.getDate() + 1)
  else if (freq === 'weekly') d.setDate(d.getDate() + 7)
  else if (freq === 'monthly') {
    const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 1)
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  } else if (freq === 'yearly') d.setFullYear(d.getFullYear() + 1)
  else d.setDate(d.getDate() + Number(custom || 30))
  return iso(d)
}
const arLabel = (d, o) => d.toLocaleDateString('ar-u-nu-latn', o)
export function dayRange(offset = 0, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
  return { from: iso(d), to: iso(d), label: arLabel(d, { weekday: 'long', day: 'numeric', month: 'long' }) }
}
// الأسبوع يبدأ يوم الاثنين وينتهي الأحد
export function weekRange(offset = 0, now = new Date()) {
  const dow = (now.getDay() + 6) % 7                       // الاثنين = 0
  const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow + offset * 7)
  const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6)
  return { from: iso(s), to: iso(e), label: `${arLabel(s, { day: 'numeric', month: 'short' })} – ${arLabel(e, { day: 'numeric', month: 'short' })}` }
}
export function monthRange(offset = 0, now = new Date()) {
  const s = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const e = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)
  return { from: iso(s), to: iso(e), label: arLabel(s, { month: 'long', year: 'numeric' }) }
}
export function periodRange(type, offset = 0, custom = {}) {
  const t = todayStr()
  if (type === 'day') return dayRange(offset)
  if (type === 'week') return weekRange(offset)
  if (type === 'month') return monthRange(offset)
  if (type === 'year') { const y = new Date().getFullYear() + offset; return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) } }
  return { from: custom.from || t, to: custom.to || t, label: 'فترة مخصصة' }
}
export const inRange = (t, r) => t.occurred_on >= r.from && t.occurred_on <= r.to
export function eachDay(r) {
  const out = []; let d = r.from
  for (let i = 0; d <= r.to && i < 400; i++) { out.push(d); d = addDays(d, 1) }
  return out
}

export function parseAmount(v) {
  const s = String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫,]/g, '.').replace(/[^\d.]/g, '')
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : 0
}

// ---------- العملات والأسعار ----------
export const txCur = (t, accounts) => t.currency || accounts.find(a => a.id === t.account_id)?.currency || (t.account_id ? 'TRY' : 'GOLD')
// آخر سعر مسجّل لكل رمز (سجل الأسعار لا يُعدَّل، فآخر سطر هو الحالي)
export function latestRates(history) {
  const out = {}, at = {}
  for (const r of history || []) {
    if (!(r.code in out) || r.set_at > at[r.code]) { out[r.code] = Number(r.rate); at[r.code] = r.set_at }
  }
  return out
}
export function rateTimes(history) {
  const at = {}
  for (const r of history || []) if (!(r.code in at) || r.set_at > at[r.code]) at[r.code] = r.set_at
  return at
}
export const rateCodeOf = (unit, karat) => unit === 'GOLD' ? 'G' + karat : unit
// قيمة وحدة بالليرة التركية بحسب الأسعار المعتمدة؛ null إن لم يُحدَّد السعر (لا أسعار مفترضة)
export function toTRY(amount, unit, karat, rates) {
  if (unit === 'TRY') return D(amount)
  const p = rates[rateCodeOf(unit, karat)]
  return p > 0 ? D(amount).times(p) : null
}

// خطة التحويل بين وحدتين. السعر دائماً "ليرة لكل 1 دولار/يورو/غرام".
export function fxPlan(from, to, karat) {
  if (from === to) return { same: true }
  if (from === 'TRY' && (to === 'USD' || to === 'EUR')) return { code: to, op: 'divide' }
  if ((from === 'USD' || from === 'EUR') && to === 'TRY') return { code: from, op: 'multiply' }
  if (from === 'TRY' && to === 'GOLD') return { code: 'G' + karat, op: 'divide' }
  return { unsupported: true }
}
// from → to
export function convertAmount(plan, amount, price, toUnit) {
  const p = D(price); if (!(p.gt(0))) return D(0)
  return round(plan.op === 'divide' ? D(amount).div(p) : D(amount).times(p), toUnit)
}
// to → from
export function convertBack(plan, toAmount, price, fromUnit) {
  const p = D(price); if (!(p.gt(0))) return D(0)
  return round(plan.op === 'divide' ? D(toAmount).times(p) : D(toAmount).div(p), fromUnit)
}

// ---------- الأرصدة ----------
export function balances(accounts, txs) {
  const b = {}
  accounts.forEach(a => { b[a.id] = D(a.opening_balance) })
  for (const t of txs) {
    const amt = D(t.amount)
    if (t.kind === 'transfer') {
      if (t.account_id in b) b[t.account_id] = b[t.account_id].minus(amt)
      if (t.to_account_id in b) b[t.to_account_id] = b[t.to_account_id].plus(t.to_amount != null ? D(t.to_amount) : amt)
    } else if (t.account_id in b) {
      if (IN.includes(t.kind)) b[t.account_id] = b[t.account_id].plus(amt)
      else if (OUT.includes(t.kind)) b[t.account_id] = b[t.account_id].minus(amt)
    }
  }
  const out = {}
  accounts.forEach(a => { out[a.id] = num(b[a.id], a.currency) })
  return out
}

// الدين: الأصل − مجموع الدفعات بوحدة الدين (debt_amount) — لا يتأثر بتغير الأسعار لاحقاً
export function debtInfo(debts, txs) {
  const out = {}
  debts.forEach(d => { out[d.id] = { unit: d.unit || 'TRY', karat: d.karat, principal: D(d.principal), paid: D(0), payments: [], loan: null } })
  for (const t of txs) {
    const o = out[t.debt_id]; if (!o) continue
    if (t.kind === 'debt_repay' || t.kind === 'debt_collect') { o.paid = o.paid.plus(D(t.debt_amount ?? t.amount)); o.payments.push(t) }
    else if (t.kind === 'loan_given' || t.kind === 'loan_received') o.loan = t
  }
  Object.values(out).forEach(o => {
    o.remaining = num(o.principal.minus(o.paid), o.unit)
    o.paid = num(o.paid, o.unit); o.principal = num(o.principal, o.unit)
  })
  return out
}

export function goldInfo(holdings, rates) {
  const out = {}; let cost = D(0), value = D(0), grams = D(0), missing = false
  for (const k of KARATS) {
    const hs = holdings.filter(h => Number(h.karat) === k)
    const g = hs.reduce((a, h) => a.plus(D(h.grams)), D(0))
    const c = hs.reduce((a, h) => a.plus(D(h.grams).times(D(h.price_per_gram))), D(0))
    const price = rates['G' + k] > 0 ? rates['G' + k] : null
    const v = price != null ? g.times(price) : c
    out[k] = { grams: num(g, 'GOLD'), cost: num(c), price, value: num(v), estimated: price == null && g.gt(0), pieces: hs.reduce((a, h) => a + (Number(h.pieces) || 0), 0), count: hs.length }
    if (price == null && g.gt(0)) missing = true
    cost = cost.plus(c); value = value.plus(v); grams = grams.plus(g)
  }
  out.total = { grams: num(grams, 'GOLD'), cost: num(cost), value: num(value), missing }
  return out
}

// ---------- المؤشرات الخمسة المنفصلة ----------
//  funds       = الأموال الفعلية في الحسابات فقط
//  receivables = ديون لنا   |  payables = ديون علينا
//  net         = funds + receivables − payables
//  afterDebts  = funds − payables   (ديون لنا ليست متاحة قبل تحصيلها)
export function computeAll({ accounts, transactions, debts }, rates = {}) {
  const bal = balances(accounts, transactions)
  const perCur = {}
  accounts.forEach(a => { perCur[a.currency] = (perCur[a.currency] || D(0)).plus(D(bal[a.id])) })
  const missing = new Set()
  let funds = D(0)
  for (const [cur, amt] of Object.entries(perCur)) {
    const v = toTRY(amt, cur, null, rates)
    if (v) funds = funds.plus(v); else if (!amt.isZero()) missing.add(cur)
  }
  const di = debtInfo(debts, transactions)
  let rec = D(0), pay = D(0)
  const byUnit = { us: {}, we: {} }
  for (const d of debts) {
    const x = di[d.id]; if (!(x.remaining > 0)) continue
    const side = d.direction === 'owed_to_us' ? 'us' : 'we'
    const key = x.unit === 'GOLD' ? `GOLD${x.karat}` : x.unit
    byUnit[side][key] = (byUnit[side][key] || D(0)).plus(D(x.remaining))
    const v = toTRY(x.remaining, x.unit, x.karat, rates)
    if (v == null) { missing.add(rateCodeOf(x.unit, x.karat)); continue }
    if (side === 'us') rec = rec.plus(v); else pay = pay.plus(v)
  }
  const conv = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, num(v, k.startsWith('GOLD') ? 'GOLD' : k)]))
  return {
    bal, perCur: conv(perCur), di, missing: [...missing],
    funds: num(funds), receivables: num(rec), payables: num(pay),
    net: num(funds.plus(rec).minus(pay)), afterDebts: num(funds.minus(pay)),
    owedByUnit: { us: conv(byUnit.us), we: conv(byUnit.we) },
  }
}

// ---------- الدخل والمصروف (العادي فقط: لا تحويلات ولا قروض ولا سداد ديون) ----------
export function filterTx(txs, accounts, f = {}) {
  return txs.filter(t => {
    if (f.range && !inRange(t, f.range)) return false
    if (f.kinds && !f.kinds.includes(t.kind)) return false
    if (f.currency && txCur(t, accounts) !== f.currency) return false
    if (f.category && (t.category_id || 'none') !== f.category) return false
    if (f.account && t.account_id !== f.account && t.to_account_id !== f.account) return false
    if (f.person && (t.person_id || 'none') !== f.person) return false
    return true
  })
}
export function summarize(txs) {
  let income = D(0), expense = D(0), fixed = D(0)
  const byPerson = {}, cat = {}, incomeCat = {}
  const pp = k => (byPerson[k] ||= { income: D(0), expense: D(0) })
  for (const t of txs) {
    const a = D(t.amount), p = t.person_id || 'none'
    if (t.kind === 'income') { income = income.plus(a); pp(p).income = pp(p).income.plus(a); const k = t.category_id || 'none'; incomeCat[k] = (incomeCat[k] || D(0)).plus(a) }
    else if (t.kind === 'expense') { expense = expense.plus(a); pp(p).expense = pp(p).expense.plus(a); if (t.recurring_id) fixed = fixed.plus(a); const k = t.category_id || 'none'; cat[k] = (cat[k] || D(0)).plus(a) }
  }
  const n = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, num(v)]))
  return {
    income: num(income), expense: num(expense), fixed: num(fixed), net: num(income.minus(expense)),
    byPerson: Object.fromEntries(Object.entries(byPerson).map(([k, v]) => [k, { income: num(v.income), expense: num(v.expense) }])),
    cat: n(cat), incomeCat: n(incomeCat),
  }
}
// حركات تؤثر على الأرصدة لكنها خارج الاستهلاك: لكل عملة
export function nonCashflow(txs, accounts) {
  const out = {}
  const add = (cur, key, v) => { out[cur] ||= { transfer: D(0), loan_received: D(0), loan_given: D(0), debt_repay: D(0), debt_collect: D(0), adjust: D(0), count: 0 }; out[cur][key] = out[cur][key].plus(D(v)); out[cur].count++ }
  for (const t of txs) {
    const cur = txCur(t, accounts)
    if (['transfer', 'loan_received', 'loan_given', 'debt_repay', 'debt_collect'].includes(t.kind)) add(cur, t.kind, t.amount)
    else if (t.kind === 'adjust_in') add(cur, 'adjust', t.amount)
    else if (t.kind === 'adjust_out') add(cur, 'adjust', D(t.amount).neg())
  }
  return Object.fromEntries(Object.entries(out).map(([c, o]) => [c, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'count' ? v : num(v, c)]))]))
}
export function dailyExpense(txs, range) {
  const m = {}
  for (const t of txs) if (t.kind === 'expense') m[t.occurred_on] = (m[t.occurred_on] || D(0)).plus(D(t.amount))
  return eachDay(range).map(date => ({ date, value: num(m[date] || 0) }))
}
// الفترة السابقة المماثلة للمقارنة
export function previousRange(type, offset, custom = {}) {
  if (type === 'custom') {
    const days = eachDay(custom).length || 1
    return { from: addDays(custom.from, -days), to: addDays(custom.from, -1), label: 'الفترة السابقة' }
  }
  return periodRange(type, offset - 1)
}

// تطور المدخرات: سيولة الليرة + الذهب (بسعر الشراء) في نهاية كل شهر
export function savingsSeries(accounts, txs, gold, base = 'TRY', months = 12) {
  const ids = new Set(accounts.filter(a => a.currency === base).map(a => a.id))
  const opening = accounts.filter(a => ids.has(a.id)).reduce((a, x) => a.plus(D(x.opening_balance)), D(0))
  const out = []
  for (let i = months - 1; i >= 0; i--) {
    const r = monthRange(-i); let v = opening
    for (const t of txs) {
      if (t.occurred_on > r.to) continue
      const a = D(t.amount)
      if (t.kind === 'transfer') { if (ids.has(t.account_id)) v = v.minus(a); if (ids.has(t.to_account_id)) v = v.plus(t.to_amount != null ? D(t.to_amount) : a) }
      else if (ids.has(t.account_id)) v = IN.includes(t.kind) ? v.plus(a) : v.minus(a)
    }
    v = gold.filter(g => g.purchase_date <= r.to).reduce((s, g) => s.plus(D(g.grams).times(D(g.price_per_gram))), v)
    out.push({ label: r.label, value: num(v) })
  }
  return out
}

// ---------- التحقق من مدخلات العملية (يُستخدم في النموذج وفي الاختبارات) ----------
export function validateTxInput(i, ctx) {
  const { accounts, debtInfoMap = {} } = ctx
  const acc = accounts.find(a => a.id === i.account_id)
  const amount = D(i.amount)
  if (i.kind === 'debt_repay' || i.kind === 'debt_collect') {
    if (!i.debt_id) return 'اختر الدين'
    const info = debtInfoMap[i.debt_id]; if (!info) return 'الدين غير موجود'
    if (!i.in_kind && !acc) return 'اختر الحساب'
    if (i.in_kind && info.unit !== 'GOLD') return 'التسوية العينية لديون الذهب فقط'
    const settle = D(i.debt_amount)
    if (!(settle.gt(0))) return 'أدخل مبلغاً أكبر من صفر'
    if (!i.in_kind && !(amount.gt(0))) return 'أدخل مبلغاً أكبر من صفر'
    if (!i.in_kind) {
      const plan = fxPlan(acc.currency, info.unit, info.karat)
      if (plan.unsupported) return 'هذه العملة لا تُسوّى مباشرة: حوّل أولاً إلى الليرة'
      if (!plan.same && !(D(i.fx_price).gt(0))) return 'أدخل سعر التحويل المعتمد'
    }
    if (settle.gt(D(info.remaining).plus(i.editingAmount ? D(i.editingAmount) : 0))) return `المبلغ أكبر من المتبقي من الدين (${info.remaining})`
    return ''
  }
  if (!(amount.gt(0))) return 'أدخل مبلغاً أكبر من صفر'
  if (!acc) return 'اختر الحساب'
  if (i.kind === 'transfer') {
    const to = accounts.find(a => a.id === i.to_account_id)
    if (!to || to.id === acc.id) return 'اختر حسابين مختلفين للتحويل'
    if (to.currency !== acc.currency) {
      const plan = fxPlan(acc.currency, to.currency)
      if (plan.unsupported) return 'التحويل المباشر بين هاتين العملتين غير مدعوم: مرّ عبر الليرة'
      if (!(D(i.fx_price).gt(0)) || !(D(i.to_amount).gt(0))) return 'أدخل سعر التحويل والمبلغ المستلم'
    }
  }
  return ''
}

// ---------- التنبيهات ----------
export function charityDue(plans, txs, cats) {
  const ch = cats.find(c => c.system_key === 'charity')
  if (!ch) return []
  const last = txs.filter(t => t.kind === 'expense' && t.category_id === ch.id).map(t => t.occurred_on).sort().at(-1) || ''
  const today = todayStr(), hm = new Date().toTimeString().slice(0, 5)
  return plans.filter(p => p.is_active).filter(p => {
    const timeOk = hm >= String(p.remind_time || '00:00').slice(0, 5)
    if (p.frequency === 'daily') return last < today && timeOk
    if (p.frequency === 'weekly') return last < addDays(today, -6) && timeOk
    if (p.frequency === 'monthly') return last < today.slice(0, 8) + '01' && timeOk
    return p.remind_on && (today > p.remind_on || (today === p.remind_on && timeOk)) && last < p.remind_on
  })
}
export function buildAlerts({ recurring, charity, txs, categories, calc, accounts, pending, debts }) {
  const out = []
  for (const r of recurring.filter(r => r.is_active && r.remind)) {
    const d = daysUntil(r.next_due)
    if (d < 0) out.push({ tone: 'bad', text: `${r.name} غير مدفوع — متأخر ${d === -1 ? 'يوماً واحداً' : -d + ' أيام'}`, go: 'recurring' })
    else if (d === 0) out.push({ tone: 'bad', text: `${r.name} يستحق اليوم`, go: 'recurring' })
    else if (d <= 7) out.push({ tone: 'warn', text: `${r.name} يستحق ${d === 1 ? 'غداً' : d === 2 ? 'بعد يومين' : 'بعد ' + d + ' أيام'}`, go: 'recurring' })
  }
  for (const d of debts || []) {
    const x = calc.di[d.id]
    if (d.due_date && x && x.remaining > 0) {
      const n = daysUntil(d.due_date)
      if (n < 0) out.push({ tone: 'bad', text: `دين ${d.direction === 'we_owe' ? 'علينا إلى' : 'لنا عند'} ${d.person_name} متأخر ${-n} يوماً`, go: 'debts' })
      else if (n <= 3) out.push({ tone: 'warn', text: `موعد دين ${d.person_name} ${n === 0 ? 'اليوم' : 'بعد ' + n + ' أيام'}`, go: 'debts' })
    }
  }
  for (const p of charityDue(charity, txs, categories)) out.push({ tone: 'gold', text: p.message || 'لا تنسَ أن تجعل لك نصيباً من الصدقة اليوم', go: 'charity' })
  const spent = summarize(filterTx(txs, accounts, { range: monthRange(0), currency: 'TRY', kinds: ['expense'] })).cat
  for (const c of categories.filter(c => c.kind === 'expense' && Number(c.monthly_budget) > 0)) {
    const p = (spent[c.id] || 0) / Number(c.monthly_budget)
    if (p >= 1) out.push({ tone: 'bad', text: `تجاوزتم ميزانية «${c.name}» هذا الشهر`, go: 'cashflow' })
    else if (p >= 0.8) out.push({ tone: 'warn', text: `اقتربتم من ميزانية «${c.name}» (${Math.round(p * 100)}%)`, go: 'cashflow' })
  }
  for (const a of accounts.filter(a => !a.is_hidden && calc.bal[a.id] < 0)) out.push({ tone: 'bad', text: `رصيد «${a.name}» سالب — تحقق من العمليات`, go: 'accounts' })
  if (pending > 0) out.push({ tone: 'warn', text: `${pending} عملية بانتظار المزامنة`, go: 'ledger' })
  return out
}

// ---------- التصدير ----------
export function downloadCSV(name, rows) {
  const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
  const blob = new Blob(['\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function downloadJSON(name, obj) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
  a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
