-- =====================================================================
-- Migration 002 — عملات متعددة، أسعار الصرف والذهب (مع السجل)، تطوير جداول الديون والحركات
-- إضافية فقط. يُعاد إنشاء الـ Views فقط (لا تحمل بيانات). لا حذف جداول/أعمدة.
-- =====================================================================
begin;

-- الـ Views تعتمد على أعمدة سنغيّر نوعها، فتُعاد صياغتها في آخر الملف
drop view if exists public.account_balances;
drop view if exists public.debt_balances;

-- عيار 22 (توسيع القيد فقط)
alter table public.gold_holdings drop constraint if exists gold_holdings_karat_check;
alter table public.gold_holdings add constraint gold_holdings_karat_check check (karat in (18,21,22,24));
alter table public.gold_prices drop constraint if exists gold_prices_karat_check;
alter table public.gold_prices add constraint gold_prices_karat_check check (karat in (18,21,22,24));

-- ---------- الديون ----------
alter table public.debts alter column principal type numeric(16,3);   -- توسيع: يتسع لجرامات الذهب (3 منازل)
alter table public.debts add column if not exists unit text not null default 'TRY';
alter table public.debts add column if not exists karat int;
alter table public.debts add column if not exists ref_price numeric(18,6);   -- سعر مرجعي (ليرة لكل 1 دولار/جرام) وقت التسجيل
alter table public.debts add column if not exists client_id uuid;
alter table public.debts drop constraint if exists debts_unit_check;
alter table public.debts add constraint debts_unit_check check (unit in ('TRY','USD','EUR','GOLD'));
alter table public.debts drop constraint if exists debts_gold_karat_check;
alter table public.debts add constraint debts_gold_karat_check check ((unit = 'GOLD' and karat in (18,21,22,24)) or (unit <> 'GOLD' and karat is null));
create unique index if not exists debts_client_id_key on public.debts (client_id) where client_id is not null;

-- ---------- الحركات ----------
alter table public.transactions alter column amount type numeric(16,3);
alter table public.transactions alter column account_id drop not null;     -- للتسوية العينية بالذهب فقط (يحرسها قيد + مشغّل)
alter table public.transactions add column if not exists currency text;          -- عملة الحساب وقت الحركة (تُملأ بالمشغّل)
alter table public.transactions add column if not exists to_amount numeric(16,3);   -- المبلغ المستلم في حساب الوجهة (تحويل)
alter table public.transactions add column if not exists debt_amount numeric(16,3);  -- المبلغ المسوّى من الدين بوحدة الدين
alter table public.transactions add column if not exists fx_price numeric(18,6);     -- سعر التحويل المعتمد (ليرة لكل 1 دولار/جرام)
alter table public.transactions add column if not exists fx_unit text;               -- USD / EUR / G24 / G22 / G21 / G18
alter table public.transactions drop constraint if exists transactions_fx_unit_check;
alter table public.transactions add constraint transactions_fx_unit_check check (fx_unit is null or fx_unit in ('USD','EUR','G24','G22','G21','G18'));
alter table public.transactions drop constraint if exists transactions_account_required;
alter table public.transactions add constraint transactions_account_required check (account_id is not null or kind in ('debt_repay','debt_collect'));

-- تعبئة القيم التاريخية من البيانات الحالية (دون المساس بالمبالغ). نوقف مشغّلات التدقيق مؤقتاً.
do $$ begin
  if exists (select 1 from pg_trigger where tgname='transactions_touch') then alter table public.transactions disable trigger transactions_touch; end if;
  if exists (select 1 from pg_trigger where tgname='transactions_audit') then alter table public.transactions disable trigger transactions_audit; end if;
end $$;

update public.transactions t set currency = a.currency from public.accounts a where t.account_id = a.id and t.currency is null;
update public.transactions set to_amount = amount where kind = 'transfer' and to_amount is null;
update public.transactions set debt_amount = amount where debt_id is not null and kind in ('loan_given','loan_received','debt_repay','debt_collect') and debt_amount is null;

do $$ begin
  if exists (select 1 from pg_trigger where tgname='transactions_touch') then alter table public.transactions enable trigger transactions_touch; end if;
  if exists (select 1 from pg_trigger where tgname='transactions_audit') then alter table public.transactions enable trigger transactions_audit; end if;
end $$;

-- ---------- سجل الأسعار (غير قابل للتعديل: كل تحديث سطر جديد) ----------
create table if not exists public.rate_history (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  code text not null check (code in ('USD','EUR','G24','G22','G21','G18')),
  rate numeric(18,6) not null check (rate > 0),       -- ليرة تركية لكل 1 وحدة (دولار / يورو / جرام ذهب)
  set_at timestamptz not null default now(),
  set_by uuid default auth.uid(),
  note text
);
create index if not exists rate_history_idx on public.rate_history (household_id, code, set_at desc);
alter table public.rate_history enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='rate_history' and policyname='rate_history_sel') then
    create policy rate_history_sel on public.rate_history for select using (household_id = public.my_household());
    create policy rate_history_ins on public.rate_history for insert with check (household_id = public.my_household());
  end if;
end $$;

-- نقل أسعار الذهب المسجّلة سابقاً إلى السجل الجديد (مرة واحدة)
insert into public.rate_history (household_id, code, rate, set_at, set_by, note)
select g.household_id, 'G' || g.karat, g.price_per_gram, g.updated_at, g.updated_by, 'منقول من gold_prices'
from public.gold_prices g
where g.price_per_gram > 0
  and not exists (select 1 from public.rate_history r where r.household_id = g.household_id and r.code = 'G' || g.karat);

do $$ begin
  begin alter publication supabase_realtime add table public.rate_history; exception when duplicate_object then null; end;
end $$;

-- ---------- الـ Views (الأرصدة تُحسب دائماً من الحركات) ----------
create view public.account_balances with (security_invoker = true) as
select a.id, a.household_id, a.name, a.currency,
  a.opening_balance + coalesce(sum(case
    when t.kind = 'transfer' and t.to_account_id = a.id then coalesce(t.to_amount, t.amount)
    when t.account_id = a.id and t.kind in ('income','loan_received','debt_collect','adjust_in') then t.amount
    when t.account_id = a.id then -t.amount
    else 0 end), 0) as balance
from public.accounts a
left join public.transactions t on t.deleted_at is null and (t.account_id = a.id or t.to_account_id = a.id)
group by a.id;

create view public.debt_balances with (security_invoker = true) as
select d.id, d.household_id, d.direction, d.person_name, d.unit, d.karat, d.principal,
  coalesce(sum(coalesce(t.debt_amount, t.amount)) filter (where t.kind in ('debt_repay','debt_collect')), 0) as paid,
  d.principal - coalesce(sum(coalesce(t.debt_amount, t.amount)) filter (where t.kind in ('debt_repay','debt_collect')), 0) as remaining
from public.debts d
left join public.transactions t on t.debt_id = d.id and t.deleted_at is null
where d.deleted_at is null
group by d.id;

commit;
