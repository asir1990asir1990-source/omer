-- =====================================================================
-- 000 — فحص مسبق (للقراءة فقط، لا يغيّر شيئاً). شغّله أولاً في SQL Editor.
-- إن ظهر خطأ "ناقص" فلا تُشغّل بقية الملفات وأرسل لي النتيجة: قاعدتك تختلف عمّا بُنيت عليه الـ migrations.
-- =====================================================================
do $$
declare need text[] := array[
  'households.id','members.user_id','members.household_id','categories.id','accounts.id','accounts.currency','accounts.opening_balance',
  'debts.id','debts.direction','debts.principal','debts.person_name','debts.deleted_at',
  'transactions.id','transactions.kind','transactions.amount','transactions.account_id','transactions.to_account_id','transactions.debt_id',
  'transactions.owner','transactions.client_id','transactions.deleted_at','transactions.created_by',
  'gold_holdings.karat','gold_prices.karat','recurring_items.id','charity_plans.id','audit_log.id'];
  n text; miss text[] := '{}'; cnt record;
begin
  foreach n in array need loop
    if not exists (select 1 from information_schema.columns where table_schema='public' and table_name=split_part(n,'.',1) and column_name=split_part(n,'.',2)) then
      miss := miss || n;
    end if;
  end loop;
  if array_length(miss,1) > 0 then raise exception 'ناقص: % — لا تشغّل migrations قبل مراجعة هذا', array_to_string(miss, ', '); end if;
  if not exists (select 1 from pg_proc where proname='my_household') then raise exception 'ناقص: الدالة my_household()'; end if;
  for cnt in select 'accounts' t, count(*) c from public.accounts union all select 'transactions', count(*) from public.transactions union all select 'debts', count(*) from public.debts loop
    raise notice 'عدد الصفوف في %: %', cnt.t, cnt.c;
  end loop;
  raise notice 'الفحص المسبق سليم: يمكن تطبيق 001 ثم 002 ثم 003';
end $$;
