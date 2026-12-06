import { describe, it, expect } from 'vitest'
import { balances, debtInfo, computeAll, summarize, filterTx, nonCashflow, weekRange, monthRange, dailyExpense, latestRates,
  fxPlan, convertAmount, convertBack, validateTxInput, goldInfo, toTRY, previousRange, num } from '../src/lib/finance.js'

const acc = (id, currency, opening = 0, type = 'bank') => ({ id, name: id, currency, opening_balance: opening, type })
const tx = (o) => ({ id: Math.random().toString(36), occurred_on: '2026-11-10', amount: 0, ...o })

describe('دقة الحساب العشري', () => {
  it('0.1 + 0.2 = 0.3 تماماً', () => {
    const b = balances([acc('a', 'TRY', 0.1)], [tx({ kind: 'income', amount: 0.2, account_id: 'a' })])
    expect(b.a).toBe(0.3)
  })
  it('مجموع آلاف العمليات الصغيرة لا ينحرف', () => {
    const txs = Array.from({ length: 1000 }, () => tx({ kind: 'income', amount: 0.01, account_id: 'a' }))
    expect(balances([acc('a', 'TRY')], txs).a).toBe(10)
  })
})

describe('الأرصدة', () => {
  const A = [acc('papara', 'TRY', 5000), acc('cash', 'TRY', 2500, 'cash'), acc('usd', 'USD', 500, 'cash')]
  it('دخل ومصروف وتحويل وتعديل وإلغاء', () => {
    let T = [tx({ id: 'i', kind: 'income', amount: 1000, account_id: 'papara' })]
    expect(balances(A, T).papara).toBe(6000)
    T.push(tx({ kind: 'expense', amount: 150, account_id: 'papara' })); expect(balances(A, T).papara).toBe(5850)
    T.push(tx({ kind: 'transfer', amount: 2000, account_id: 'papara', to_account_id: 'cash', to_amount: 2000 }))
    expect(balances(A, T)).toMatchObject({ papara: 3850, cash: 4500 })
    T = T.map(t => t.id === 'i' ? { ...t, amount: 1200 } : t); expect(balances(A, T).papara).toBe(4050)       // تعديل
    T = T.filter(t => t.id !== 'i'); expect(balances(A, T).papara).toBe(2850)                                   // إلغاء
  })
  it('تحويل بين عملتين يستخدم المبلغ المستلم', () => {
    const T = [tx({ kind: 'transfer', amount: 4000, account_id: 'papara', to_account_id: 'usd', to_amount: 100, fx_price: 40, fx_unit: 'USD' })]
    expect(balances(A, T)).toMatchObject({ papara: 1000, usd: 600 })
  })
})

