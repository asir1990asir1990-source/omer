-- =====================================================================
-- Migration 003 — حراسة القواعد المحاسبية داخل قاعدة البيانات + دوال ذرّية للديون
-- =====================================================================
begin;

-- ---------- حارس الحركات ----------
create or replace function public.tx_guard() returns trigger language plpgsql as $$
declare
  acc_cur text; to_cur text; d public.debts; paid numeric; debt_cur text; dp int; need_dir text;
begin
  if tg_op = 'UPDATE' then
    if new.kind <> old.kind then raise exception 'لا يمكن تغيير نوع العملية'; end if;
    if old.kind in ('loan_given','loan_received') then
      if new.amount <> old.amount or new.debt_amount is distinct from old.debt_amount or new.debt_id is distinct from old.debt_id then
        raise exception 'مبلغ القرض لا يُعدَّل من هنا؛ ألغِ الدين وأنشئه من جديد';
      end if;
      if new.deleted_at is not null and old.deleted_at is null
         and exists (select 1 from public.debts where id = new.debt_id and deleted_at is null) then
        raise exception 'لا يمكن حذف قرض مرتبط بدين نشط؛ ألغِ الدين من صفحة الديون';
      end if;
      if new.account_id is distinct from old.account_id
         and (select currency from public.accounts where id = new.account_id) is distinct from old.currency then
        raise exception 'لا يمكن نقل القرض إلى حساب بعملة مختلفة';
      end if;
    end if;
  end if;

  -- عملة الحركة = عملة الحساب
  if new.account_id is null then new.currency := 'GOLD';
  else select currency into acc_cur from public.accounts where id = new.account_id; new.currency := acc_cur; end if;
  dp := case when new.currency = 'GOLD' then 3 else 2 end;
  new.amount := round(new.amount, dp);
  if new.amount <= 0 then raise exception 'المبلغ يجب أن يكون أكبر من صفر'; end if;

  -- التحويلات
  if new.kind = 'transfer' then
    select currency into to_cur from public.accounts where id = new.to_account_id;
    if to_cur is distinct from acc_cur then
      if new.to_amount is null or new.fx_price is null then
        raise exception 'التحويل بين عملتين مختلفتين يتطلب المبلغ المستلم وسعر التحويل';
      end if;
    elsif new.to_amount is null then
      new.to_amount := new.amount;
    end if;
    new.to_amount := round(new.to_amount, 2);
    if new.to_amount <= 0 then raise exception 'المبلغ المستلم يجب أن يكون أكبر من صفر'; end if;
  else
    new.to_amount := null;
  end if;

  -- الديون
  if new.debt_id is not null and new.kind in ('loan_given','loan_received','debt_repay','debt_collect') then
    select * into d from public.debts where id = new.debt_id for update;     -- قفل يمنع سباق دفعتين متزامنتين
    if not found then raise exception 'الدين غير موجود'; end if;
    need_dir := case when new.kind in ('loan_given','debt_collect') then 'owed_to_us' else 'we_owe' end;
    if d.direction <> need_dir then raise exception 'نوع العملية لا يطابق اتجاه الدين'; end if;
    debt_cur := d.unit;                                                         -- TRY / USD / EUR / GOLD
    if new.account_id is null then
      if d.unit <> 'GOLD' then raise exception 'التسوية دون حساب مسموحة لديون الذهب فقط'; end if;
      if new.debt_amount is null then new.debt_amount := new.amount; end if;
      new.amount := new.debt_amount;
    elsif acc_cur is distinct from debt_cur then
      if new.fx_price is null or new.debt_amount is null then
        raise exception 'عملة الحساب تختلف عن عملة الدين: سعر التحويل والمبلغ المسوّى مطلوبان';
      end if;
    elsif new.debt_amount is null then
      new.debt_amount := new.amount;
    end if;
    new.debt_amount := round(new.debt_amount, case when d.unit = 'GOLD' then 3 else 2 end);
    if new.debt_amount <= 0 then raise exception 'المبلغ المسوّى يجب أن يكون أكبر من صفر'; end if;

    if new.kind in ('debt_repay','debt_collect') and new.deleted_at is null then
      select coalesce(sum(coalesce(debt_amount, amount)), 0) into paid
      from public.transactions
      where debt_id = new.debt_id and kind in ('debt_repay','debt_collect') and deleted_at is null and id <> new.id;
      if paid + new.debt_amount > d.principal then
        raise exception 'الدفعة تتجاوز المتبقي من الدين (المتبقي: %)', d.principal - paid;
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists transactions_guard on public.transactions;
create trigger transactions_guard before insert or update on public.transactions
  for each row execute function public.tx_guard();

