#!/usr/bin/env bash
# تشغيل اختبارات قاعدة البيانات محلياً على PostgreSQL (لا يلمس Supabase).
# الاستخدام:  bash supabase/tests/run_db_tests.sh    (يتطلب psql ومستخدماً يملك صلاحية إنشاء قواعد)
set -euo pipefail
cd "$(dirname "$0")/../.."
PSQL="psql -v ON_ERROR_STOP=1 -q -X"
DB=ff_test
if [ "$(id -u)" = 0 ]; then RUN="su postgres -c"; else RUN="bash -c"; fi
q() { $RUN "$PSQL -d $1 -f $PWD/$2" ; }
$RUN "psql -q -c 'drop database if exists $DB'" ; $RUN "psql -q -c 'create database $DB'"
q $DB supabase/tests/00_supabase_stub.sql
q $DB supabase/schema.sql
q $DB supabase/tests/01_legacy_seed.sql
for m in supabase/migrations/00*.sql; do echo "== apply $m"; q $DB $m; done
echo "== re-apply migrations (idempotency)"; for m in supabase/migrations/00*.sql; do q $DB $m; done
$RUN "psql -X -d $DB -f $PWD/supabase/tests/04_scenarios.sql" 2>&1 | grep -E "ok  -|FAILED|ERROR|PASSED" 