describe('الديون والمؤشرات المنفصلة', () => {
  const A = [acc('papara', 'TRY', 10000, 'wallet'), acc('vakif', 'TRY', 20000), acc('cash', 'TRY', 5000, 'cash'), acc('usd', 'USD', 500, 'cash')]
  const D1 = { id: 'd1', direction: 'we_owe', person_name: 'سامي', principal: 1000, unit: 'TRY' }
  it('استدانة 1000 ثم سداد 300 ثم 700', () => {
    let T = [tx({ kind: 'loan_received', amount: 1000, account_id: 'papara', debt_id: 'd1', debt_amount: 1000 })]
    expect(balances(A, T).papara).toBe(11000)
    expect(debtInfo([D1], T).d1.remaining).toBe(1000)
    expect(summarize(T).income).toBe(0)                                   // ليس دخلاً
    T.push(tx({ kind: 'debt_repay', amount: 300, account_id: 'papara', debt_id: 'd1', debt_amount: 300 }))
    expect(balances(A, T).papara).toBe(10700); expect(debtInfo([D1], T).d1.remaining).toBe(700)
    expect(summarize(T).expense).toBe(0)                                  // ليس مصروفاً
    T.push(tx({ kind: 'debt_repay', amount: 700, account_id: 'papara', debt_id: 'd1', debt_amount: 700 }))
    expect(debtInfo([D1], T).d1.remaining).toBe(0); expect(balances(A, T).papara).toBe(10000)
  })
  it('الأموال الفعلية لا تتأثر بالديون، والصافي = الأموال + لنا − علينا', () => {
    const owedUs = { id: 'd2', direction: 'owed_to_us', person_name: 'هدى', principal: 2000, unit: 'TRY' }
    const T = [
      tx({ kind: 'loan_received', amount: 1000, account_id: 'papara', debt_id: 'd1', debt_amount: 1000 }),
      tx({ kind: 'loan_given', amount: 2000, account_id: 'vakif', debt_id: 'd2', debt_amount: 2000 }),
    ]
    const c = computeAll({ accounts: A.slice(0, 3), transactions: T, debts: [D1, owedUs] }, {})
    expect(c.funds).toBe(10000 + 1000 + 20000 - 2000 + 5000)            // الحسابات فقط = 34000
    expect(c.receivables).toBe(2000); expect(c.payables).toBe(1000)
    expect(c.net).toBe(34000 + 2000 - 1000)
    expect(c.afterDebts).toBe(34000 - 1000)                              // لا تُحتسب ديوننا لنا قبل التحصيل
    expect(c.missing).toEqual([])
  })
  it('دولار: يحتفظ بالأصل بالدولار، والتكافؤ يحتاج سعراً معتمداً', () => {
    const dUsd = { id: 'u', direction: 'we_owe', principal: 100, unit: 'USD', person_name: 'x' }
    const T = [tx({ kind: 'debt_repay', amount: 40, account_id: 'usd', debt_id: 'u', debt_amount: 40 })]
    const c0 = computeAll({ accounts: A, transactions: T, debts: [dUsd] }, {})
    expect(c0.di.u.remaining).toBe(60); expect(c0.missing).toContain('USD'); expect(c0.funds).toBe(35000)   // الدولار مستبعد بلا سعر
    const c1 = computeAll({ accounts: A, transactions: T, debts: [dUsd] }, { USD: 40 })
    expect(c1.payables).toBe(2400); expect(c1.funds).toBe(35000 + 460 * 40)
    expect(c1.perCur).toMatchObject({ TRY: 35000, USD: 460 })
  })
  it('تغير السعر لا يغيّر الدفعات التاريخية ولا المتبقي بوحدة الدين', () => {
    const dUsd = { id: 'u', direction: 'we_owe', principal: 100, unit: 'USD', person_name: 'x' }
    const T = [tx({ kind: 'debt_repay', amount: 1000, account_id: 'papara', debt_id: 'u', debt_amount: 25, fx_price: 40, fx_unit: 'USD' })]
    const before = debtInfo([dUsd], T).u
    const after = computeAll({ accounts: A, transactions: T, debts: [dUsd] }, { USD: 99 }).di.u
    expect(after.remaining).toBe(75); expect(after.remaining).toBe(before.remaining); expect(T[0].debt_amount).toBe(25)
  })
  it('دين ذهب: وزن متبقٍ، تسوية عينية ونقدية', () => {
    const g = { id: 'g', direction: 'owed_to_us', principal: 10, unit: 'GOLD', karat: 21, person_name: 'نادر' }
    const T = [
      tx({ kind: 'debt_collect', amount: 2.5, account_id: null, debt_id: 'g', debt_amount: 2.5 }),
      tx({ kind: 'debt_collect', amount: 12000, account_id: 'cash', debt_id: 'g', debt_amount: 3, fx_price: 4000, fx_unit: 'G21' }),
    ]
    const info = debtInfo([g], T).g
    expect(info.remaining).toBe(4.5); expect(info.paid).toBe(5.5)
    expect(balances(A, T).cash).toBe(17000)
    const c = computeAll({ accounts: A, transactions: T, debts: [g] }, { G21: 5000 })
    expect(c.receivables).toBe(22500); expect(c.owedByUnit.us.GOLD21).toBe(4.5)
    expect(computeAll({ accounts: A, transactions: T, debts: [g] }, {}).missing).toContain('G21')
  })
})

describe('التحويل بين العملات', () => {
  it('خطة التحويل واتجاهه', () => {
    expect(fxPlan('TRY', 'USD')).toEqual({ code: 'USD', op: 'divide' })
    expect(fxPlan('USD', 'TRY')).toEqual({ code: 'USD', op: 'multiply' })
    expect(fxPlan('TRY', 'GOLD', 21)).toEqual({ code: 'G21', op: 'divide' })
    expect(fxPlan('USD', 'GOLD', 21).unsupported).toBe(true)
    expect(fxPlan('TRY', 'TRY').same).toBe(true)
  })
  it('1000 ليرة ÷ 40 = 25$، و12000 ÷ 4000 = 3غ، والعكس', () => {
    expect(convertAmount(fxPlan('TRY', 'USD'), 1000, 40, 'USD').toNumber()).toBe(25)
    expect(convertAmount(fxPlan('TRY', 'GOLD', 21), 12000, 4000, 'GOLD').toNumber()).toBe(3)
    expect(convertBack(fxPlan('TRY', 'USD'), 25, 40, 'TRY').toNumber()).toBe(1000)
    expect(convertAmount(fxPlan('USD', 'TRY'), 10, 41.25, 'TRY').toNumber()).toBe(412.5)
  })
  it('تقريب الذهب 3 منازل والعملات منزلتان', () => {
    expect(convertAmount(fxPlan('TRY', 'GOLD', 21), 1000, 3000, 'GOLD').toNumber()).toBe(0.333)
    expect(convertAmount(fxPlan('TRY', 'USD'), 100, 33, 'USD').toNumber()).toBe(3.03)
  })
})

