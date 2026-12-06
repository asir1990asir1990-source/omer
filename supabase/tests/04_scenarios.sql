\set ON_ERROR_STOP on
create or replace function t_assert(ok boolean, msg text) returns void language plpgsql as $$ begin if not ok then raise exception 'FAILED: %', msg; end if; raise notice 'ok  - %', msg; end $$;
create or replace function t_fails(q text, msg text) returns void language plpgsql as $$
begin execute q; raise exception 'FAILED (expected error): %', msg;
exception when others then if sqlerrm like 'FAILED (expected error)%' then raise; end if; raise notice 'ok  - % [%]', msg, left(sqlerrm,70); end $$;
create or replace function bal(a uuid) returns numeric language sql as $$ select balance from account_balances where id=a $$;
create or replace function rem(d uuid) returns numeric language sql as $$ select remaining from debt_balances where id=d $$;
grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- ===== الترحيل لم يفقد شيئاً =====
select t_assert((select count(*) from transactions)=7, 'كل الحركات القديمة موجودة (7)');
select t_assert(not exists(select 1 from legacy_snapshot l join account_balances b using(id) where l.balance<>b.balance), 'الأرصدة بعد الترحيل = قبله');
select t_assert(not exists(select 1 from legacy_debts l join debt_balances b using(id) where l.remaining<>b.remaining), 'المتبقي من الديون بعد الترحيل = قبله');
select t_assert((select count(*) from transactions where debt_id is not null and debt_amount is null)=0, 'debt_amount عُبّئ للديون القديمة');
select t_assert((select person_id from transactions where id='f0000000-0000-0000-0000-000000000001') = (select id from people where name='عمر'), 'owner=husband → عمر');
select t_assert((select person_id from transactions where id='f0000000-0000-0000-0000-000000000002') = (select id from people where name='بتول'), 'owner=wife → بتول');
select t_assert((select person_id from transactions where id='f0000000-0000-0000-0000-000000000003') is null, 'مشترك → بلا شخص');
select t_assert((select count(*) from audit_log where table_name='transactions' and action='UPDATE')=0, 'الترحيل لم يكتب في سجل التدقيق');
select t_assert((select rate from rate_history where code='G21')=2500, 'سعر الذهب القديم نُقل إلى السجل');

set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);

-- ===== الحسابات الأساسية =====
do $$ declare p uuid:='a0000000-0000-0000-0000-000000000001'; v uuid:='a0000000-0000-0000-0000-000000000002'; c uuid:='a0000000-0000-0000-0000-000000000003'; id1 uuid; b0 numeric; begin
  b0 := bal(p);
  perform t_assert(bal(p)=5000-2000+2000-500, 'رصيد Papara القديم صحيح (4500)');
  insert into transactions(kind,amount,occurred_on,account_id,client_id) values ('income',1000,current_date,p,gen_random_uuid()) returning id into id1;
  perform t_assert(bal(p)=b0+1000, 'الدخل يزيد الحساب');
  update transactions set amount=1200 where id=id1;
  perform t_assert(bal(p)=b0+1200, 'تعديل العملية يعيد حساب الرصيد');
  update transactions set deleted_at=now() where id=id1;
  perform t_assert(bal(p)=b0, 'إلغاء العملية يعيد الرصيد');
  insert into transactions(kind,amount,occurred_on,account_id,client_id) values ('expense',100,current_date,p,gen_random_uuid());
  perform t_assert(bal(p)=b0-100, 'المصروف ينقص الحساب');
  insert into transactions(kind,amount,occurred_on,account_id,to_account_id,client_id) values ('transfer',300,current_date,p,c,gen_random_uuid());
  perform t_assert(bal(p)=b0-400 and bal(c)=(select balance from account_balances where id=c), 'التحويل ينقص المصدر');
  perform t_fails($q$insert into transactions(kind,amount,account_id,to_account_id) values ('transfer',10,'a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001')$q$, 'تحويل لنفس الحساب مرفوض');
  perform t_fails($q$insert into transactions(kind,amount,account_id) values ('expense',0,'a0000000-0000-0000-0000-000000000001')$q$, 'مبلغ صفر مرفوض');
  perform t_fails($q$insert into transactions(kind,amount,account_id) values ('expense',-5,'a0000000-0000-0000-0000-000000000001')$q$, 'مبلغ سالب مرفوض');
