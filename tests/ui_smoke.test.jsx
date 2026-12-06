// @vitest-environment jsdom
// اختبار دخان: تشغيل كل صفحة وكل نموذج على بيانات واقعية للتأكد من عدم وجود أخطاء تشغيل (لا يتصل بـ Supabase).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, cleanup, fireEvent, act } from '@testing-library/react'
import { computeAll, latestRates, rateTimes, todayStr, addDays } from '../src/lib/finance.js'

const A = [
  { id: 'p', name: 'Papara', type: 'wallet', currency: 'TRY', opening_balance: 10000 },
  { id: 'v', name: 'Vakıf', type: 'bank', currency: 'TRY', opening_balance: 20000 },
  { id: 'u', name: 'USD', type: 'cash', currency: 'USD', opening_balance: 500 },
]
const people = [{ id: 'o', name: 'عمر', is_active: true }, { id: 'b', name: 'بتول', is_active: true }]
const cats = [{ id: 'c1', name: 'الطعام', kind: 'expense', icon: '🛒', is_active: true, monthly_budget: 500 }, { id: 'c2', name: 'الراتب', kind: 'income', icon: '💼', is_active: true }, { id: 'ch', name: 'الصدقات', kind: 'expense', system_key: 'charity', is_active: true }]
const t = todayStr()
const T = [
  { id: '1', kind: 'income', amount: 5000, occurred_on: t, account_id: 'v', category_id: 'c2', person_id: 'o', currency: 'TRY', created_at: t },
  { id: '2', kind: 'expense', amount: 450, occurred_on: t, account_id: 'p', category_id: 'c1', person_id: 'b', currency: 'TRY', created_at: t },
  { id: '3', kind: 'transfer', amount: 4000, to_amount: 100, fx_price: 40, occurred_on: t, account_id: 'p', to_account_id: 'u', currency: 'TRY', created_at: t },
  { id: '4', kind: 'loan_received', amount: 1000, debt_amount: 1000, occurred_on: t, account_id: 'p', debt_id: 'd1', currency: 'TRY', created_at: t },
  { id: '5', kind: 'debt_repay', amount: 300, debt_amount: 300, occurred_on: t, account_id: 'p', debt_id: 'd1', currency: 'TRY', created_at: t },
  { id: '6', kind: 'loan_given', amount: 100, debt_amount: 100, occurred_on: t, account_id: 'u', debt_id: 'd2', currency: 'USD', created_at: t },
  { id: '7', kind: 'debt_collect', amount: 3, debt_amount: 3, occurred_on: t, account_id: null, debt_id: 'd3', currency: 'GOLD', created_at: t },
]
const debts = [
  { id: 'd1', direction: 'we_owe', person_name: 'سامي', principal: 1000, unit: 'TRY', debt_date: t, due_date: addDays(t, 2) },
  { id: 'd2', direction: 'owed_to_us', person_name: 'مازن', principal: 100, unit: 'USD', ref_price: 40, debt_date: t },
  { id: 'd3', direction: 'owed_to_us', person_name: 'نادر', principal: 10, unit: 'GOLD', karat: 21, debt_date: t },
]
const history = [{ id: 'r1', code: 'USD', rate: 40, set_at: '2026-12-01' }, { id: 'r2', code: 'G21', rate: 4000, set_at: '2026-12-01' }]
const rates = latestRates(history)
const fake = vi.hoisted(() => ({ value: null }))
vi.mock('../src/lib/store.jsx', () => ({ useStore: () => fake.value, fetchAll: vi.fn(async () => []), StoreProvider: ({ children }) => children }))
vi.mock('../src/lib/supabase.js', () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })), from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: [] }) }) }) }), auth: { signOut: vi.fn() } }, configured: true }))