describe('التحقق من المدخلات', () => {
  const A = [acc('p', 'TRY', 100), acc('q', 'TRY', 0), acc('u', 'USD', 0)]
  const di = { d: { unit: 'TRY', remaining: 700 }, g: { unit: 'GOLD', karat: 21, remaining: 4.5 }, usd: { unit: 'USD', remaining: 60 } }
  const v = i => validateTxInput(i, { accounts: A, debtInfoMap: di })
  it('يرفض صفراً وسالباً وناقصاً', () => {
    expect(v({ kind: 'expense', amount: 0, account_id: 'p' })).toMatch(/أكبر من صفر/)
    expect(v({ kind: 'expense', amount: -3, account_id: 'p' })).toMatch(/أكبر من صفر/)
    expect(v({ kind: 'expense', amount: 5 })).toMatch(/الحساب/)
    expect(v({ kind: 'expense', amount: 5, account_id: 'p' })).toBe('')
  })
  it('التحويل', () => {
    expect(v({ kind: 'transfer', amount: 5, account_id: 'p', to_account_id: 'p' })).toMatch(/مختلفين/)
    expect(v({ kind: 'transfer', amount: 5, account_id: 'p', to_account_id: 'u' })).toMatch(/سعر التحويل/)
    expect(v({ kind: 'transfer', amount: 400, account_id: 'p', to_account_id: 'u', to_amount: 10, fx_price: 40 })).toBe('')
  })
  it('دفعات الدين: لا تتجاوز المتبقي، وسعر التحويل مطلوب عند اختلاف العملة', () => {
    expect(v({ kind: 'debt_repay', debt_id: 'd', account_id: 'p', amount: 800, debt_amount: 800 })).toMatch(/أكبر من المتبقي/)
    expect(v({ kind: 'debt_repay', debt_id: 'd', account_id: 'p', amount: 700, debt_amount: 700 })).toBe('')
    expect(v({ kind: 'debt_repay', debt_id: 'usd', account_id: 'p', amount: 1000, debt_amount: 25 })).toMatch(/سعر التحويل/)
    expect(v({ kind: 'debt_repay', debt_id: 'usd', account_id: 'p', amount: 1000, debt_amount: 25, fx_price: 40 })).toBe('')
    expect(v({ kind: 'debt_collect', debt_id: 'g', in_kind: true, debt_amount: 2 })).toBe('')
    expect(v({ kind: 'debt_collect', debt_id: 'd', in_kind: true, debt_amount: 2 })).toMatch(/الذهب فقط/)
  })
})

