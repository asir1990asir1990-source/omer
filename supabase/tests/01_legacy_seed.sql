-- بيانات "حقيقية" بالبنية القديمة (قبل الترحيل) للتأكد أن الـ migrations لا تفقد شيئاً
insert into auth.users(id,email) values ('11111111-1111-1111-1111-111111111111','shared@test'),('22222222-2222-2222-2222-222222222222','other@test');
insert into households(id,name) values ('aaaaaaaa-0000-0000-0000-000000000001','عائلتنا');
insert into members(user_id,household_id,display_name,role) values ('11111111-1111-1111-1111-111111111111','aaaaaaaa-0000-0000-0000-000000000001','عمر','husband');
select seed_categories('aaaaaaaa-0000-0000-0000-000000000001');
insert into accounts(id,household_id,name,type,owner,opening_balance,currency) values
 ('a0000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Papara','wallet','husband',5000,'TRY'),
 ('a0000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','Vakıf Katılım','bank','shared',25000,'TRY'),
 ('a0000000-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','نقداً','cash','wife',2500,'TRY');
insert into debts(id,household_id,direction,person_name,principal) values
 ('d0000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','we_owe','أحمد',2000),
 ('d0000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','owed_to_us','خالد',1500);
insert into transactions(id,household_id,kind,amount,occurred_on,account_id,to_account_id,debt_id,owner,beneficiary,description,client_id) values
 ('f0000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','income',30000,'2026-11-02','a0000000-0000-0000-0000-000000000002',null,null,'husband',null,'راتب',gen_random_uuid()),
 ('f0000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001','expense',850,'2026-11-03','a0000000-0000-0000-0000-000000000003',null,null,'wife','shared','سوق',gen_random_uuid()),
 ('f0000000-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001','transfer',2000,'2026-11-04','a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000003',null,'shared',null,'سحب',gen_random_uuid()),
 ('f0000000-0000-0000-0000-000000000004','aaaaaaaa-0000-0000-0000-000000000001','loan_received',2000,'2026-11-05','a0000000-0000-0000-0000-000000000001',null,'d0000000-0000-0000-0000-000000000001','husband',null,'اقتراض',gen_random_uuid()),
 ('f0000000-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000001','debt_repay',500,'2026-11-06','a0000000-0000-0000-0000-000000000001',null,'d0000000-0000-0000-0000-000000000001','husband',null,'سداد',gen_random_uuid()),
 ('f0000000-0000-0000-0000-000000000006','aaaaaaaa-0000-0000-0000-000000000001','loan_given',1500,'2026-11-07','a0000000-0000-0000-0000-000000000002',null,'d0000000-0000-0000-0000-000000000002','wife',null,'إقراض',gen_random_uuid()),
 ('f0000000-0000-0000-0000-000000000007','aaaaaaaa-0000-0000-0000-000000000001','debt_collect',400,'2026-11-08','a0000000-0000-0000-0000-000000000003',null,'d0000000-0000-0000-0000-000000000002','wife',null,'تحصيل',gen_random_uuid());
insert into gold_holdings(household_id,karat,grams,price_per_gram) values ('aaaaaaaa-0000-0000-0000-000000000001',21,25,2400);
insert into gold_prices(household_id,karat,price_per_gram) values ('aaaaaaaa-0000-0000-0000-000000000001',21,2500);
-- لقطة للأرصدة قبل الترحيل
create table legacy_snapshot as select id, balance from account_balances;
create table legacy_debts as select id, remaining from debt_balances;