function makeStore() {
  const calc = computeAll({ accounts: A, transactions: T, debts }, rates)
  const fn = () => vi.fn(async () => ({}))
  return {
    household: { id: 'h', name: 'عائلتنا', currency: 'TRY' }, base: 'TRY', uid: 'u1', people, activePeople: people, person: 'o', setCurrentPerson: vi.fn(),
    accounts: A, visibleAccounts: A, categories: cats, txs: T, transactions: T, debts, gold: [{ id: 'g1', karat: 21, grams: 25, pieces: 3, purchase_date: t, price_per_gram: 2400 }],
    recurring: [{ id: 'r', name: 'الإنترنت', amount: 450, frequency: 'monthly', next_due: addDays(t, 2), remind: true, is_active: true, account_id: 'p' }],
    charity: [{ id: 'cp', label: 'جمعة', frequency: 'weekly', remind_time: '20:00', is_active: true }],
    rateHistory: history, rates, ratesAt: rateTimes(history), calc, alerts: [{ tone: 'warn', text: 'تنبيه', go: 'debts' }], pending: [], online: true,
    members: [], personName: id => people.find(p => p.id === id)?.name || 'غير محدد', accName: id => A.find(a => a.id === id)?.name || 'تسوية عينية', catOf: id => cats.find(c => c.id === id),
    toast: vi.fn(), refresh: vi.fn(), loadAll: vi.fn(), flush: vi.fn(), discardFailed: vi.fn(), saveTx: vi.fn(async () => ({})), removeTx: fn(), createDebt: vi.fn(async () => 'new'), cancelDebt: fn(), setRate: fn(),
    db: { insert: fn(), update: fn(), remove: fn(), softDelete: fn(), upsert: fn() }, openTx: vi.fn(), closeDialog: vi.fn(), dialog: null,
  }
}
beforeEach(() => { cleanup(); fake.value = makeStore(); localStorage.clear(); window.confirm = () => true })

const pages = ['Dashboard', 'Accounts', 'Cashflow', 'Debts', 'Gold', 'Reports', 'Recurring', 'Charity', 'Ledger', 'Settings']
describe('الصفحات تُعرض دون أخطاء', () => {
  for (const name of pages) {
    it(name, async () => {
      const mod = await import(`../src/pages/${name}.jsx`)
      const Page = mod.default
      const { container } = render(<Page go={() => {}} />)
      expect(container.textContent.length).toBeGreaterThan(20)
    })
  }
  it('لوحة التحكم تعرض المؤشرات الخمسة منفصلة وبالأرقام الصحيحة', async () => {
    const { default: Dashboard } = await import('../src/pages/Dashboard.jsx')
    const { container } = render(<Dashboard go={() => {}} />)
    const c = fake.value.calc
    const txt = container.textContent
    for (const k of ['الموجود فعلياً في الحسابات', 'لنا عند الآخرين', 'علينا للآخرين', 'صافي الوضع المالي', 'المتبقي بعد سداد ما علينا']) expect(txt).toContain(k)
    expect(c.net).toBe(c.funds + c.receivables - c.payables); expect(c.afterDebts).toBe(c.funds - c.payables)
    expect(c.funds).toBe(10000 - 4000 + 1000 - 300 - 450 + 20000 + 5000 + (500 + 100 - 100) * 40)
  })
  it('الاستكشاف بين العرض اليومي والأسبوعي والشهري والمخصص', async () => {
    const { default: Cashflow } = await import('../src/pages/Cashflow.jsx')
    const { getByText } = render(<Cashflow />)
    for (const l of ['يومي', 'أسبوعي', 'شهري', 'مخصص']) fireEvent.click(getByText(l))
  })
})

