import { addDays, todayStr } from './finance'
import { supabase } from './supabase'

// بيانات تجريبية للتجربة فقط — تُحذف كلها بزر «حذف البيانات التجريبية» من الإعدادات
export async function loadDemo(s) {
  const mk = (name, type, opening, currency = s.base) => ({ id: crypto.randomUUID(), name, type, opening_balance: opening, currency, owner: 'shared', is_demo: true })
  const A = [mk('Papara', 'wallet', 5000), mk('Vakıf Katılım', 'bank', 25000), mk('Option', 'wallet', 3000), mk('نقداً', 'cash', 4000), mk('USD نقداً', 'cash', 500, 'USD')]
  await s.db.upsert('accounts', A, 'id', 'accounts')
  const cat = n => s.categories.find(c => c.name.startsWith(n))?.id || null
  const t = todayStr(), [p1, p2] = [s.activePeople[0]?.id || null, s.activePeople[1]?.id || s.activePeople[0]?.id || null]
  const row = (kind, amount, daysAgo, acc, o) => ({ id: crypto.randomUUID(), client_id: crypto.randomUUID(), kind, amount, occurred_on: addDays(t, -daysAgo), account_id: A[acc].id, person_id: p1, owner: 'shared', is_demo: true, ...o })
  await s.db.upsert('transactions', [
    row('income', 30000, 12, 1, { description: 'الراتب الشهري', category_id: cat('الراتب') }),
    row('income', 12000, 10, 2, { description: 'راتب', category_id: cat('الراتب'), person_id: p2 }),
    row('expense', 850, 9, 1, { description: 'سوق الأسبوع', category_id: cat('الطعام') }),
    row('expense', 9500, 8, 1, { description: 'إيجار الشقة', category_id: cat('الإيجار') }),
    row('expense', 420, 6, 3, { description: 'وقود', category_id: cat('الوقود') }),
    row('expense', 350, 5, 2, { description: 'ملابس', category_id: cat('الملابس'), person_id: p2 }),
    row('expense', 150, 3, 3, { description: 'قهوة', category_id: cat('المطاعم') }),
    row('expense', 600, 2, 3, { description: 'ألعاب أطفال', category_id: cat('الأطفال'), person_id: p2 }),
    row('transfer', 2000, 4, 0, { to_account_id: A[3].id, to_amount: 2000, description: 'سحب من Papara' }),
  ], 'id', 'transactions')
  await s.db.insert('gold_holdings', { karat: 21, grams: 25, pieces: 3, purchase_date: addDays(t, -200), price_per_gram: 2400, is_demo: true }, 'gold')
  await s.db.insert('recurring_items', { name: 'فاتورة الإنترنت', amount: 450, frequency: 'monthly', next_due: addDays(t, 2), account_id: A[1].id, category_id: cat('الفواتير'), is_demo: true }, 'recurring')
  const did = await s.createDebt({ client_id: crypto.randomUUID(), direction: 'owed_to_us', person: 'أحمد (تجريبي)', unit: 'TRY', principal: 3000, date: t, due: addDays(t, 20), account: A[1].id, cash: 3000, person_id: p1 })
  // نعلّم الدين وقرضه كبيانات تجريبية ليُحذفا مع بقية البيانات التجريبية
  await supabase.from('debts').update({ is_demo: true }).eq('id', did)
  await supabase.from('transactions').update({ is_demo: true }).eq('debt_id', did)
}