end $$;

-- ===== سيناريو الاستدانة المطلوب: 1000 → Papara، سداد 300، ثم 700 =====
do $$ declare p uuid:='a0000000-0000-0000-0000-000000000001'; did uuid; b0 numeric; inc0 numeric; cid uuid:=gen_random_uuid(); n int; begin
  b0 := bal(p); select coalesce(sum(amount),0) into inc0 from transactions where kind='income' and deleted_at is null;
  did := create_debt(cid,'we_owe','سامي','TRY',null,1000,current_date,null,null,null,p,1000,null,null);
  perform t_assert(bal(p)=b0+1000, 'الاستدانة تزيد Papara بـ 1000');
  perform t_assert(rem(did)=1000, 'الدين علينا 1000');
  perform t_assert((select coalesce(sum(amount),0) from transactions where kind='income' and deleted_at is null)=inc0, 'القرض لم يُحتسب دخلاً');
  perform t_assert((select kind from transactions where debt_id=did)='loan_received', 'سُجّل كقرض مستلم');
  perform create_debt(cid,'we_owe','سامي','TRY',null,1000,current_date,null,null,null,p,1000,null,null);
  select count(*) into n from debts where client_id=cid; perform t_assert(n=1 and (select count(*) from transactions where debt_id=did)=1, 'تكرار الإرسال بنفس المعرّف لا ينشئ دينين ولا قرضين');
  insert into transactions(kind,amount,occurred_on,account_id,debt_id,client_id) values ('debt_repay',300,current_date,p,did,gen_random_uuid());
  perform t_assert(bal(p)=b0+700 and rem(did)=700, 'سداد 300: الحساب ينقص والمتبقي 700');
  perform t_fails(format($q$insert into transactions(kind,amount,account_id,debt_id) values ('debt_repay',800,%L,%L)$q$,p,did), 'سداد أكبر من المتبقي مرفوض');
  perform t_fails(format($q$update transactions set deleted_at=now() where debt_id=%L and kind='loan_received'$q$,did), 'حذف القرض منفرداً مرفوض');
  insert into transactions(kind,amount,occurred_on,account_id,debt_id,client_id) values ('debt_repay',700,current_date,p,did,gen_random_uuid());
  perform t_assert(rem(did)=0 and bal(p)=b0, 'السداد الكامل: المتبقي صفر والحساب كما كان');
  perform t_assert((select coalesce(sum(amount),0) from transactions where kind='expense' and deleted_at is null)=850+100, 'السداد لم يُحتسب مصروفاً');
  -- إلغاء دين عليه دفعة جزئية: يعود رصيد الحساب كما كان قبل الدين بالضبط
  did := create_debt(gen_random_uuid(),'we_owe','ليلى','TRY',null,900,current_date,null,null,null,p,900,null,null);
  insert into transactions(kind,amount,account_id,debt_id,client_id) values ('debt_repay',200,p,did,gen_random_uuid());
  perform t_assert(bal(p)=b0+700 and rem(did)=700, 'دين 900 مع دفعة 200');
  perform cancel_debt(did);
  perform t_assert((select count(*) from transactions where debt_id=did and deleted_at is null)=0, 'إلغاء الدين يلغي قرضه ودفعاته معاً');
  perform t_assert(bal(p)=b0, 'بعد الإلغاء عاد رصيد Papara كما كان قبل الدين');
end $$;

