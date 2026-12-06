-- =====================================================================
-- Migration 001 — الأشخاص (عمر / بتول) + دعم الحساب المشترك الواحد
-- إضافية فقط: لا حذف جداول ولا أعمدة ولا بيانات. آمنة لإعادة التشغيل.
-- =====================================================================
begin;

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.my_household() references public.households(id) on delete cascade,
  name text not null,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (household_id, name)
);
alter table public.people enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='people' and policyname='people_sel') then
    create policy people_sel on public.people for select using (household_id = public.my_household());
    create policy people_ins on public.people for insert with check (household_id = public.my_household());
    create policy people_upd on public.people for update using (household_id = public.my_household()) with check (household_id = public.my_household());
    create policy people_del on public.people for delete using (household_id = public.my_household());
  end if;
end $$;

-- الأسماء الافتراضية
insert into public.people (household_id, name, sort) select id, 'عمر', 1 from public.households on conflict do nothing;
insert into public.people (household_id, name, sort) select id, 'بتول', 2 from public.households on conflict do nothing;

-- من قام بالعملية (بدل الربط بحساب المستخدم)
alter table public.transactions add column if not exists person_id uuid references public.people(id);
create index if not exists transactions_person_idx on public.transactions (person_id);

-- نسخ القيم القديمة: الزوج → عمر ، الزوجة → بتول ، مشترك → بلا شخص
-- (نوقف مشغّلات التدقيق مؤقتاً حتى لا يُسجَّل الترحيل كتعديل من المستخدم)
do $$ begin
  if exists (select 1 from pg_trigger where tgname='transactions_touch') then alter table public.transactions disable trigger transactions_touch; end if;
  if exists (select 1 from pg_trigger where tgname='transactions_audit') then alter table public.transactions disable trigger transactions_audit; end if;
end $$;

update public.transactions t set person_id = p.id
from public.people p
where t.person_id is null and p.household_id = t.household_id
  and ((t.owner = 'husband' and p.name = 'عمر') or (t.owner = 'wife' and p.name = 'بتول'));

do $$ begin
  if exists (select 1 from pg_trigger where tgname='transactions_touch') then alter table public.transactions enable trigger transactions_touch; end if;
  if exists (select 1 from pg_trigger where tgname='transactions_audit') then alter table public.transactions enable trigger transactions_audit; end if;
end $$;

-- إنشاء العائلة تلقائياً عند أول دخول للحساب المشترك، مع الأشخاص
create or replace function public.create_household(p_name text, p_display text, p_role text) returns uuid
language plpgsql security definer set search_path = public as $$
declare hh uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'already a member'; end if;
  insert into households(name) values (coalesce(nullif(p_name,''),'عائلتنا')) returning id into hh;
  insert into members(user_id, household_id, display_name, role) values (auth.uid(), hh, p_display, p_role);
  perform seed_categories(hh);
  insert into people(household_id, name, sort) values (hh,'عمر',1),(hh,'بتول',2);
  return hh;
end $$;

do $$ begin
  begin alter publication supabase_realtime add table public.people; exception when duplicate_object then null; end;
end $$;

commit;