describe('التقارير الأسبوعية والشهرية', () => {
  const A = [acc('p', 'TRY', 0), acc('u', 'USD', 0)]
  it('الأسبوع يبدأ الاثنين (2026-11-11 الأربعاء → 9 إلى 15)', () => {
    const r = weekRange(0, new Date(2026, 10, 11)); expect(r.from).toBe('2026-11-09'); expect(r.to).toBe('2026-11-15')
    expect(weekRange(0, new Date(2026, 10, 15)).from).toBe('2026-11-09')   // الأحد ضمن الأسبوع نفسه
    expect(weekRange(0, new Date(2026, 10, 16)).from).toBe('2026-11-16')   // الاثنين يبدأ أسبوعاً جديداً
    expect(weekRange(-1, new Date(2026, 10, 11)).from).toBe('2026-11-02')
  })
  const T = [
    tx({ kind: 'expense', amount: 100, account_id: 'p', occurred_on: '2026-11-09' }),
    tx({ kind: 'expense', amount: 50, account_id: 'p', occurred_on: '2026-11-12' }),
    tx({ kind: 'expense', amount: 70, account_id: 'p', occurred_on: '2026-11-02' }),
    tx({ kind: 'expense', amount: 10, account_id: 'u', occurred_on: '2026-11-12', currency: 'USD' }),
    tx({ kind: 'income', amount: 1000, account_id: 'p', occurred_on: '2026-11-10' }),
    tx({ kind: 'transfer', amount: 500, account_id: 'p', to_account_id: 'u', to_amount: 12, occurred_on: '2026-11-10' }),
    tx({ kind: 'loan_received', amount: 900, account_id: 'p', debt_id: 'x', occurred_on: '2026-11-11' }),
    tx({ kind: 'debt_repay', amount: 300, account_id: 'p', debt_id: 'x', occurred_on: '2026-11-11' }),
    tx({ kind: 'debt_collect', amount: 200, account_id: 'p', debt_id: 'y', occurred_on: '2026-11-11' }),
  ]
  it('المصروف الأسبوعي والشهري يستبعد التحويل والقروض وسداد الدين ويفصل العملات', () => {
    const wk = weekRange(0, new Date(2026, 10, 11))
    const w = summarize(filterTx(T, A, { range: wk, currency: 'TRY', kinds: ['income', 'expense'] }))
    expect(w.expense).toBe(150); expect(w.income).toBe(1000)
    const m = summarize(filterTx(T, A, { range: monthRange(0, new Date(2026, 10, 11)), currency: 'TRY', kinds: ['income', 'expense'] }))
    expect(m.expense).toBe(220)
    const usd = summarize(filterTx(T, A, { range: wk, currency: 'USD', kinds: ['income', 'expense'] }))
    expect(usd.expense).toBe(10)
    const prev = summarize(filterTx(T, A, { range: weekRange(-1, new Date(2026, 10, 11)), currency: 'TRY', kinds: ['expense'] }))
    expect(prev.expense).toBe(70)
  })
  it('التوزيع اليومي ومجموعه = مجموع الفترة، والأيام 7', () => {
    const wk = weekRange(0, new Date(2026, 10, 11))
    const inW = filterTx(T, A, { range: wk, currency: 'TRY' })
    const days = dailyExpense(inW, wk)
    expect(days).toHaveLength(7); expect(days.reduce((s, d) => s + d.value, 0)).toBe(150); expect(days[0]).toEqual({ date: '2026-11-09', value: 100 })
  })
  it('الحركات خارج الاستهلاك تظهر منفصلة', () => {
    const o = nonCashflow(filterTx(T, A, { range: weekRange(0, new Date(2026, 10, 11)) }), A)
    expect(o.TRY).toMatchObject({ transfer: 500, loan_received: 900, debt_repay: 300, debt_collect: 200 })
  })
  it('مجموع التقرير = مجموع الحركات الخام', () => {
    const raw = T.filter(t => t.kind === 'expense' && (t.currency || 'TRY') === 'TRY').reduce((s, t) => s + t.amount, 0)
    expect(summarize(filterTx(T, A, { currency: 'TRY', kinds: ['expense'] })).expense).toBe(raw)
  })
  it('الفترة السابقة', () => {
    expect(previousRange('week', 0).from < weekRange(0).from).toBe(true)
    expect(previousRange('custom', 0, { from: '2026-11-10', to: '2026-11-14' })).toMatchObject({ from: '2026-11-05', to: '2026-11-09' })
  })
})

describe('الأسعار والذهب', () => {
  it('آخر سعر هو الحالي ولا تُفترض أسعار', () => {
    const h = [{ code: 'USD', rate: 40, set_at: '2026-11-01' }, { code: 'USD', rate: 42, set_at: '2026-11-05' }, { code: 'USD', rate: 41, set_at: '2026-11-03' }]
    expect(latestRates(h)).toEqual({ USD: 42 })
    expect(toTRY(10, 'USD', null, {})).toBeNull()
    expect(toTRY(2, 'GOLD', 21, { G21: 4000 }).toNumber()).toBe(8000)
  })
  it('قيمة الذهب بالسعر المحدد وإلا بسعر الشراء مع علامة تقدير', () => {
    const H = [{ karat: 21, grams: 25, price_per_gram: 2400, pieces: 3 }]
    const g1 = goldInfo(H, { G21: 2500 }); expect(g1[21].value).toBe(62500); expect(g1.total.missing).toBe(false)
    const g2 = goldInfo(H, {}); expect(g2[21].value).toBe(60000); expect(g2[21].estimated).toBe(true)
  })
})