-- ===== إقراض شخص واستلام دفعة في حساب آخر =====
do $$ declare v uuid:='a0000000-0000-0000-0000-000000000002'; c uuid:='a0000000-0000-0000-0000-000000000003'; did uuid; bv numeric; bc numeric; begin
  bv:=bal(v); bc:=bal(c);
  did := create_debt(gen_random_uuid(),'owed_to_us','هدى','TRY',null,2000,current_date,null,null,null,v,2000,null,null);
  perform t_assert(bal(v)=bv-2000 and rem(did)=2000, 'الإقراض ينقص الحساب ويزيد المستحق لنا');
  insert into transactions(kind,amount,occurred_on,account_id,debt_id,client_id) values ('debt_collect',500,current_date,c,did,gen_random_uuid());
  perform t_assert(bal(c)=bc+500 and bal(v)=bv-2000 and rem(did)=1500, 'التحصيل يزيد الحساب الآخر وينقص المستحق');
  perform t_assert((select count(*) from transactions where kind='income' and debt_id is not null)=0, 'التحصيل ليس دخلاً');
end $$;

-- ===== دين بالدولار =====
do $$ declare p uuid:='a0000000-0000-0000-0000-000000000001'; usd uuid; did uuid; bp numeric; r numeric; begin
  insert into accounts(name,type,currency,opening_balance) values ('USD cash','cash','USD',500) returning id into usd;
  bp:=bal(p);
  did := create_debt(gen_random_uuid(),'we_owe','مازن','USD',null,100,current_date,null,null,40,usd,100,null,null);
  perform t_assert(bal(usd)=600 and rem(did)=100, 'استدانة 100$ إلى حساب دولار');
  insert into transactions(kind,amount,account_id,debt_id,client_id) values ('debt_repay',40,usd,did,gen_random_uuid());
  perform t_assert(bal(usd)=560 and rem(did)=60, 'سداد 40$ بالدولار');
  perform t_fails(format($q$insert into transactions(kind,amount,account_id,debt_id) values ('debt_repay',1000,%L,%L)$q$,p,did), 'سداد دين دولار بالليرة دون سعر تحويل مرفوض');
  insert into transactions(kind,amount,account_id,debt_id,debt_amount,fx_price,fx_unit,client_id) values ('debt_repay',1000,p,did,25,40,'USD',gen_random_uuid());
  perform t_assert(bal(p)=bp-1000 and rem(did)=35, 'سداد بالليرة: 1000 TL ÷ 40 = 25$ والمتبقي 35$');
  insert into rate_history(code,rate) values ('USD',55);
  perform t_assert(rem(did)=35 and (select debt_amount from transactions where debt_id=did and fx_price=40)=25 and (select fx_price from transactions where debt_id=did and fx_price is not null)=40, 'تغيير سعر الدولار لا يغيّر الدفعات السابقة ولا المتبقي');
  perform t_assert((select principal from debts where id=did)=100, 'أصل الدين بقي 100$');
  perform t_fails(format($q$update debts set principal=500 where id=%L$q$,did), 'تعديل أصل الدين مرفوض');
end $$;

-- ===== دين ذهب =====
do $$ declare p uuid:='a0000000-0000-0000-0000-000000000001'; did uuid; bp numeric; begin
  bp:=bal(p);
  did := create_debt(gen_random_uuid(),'owed_to_us','نادر','GOLD',21,10,current_date,null,null,4000,null,null,null,null);
  perform t_assert(rem(did)=10 and (select count(*) from transactions where debt_id=did)=0, 'دين ذهب 10غ عيار 21 بلا حركة نقدية');
  insert into transactions(kind,amount,account_id,debt_id,debt_amount,client_id) values ('debt_collect',2.5,null,did,2.5,gen_random_uuid());
  perform t_assert(rem(did)=7.5 and bal(p)=bp, 'تسوية عينية 2.5غ دون المساس بالحسابات');
  insert into transactions(kind,amount,account_id,debt_id,debt_amount,fx_price,fx_unit,client_id) values ('debt_collect',12000,p,did,3,4000,'G21',gen_random_uuid());
  perform t_assert(rem(did)=4.5 and bal(p)=bp+12000, 'تسوية نقدية 12000 TL بسعر 4000 = 3غ، المتبقي 4.5غ');
  perform t_fails(format($q$insert into transactions(kind,amount,account_id,debt_id,debt_amount,fx_price,fx_unit) values ('debt_collect',100,%L,%L,5,4000,'G21')$q$,p,did), 'تجاوز الوزن المتبقي مرفوض');
  perform t_fails(format($q$insert into transactions(kind,amount,account_id,debt_id) values ('debt_collect',100,%L,%L)$q$,p,did), 'سداد ذهب نقداً دون سعر مرفوض');
  insert into rate_history(code,rate) values ('G21',9999);
  perform t_assert(rem(did)=4.5 and (select principal from debts where id=did)=10, 'تغيير سعر الذهب لا يغيّر الوزن المتبقي/الأصل');
  perform t_fails($q$select create_debt(gen_random_uuid(),'owed_to_us','x','GOLD',20,5,current_date,null,null,null,null,null,null,null)$q$, 'عيار غير مدعوم مرفوض');