describe('النماذج', () => {
  const kinds = ['expense', 'income', 'transfer', 'loan_received', 'loan_given', 'debt_repay', 'debt_collect']
  for (const k of kinds) {
    it(`نموذج ${k}`, async () => {
      const { default: TxForm } = await import('../src/components/TxForm.jsx')
      const { container } = render(<TxForm kind={k} onClose={() => {}} />)
      expect(container.querySelector('form')).toBeTruthy()
    })
  }
  it('تعديل دفعة دين وحركة تحويل وقرض', async () => {
    const { default: TxForm } = await import('../src/components/TxForm.jsx')
    for (const id of ['5', '3', '4', '7', '2']) {
      const tx = T.find(x => x.id === id)
      const { container, unmount } = render(<TxForm kind={tx.kind} initial={tx} onClose={() => {}} />)
      expect(container.querySelector('form')).toBeTruthy(); unmount()
    }
  })
  it('حفظ مصروف يستدعي saveTx مرة واحدة حتى مع ضغطتين متتاليتين (منع التكرار)', async () => {
    const { default: TxForm } = await import('../src/components/TxForm.jsx')
    const { container } = render(<TxForm kind="expense" onClose={() => {}} />)
    fireEvent.change(container.querySelector('.amount-in'), { target: { value: '150' } })
    const form = container.querySelector('form')
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form) })
    expect(fake.value.saveTx).toHaveBeenCalledTimes(1)
    const row = fake.value.saveTx.mock.calls[0][0]
    expect(row).toMatchObject({ kind: 'expense', amount: 150, account_id: 'p' }); expect(row.client_id).toBeTruthy()
  })
  it('مبلغ صفر لا يُرسل', async () => {
    const { default: TxForm } = await import('../src/components/TxForm.jsx')
    const { container } = render(<TxForm kind="expense" onClose={() => {}} />)
    await act(async () => { fireEvent.submit(container.querySelector('form')) })
    expect(fake.value.saveTx).not.toHaveBeenCalled(); expect(container.textContent).toContain('أكبر من صفر')
  })
  it('استدانة تُرسل كعملية واحدة createDebt مع الحساب المختار', async () => {
    const { DebtCreate } = await import('../src/components/DebtForms.jsx')
    const { container } = render(<DebtCreate kind="loan_received" onClose={() => {}} />)
    fireEvent.change(container.querySelector('input[list]'), { target: { value: 'ليلى' } })
    fireEvent.change(container.querySelector('.big-in'), { target: { value: '1000' } })
    await act(async () => { fireEvent.submit(container.querySelector('form')) })
    expect(fake.value.createDebt).toHaveBeenCalledTimes(1)
    expect(fake.value.createDebt.mock.calls[0][0]).toMatchObject({ direction: 'we_owe', unit: 'TRY', principal: 1000, account: 'p', cash: 1000 })
  })
  it('سداد دين بالدولار بالليرة بسعر 40 يحسب 25$', async () => {
    const { DebtPayment } = await import('../src/components/DebtForms.jsx')
    const { container } = render(<DebtPayment kind="debt_collect" initial={{ debt_id: 'd2' }} onClose={() => {}} />)
    const sel = container.querySelectorAll('select')[1]
    fireEvent.change(sel, { target: { value: 'p' } })
    fireEvent.change(container.querySelector('.big-in'), { target: { value: '1000' } })
    await act(async () => { fireEvent.submit(container.querySelector('form')) })
    expect(fake.value.saveTx).toHaveBeenCalledTimes(1)
    expect(fake.value.saveTx.mock.calls[0][0]).toMatchObject({ kind: 'debt_collect', amount: 1000, debt_amount: 25, fx_price: 40, fx_unit: 'USD', account_id: 'p', debt_id: 'd2' })
  })
  it('سداد أكبر من المتبقي مرفوض في الواجهة', async () => {
    const { DebtPayment } = await import('../src/components/DebtForms.jsx')
    const { container } = render(<DebtPayment kind="debt_repay" initial={{ debt_id: 'd1' }} onClose={() => {}} />)
    fireEvent.change(container.querySelector('.big-in'), { target: { value: '800' } })
    await act(async () => { fireEvent.submit(container.querySelector('form')) })
    expect(fake.value.saveTx).not.toHaveBeenCalled(); expect(container.textContent).toContain('أكبر من المتبقي')
  })
})