-- ---------- حارس الديون: أصل الدين ثابت ----------
create or replace function public.debt_guard() returns trigger language plpgsql as $$
begin
  if new.principal <> old.principal or new.unit <> old.unit or new.karat is distinct from old.karat or new.direction <> old.direction then
    raise exception 'لا يمكن تعديل أصل الدين أو وحدته أو اتجاهه؛ ألغِ الدين وأنشئه من جديد';
  end if;
  return new;
end $$;
drop trigger if exists debts_guard on public.debts;
create trigger debts_guard before update on public.debts for each row execute function public.debt_guard();

-- ---------- إنشاء دين + القرض المرتبط به في عملية واحدة ذرّية ----------
create or replace function public.create_debt(
  p_client_id uuid, p_direction text, p_person text, p_unit text, p_karat int, p_principal numeric,
  p_date date, p_due date, p_notes text, p_ref_price numeric,
  p_account uuid default null, p_cash numeric default null, p_fx_price numeric default null, p_person_id uuid default null
) returns uuid language plpgsql as $$
declare did uuid; hh uuid := public.my_household(); k text; fxu text;
begin
  if hh is null then raise exception 'not a member'; end if;
  if coalesce(trim(p_person),'') = '' then raise exception 'اسم الشخص مطلوب'; end if;
  if p_client_id is not null then
    select id into did from public.debts where client_id = p_client_id;
    if did is not null then return did; end if;                              -- تكرار ضغط الحفظ: يرجع الدين نفسه
  end if;
  insert into public.debts (household_id, direction, person_name, principal, debt_date, due_date, notes, unit, karat, ref_price, client_id)
  values (hh, p_direction, trim(p_person), p_principal, coalesce(p_date, current_date), p_due, p_notes, p_unit,
          case when p_unit = 'GOLD' then p_karat end, p_ref_price, p_client_id)
  returning id into did;
  if p_account is not null then
    k := case when p_direction = 'owed_to_us' then 'loan_given' else 'loan_received' end;
    fxu := case when p_fx_price is null then null when p_unit = 'GOLD' then 'G' || p_karat else p_unit end;
    insert into public.transactions (household_id, kind, amount, occurred_on, account_id, debt_id, debt_amount, fx_price, fx_unit, description, owner, person_id, client_id)
    values (hh, k, coalesce(p_cash, p_principal), coalesce(p_date, current_date), p_account, did, p_principal, p_fx_price, fxu,
            case when k = 'loan_given' then 'قرض ممنوح إلى ' else 'قرض مستلم من ' end || trim(p_person),
            'shared', p_person_id, gen_random_uuid());
  end if;
  return did;
end $$;

-- ---------- إلغاء دين مع كل حركاته معاً (لا يُترك طرف دون تصحيح) ----------
create or replace function public.cancel_debt(p_debt uuid) returns void language plpgsql as $$
begin
  update public.debts set deleted_at = now() where id = p_debt and deleted_at is null;
  if not found then raise exception 'الدين غير موجود أو ملغى مسبقاً'; end if;
  update public.transactions set deleted_at = now() where debt_id = p_debt and deleted_at is null;
end $$;

grant execute on function public.create_debt(uuid,text,text,text,int,numeric,date,date,text,numeric,uuid,numeric,numeric,uuid),
  public.cancel_debt(uuid) to authenticated;

commit;