end $$;

-- ===== تحويل بين عملتين =====
do $$ declare p uuid:='a0000000-0000-0000-0000-000000000001'; usd uuid; bp numeric; bu numeric; begin
  select id into usd from accounts where name='USD cash'; bp:=bal(p); bu:=bal(usd);
  insert into transactions(kind,amount,account_id,to_account_id,to_amount,fx_price,fx_unit,client_id) values ('transfer',4000,p,usd,100,40,'USD',gen_random_uuid());
  perform t_assert(bal(p)=bp-4000 and bal(usd)=bu+100, 'تحويل 4000 TL → 100$ بسعر 40');
  perform t_fails(format($q$insert into transactions(kind,amount,account_id,to_account_id) values ('transfer',400,%L,%L)$q$,p,usd), 'تحويل بين عملتين دون سعر مرفوض');
end $$;

-- ===== التكامل: كل رصيد = افتتاحي + مجموع الحركات محسوباً بطريقة مستقلة =====
do $$ declare r record; calc numeric; begin
  for r in select a.id, a.opening_balance ob from accounts a loop
    select r.ob
      + coalesce((select sum(amount) from transactions where deleted_at is null and account_id=r.id and kind in ('income','loan_received','debt_collect','adjust_in')),0)
      - coalesce((select sum(amount) from transactions where deleted_at is null and account_id=r.id and kind in ('expense','loan_given','debt_repay','adjust_out','transfer')),0)
      + coalesce((select sum(to_amount) from transactions where deleted_at is null and to_account_id=r.id and kind='transfer'),0) into calc;
    perform t_assert(calc=bal(r.id), 'تطابق رصيد الحساب مع الحركات');
  end loop;
end $$;

-- ===== idempotency للحركات =====
do $$ declare cid uuid:=gen_random_uuid(); n int; begin
  insert into transactions(kind,amount,account_id,client_id) values ('expense',5,'a0000000-0000-0000-0000-000000000003',cid) on conflict (client_id) do nothing;
  insert into transactions(kind,amount,account_id,client_id) values ('expense',5,'a0000000-0000-0000-0000-000000000003',cid) on conflict (client_id) do nothing;
  select count(*) into n from transactions where client_id=cid; perform t_assert(n=1, 'إعادة إرسال نفس الحركة لا تتكرر');
end $$;

-- ===== العزل بين العائلات (RLS) =====
reset role;
do $$ begin perform 1; end $$;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
set role authenticated;
select t_assert((select count(*) from transactions)=0 and (select count(*) from accounts)=0, 'مستخدم غريب لا يرى أي بيانات');
select t_fails($q$insert into transactions(household_id,kind,amount,account_id) values ('aaaaaaaa-0000-0000-0000-000000000001','expense',1,'a0000000-0000-0000-0000-000000000001')$q$, 'مستخدم غريب لا يستطيع الكتابة في عائلتنا');
select t_assert((select count(*) from debts)=0 and (select count(*) from people)=0 and (select count(*) from rate_history)=0, 'الجداول الجديدة معزولة أيضاً');
select 'ALL DB TESTS PASSED' as result;
