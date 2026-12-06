-- =====================================================================
-- التراجع اليدوي (اختياري). لا تشغّله إلا عند الضرورة وبعد أخذ نسخة احتياطية من الإعدادات.
-- يُزيل الحراسة والدوال فقط (آمن). الأعمدة والجداول الجديدة تُترك لأن حذفها يفقد بيانات؛
-- التطبيق القديم يتجاهلها ويعمل كما كان.
-- =====================================================================
begin;
drop trigger if exists transactions_guard on public.transactions;
drop trigger if exists debts_guard on public.debts;
drop function if exists public.tx_guard();
drop function if exists public.debt_guard();
drop function if exists public.create_debt(uuid,text,text,text,int,numeric,date,date,text,numeric,uuid,numeric,numeric,uuid);
drop function if exists public.cancel_debt(uuid);
commit;
-- ملاحظة: الـ Views account_balances / debt_balances أُعيد إنشاؤها بأعمدة إضافية فقط، وهي متوافقة مع القديم.
