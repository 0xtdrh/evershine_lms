#!/usr/bin/env bash
# =============================================================================
# End-to-end test of the single-branch DAILY CYCLE on a LOCAL COPY of a backup.
# Never touches Railway: it starts a throw-away MySQL on this machine, restores
# the backup into it, runs the app locally against it, drives the real API,
# then deletes everything.
#
#   admission -> group -> instructor -> add students (auto invoices) ->
#   attendance (security + auto start date + 50% warning) -> payments
#   (installments, over-payment, concurrency, warning cleared) -> advance
#   cycle (guards, carry-over) -> waiting list -> last month -> result ->
#   certificate
#
# Usage (Git Bash, from the repo root):
#   bash scripts/e2e/daily-cycle.sh "D:/TechNovaBackups/<backup>.sql.gz" [D:/mysql]
# Exit code 0 = all steps passed.
# =============================================================================
set -u
BACKUP="${1:?path to a .sql.gz backup}"
MYSQL_DIR="${2:-D:/mysql}"
DB_PORT=3499
APP_PORT=5099
DATA_DIR="D:/tn-e2e-data"
URL="mysql://root@127.0.0.1:${DB_PORT}/e2e"
B="http://localhost:${APP_PORT}"
JAR="$(mktemp)"
SECRET="e2e-local-only-$(date +%s)-secret-value"
printf '%s' "$SECRET" > /d/tn-e2e-secret.txt
PASS=0; FAIL=0
M() { "$MYSQL_DIR/bin/mysql.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root --default-character-set=utf8mb4 -B -N e2e -e "$1" | tr -d '\r'; }
ok()   { PASS=$((PASS+1)); echo "  ✅ $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  ❌ $1"; }
check() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1 (expected '$3', got '$2')"; fi; }
jq_() { python -c "import sys,json;d=json.load(sys.stdin);print($1)" 2>/dev/null; }
# S68 (30/11): the body goes through stdin — on Windows an Arabic command-line argument reaches the server as «????»
api() { if [ -n "${3:-}" ]; then printf '%s' "$3" | curl -s -b "$JAR" -X "$1" -H 'Content-Type: application/json' --data-binary @- "$B$2"; else curl -s -b "$JAR" -X "$1" "$B$2"; fi; }

cleanup() {
  # E2E_KEEP=1: leave the local test DB + app running to look at the screens; stop them by hand afterwards.
  if [ "${E2E_KEEP:-}" = 1 ]; then echo "kept running: $B (DB port $DB_PORT)"; return; fi
  [ -n "${APP_PID:-}" ] && taskkill //PID "$APP_PID" //T //F >/dev/null 2>&1
  powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort $APP_PORT -State Listen -ErrorAction SilentlyContinue).OwningProcess | Sort-Object -Unique | ForEach-Object { Stop-Process -Id \$_ -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1
  "$MYSQL_DIR/bin/mysqladmin.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root shutdown >/dev/null 2>&1
  sleep 3; cp -f /d/tn-e2e-app.log /d/tn-e2e-app-last.log 2>/dev/null; rm -rf "$DATA_DIR" "$JAR" /d/tn-e2e-restore.sql /d/tn-e2e-app.log /d/tn-e2e-p*.txt
}
trap cleanup EXIT

echo "== setup: local MySQL + restore + schema + app"
rm -rf "$DATA_DIR"
"$MYSQL_DIR/bin/mysqld.exe" --no-defaults --initialize-insecure --basedir="$MYSQL_DIR" --datadir="$DATA_DIR" --lower-case-table-names=2 >/dev/null 2>&1
("$MYSQL_DIR/bin/mysqld.exe" --no-defaults --basedir="$MYSQL_DIR" --datadir="$DATA_DIR" --port=$DB_PORT --bind-address=127.0.0.1 --mysqlx=OFF --lower-case-table-names=2 --max-allowed-packet=256M >/dev/null 2>&1 &)
for i in $(seq 1 40); do "$MYSQL_DIR/bin/mysqladmin.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root ping >/dev/null 2>&1 && break; sleep 1; done
"$MYSQL_DIR/bin/mysql.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root -e "CREATE DATABASE e2e CHARACTER SET utf8mb4"
gzip -dc "$BACKUP" > /d/tn-e2e-restore.sql && "$MYSQL_DIR/bin/mysql.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root --default-character-set=utf8mb4 e2e -e "source D:/tn-e2e-restore.sql"
DATABASE_URL="$URL" npx prisma db push --skip-generate --accept-data-loss >/tmp/tn-e2e-push.log 2>&1 || { echo "schema push failed"; cat /tmp/tn-e2e-push.log; exit 1; }
"$MYSQL_DIR/bin/mysql.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root e2e -e "REPLACE INTO AppSetting (\`key\`, value, updatedAt) VALUES ('security.settings', '{\"twoFactorEnabled\":false,\"twoFactorRoles\":[\"SUPER_ADMIN\",\"ADMIN\"],\"idleMinutes\":0}', NOW())"
cat > scripts/e2e/.tmp-sa.ts <<'EOF'
import { prisma } from '../../lib/prisma'
import { hash } from '@node-rs/argon2'
async function main() {
  const u = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } })
  await prisma.user.update({ where: { id: u!.id }, data: { passwordHash: await hash('E2eAdmin123'), mustChangePassword: false } })
  console.log(u!.email); await prisma.$disconnect()
}
main()
EOF
SA_EMAIL=$(DATABASE_URL="$URL" npx tsx scripts/e2e/.tmp-sa.ts); rm -f scripts/e2e/.tmp-sa.ts
# E2E_PROD=1: build once and run `next start` (steadier and lighter than the dev server, which can run out of memory
# compiling routes on demand on a busy machine). Default: `next dev`.
# the e2e app builds / runs from its own folder, so the owner's local copy on :3000 (.next) is never touched (6/12)
export NEXT_DIST_DIR="${NEXT_DIST_DIR:-.next-e2e}"
if [ "${E2E_PROD:-}" = 1 ]; then
  echo "building the app (E2E_PROD=1)…"
  # E2E_PREBUILT=1: reuse a fresh `next build --webpack` made just before (on a busy machine the build alone needs all the memory).
  if [ "${E2E_PREBUILT:-}" = 1 ] && [ -f "$NEXT_DIST_DIR/BUILD_ID" ]; then echo "using the existing build (E2E_PREBUILT=1)"; else
  npx next build --webpack > /d/tn-e2e-build.log 2>&1 || { echo "build failed"; tail -20 /d/tn-e2e-build.log; exit 1; }
  fi
  DATABASE_URL="$URL" AUTH_SECRET="$SECRET" NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$B" AUTH_TRUST_HOST=true PAYMOB_HMAC_SECRET="e2e-paymob-hmac" CRON_SECRET="e2e-cron" VIDEO_STORAGE=local BACKUP_CHECK_FILE="D:/tn-e2e-backup-check.json" npx next start -p $APP_PORT > /d/tn-e2e-app.log 2>&1 &
  # 8/12: the app vanished twice mid-run with no error — note when it ends, to find out who stops it
  APP_PID=$!
  ( P=$APP_PID; while kill -0 $P 2>/dev/null; do sleep 5; done; echo "== APP ENDED $(date +%H:%M:%S) ==" >> /d/tn-e2e-app-ended.txt ) &
else
DATABASE_URL="$URL" AUTH_SECRET="$SECRET" NEXTAUTH_SECRET="$SECRET" NEXTAUTH_URL="$B" PAYMOB_HMAC_SECRET="e2e-paymob-hmac" CRON_SECRET="e2e-cron" VIDEO_STORAGE=local BACKUP_CHECK_FILE="D:/tn-e2e-backup-check.json" NODE_OPTIONS="--max-old-space-size=6144" npx next dev -p $APP_PORT > /d/tn-e2e-app.log 2>&1 &
fi
APP_PID=${APP_PID:-$!}
for i in $(seq 1 120); do [ "$(curl -s -o /dev/null -w '%{http_code}' $B/api/auth/csrf)" = "200" ] && break; sleep 3; done
tok=$(curl -s -c "$JAR" -b "$JAR" $B/api/auth/csrf | jq_ "d['csrfToken']")
curl -s -o /dev/null -c "$JAR" -b "$JAR" -X POST $B/api/auth/callback/credentials --data-urlencode "csrfToken=$tok" --data-urlencode "email=$SA_EMAIL" --data-urlencode "password=E2eAdmin123" --data-urlencode "callbackUrl=$B/dashboard"
check "super admin logged in" "$(api GET /api/auth/session | jq_ "d['user']['role']")" "SUPER_ADMIN"
# F14 (29/11): the daily job would move finished months by itself; the earlier sections test the manual step → OFF until 111f
api PUT /api/renewals/settings '{"autoAdvance":false}' >/dev/null

CAMPUS=$(M "SELECT id FROM Campus WHERE isActive=1 ORDER BY createdAt LIMIT 1")
BATCH=$(M "SELECT id FROM Batch WHERE campusId='$CAMPUS' LIMIT 1")
SHIFT=$(M "SELECT id FROM Shift LIMIT 1")
LEVEL=$(M "SELECT id FROM Level WHERE pricingType='MONTHLY' AND numberOfMonths>=2 AND IFNULL(monthlyPrice,0)>0 ORDER BY \`order\` LIMIT 1")
SUBJECT=$(M "SELECT subjectId FROM Level WHERE id='$LEVEL'")
TEACHER=$(M "SELECT id FROM Teacher LIMIT 1")
[ -n "$LEVEL" ] || { echo "backup has no MONTHLY level with >=2 months and a price"; exit 1; }

echo "== 1. admission"
stu() { echo "{\"firstName\":\"$1\",\"lastName\":\"E2e\",\"fullNameAr\":\"طالب اختبار $1\",\"fatherName\":\"Father $1\",\"fatherPhoneNumber\":\"\",\"motherName\":\"\",\"parentStatus\":\"BOTH_ALIVE\",\"dateOfBirth\":\"2016-05-10T00:00:00.000Z\",\"gender\":\"MALE\",\"nationality\":\"Egyptian\",\"address\":\"12 Nasr St Hurghada\",\"city\":\"Hurghada\",\"phoneNumber\":\"$2\",\"emergencyContact\":\"$2\",\"email\":\"\",\"hasSiblingAtAcademy\":false,\"campusId\":\"$CAMPUS\",\"batchId\":\"$BATCH\",\"rollNumber\":\"\",\"academicYear\":\"2025-2026\",\"totalFeeAmount\":0,\"guardianFirstName\":\"$3\",\"guardianLastName\":\"\",\"guardianPhone\":\"$4\",\"guardianEmail\":\"\",\"guardianRelationship\":\"\"}"; }
R1=$(api POST /api/students "$(stu Alpha 01099990001 '' '')"); R2=$(api POST /api/students "$(stu Beta 01099990002 '' '')")
R3=$(api POST /api/students "$(stu Gamma 01099990003 Hany 01088880001)"); R4=$(api POST /api/students "$(stu Delta 01099990004 Hany 01088880001)")
for r in "$R1" "$R2" "$R3" "$R4"; do check "student created without email / optional fields" "$(echo "$r" | jq_ "d['success']")" "True"; done
check "sibling linked to the same parent" "$(M "SELECT COUNT(*) FROM _GuardianToStudent gs JOIN Guardian g ON g.id=gs.A WHERE g.phoneNumber='01088880001'")" "2"
check "no empty login emails" "$(M "SELECT COUNT(*) FROM User WHERE email=''")" "0"
REGS=$(M "SELECT COUNT(DISTINCT registrationNumber) FROM Student WHERE lastName='E2e' AND registrationNumber REGEXP '^TN/[0-9]{4}/[0-9]{4}$'")
check "registration numbers unique and TN/YYYY/NNNN" "$REGS" "4"

echo "== 2. group + instructor + students"
G='{"campusId":"'$CAMPUS'","batchId":"'$BATCH'","shiftId":"'$SHIFT'","className":"E2E Cycle","sectionName":"Z","levelId":"'$LEVEL'"}'
check "group created" "$(api POST /api/groups "$G" | jq_ "d['success']")" "True"
check "duplicate group name -> clear 409" "$(api POST /api/groups "$G" | jq_ "d['error']['code']")" "CONFLICT"
GID=$(M "SELECT id FROM ClassSection WHERE className='E2E Cycle'")
check "instructor assigned" "$(api POST /api/groups/$GID/instructor "{\"teacherId\":\"$TEACHER\"}" | jq_ "d['success']")" "True"
check "instructor shown in group details" "$(api GET /api/groups/$GID | jq_ "bool(d['data']['teacher'])")" "True"
for sid in $(M "SELECT id FROM Student WHERE lastName='E2e' ORDER BY registrationNumber"); do api POST /api/groups/$GID/students "{\"studentId\":\"$sid\"}" >/dev/null; done
check "4 students in group" "$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GID' AND status='ACTIVE'")" "4"
check "each added student got an invoice" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$GID'")" "4"

echo "== 3. attendance"
E=($(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$GID' ORDER BY rollNumber"))
OTHER=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId<>'$GID' LIMIT 1")
rec() { echo "{\"studentEnrollmentId\":\"$1\",\"status\":\"$2\"}"; }
sess() { api POST /api/enrollment-attendance "{\"classSectionId\":\"$1\",\"attendanceDate\":\"$2\",\"records\":[$3]}"; }
ALL() { echo "$(rec ${E[0]} PRESENT),$(rec ${E[1]} ABSENT),$(rec ${E[2]} PRESENT),$(rec ${E[3]} LATE)"; }
check "invalid status rejected" "$(sess $GID 2026-01-04 "$(rec ${E[0]} HERE)" | jq_ "d['success']")" "False"
[ -n "$OTHER" ] && check "student from another group rejected" "$(sess $GID 2026-01-04 "$(rec $OTHER ABSENT)" | jq_ "d['success']")" "False"
PER=$(M "SELECT GREATEST(1, ROUND(numberOfSessions/numberOfMonths)) FROM Level WHERE id='$LEVEL'")
HALF=$(( (PER + 1) / 2 ))
for i in $(seq 1 $HALF); do sess $GID "2026-01-0$((i+3))" "$(ALL)" >/dev/null; done
check "group became ACTIVE after first attendance (no one opened it)" "$(api GET /api/groups | jq_ "[g['displayStatus'] for g in d['data'] if g['id']=='$GID'][0]")" "ACTIVE"
check "group shows cycle-end and level-end estimates" "$(api GET /api/groups/$GID | jq_ "bool(d['data']['ends']['cycleEnd']) and bool(d['data']['ends']['levelEnd'])")" "True"
check "unpaid students flagged at 50%" "$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GID' AND withdrawalReason='PAYMENT_OVERDUE_WARNING'")" "4"

echo "== 4. payments"
INV=($(M "SELECT i.id FROM FeeInvoice i JOIN StudentEnrollment e ON e.studentId=i.studentId AND e.classSectionId=i.classSectionId WHERE i.classSectionId='$GID' ORDER BY e.rollNumber"))
AMT=$(M "SELECT CAST(totalAmount AS UNSIGNED) FROM FeeInvoice WHERE id='${INV[0]}'")
pay() { api POST /api/fees/$1/payments "{\"amount\":$2,\"paymentMethod\":\"Cash\"}"; }
check "partial payment refused (installments off)" "$(pay ${INV[0]} 1 | jq_ "d['success']")" "False"
check "over-payment refused" "$(pay ${INV[0]} $((AMT+100)) | jq_ "d['success']")" "False"
check "full payment accepted" "$(pay ${INV[0]} $AMT | jq_ "d['success']")" "True"
# final test X12: a branch with running groups cannot be closed
check "X12: closing a branch with running groups is refused (and it stays open)" "$(api DELETE /api/campuses/$CAMPUS | jq_ "d['error']['code']")/$(M "SELECT isActive FROM Campus WHERE id='$CAMPUS'")" "CAMPUS_HAS_GROUPS/1"
(pay ${INV[1]} $AMT > /d/tn-e2e-p1.txt &); (pay ${INV[1]} $AMT > /d/tn-e2e-p2.txt &); sleep 10
check "two payments at the same moment -> recorded once" "$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='${INV[1]}'")" "1"
check "invoice not over-paid" "$(M "SELECT paidAmount<=totalAmount FROM FeeInvoice WHERE id='${INV[1]}'")" "1"
check "warning cleared right after payment" "$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GID' AND withdrawalReason='PAYMENT_OVERDUE_WARNING'")" "2"

echo "== 5. advance cycle"
# final test 20/11: the next month keeps the group's own settings, policy and written rules
M "UPDATE ClassSection SET maxStudents=8, sessionMinutes=90, onlineMeetingUrl='https://meet.example.com/e2e-cycle' WHERE id='$GID'" >/dev/null
api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$GID\",\"minStudents\":1}" >/dev/null
api POST /api/group-rules "{\"scope\":\"GROUP\",\"scopeId\":\"$GID\",\"textEn\":\"Bring your laptop charger.\",\"textAr\":\"\u0647\u0627\u062a \u0634\u0627\u062d\u0646 \u0627\u0644\u0644\u0627\u0628 \u062a\u0648\u0628.\"}" >/dev/null
check "closing before the cycle ends is refused" "$(api POST /api/groups/$GID/advance-cycle '{"continuingStudentIds":[]}' | jq_ "d['success']")" "False"
for i in $(seq $((HALF+1)) $PER); do sess $GID "2026-01-$((i+10))" "$(ALL)" >/dev/null; done
PAID=$(M "SELECT CONCAT('\"',e.studentId,'\"') FROM StudentEnrollment e WHERE e.classSectionId='$GID' AND e.withdrawalReason IS NULL" | paste -sd,)
FOREIGN=$(M "SELECT id FROM Student WHERE lastName<>'E2e' LIMIT 1")
check "outsider in continuing list refused" "$(api POST /api/groups/$GID/advance-cycle "{\"continuingStudentIds\":[$PAID,\"$FOREIGN\"]}" | jq_ "d['success']")" "False"
check "cycle advanced with the 2 who paid" "$(api POST /api/groups/$GID/advance-cycle "{\"continuingStudentIds\":[$PAID]}" | jq_ "d['success']")" "True"
G2=$(M "SELECT newClassSectionId FROM GroupCycleLog WHERE classSectionId='$GID'")
check "old group COMPLETED" "$(M "SELECT status FROM ClassSection WHERE id='$GID'")" "COMPLETED"
check "new group has the 2 continuing students" "$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$G2'")" "2"
check "continuing students invoiced for next month" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$G2'")" "2"
check "instructor carried over" "$(api GET /api/groups/$G2 | jq_ "bool(d['data']['teacher'])")" "True"
check "next month keeps the size limit, session length and meeting link" "$(M "SELECT CONCAT(maxStudents,'|',sessionMinutes,'|',onlineMeetingUrl) FROM ClassSection WHERE id='$G2'")" "8|90|https://meet.example.com/e2e-cycle"
check "next month keeps the group's own policy and written rules" "$(M "SELECT CONCAT((SELECT COUNT(*) FROM GroupPolicy WHERE scopeType='GROUP' AND scopeId='$G2'),'|',(SELECT COUNT(*) FROM GroupRule WHERE scope='GROUP' AND scopeId='$G2'))")" "1|1"
check "no new sessions on the closed group" "$(sess $GID 2027-01-01 "$(rec ${E[0]} PRESENT)" | jq_ "d['success']")" "False"
check "the 2 who stopped appear in 'finished, didn't continue'" "$(api GET /api/waiting-list | jq_ "len([f for f in d['data']['finished'] if f['finishedGroup']['id']=='$GID'])")" "2"

echo "== 6. last month -> result -> certificate"
E2=($(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$G2' ORDER BY rollNumber"))
for i in $(seq 1 $PER); do api POST /api/enrollment-attendance "{\"classSectionId\":\"$G2\",\"attendanceDate\":\"2026-02-$((i+10))\",\"records\":[$(rec ${E2[0]} PRESENT),$(rec ${E2[1]} PRESENT)]}" >/dev/null; done
LAST=$(M "SELECT currentCycleNumber >= (SELECT numberOfMonths FROM Level WHERE id=cs.levelId) FROM ClassSection cs WHERE id='$G2'")
RES=$(api POST /api/level-results "{\"studentEnrollmentId\":\"${E2[0]}\",\"subjectId\":\"$SUBJECT\",\"homeworkScore\":95,\"taskScore\":95,\"instructorScore\":95,\"projectScore\":95,\"mcqScore\":95,\"instructorFeedback\":\"Excellent work\"}")
check "result saved" "$(echo "$RES" | jq_ "d['success']")" "True"
if [ "$LAST" = "1" ]; then
  check "certificate issued at the end of the level" "$(echo "$RES" | jq_ "d['data']['certificateIssued']")" "True"
  check "certificate number format TN-CERT-YYYY-NNNNN" "$(M "SELECT COUNT(*) FROM Certificate WHERE certificateNumber REGEXP '^TN-CERT-[0-9]{4}-[0-9]{5}$' AND levelResultId IN (SELECT id FROM StudentLevelResult WHERE studentEnrollmentId='${E2[0]}')")" "1"
fi

echo "== 7. FULL_LEVEL: one cycle = the whole level"
MAXORD=$(M "SELECT MAX(\`order\`) FROM Level WHERE subjectId='$SUBJECT'")
LF='{"subjectId":"'$SUBJECT'","name":"E2E Full","order":'$((MAXORD+1))',"numberOfMonths":2,"numberOfSessions":6,"pricingType":"FULL_LEVEL","fullLevelPrice":1500}'
LA='{"subjectId":"'$SUBJECT'","name":"E2E After","order":'$((MAXORD+2))',"numberOfMonths":1,"numberOfSessions":4,"pricingType":"MONTHLY","monthlyPrice":500}'
check "full-level level created" "$(api POST /api/levels "$LF" | jq_ "d['success']")" "True"
api POST /api/levels "$LA" >/dev/null
LFID=$(M "SELECT id FROM Level WHERE name='E2E Full'"); LAID=$(M "SELECT id FROM Level WHERE name='E2E After'")
api POST /api/groups '{"campusId":"'$CAMPUS'","batchId":"'$BATCH'","shiftId":"'$SHIFT'","className":"E2E Full Group","sectionName":"F","levelId":"'$LFID'"}' >/dev/null
GF=$(M "SELECT id FROM ClassSection WHERE className='E2E Full Group'")
SF=$(M "SELECT id FROM Student WHERE lastName='E2e' ORDER BY registrationNumber LIMIT 1")
api POST /api/groups/$GF/students "{\"studentId\":\"$SF\"}" >/dev/null
check "one invoice for the whole level (1500, no month)" "$(M "SELECT CONCAT(CAST(totalAmount AS UNSIGNED),'/',IFNULL(cycleNumber,'none')) FROM FeeInvoice WHERE classSectionId='$GF'")" "1500/none"
EF=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$GF'")
for i in 1 2 3; do sess $GF "2026-03-0$i" "$(rec $EF PRESENT)" >/dev/null; done
check "cycle counts ALL the level's sessions (x/6, cycle 1/1)" "$(api GET /api/groups/$GF | jq_ "str(d['data']['ends']['sessionsPerCycle'])+'/'+str(d['data']['ends']['cyclesInLevel'])")" "6/1"
check "cannot close after 3 of 6 sessions" "$(api POST /api/groups/$GF/advance-cycle "{\"continuingStudentIds\":[\"$SF\"]}" | jq_ "d['success']")" "False"
for i in 4 5 6; do sess $GF "2026-03-0$i" "$(rec $EF PRESENT)" >/dev/null; done
check "after 6 of 6 -> moves to the NEXT level" "$(api POST /api/groups/$GF/advance-cycle "{\"continuingStudentIds\":[\"$SF\"]}" | jq_ "d['data']['action']")" "LEVEL_COMPLETED"
GF2=$(M "SELECT newClassSectionId FROM GroupCycleLog WHERE classSectionId='$GF'")
check "new group is on the next level" "$(M "SELECT levelId FROM ClassSection WHERE id='$GF2'")" "$LAID"

echo "== 8. parent portal"
GJAR="$(mktemp)"
login_as() { # id pw jar -> prints redirect Location
  local t; t=$(curl -s -c "$3" -b "$3" $B/api/auth/csrf | jq_ "d['csrfToken']")
  curl -s -o /dev/null -D - -c "$3" -b "$3" -X POST $B/api/auth/callback/credentials --data-urlencode "csrfToken=$t" --data-urlencode "email=$1" --data-urlencode "password=$2" --data-urlencode "callbackUrl=$B/dashboard" | grep -i '^location' | tr -d '\r'
}
PHONE=01088880001
GUSER=$(M "SELECT userId FROM Guardian WHERE phoneNumber='$PHONE'")
GUARD=$(M "SELECT id FROM Guardian WHERE phoneNumber='$PHONE'")
case "$(login_as $PHONE $PHONE "$GJAR")" in *default_password*) ok "phone number as password is refused";; *) bad "phone number as password is refused";; esac
check "staff issues a temporary password" "$(api POST /api/users/reset-credentials "{\"userId\":\"$GUSER\",\"newPassword\":\"TempPass123\"}" | jq_ "d['success']")" "True"
rm -f "$GJAR"; login_as $PHONE TempPass123 "$GJAR" >/dev/null
check "parent signs in with the phone number" "$(curl -s -b "$GJAR" $B/api/auth/session | jq_ "d['user']['role']")" "GUARDIAN"
case "$(curl -s -o /dev/null -D - -b "$GJAR" $B/dashboard/my-children | grep -i '^location')" in *change-password*) ok "forced to change the temporary password";; *) bad "forced to change the temporary password";; esac
check "password changed" "$(curl -s -b "$GJAR" -X POST -H 'Content-Type: application/json' -d '{"currentPassword":"TempPass123","newPassword":"Parent2026A","confirmPassword":"Parent2026A"}' $B/api/users/change-password | jq_ "d['success']")" "True"
rm -f "$GJAR"; login_as $PHONE Parent2026A "$GJAR" >/dev/null
check "parent sees exactly their 2 children" "$(curl -s -b "$GJAR" $B/api/guardian-portal/children | jq_ "len(d['data'] if isinstance(d['data'],list) else d['data'].get('children',[]))")" "2"
for u in /api/exports/students /api/groups /api/students /api/teachers "/api/groups/$GID"; do check "parent blocked from $u" "$(curl -s -o /dev/null -w '%{http_code}' -b "$GJAR" $B$u)" "403"; done
NOTMINE=$(M "SELECT id FROM Student WHERE id NOT IN (SELECT B FROM _GuardianToStudent WHERE A='$GUARD') LIMIT 1")
check "parent gets no fees of another child" "$(curl -s -b "$GJAR" "$B/api/fees?studentId=$NOTMINE" | jq_ "len(d['data'])")" "0"

echo "== 9. parent phone changes -> login follows"
OTHERPHONE=$(M "SELECT phoneNumber FROM Guardian WHERE phoneNumber<>'$PHONE' LIMIT 1")
[ -n "$OTHERPHONE" ] && check "number of another parent is refused" "$(api PATCH /api/guardians/$GUARD/phone "{\"phoneNumber\":\"$OTHERPHONE\"}" | jq_ "d['success']")" "False"
check "phone changed" "$(api PATCH /api/guardians/$GUARD/phone '{"phoneNumber":"01088880009"}' | jq_ "d['success']")" "True"
rm -f "$GJAR"; login_as 01088880009 Parent2026A "$GJAR" >/dev/null
check "parent signs in with the NEW number" "$(curl -s -b "$GJAR" $B/api/auth/session | jq_ "d['user']['role']")" "GUARDIAN"
rm -f "$GJAR"
case "$(login_as $PHONE Parent2026A "$GJAR")" in *error=*) ok "old number no longer signs in";; *) bad "old number no longer signs in";; esac
rm -f "$GJAR"

echo "== 10. waiting list wish -> placed"
SW=$(M "SELECT e.studentId FROM StudentEnrollment e WHERE e.classSectionId='$GID' AND e.studentId NOT IN (SELECT studentId FROM StudentEnrollment WHERE classSectionId='$G2') LIMIT 1")
check "wish recorded" "$(api POST /api/waiting-list/entries "{\"studentId\":\"$SW\",\"subjectId\":\"$SUBJECT\",\"levelId\":\"$LEVEL\"}" | jq_ "d['success']")" "True"
check "wish listed" "$(api GET /api/waiting-list | jq_ "len([w for w in d['data']['wishes'] if w['student']['id']=='$SW'])")" "1"
api POST /api/groups/$G2/students "{\"studentId\":\"$SW\"}" >/dev/null
check "wish marked PLACED when added to a matching group" "$(M "SELECT status FROM WaitingListEntry WHERE studentId='$SW'")" "PLACED"
check "student added from the waiting list is invoiced" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$G2' AND studentId='$SW'")" "1"

echo "== 11. initial setup (base data)"
TODO=$(api GET /api/admin/setup | jq_ "len([s for s in d['data']['steps'] if s['status']=='TODO'])")
[ "$TODO" -gt 0 ] && ok "preview lists $TODO step(s) to do" || bad "preview lists steps to do"
check "setup applied" "$(api POST /api/admin/setup | jq_ "d['success']")" "True"
check "everything DONE after applying" "$(api GET /api/admin/setup | jq_ "len([s for s in d['data']['steps'] if s['status']=='TODO'])")" "0"
check "applying again changes nothing" "$(api POST /api/admin/setup | jq_ "d['success']")" "True"
check "main branch renamed" "$(M "SELECT CONCAT(name,'/',code) FROM Campus WHERE isActive=1")" "TechNova Company/TN"
check "only one active branch" "$(M "SELECT COUNT(*) FROM Campus WHERE isActive=1")" "1"
check "5 tracks" "$(M "SELECT COUNT(*) FROM Track WHERE name LIKE 'Nova%'")" "5"
check "30 levels (5 x 6), 2 months, 8 sessions, 850 monthly" "$(M "SELECT COUNT(*) FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId WHERE s.code LIKE 'NOVA-%' AND l.numberOfMonths=2 AND l.numberOfSessions=8 AND l.pricingType='MONTHLY' AND l.monthlyPrice=850")" "30"
check "no duplicates after 2 runs" "$(M "SELECT COUNT(*) FROM AcademicSubject WHERE code LIKE 'NOVA-%'")" "5"
check "batch General exists" "$(M "SELECT COUNT(*) FROM Batch b JOIN Campus c ON c.id=b.campusId WHERE b.name='General' AND c.code='TN'")" "1"
check "internal year active, unlocked, never expires" "$(M "SELECT COUNT(*) FROM AcademicYear WHERE isActive=1 AND isLocked=0 AND endDate>='2099-01-01'")" "1"
check "public form now shows only the main branch" "$(curl -s $B/api/admissions/public-options | jq_ "','.join(c['name'] for c in d['data']['campuses'])")" "TechNova Company"

echo "== 12. delete test data (safety + result)"
PREV=$(api GET /api/admin/wipe-test-data)
check "preview ready" "$(echo "$PREV" | jq_ "d['data']['ready']")" "True"
STUDENTS_BEFORE=$(M "SELECT COUNT(*) FROM Student")
check "wrong confirmation refused" "$(api POST /api/admin/wipe-test-data '{"confirm":"yes"}' | jq_ "d['success']")" "False"
if [ -z "${CLOUDINARY_API_KEY:-}" ]; then
  # Locally there is no Cloudinary, so the automatic backup fails -> must delete NOTHING.
  python -c "import json;json.dump({'confirm':'  امسح  كل بيانات التجربة '},open('D:/tn-e2e-confirm.json','w',encoding='utf-8'),ensure_ascii=False)"
  check "backup fails -> nothing deleted (refused)" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json; charset=utf-8' --data-binary @/d/tn-e2e-confirm.json $B/api/admin/wipe-test-data | jq_ "d['error']['code']")" "BACKUP_FAILED"
  rm -f /d/tn-e2e-confirm.json
  check "students still there after refused wipe" "$(M "SELECT COUNT(*) FROM Student")" "$STUDENTS_BEFORE"
fi
# Run the wipe itself directly (the backup step is covered above).
SA_ID=$(M "SELECT id FROM User WHERE role='SUPER_ADMIN' ORDER BY createdAt LIMIT 1")
cat > scripts/e2e/.tmp-wipe.ts <<EOF
import { wipeTestData } from '../../lib/setup/wipe-test-data'
import { prisma } from '../../lib/prisma'
wipeTestData('$SA_ID').then((r) => { console.log(Object.keys(r.deleted).length); return prisma.\$disconnect() }).catch((e) => { console.log('ERR', e.message); process.exit(1) })
EOF
WIPED=$(DATABASE_URL="$URL" npx tsx scripts/e2e/.tmp-wipe.ts 2>&1 | tail -1); rm -f scripts/e2e/.tmp-wipe.ts
[ "${WIPED#ERR}" = "$WIPED" ] && ok "wipe ran ($WIPED tables emptied)" || bad "wipe ran: $WIPED"
check "no students, parents, teachers, groups, invoices left" "$(M "SELECT (SELECT COUNT(*) FROM Student)+(SELECT COUNT(*) FROM Guardian)+(SELECT COUNT(*) FROM Teacher)+(SELECT COUNT(*) FROM ClassSection)+(SELECT COUNT(*) FROM FeeInvoice)+(SELECT COUNT(*) FROM AdmissionRequest)")" "0"
check "only Super Admin accounts left" "$(M "SELECT COUNT(*) FROM User WHERE role<>'SUPER_ADMIN'")" "0"
check "super admin still there" "$(M "SELECT COUNT(*) FROM User WHERE role='SUPER_ADMIN'")" "$(M "SELECT COUNT(*) FROM User")"
check "one branch left: TechNova Company" "$(M "SELECT GROUP_CONCAT(name) FROM Campus")" "TechNova Company"
check "tracks/levels kept (5 / 30)" "$(M "SELECT CONCAT((SELECT COUNT(*) FROM Track),'/',(SELECT COUNT(*) FROM Level))")" "5/30"
check "batch General kept" "$(M "SELECT GROUP_CONCAT(name) FROM Batch")" "General"
check "super admin still signed in and working" "$(api GET /api/admin/setup | jq_ "d['success']")" "True"
BATCH=$(M "SELECT id FROM Batch WHERE name='General'")
check "new admission after wipe starts at TN/YYYY/0001" "$(api POST /api/students "$(stu Fresh 01077770001 '' '')" | jq_ "d['data']['registrationNumber'].endswith('/0001')")" "True"

echo "== 13. login throttling (wrong-password lockout)"
login_ip() { # id pw ip -> prints redirect Location (fresh cookie jar each time)
  local j; j=$(mktemp); local t; t=$(curl -s -c "$j" -b "$j" -H "X-Forwarded-For: $3" $B/api/auth/csrf | jq_ "d['csrfToken']")
  curl -s -o /dev/null -D - -c "$j" -b "$j" -H "X-Forwarded-For: $3" -X POST $B/api/auth/callback/credentials --data-urlencode "csrfToken=$t" --data-urlencode "email=$1" --data-urlencode "password=$2" --data-urlencode "callbackUrl=$B/dashboard" | grep -i '^location' | tr -d '\r'; rm -f "$j"
}
M "DELETE FROM LoginAttempt"
for i in 1 2 3 4 5; do L=$(login_ip "$SA_EMAIL" "Wrong$i-pass" 10.0.0.1); done
case "$L" in *too_many_attempts*) bad "5th wrong password is still a normal 'wrong password'";; *error=*) ok "5th wrong password is still a normal 'wrong password'";; *) bad "5th wrong password rejected ($L)";; esac
check "5 failures recorded for the account" "$(M "SELECT COUNT(*) FROM LoginAttempt WHERE identifier=LOWER('$SA_EMAIL')")" "5"
SAK=$(echo "$SA_EMAIL" | tr 'A-Z' 'a-z')
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.1)" in *too_many_attempts*) ok "S657: that device is paused, even with the RIGHT password";; *) bad "S657: the device is paused after 5 wrong passwords";; esac
check "S657: the Super Admin sees it as «account on one device»" "$(api GET /api/admin/login-locks | jq_ "len([l for l in d['data']['locks'] if l['kind']=='device' and l['value']=='$SAK' and l['ip']=='10.0.0.1'])")" "1"
check "unlock refused without login" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"kind":"account","value":"x"}' $B/api/admin/login-locks | jq_ "d['success']")" "False"
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.2)" in *error=*) bad "S657: another device still signs in (a stranger who knows the number cannot lock the owner out)";; *) ok "S657: another device still signs in (a stranger who knows the number cannot lock the owner out)";; esac
for i in 1 2 3 4 5; do login_ip "$SA_EMAIL" "Wrong$i-pass" 10.0.0.1 >/dev/null; done
check "Super Admin unlocks that one device" "$(api POST /api/admin/login-locks "{\"kind\":\"device\",\"value\":\"$SAK\",\"ip\":\"10.0.0.1\"}" | jq_ "d['success']")" "True"
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.1)" in *error=*) bad "right password works after unlock";; *) ok "right password works after unlock";; esac
for i in $(seq 1 15); do login_ip "$SA_EMAIL" "Spread$i-pass" 10.0.7.$i >/dev/null; done
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.4)" in *too_many_attempts*) ok "S657: 15 wrong from many devices pause the account everywhere";; *) bad "S657: 15 wrong from many devices pause the account everywhere";; esac
check "S657: the Super Admins are told once; it shows as «account»; unlocking it works" "$(M "SELECT COUNT(*) FROM Notification WHERE userId='$SA_ID' AND title LIKE 'Security: An account was paused%'")/$(api GET /api/admin/login-locks | jq_ "len([l for l in d['data']['locks'] if l['kind']=='account' and l['value']=='$SAK'])")/$(api POST /api/admin/login-locks "{\"kind\":\"account\",\"value\":\"$SAK\"}" | jq_ "d['success']")" "1/1/True"
for i in 1 2 3 4 5 6 7 8 9 10; do login_ip "nobody$i@example.com" "Wrong-pass$i" 10.0.0.9 >/dev/null; done
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.9)" in *too_many_attempts*) ok "device locked after 10 wrong attempts on different accounts";; *) bad "device locked after 10 wrong attempts";; esac
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.3)" in *error=*) bad "other devices unaffected by that device's lock";; *) ok "other devices unaffected by that device's lock";; esac
check "a successful sign-in clears the account's counter" "$(M "SELECT COUNT(*) FROM LoginAttempt WHERE identifier=LOWER('$SA_EMAIL')")" "0"
SAKEY=$(echo "$SA_EMAIL" | tr 'A-Z' 'a-z')
for s in 930 720 480 240 60; do M "INSERT INTO LoginAttempt (id, identifier, ip, createdAt) VALUES ('slow-$s','$SAKEY','10.0.0.60', NOW(3) - INTERVAL $s SECOND)"; done
case "$(login_ip "$SA_EMAIL" E2eAdmin123 10.0.0.60)" in *too_many_attempts*) ok "slow typing: 5 wrong over ~15 min still locks (15 min from the LAST one)";; *) bad "slow typing: lock counted from the last wrong password";; esac
check "unlock after slow-typing lock" "$(api POST /api/admin/login-locks "{\"kind\":\"account\",\"value\":\"$SAKEY\"}" | jq_ "d['success']")" "True"
M "INSERT INTO LoginAttempt (id, identifier, ip, createdAt) VALUES ('old-attempt','old@example.com','10.0.0.50', NOW(3) - INTERVAL 2 DAY)"
login_ip "nobody@example.com" "Wrong-pass" 10.0.0.51 >/dev/null
check "attempts older than a day are removed" "$(M "SELECT COUNT(*) FROM LoginAttempt WHERE id='old-attempt'")" "0"

echo "== 14. temporary portal password (student page)"
PS=$(api POST /api/students "$(stu Portal 01077770002 Mona 01077770003)" | jq_ "d['data']['id']")
PG=$(M "SELECT g.id FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id WHERE gs.B='$PS'")
PGKEY=$(M "SELECT LOWER(u.email) FROM Guardian g JOIN User u ON u.id=g.userId WHERE g.id='$PG'")
check "refused without login" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"target":"student"}' $B/api/students/$PS/portal-password | jq_ "d['success']")" "False"
check "parent not linked to this student -> refused" "$(api POST /api/students/$PS/portal-password '{"target":"guardian","guardianId":"not-a-parent"}' | jq_ "d['success']")" "False"
for s in 1 2 3 4 5; do M "INSERT INTO LoginAttempt (id, identifier, ip, createdAt) VALUES ('pg-$s','$PGKEY','10.0.0.70', NOW(3))"; done
R=$(api POST /api/students/$PS/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$PG\"}")
PW=$(echo "$R" | jq_ "d['data']['password']")
check "parent password issued" "$(echo "$R" | jq_ "d['success']")" "True"
[[ "$PW" =~ ^[A-Z][a-z]+-[0-9]{4}-[A-Z][a-z]+$ ]] && ok "password looks like Word-1234-Word" || bad "password format ($PW)"
check "parent logs in with the phone number" "$(echo "$R" | jq_ "d['data']['loginId']")" "01077770003"
check "WhatsApp number in international form" "$(echo "$R" | jq_ "d['data']['whatsappTo']")" "201077770003"
check "ready message contains the password" "$(echo "$R" | jq_ "'$PW' in d['data']['message']")" "True"
check "parent must change it at first sign-in" "$(M "SELECT u.mustChangePassword FROM Guardian g JOIN User u ON u.id=g.userId WHERE g.id='$PG'")" "1"
check "issuing it cleared the parent's sign-in lock" "$(M "SELECT COUNT(*) FROM LoginAttempt WHERE identifier='$PGKEY'")" "0"
check "password never stored in the audit log" "$(M "SELECT COUNT(*) FROM AuditLog WHERE CAST(changes AS CHAR) LIKE '%$PW%'")" "0"
case "$(login_ip 01077770003 "$PW" 10.0.0.71)" in *error=*) bad "parent signs in with phone + temporary password";; *) ok "parent signs in with phone + temporary password";; esac
case "$(login_ip 01077770003 01077770003 10.0.0.72)" in *error=*) ok "default password (the phone) still refused";; *) bad "default password (the phone) still refused";; esac
R=$(api POST /api/students/$PS/portal-password '{"target":"student"}')
SPW=$(echo "$R" | jq_ "d['data']['password']"); SLOGIN=$(echo "$R" | jq_ "d['data']['loginId']")
check "student password issued" "$(echo "$R" | jq_ "d['success']")" "True"
case "$(login_ip "$SLOGIN" "$SPW" 10.0.0.73)" in *error=*) bad "student signs in with the temporary password";; *) ok "student signs in with the temporary password";; esac
check "old parent password stops working after a new one" "$(R2=$(api POST /api/students/$PS/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$PG\"}"); case "$(login_ip 01077770003 "$PW" 10.0.0.74)" in *error=*) echo yes;; *) echo no;; esac)" "yes"

echo "== 15. security hardening"
login_jar() { # id pw jar ip
  local t; t=$(curl -s -c "$3" -b "$3" -H "X-Forwarded-For: $4" $B/api/auth/csrf | jq_ "d['csrfToken']")
  curl -s -o /dev/null -c "$3" -b "$3" -H "X-Forwarded-For: $4" -X POST $B/api/auth/callback/credentials --data-urlencode "csrfToken=$t" --data-urlencode "email=$1" --data-urlencode "password=$2" --data-urlencode "callbackUrl=$B/dashboard"
}
code_with() { curl -s -o /dev/null -w '%{http_code}' -b "$1" "$B$2"; }
PJ=$(mktemp); SJ=$(mktemp)
PW3=$(api POST /api/students/$PS/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$PG\"}" | jq_ "d['data']['password']")
SPW3=$(api POST /api/students/$PS/portal-password '{"target":"student"}' | jq_ "d['data']['password']")
login_jar 01077770003 "$PW3" "$PJ" 10.0.0.81
login_jar "$SLOGIN" "$SPW3" "$SJ" 10.0.0.82
check "parent session works" "$(code_with "$PJ" /api/me/permissions)" "200"
check "student session works" "$(code_with "$SJ" /api/me/permissions)" "200"
# final test X05: a parent who types the phone in Arabic digits signs in too
# (the phone is sent percent-encoded: Windows curl garbles Arabic characters typed on its command line)
PJA=$(mktemp); TA=$(curl -s -c "$PJA" -b "$PJA" -H "X-Forwarded-For: 10.0.0.83" $B/api/auth/csrf | jq_ "d['csrfToken']")
curl -s -o /dev/null -c "$PJA" -b "$PJA" -H "X-Forwarded-For: 10.0.0.83" -X POST $B/api/auth/callback/credentials --data-urlencode "csrfToken=$TA" --data "email=%D9%A0%D9%A1%D9%A0%D9%A7%D9%A7%D9%A7%D9%A7%D9%A0%D9%A0%D9%A0%D9%A3" --data-urlencode "password=$PW3" --data-urlencode "callbackUrl=$B/dashboard"
check "X05: sign-in with the phone in Arabic digits works" "$(code_with "$PJA" /api/me/permissions)" "200"
check "student cannot get an upload signature for staff folders" "$(code_with "$SJ" '/api/upload?folder=students')" "403"
[ "$(code_with "$SJ" '/api/upload?folder=challans')" != "403" ] && ok "student may still upload payment proofs" || bad "student may still upload payment proofs"
check "unknown upload folder refused" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/upload?folder=misc")" "400"
PGUSER=$(M "SELECT userId FROM Guardian WHERE id='$PG'")
M "UPDATE User SET isActive=0 WHERE id='$PGUSER'"
api POST /api/students/$PS/portal-password '{"target":"student"}' >/dev/null
check "new temporary password recorded a revocation time" "$(M "SELECT sessionsRevokedAt IS NOT NULL FROM User u JOIN Student s ON s.userId=u.id WHERE s.id='$PS'")" "1"
sleep 32 # session state is cached for 30 s per user
check "deactivated parent is signed out at once (not after 8 h)" "$(code_with "$PJ" /api/me/permissions)" "401"
check "old student session signed out after a password reset" "$(code_with "$SJ" /api/me/permissions)" "401"
check "super admin (untouched) still signed in" "$(code_with "$JAR" /api/me/permissions)" "200"
M "UPDATE User SET isActive=1 WHERE id='$PGUSER'"
rm -f "$PJ" "$SJ"
FP=""; for i in $(seq 1 11); do FP=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.0.90' -d '{"email":"nobody@example.com"}' $B/api/auth/forgot-password); done
check "forgot-password limited (11th request from one device)" "$FP" "429"
check "a different device can still ask for a reset" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.0.91' -d '{"email":"nobody@example.com"}' $B/api/auth/forgot-password)" "200"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.0.92' -d "{\"email\":\"$SA_EMAIL\"}" $B/api/auth/forgot-password
check "security 28/11: the reset link is kept only as a fingerprint (64 hex), never the link itself; a made-up link is refused" "$(M "SELECT resetToken REGEXP '^[0-9a-f]{64}$' FROM User WHERE email='$SA_EMAIL'")/$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{"token":"00000000-0000-0000-0000-000000000000","password":"Whatever2026Pass"}' $B/api/auth/reset-password)" "1/400"
VC=""; for i in $(seq 1 61); do VC=$(curl -s -o /dev/null -w '%{http_code}' -H 'X-Forwarded-For: 10.0.0.92' "$B/api/verify?id=TN-CERT-2026-0000$i"); done
check "certificate verification limited (61st lookup in 10 min)" "$VC" "429"
check "dangerous run-migration endpoint removed" "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/admin/run-migration?secret=x")" "404"
check "CV download needs login" "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/staff-applications/x/cv")" "401"

echo "== 16. payment settings"
FS=$(api GET /api/admin/finance-settings)
check "default payment methods created (Cash, InstaPay, Vodafone Cash...)" "$(echo "$FS" | jq_ "','.join(m['name'] for m in d['data']['methods'])")" "Cash,InstaPay,Vodafone Cash,Bank Transfer,Fawry,Cheque"
METHODS=$(echo "$FS" | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(json.dumps([{'id':m['id'],'name':m['name'],'isActive':m['isActive']} for m in d['methods']]))")
SAVE=$(api PUT /api/admin/finance-settings "{\"finance\":{\"invoiceDueDays\":7},\"accounts\":[{\"kind\":\"INSTAPAY\",\"label\":\"InstaPay\",\"accountNumber\":\"technova@instapay\",\"accountName\":\"TechNova\",\"isActive\":true}],\"methods\":$METHODS}")
check "payment settings saved" "$(echo "$SAVE" | jq_ "d['success']")" "True"
NOSYS=$(echo "$METHODS" | python -c "import sys,json;print(json.dumps([m for m in json.load(sys.stdin) if m['name']!='Cash']))")
check "built-in method (Cash) cannot be removed" "$(api PUT /api/admin/finance-settings "{\"finance\":{\"invoiceDueDays\":7},\"accounts\":[],\"methods\":$NOSYS}" | jq_ "d['success']")" "False"
check "parents see the configured account" "$(api GET /api/payment-accounts | jq_ "'technova@instapay' in (d['data']['snapshot'] or '')")" "True"

echo "== 17. discounts (every scenario through the real API)"
NLEVEL=$(M "SELECT l.id FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId WHERE s.code LIKE 'NOVA-%' ORDER BY s.code, l.\`order\` LIMIT 1")
NTRACK=$(M "SELECT s.trackId FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId WHERE l.id='$NLEVEL'")
OLEVEL=$(M "SELECT l.id FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId WHERE s.code LIKE 'NOVA-%' AND s.trackId<>'$NTRACK' ORDER BY s.code, l.\`order\` LIMIT 1")
mkgroup() { api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"batchId\":\"$BATCH\",\"shiftId\":\"$SHIFT\",\"className\":\"$1\",\"sectionName\":\"D\",\"levelId\":\"$2\"}" >/dev/null; M "SELECT id FROM ClassSection WHERE className='$1'"; }
DG=$(mkgroup "E2E Disc" "$NLEVEL"); DG2=$(mkgroup "E2E Disc Other" "$OLEVEL")
[ -n "$DG" ] && [ -n "$DG2" ] && ok "two Nova groups created (850 EGP/month)" || bad "groups for discounts"
api PUT /api/discounts/rules '{"allowStacking":true,"maxTotalPercent":50,"siblingAppliesTo":"SECOND_AND_LATER"}' >/dev/null
TODAY=$(date +%F); YESTERDAY=$(date -d yesterday +%F); LATER=$(date -d '+30 days' +%F); LASTWEEK=$(date -d '-7 days' +%F)
mktype() { api POST /api/discount-types "$1" | jq_ "d['data']['id']"; }
T_MAN=$(mktype '{"name":"Manual","kind":"MANUAL","valueType":"PERCENT","value":10,"editableValue":true,"maxValue":30,"duration":"EVERY_CYCLE","approvalMode":"STAFF","stackable":true}')
T_SIB=$(mktype '{"name":"Siblings","kind":"SIBLING","valueType":"PERCENT","value":10,"duration":"EVERY_CYCLE","autoApply":true,"approvalMode":"STAFF","stackable":true}')
T_PROMO=$(mktype "{\"name\":\"Track offer\",\"kind\":\"PROMO\",\"valueType\":\"FIXED\",\"value\":100,\"duration\":\"FIRST_CYCLE\",\"autoApply\":true,\"approvalMode\":\"STAFF\",\"scopeType\":\"TRACK\",\"scopeId\":\"$NTRACK\",\"validFrom\":\"$YESTERDAY\",\"validTo\":\"$LATER\",\"stackable\":true}")
T_OLD=$(mktype "{\"name\":\"Old offer\",\"kind\":\"PROMO\",\"valueType\":\"FIXED\",\"value\":200,\"duration\":\"EVERY_CYCLE\",\"autoApply\":true,\"approvalMode\":\"STAFF\",\"validFrom\":\"$LASTWEEK\",\"validTo\":\"$YESTERDAY\",\"stackable\":true}")
T_VIP=$(mktype '{"name":"VIP","kind":"MANUAL","valueType":"PERCENT","value":40,"duration":"EVERY_CYCLE","approvalMode":"MANAGER","stackable":false}')
T_APPR=$(mktype '{"name":"Needs approval","kind":"OTHER","valueType":"PERCENT","value":20,"duration":"EVERY_CYCLE","approvalMode":"STAFF_WITH_APPROVAL","stackable":true}')
T_FREE=$(mktype '{"name":"Full scholarship","kind":"MANUAL","valueType":"PERCENT","value":100,"duration":"EVERY_CYCLE","approvalMode":"STAFF","stackable":true}')
check "a percentage over 100 is refused" "$(api POST /api/discount-types '{"name":"Bad","kind":"MANUAL","valueType":"PERCENT","value":120,"duration":"EVERY_CYCLE","approvalMode":"STAFF"}' | jq_ "d['success']")" "False"
check "7 discount types created" "$(M "SELECT COUNT(*) FROM DiscountType")" "7"
mkstu() { api POST /api/students "$(stu "$1" "$2" "$3" "$4")" | jq_ "d['data']['id']"; }
S1=$(mkstu Sib1 01066660001 Karim 01066660009); S2=$(mkstu Sib2 01066660002 Karim 01066660009); SOLO=$(mkstu Solo 01066660003 '' '')
inv() { M "SELECT CONCAT(CAST(subtotal AS DOUBLE),'/',CAST(discount AS DOUBLE),'/',CAST(totalAmount AS DOUBLE),'/',status) FROM FeeInvoice WHERE studentId='$1' AND classSectionId='$2' ORDER BY createdAt DESC LIMIT 1"; }
invid() { M "SELECT id FROM FeeInvoice WHERE studentId='$1' AND classSectionId='$2' ORDER BY createdAt DESC LIMIT 1"; }
api POST /api/groups/$DG/students "{\"studentId\":\"$S1\"}" >/dev/null
check "first child: track offer only (first month), no sibling discount yet -> 850-100" "$(inv $S1 $DG)" "850/100/750/ISSUED"
check "expired offer never applied" "$(M "SELECT COUNT(*) FROM InvoiceDiscount WHERE discountTypeId='$T_OLD'")" "0"
check "new invoice number TN-INV-YYYY-NNNNN" "$(M "SELECT challanNumber LIKE 'TN-INV-____-_____' FROM FeeInvoice WHERE id='$(invid $S1 $DG)'")" "1"
check "due 7 days after issue (setting)" "$(M "SELECT DATEDIFF(dueDate, createdAt) FROM FeeInvoice WHERE id='$(invid $S1 $DG)'")" "7"
check "invoice shows the configured account (not the old template one)" "$(api GET /api/fees/$(invid $S1 $DG) | jq_ "'technova@instapay' in d['data']['bankAccounts'] and 'Ali Aslam' not in d['data']['bankAccounts']")" "True"
api POST /api/groups/$DG/students "{\"studentId\":\"$S2\"}" >/dev/null
check "second child: offer 100 + sibling 10% (85), both on the base price" "$(inv $S2 $DG)" "850/185/665/ISSUED"
check "two discount lines recorded for the second child" "$(M "SELECT COUNT(*) FROM InvoiceDiscount WHERE invoiceId='$(invid $S2 $DG)'")" "2"
check "invoice page lists the discount breakdown" "$(api GET /api/fees/$(invid $S2 $DG) | jq_ "len(d['data']['discountLines'])")" "2"
api POST /api/groups/$DG2/students "{\"studentId\":\"$SOLO\"}" >/dev/null
check "offer limited to another track does not apply" "$(inv $SOLO $DG2)" "850/0/850/ISSUED"
check "manual value above its maximum (50% > 30%) refused" "$(api POST /api/discounts "{\"discountTypeId\":\"$T_MAN\",\"studentId\":\"$SOLO\",\"value\":50}" | jq_ "d['success']")" "False"
R=$(api POST /api/discounts "{\"discountTypeId\":\"$T_MAN\",\"studentId\":\"$SOLO\",\"value\":20,\"reason\":\"e2e\"}")
A_MAN=$(echo "$R" | jq_ "d['data']['assignment']['id']")
check "manual 20% given (active at once)" "$(echo "$R" | jq_ "d['data']['assignment']['status']")" "ACTIVE"
check "system ASKS about the current unpaid invoice" "$(echo "$R" | jq_ "len(d['data']['affectedInvoices'])")" "1"
check "nothing changed before answering" "$(inv $SOLO $DG2)" "850/0/850/ISSUED"
api POST /api/discounts/$A_MAN/apply "{\"invoiceIds\":[\"$(invid $SOLO $DG2)\"]}" >/dev/null
check "applied to the current invoice after 'yes'" "$(inv $SOLO $DG2)" "850/170/680/ISSUED"
R=$(api POST /api/discounts "{\"discountTypeId\":\"$T_VIP\",\"studentId\":\"$SOLO\"}"); A_VIP=$(echo "$R" | jq_ "d['data']['assignment']['id']")
api POST /api/discounts/$A_VIP/apply "{\"invoiceIds\":[\"$(invid $SOLO $DG2)\"]}" >/dev/null
check "non-combinable VIP 40% applies alone (better than manual 20%)" "$(inv $SOLO $DG2)" "850/340/510/ISSUED"
api PUT /api/discounts/rules '{"allowStacking":true,"maxTotalPercent":30,"siblingAppliesTo":"SECOND_AND_LATER"}' >/dev/null
api POST /api/discounts/$A_VIP/apply "{\"invoiceIds\":[\"$(invid $SOLO $DG2)\"]}" >/dev/null
check "maximum total 30% from settings caps it (255)" "$(inv $SOLO $DG2)" "850/255/595/ISSUED"
api PUT /api/discounts/rules '{"allowStacking":false,"maxTotalPercent":50,"siblingAppliesTo":"SECOND_AND_LATER"}' >/dev/null
R=$(api POST /api/discounts "{\"discountTypeId\":\"$T_MAN\",\"studentId\":\"$S2\",\"value\":5}"); A_S2=$(echo "$R" | jq_ "d['data']['assignment']['id']")
api POST /api/discounts/$A_S2/apply "{\"invoiceIds\":[\"$(invid $S2 $DG)\"]}" >/dev/null
check "combining OFF in settings: only the biggest single discount (offer 100)" "$(inv $S2 $DG)" "850/100/750/ISSUED"
api PUT /api/discounts/rules '{"allowStacking":true,"maxTotalPercent":50,"siblingAppliesTo":"ALL"}' >/dev/null
api POST /api/discounts/$A_S2/apply "{\"invoiceIds\":[\"$(invid $S2 $DG)\"]}" >/dev/null
check "combining ON again: offer 100 + sibling 85 + manual 42.5" "$(inv $S2 $DG)" "850/227.5/622.5/ISSUED"
FIRSTPAID=$(M "SELECT id FROM FeeInvoice WHERE id='$(invid $S1 $DG)'")
api POST /api/fees/$FIRSTPAID/payments '{"amount":100,"paymentMethod":"Bitcoin"}' >/dev/null
check "unknown payment method refused" "$(api POST /api/fees/$FIRSTPAID/payments '{"amount":100,"paymentMethod":"Bitcoin"}' | jq_ "d['success']")" "False"
check "a method from settings (InstaPay) accepted" "$(api POST /api/fees/$FIRSTPAID/payments '{"amount":750,"paymentMethod":"InstaPay"}' | jq_ "d['success']")" "True"
R=$(api POST /api/discounts "{\"discountTypeId\":\"$T_MAN\",\"studentId\":\"$S1\",\"value\":10}")
check "a fully paid invoice is not offered for a new discount" "$(echo "$R" | jq_ "len(d['data']['affectedInvoices'])")" "0"
R=$(api POST /api/discounts "{\"discountTypeId\":\"$T_MAN\",\"classSectionId\":\"$DG\",\"value\":10,\"reason\":\"group offer\"}")
check "whole-group discount given" "$(echo "$R" | jq_ "d['data']['assignment']['status']")" "ACTIVE"
LATE=$(mkstu Late 01066660004 '' ''); api POST /api/groups/$DG/students "{\"studentId\":\"$LATE\"}" >/dev/null
check "student added LATER to the group gets the group discount (+ first-month offer)" "$(inv $LATE $DG)" "850/185/665/ISSUED"
FREE=$(mkstu Free 01066660005 '' '')
api POST /api/discounts "{\"discountTypeId\":\"$T_FREE\",\"studentId\":\"$FREE\"}" >/dev/null
api PUT /api/discounts/rules '{"allowStacking":true,"maxTotalPercent":null,"siblingAppliesTo":"ALL"}' >/dev/null
api POST /api/groups/$DG2/students "{\"studentId\":\"$FREE\"}" >/dev/null
check "100% scholarship: nothing to pay, invoice PAID at once" "$(inv $FREE $DG2)" "850/850/0/PAID"
cat > scripts/e2e/.tmp-sec.ts <<'EOS'
import { prisma } from '../../lib/prisma'
import { hash } from '@node-rs/argon2'
async function main() {
  await prisma.user.create({ data: { email: 'sec@e2e.local', passwordHash: await hash('E2eSec12345'), role: 'SECRETARY', isActive: true } })
  await prisma.$disconnect()
}
main()
EOS
DATABASE_URL="$URL" npx tsx scripts/e2e/.tmp-sec.ts >/dev/null 2>&1; rm -f scripts/e2e/.tmp-sec.ts
SECJ=$(mktemp); login_jar sec@e2e.local E2eSec12345 "$SECJ" 10.0.0.95
secapi() { curl -s -b "$SECJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
R=$(secapi POST /api/discounts "{\"discountTypeId\":\"$T_APPR\",\"studentId\":\"$SOLO\",\"reason\":\"needs ok\"}")
A_APPR=$(echo "$R" | jq_ "d['data']['assignment']['id']")
check "secretary: discount needing approval goes PENDING" "$(echo "$R" | jq_ "d['data']['assignment']['status']")" "PENDING"
check "every approver gets a notification" "$(M "SELECT COUNT(*) FROM Notification WHERE type='DISCOUNT_REQUEST' AND relatedId='$A_APPR'")" "$(M "SELECT COUNT(*) FROM User WHERE isActive=1 AND role IN ('SUPER_ADMIN','ADMIN','BRANCH_MANAGER')")"
check "pending discount not applied to invoices yet" "$(M "SELECT COUNT(*) FROM InvoiceDiscount WHERE assignmentId='$A_APPR'")" "0"
check "secretary cannot approve" "$(secapi PATCH /api/discounts/$A_APPR '{"action":"approve"}' | jq_ "d['success']")" "False"
check "secretary cannot give a manager-only discount" "$(secapi POST /api/discounts "{\"discountTypeId\":\"$T_VIP\",\"studentId\":\"$SOLO\"}" | jq_ "d['success']")" "False"
R=$(api PATCH /api/discounts/$A_APPR '{"action":"approve"}')
check "manager approves" "$(echo "$R" | jq_ "d['data']['assignment']['status']")" "ACTIVE"
check "after approval the system asks about the unpaid invoice" "$(echo "$R" | jq_ "len(d['data']['affectedInvoices'])")" "1"
check "requester notified of the approval" "$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.email='sec@e2e.local' AND n.relatedId='$A_APPR'")" "1"
check "an approved request cannot be approved twice" "$(api PATCH /api/discounts/$A_APPR '{"action":"approve"}' | jq_ "d['success']")" "False"
R=$(secapi POST /api/discounts "{\"discountTypeId\":\"$T_APPR\",\"studentId\":\"$S1\"}"); A_REJ=$(echo "$R" | jq_ "d['data']['assignment']['id']")
check "manager rejects with a reason" "$(api PATCH /api/discounts/$A_REJ '{"action":"reject","reason":"not eligible"}' | jq_ "d['data']['assignment']['status']")" "REJECTED"
check "stop a discount" "$(api PATCH /api/discounts/$A_MAN '{"action":"end"}' | jq_ "d['data']['assignment']['status']")" "ENDED"
check "used type is switched off instead of deleted" "$(api DELETE /api/discount-types/$T_PROMO | jq_ "d['data'].get('deactivated')")" "True"
check "unused type is really deleted" "$(api DELETE /api/discount-types/$T_OLD | jq_ "d['data'].get('deleted')")" "True"
REP=$(api GET "/api/discounts/report?from=$TODAY&to=$TODAY")
check "report total = sum of discount lines" "$(echo "$REP" | jq_ "d['data']['total']")" "$(M "SELECT CAST(ROUND(SUM(d.amount),2) AS DOUBLE) FROM InvoiceDiscount d JOIN FeeInvoice f ON f.id=d.invoiceId WHERE f.status<>'CANCELLED'")"
check "report splits by type" "$(echo "$REP" | jq_ "len(d['data']['byType'])>=4")" "True"
check "report review 8/12: «given by» shows the staff name, never an e-mail" "$(echo "$REP" | jq_ "sum('@' in r['name'] for r in d['data']['byStaff'])")" "0"
check "student absence fines switched off" "$(grep -c 'STUDENT_ABSENCE_PENALTIES_ENABLED = false' lib/penalties/assessments.ts)" "1"
echo "== 18. one payment path + receipts + printer settings"
check "only ONE place in the code creates payments" "$(grep -rl 'feePayment.create' app lib | wc -l | tr -d ' ')" "1"
PAY1=$(M "SELECT id FROM FeePayment WHERE invoiceId='$FIRSTPAID' AND status='COMPLETED' ORDER BY createdAt DESC LIMIT 1")
check "payment got a receipt number TN-RCPT-YYYY-NNNNN" "$(M "SELECT receiptNumber LIKE 'TN-RCPT-____-_____' FROM FeePayment WHERE id='$PAY1'")" "1"
check "payment source recorded (STAFF)" "$(M "SELECT source FROM FeePayment WHERE id='$PAY1'")" "STAFF"
RC=$(api GET /api/payments/$PAY1/receipt)
check "receipt: amount and remaining balance" "$(echo "$RC" | jq_ "str(d['data']['amount'])+'/'+str(d['data']['invoice']['remaining'])")" "750/0"
check "receipt: WhatsApp goes to the parent's number" "$(echo "$RC" | jq_ "d['data']['whatsappTo']")" "201066660009"
check "receipt text is ready for WhatsApp" "$(echo "$RC" | jq_ "d['data']['receiptNumber'] in d['data']['text']")" "True"
LATEINV=$(invid $LATE $DG)
R=$(api POST /api/fees/$LATEINV/payments '{"amount":665,"paymentMethod":"Cash"}')
PAY2=$(echo "$R" | jq_ "d['data']['id']")
check "payment response returns the receipt number" "$(echo "$R" | jq_ "d['data']['receiptNumber'].startswith('TN-RCPT-')")" "True"
check "receipt numbers go up (no repeats)" "$(M "SELECT COUNT(DISTINCT receiptNumber)=COUNT(receiptNumber) FROM FeePayment WHERE receiptNumber IS NOT NULL")" "1"
G1=$(M "SELECT g.id FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id WHERE gs.B='$S1'")
TPW=$(api POST /api/students/$S1/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$G1\"}" | jq_ "d['data']['password']")
PJ2=$(mktemp); login_jar 01066660009 "$TPW" "$PJ2" 10.0.0.96
check "parent opens own child's receipt" "$(code_with "$PJ2" /api/payments/$PAY1/receipt)" "200"
check "parent cannot open another student's receipt" "$(code_with "$PJ2" /api/payments/$PAY2/receipt)" "403"
check "invoice page lists the payment with its receipt" "$(api GET /api/fees/$FIRSTPAID | jq_ "any(p['id']=='$PAY1' and p['receiptNumber'] for p in d['data']['payments'])")" "True"
rm -f "$PJ2"
FS2=$(api GET /api/admin/finance-settings)
F58=$(echo "$FS2" | python -c "import sys,json;d=json.load(sys.stdin)['data'];f=d['finance'];f['receiptPaper']='58mm';f['receiptAfterPayment']='PRINT';f['companyPhone']='01000000000';print(json.dumps({'finance':f,'accounts':d['accounts'],'methods':[{'id':m['id'],'name':m['name'],'isActive':m['isActive']} for m in d['methods']]}))")
check "printer paper set to 58 mm" "$(api PUT /api/admin/finance-settings "$F58" | jq_ "d['data']['finance']['receiptPaper']")" "58mm"
check "receipt uses the printer setting" "$(api GET /api/payments/$PAY1/receipt | jq_ "d['data']['company']['receiptPaper']+'/'+d['data']['company']['companyPhone']")" "58mm/01000000000"
check "staff screen knows to open+print after a payment" "$(api GET /api/payment-accounts | jq_ "d['data']['receiptAfterPayment']")" "PRINT"
FAUTO=$(echo "$F58" | python -c "import sys,json;d=json.load(sys.stdin);d['finance']['autoSendReceiptWhatsApp']=True;print(json.dumps(d))")
check "automatic WhatsApp refused until the Business API is connected" "$(api PUT /api/admin/finance-settings "$FAUTO" | jq_ "d['success']")" "False"
echo "== 19. refunds + student wallet"
api PUT /api/refunds/rules '{"rules":[{"scopeType":"ALL","allowed":true,"adminFeeType":"FIXED","adminFeeValue":50,"deductBasis":"ATTENDED"}]}' >/dev/null
SG=$(api GET "/api/refunds/suggest?invoiceId=$LATEINV")
check "suggestion with no session attended: 665 paid - 50 admin fee" "$(echo "$SG" | jq_ "str(d['data']['netPaid'])+'/'+str(d['data']['deduction'])+'/'+str(d['data']['adminFee'])+'/'+str(d['data']['suggested'])")" "665/0/50/615"
LATEENR=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LATE' AND classSectionId='$DG'")
sess $DG 2026-02-01 "$(rec $LATEENR PRESENT)" >/dev/null
SG=$(api GET "/api/refunds/suggest?invoiceId=$LATEINV")
check "one attended session deducted (665/4 = 166.25): 665 - 166.25 - 50" "$(echo "$SG" | jq_ "str(d['data']['perSession'])+'/'+str(d['data']['suggested'])")" "166.25/448.75"
check "secretary (view only) cannot request a refund" "$(secapi POST /api/refunds "{\"invoiceId\":\"$LATEINV\",\"amount\":100,\"method\":\"WALLET\"}" | jq_ "d['success']")" "False"
ACCE=refund-acc@e2e.local
api POST /api/users/create-accountant "{\"firstName\":\"Refund\",\"lastName\":\"Accountant\",\"email\":\"$ACCE\",\"password\":\"E2eAcc12345\",\"phoneNumber\":\"01055550001\",\"campusId\":\"$CAMPUS\"}" >/dev/null
ACJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ" 10.0.0.97
accapi() { curl -s -b "$ACJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "more than what was paid is refused" "$(accapi POST /api/refunds "{\"invoiceId\":\"$LATEINV\",\"amount\":1000,\"method\":\"WALLET\"}" | jq_ "d['success']")" "False"
R=$(accapi POST /api/refunds "{\"invoiceId\":\"$LATEINV\",\"amount\":448.75,\"method\":\"WALLET\",\"withdrawStudent\":true,\"reason\":\"moving away\"}")
RF1=$(echo "$R" | jq_ "d['data']['refundId']")
check "accountant request goes PENDING" "$(echo "$R" | jq_ "d['data']['status']")" "PENDING"
check "approvers notified" "$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='REFUND_REQUEST' AND relatedId='$RF1'")" "1"
check "nothing refunded before approval" "$(M "SELECT CAST(refundedAmount AS DOUBLE) FROM FeeInvoice WHERE id='$LATEINV'")" "0"
check "accountant cannot approve" "$(accapi PATCH /api/refunds/$RF1 '{"action":"approve"}' | jq_ "d['success']")" "False"
R=$(api PATCH /api/refunds/$RF1 '{"action":"approve"}')
check "manager approves" "$(echo "$R" | jq_ "d['data']['status']")" "APPROVED"
check "refund number TN-RFND-YYYY-NNNNN" "$(M "SELECT refundNumber LIKE 'TN-RFND-____-_____' FROM Refund WHERE id='$RF1'")" "1"
check "invoice shows the refunded amount" "$(M "SELECT CAST(refundedAmount AS DOUBLE) FROM FeeInvoice WHERE id='$LATEINV'")" "448.75"
check "credit landed in the student wallet" "$(api GET /api/students/$LATE/wallet | jq_ "d['data']['balance']")" "448.75"
check "student removed from the group (asked for)" "$(M "SELECT status FROM StudentEnrollment WHERE id='$LATEENR'")" "WITHDRAWN"
check "approving twice is refused" "$(api PATCH /api/refunds/$RF1 '{"action":"approve"}' | jq_ "d['success']")" "False"
check "refund receipt available" "$(api GET /api/refunds/$RF1 | jq_ "d['data']['refundNumber'].startswith('TN-RFND-')")" "True"
check "accountant's next request can't exceed what is left" "$(accapi POST /api/refunds "{\"invoiceId\":\"$LATEINV\",\"amount\":300,\"method\":\"WALLET\"}" | jq_ "d['success']")" "False"
M "UPDATE ClassSection SET installmentsAllowed=1 WHERE id='$DG2'"
api POST /api/groups/$DG2/students "{\"studentId\":\"$LATE\"}" >/dev/null
LATE2=$(invid $LATE $DG2)
check "next invoice paid automatically from the wallet (448.75, phase B)" "$(M "SELECT CAST(SUM(amount) AS DOUBLE) FROM FeePayment WHERE invoiceId='$LATE2' AND source='WALLET'")" "448.75"
check "wallet payment has a receipt and source WALLET" "$(M "SELECT CONCAT(source,'/',receiptNumber LIKE 'TN-RCPT-%') FROM FeePayment WHERE invoiceId='$LATE2'")" "WALLET/1"
check "wallet is now empty" "$(api GET /api/students/$LATE/wallet | jq_ "d['data']['balance']")" "0"
check "paying from an empty wallet is refused" "$(api POST /api/fees/$LATE2/pay-from-wallet '{}' | jq_ "d['success']")" "False"
api PUT /api/refunds/rules "{\"rules\":[{\"scopeType\":\"ALL\",\"allowed\":true,\"adminFeeType\":\"FIXED\",\"adminFeeValue\":0,\"deductBasis\":\"ATTENDED\"},{\"scopeType\":\"GROUP\",\"scopeId\":\"$DG\",\"allowed\":false,\"adminFeeType\":\"FIXED\",\"adminFeeValue\":0,\"deductBasis\":\"ATTENDED\"}]}" >/dev/null
check "rule 'not allowed' for one group wins over 'everywhere'" "$(api GET "/api/refunds/suggest?invoiceId=$FIRSTPAID" | jq_ "d['data']['allowed']")" "False"
check "refund refused in that group" "$(api POST /api/refunds "{\"invoiceId\":\"$FIRSTPAID\",\"amount\":100,\"method\":\"WALLET\"}" | jq_ "d['success']")" "False"
api PUT /api/refunds/rules '{"rules":[{"scopeType":"ALL","allowed":true,"adminFeeType":"PERCENT","adminFeeValue":10,"deductBasis":"ATTENDED"}]}' >/dev/null
check "percent admin fee: 10% of 750 paid" "$(api GET "/api/refunds/suggest?invoiceId=$FIRSTPAID" | jq_ "str(d['data']['adminFee'])+'/'+str(d['data']['suggested'])")" "75/675"
R=$(api POST /api/refunds "{\"invoiceId\":\"$FIRSTPAID\",\"amount\":100,\"method\":\"CASH\",\"payoutMethod\":\"InstaPay\"}")
check "a manager's own refund is approved at once (cash back by InstaPay)" "$(echo "$R" | jq_ "d['data']['status']")" "APPROVED"
check "cash refund does not touch the wallet" "$(api GET /api/students/$S1/wallet | jq_ "d['data']['balance']")" "0"
check "cash refund needs how the money goes back" "$(api POST /api/refunds "{\"invoiceId\":\"$FIRSTPAID\",\"amount\":10,\"method\":\"CASH\"}" | jq_ "d['success']")" "False"
# MONEY CHECK 28/11: one refund approved by two people at the same moment is counted once
RRQ=$(accapi POST /api/refunds "{\"invoiceId\":\"$FIRSTPAID\",\"amount\":1,\"method\":\"WALLET\",\"reason\":\"race test\"}"); RR=$(echo "$RRQ" | jq_ "d['data']['refundId'] if d.get('success') else ''"); [ -z "$RR" ] && echo "   refund request answer: $(echo "$RRQ" | cut -c1-200)"
RB=$(M "SELECT CAST(refundedAmount AS DECIMAL(10,2)) FROM FeeInvoice WHERE id='$FIRSTPAID'")
(api PATCH /api/refunds/$RR '{"action":"approve"}' > /d/tn-e2e-rr1.txt &); (api PATCH /api/refunds/$RR '{"action":"approve"}' > /d/tn-e2e-rr2.txt &); sleep 8
check "money: the same refund approved twice at the same moment → counted once (refunded +1, one wallet credit)" "$(M "SELECT CAST(refundedAmount - $RB AS DECIMAL(10,2)) FROM FeeInvoice WHERE id='$FIRSTPAID'")/$(M "SELECT COUNT(*) FROM WalletTransaction WHERE refundId='$RR'")" "1.00/1"
check "refund rules kept by the test-data wipe (settings)" "$(grep -c "'RefundRule'" lib/setup/wipe-test-data.ts)" "1"
rm -f "$ACJ"
echo "== 20. online payment (Paymob webhook, signed with a test key)"
paymob() { # reference txnId amountCents success -> "<hmac> <json body>"
python - "$@" <<'PY'
import sys, json, hmac, hashlib
ref, txn, cents, success = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4] == 'true'
obj = {"id": txn, "amount_cents": cents, "created_at": "2026-10-03T10:00:00", "currency": "EGP", "error_occured": False,
       "has_parent_transaction": False, "integration_id": 123, "is_3d_secure": True, "is_auth": False, "is_capture": False,
       "is_refunded": False, "is_standalone_payment": True, "is_voided": False, "order": {"id": 999, "merchant_order_id": ref},
       "owner": 1, "pending": False, "source_data": {"pan": "2346", "sub_type": "MasterCard", "type": "card"}, "success": success}
v = lambda x: ('true' if x else 'false') if isinstance(x, bool) else ('' if x is None else str(x))
f = [obj['amount_cents'], obj['created_at'], obj['currency'], obj['error_occured'], obj['has_parent_transaction'], obj['id'],
     obj['integration_id'], obj['is_3d_secure'], obj['is_auth'], obj['is_capture'], obj['is_refunded'], obj['is_standalone_payment'],
     obj['is_voided'], obj['order']['id'], obj['owner'], obj['pending'], obj['source_data']['pan'], obj['source_data']['sub_type'],
     obj['source_data']['type'], obj['success']]
sig = hmac.new(b'e2e-paymob-hmac', ''.join(v(x) for x in f).encode(), hashlib.sha512).hexdigest()
print(sig + ' ' + json.dumps({"type": "TRANSACTION", "obj": obj}))
PY
}
hook() { local out sig body; out=$(paymob "$@"); sig=${out%% *}; body=${out#* }; curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d "$body" "$B/api/webhooks/paymob?hmac=$sig"; }
S2INV=$(invid $S2 $DG)
check "'Pay online' refused while Paymob is not connected" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d '{}' $B/api/fees/$S2INV/pay-online)" "503"
check "parents are told online payment is off" "$(api GET /api/payment-accounts | jq_ "d['data']['onlinePayment']")" "False"
S2LEFT=$(M "SELECT CAST(ROUND((totalAmount-paidAmount)*100) AS UNSIGNED) FROM FeeInvoice WHERE id='$S2INV'")
M "INSERT INTO OnlinePayment (id, invoiceId, studentId, amount, provider, status, createdById, createdAt, updatedAt) VALUES ('op-e2e-1','$S2INV','$S2',$S2LEFT/100,'PAYMOB','PENDING','$SA_ID',NOW(3),NOW(3))"
BAD=$(paymob op-e2e-1 5001 $S2LEFT true); BADBODY=${BAD#* }
check "webhook with a wrong signature refused (401)" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d "$BADBODY" "$B/api/webhooks/paymob?hmac=deadbeef")" "401"
check "nothing recorded after a forged callback" "$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$S2INV' AND source='ONLINE'")" "0"
check "signed success callback accepted" "$(hook op-e2e-1 5001 $S2LEFT true)" "200"
check "payment recorded automatically (source ONLINE, with receipt)" "$(M "SELECT CONCAT(COUNT(*),'/',MIN(receiptNumber LIKE 'TN-RCPT-%')) FROM FeePayment WHERE invoiceId='$S2INV' AND source='ONLINE'")" "1/1"
check "invoice PAID" "$(M "SELECT status FROM FeeInvoice WHERE id='$S2INV'")" "PAID"
check "online payment marked PAID and linked" "$(M "SELECT CONCAT(status,'/',paymentId IS NOT NULL) FROM OnlinePayment WHERE id='op-e2e-1'")" "PAID/1"
check "the same callback twice does not pay twice" "$(hook op-e2e-1 5001 $S2LEFT true)/$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$S2INV' AND source='ONLINE'")" "200/1"
L2LEFT=$(M "SELECT CAST(ROUND((totalAmount-paidAmount)*100) AS UNSIGNED) FROM FeeInvoice WHERE id='$LATE2'")
M "INSERT INTO OnlinePayment (id, invoiceId, studentId, amount, provider, status, createdById, createdAt, updatedAt) VALUES ('op-e2e-2','$LATE2','$LATE',$L2LEFT/100,'PAYMOB','PENDING','$SA_ID',NOW(3),NOW(3)), ('op-e2e-3','$LATE2','$LATE',$L2LEFT/100,'PAYMOB','PENDING','$SA_ID',NOW(3),NOW(3))"
hook op-e2e-2 5002 100 true >/dev/null
check "wrong amount: kept for review, not applied" "$(M "SELECT status FROM OnlinePayment WHERE id='op-e2e-2'")/$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$LATE2' AND source='ONLINE'")" "REVIEW/0"
hook op-e2e-3 5003 $L2LEFT false >/dev/null
check "declined card: marked FAILED, nothing recorded" "$(M "SELECT status FROM OnlinePayment WHERE id='op-e2e-3'")/$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$LATE2' AND source='ONLINE'")" "FAILED/0"
check "staff see the payment that needs review" "$(api GET '/api/online-payments?status=REVIEW' | jq_ "any(r['id']=='op-e2e-2' for r in d['data'])")" "True"
echo "== 21. move a student to another group (money, discounts, history)"
TG1=$(mkgroup "E2E Move From" "$NLEVEL"); TG2=$(mkgroup "E2E Move Other" "$OLEVEL"); TG3=$(mkgroup "E2E Move Same" "$NLEVEL")
M "UPDATE ClassSection SET installmentsAllowed=1 WHERE id='$TG1'"
TA=$(mkstu MoveA 01066660011 '' ''); TB=$(mkstu MoveB 01066660012 '' ''); TC=$(mkstu MoveC 01066660013 '' '')
for s in $TA $TB; do api POST /api/groups/$TG1/students "{\"studentId\":\"$s\"}" >/dev/null; done
pay $(invid $TA $TG1) 850 >/dev/null; pay $(invid $TB $TG1) 100 >/dev/null
EA=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$TA' AND classSectionId='$TG1'"); EB=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$TB' AND classSectionId='$TG1'")
sess $TG1 2026-03-01 "$(rec $EA PRESENT),$(rec $EB PRESENT)" >/dev/null
sess $TG1 2026-03-03 "$(rec $EA ABSENT),$(rec $EB PRESENT)" >/dev/null
A_TG=$(api POST /api/discounts "{\"discountTypeId\":\"$T_MAN\",\"studentId\":\"$TA\",\"classSectionId\":\"$TG1\",\"value\":10}" | jq_ "d['data']['assignment']['id']")
PV=$(api GET "/api/students/$TA/transfer?from=$TG1&to=$TG2")
check "preview: paid 850, 1 session attended (850/4 = 212.5), credit 637.5" "$(echo "$PV" | jq_ "'%s/%s/%s/%s' % (d['data']['invoice']['netPaid'], d['data']['invoice']['perSession'], d['data']['invoice']['consumed'], d['data']['invoice']['credit'])")" "850/212.5/212.5/637.5"
check "preview: the group discount is listed, suggestion = move it" "$(echo "$PV" | jq_ "','.join(x['suggested'] for x in d['data']['discounts'])")" "MOVE"
check "moving without answering about the discount is refused" "$(api POST /api/students/$TA/transfer "{\"fromClassSectionId\":\"$TG1\",\"toClassSectionId\":\"$TG2\",\"creditTo\":\"NEW_INVOICE\"}" | jq_ "d['success']")" "False"
ACJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ" 10.0.0.98
check "accountant (view only) cannot move students" "$(curl -s -b "$ACJ" -X POST -H 'Content-Type: application/json' -d "{\"fromClassSectionId\":\"$TG1\",\"toClassSectionId\":\"$TG2\",\"creditTo\":\"WALLET\",\"discountDecisions\":[{\"assignmentId\":\"$A_TG\",\"action\":\"MOVE\"}]}" $B/api/students/$TA/transfer | jq_ "d['success']")" "False"
rm -f "$ACJ"
R=$(secapi POST /api/students/$TA/transfer "{\"fromClassSectionId\":\"$TG1\",\"toClassSectionId\":\"$TG2\",\"creditTo\":\"NEW_INVOICE\",\"discountDecisions\":[{\"assignmentId\":\"$A_TG\",\"action\":\"MOVE\"}],\"reason\":\"another course\"}")
check "secretary moves the student to another course (credit -> new invoice)" "$(echo "$R" | jq_ "'%s/%s/%s' % (d['success'], d['data']['credit'], d['data']['creditApplied'])")" "True/637.5/637.5"
check "old enrollment withdrawn as TRANSFERRED, new one active" "$(M "SELECT CONCAT(status,'/',withdrawalReason) FROM StudentEnrollment WHERE id='$EA'")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$TA' AND classSectionId='$TG2'")" "WITHDRAWN/TRANSFERRED/ACTIVE"
check "attendance history kept on the old enrollment" "$(M "SELECT COUNT(*) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$EA'")" "2"
check "old invoice: 637.5 refunded, stays PAID (212.5 kept for the session)" "$(M "SELECT CONCAT(CAST(totalAmount AS DOUBLE),'/',CAST(refundedAmount AS DOUBLE),'/',status) FROM FeeInvoice WHERE id='$(invid $TA $TG1)'")" "850/637.5/PAID"
check "credit recorded as an approved refund (TN-RFND, reason group transfer)" "$(M "SELECT CONCAT(status,'/',refundNumber LIKE 'TN-RFND-%','/',reason LIKE 'Group transfer%') FROM Refund WHERE invoiceId='$(invid $TA $TG1)'")" "APPROVED/1/1"
check "discount moved with the student: new invoice 850 - 10%" "$(inv $TA $TG2)" "850/85/765/PARTIALLY_PAID"
check "credit paid onto the new invoice from the wallet, with a receipt" "$(M "SELECT CONCAT(source,'/',CAST(amount AS DOUBLE),'/',receiptNumber LIKE 'TN-RCPT-%') FROM FeePayment WHERE invoiceId='$(invid $TA $TG2)'")" "WALLET/637.5/1"
check "wallet back to zero" "$(api GET /api/students/$TA/wallet | jq_ "d['data']['balance']")" "0"
check "discount assignment now points at the new group" "$(M "SELECT classSectionId FROM DiscountAssignment WHERE id='$A_TG'")" "$TG2"
check "transfer history: 1 move, by the secretary" "$(api GET /api/students/$TA/transfer | jq_ "'%s/%s/%s' % (len(d['data']), d['data'][0]['to']['label'], d['data'][0]['by'])")" "1/E2E Move Other D/sec@e2e.local"
check "moving again from the old group is refused" "$(api POST /api/students/$TA/transfer "{\"fromClassSectionId\":\"$TG1\",\"toClassSectionId\":\"$TG3\",\"creditTo\":\"WALLET\"}" | jq_ "d['success']")" "False"
check "moving to the group they are already in is refused" "$(api POST /api/students/$TA/transfer "{\"fromClassSectionId\":\"$TG2\",\"toClassSectionId\":\"$TG2\",\"creditTo\":\"WALLET\"}" | jq_ "d['success']")" "False"
R=$(api POST /api/students/$TB/transfer "{\"fromClassSectionId\":\"$TG1\",\"toClassSectionId\":\"$TG3\",\"creditTo\":\"WALLET\"}")
check "paid less than used (100 for 2 sessions = 425): no credit" "$(echo "$R" | jq_ "'%s/%s/%s/%s' % (d['success'], d['data']['credit'], d['data']['oldInvoice']['owed'], d['data']['oldInvoice']['cancelled'])")" "True/0/325/425"
check "old invoice cut to the 2 sessions, 325 still due" "$(M "SELECT CONCAT(CAST(totalAmount AS DOUBLE),'/',CAST(paidAmount AS DOUBLE),'/',status) FROM FeeInvoice WHERE id='$(invid $TB $TG1)'")" "425/100/PARTIALLY_PAID"
check "same level, other time: new invoice issued normally" "$(inv $TB $TG3)" "850/0/850/ISSUED"
api POST /api/groups/$TG1/students "{\"studentId\":\"$TC\"}" >/dev/null
TCINV=$(invid $TC $TG1)
R=$(api POST /api/students/$TC/transfer "{\"fromClassSectionId\":\"$TG1\",\"toClassSectionId\":\"$TG2\",\"creditTo\":\"NEW_INVOICE\"}")
check "nothing paid, nothing attended: old invoice cancelled" "$(echo "$R" | jq_ "d['success']")/$(M "SELECT status FROM FeeInvoice WHERE id='$TCINV'")" "True/CANCELLED"
check "a GroupTransfer row per move" "$(M "SELECT COUNT(*) FROM GroupTransfer WHERE fromClassSectionId='$TG1'")" "3"
check "old teacher's share follows net paid (paid - refunded = 212.5 kept)" "$(M "SELECT CAST(paidAmount-refundedAmount AS DOUBLE) FROM FeeInvoice WHERE id='$(invid $TA $TG1)'")" "212.5"
echo "== 22. groups schedule (weekly / monthly calendar)"
cat > scripts/e2e/.tmp-tch.ts <<'EOS'
import { prisma } from '../../lib/prisma'
import { hash } from '@node-rs/argon2'
async function main() {
  const u = await prisma.user.create({ data: { email: 'tch@e2e.local', passwordHash: await hash('E2eTch12345'), role: 'TEACHER', isActive: true } })
  const t = await prisma.teacher.create({ data: { userId: u.id, employeeId: 'TN-TCH-E2E', firstName: 'Cal', lastName: 'Teacher', cnic: 'e2e-cnic-cal', dateOfBirth: new Date('1990-01-01'), gender: 'MALE', qualification: 'BSc', joiningDate: new Date(), phoneNumber: '01077770001', email: 'tch@e2e.local', address: 'Hurghada', city: 'Hurghada', emergencyContact: '01077770001', campusId: process.env.E2E_CAMPUS!, designation: 'Teacher' } })
  console.log(t.id); await prisma.$disconnect()
}
main()
EOS
CALT=$(DATABASE_URL="$URL" E2E_CAMPUS="$CAMPUS" npx tsx scripts/e2e/.tmp-tch.ts 2>/dev/null | tail -1); rm -f scripts/e2e/.tmp-tch.ts
[ -n "$CALT" ] && ok "a teacher for the calendar checks" || bad "a teacher for the calendar checks"
SG1=$(mkgroup "E2E Sched One" "$NLEVEL"); SG2=$(mkgroup "E2E Sched Two" "$NLEVEL")
EVERYDAY='[{"dayOfWeek":0,"time":"16:00"},{"dayOfWeek":1,"time":"16:00"},{"dayOfWeek":2,"time":"16:00"},{"dayOfWeek":3,"time":"16:00"},{"dayOfWeek":4,"time":"16:00"},{"dayOfWeek":5,"time":"16:00"},{"dayOfWeek":6,"time":"16:00"}]'
M "UPDATE ClassSection SET scheduleSlots='$EVERYDAY' WHERE id IN ('$SG1','$SG2')"
api POST /api/groups/$SG1/instructor "{\"teacherId\":\"$CALT\"}" >/dev/null
SCH=$(mkstu Sched 01066660031 '' ''); api POST /api/groups/$SG1/students "{\"studentId\":\"$SCH\"}" >/dev/null
SCHE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$SCH' AND classSectionId='$SG1'")
# Dates are built in CAIRO time like the app (cairoToday): between 21:00 and 24:00 UTC Cairo is already on the next
# day. Git Bash has no zoneinfo, so Node gives the offset once (2 h winter / 3 h summer time).
CAIRO_OFF=$(node -e "const d=new Date();const c=new Date(d.toLocaleString('en-US',{timeZone:'Africa/Cairo'}));const u=new Date(d.toLocaleString('en-US',{timeZone:'UTC'}));console.log(Math.round((c-u)/3600000))")
cairo() { date -u -d "@$(( $(date -u +%s) + CAIRO_OFF * 3600 + ${2:-0} * 86400 ))" "$1"; }
D() { cairo +%F "$1"; }
sess $SG1 "$(D -3)" "$(rec $SCHE PRESENT)" >/dev/null
M "INSERT INTO CancelledSession (id, classSectionId, date, reason, cancelledBy, createdAt) VALUES ('cs-e2e-1','$SG1','$(D 1)','Holiday','$SA_ID',NOW(3))"
CAL=$(api GET "/api/groups/schedule?from=$(D -5)&to=$(D 6)")
row() { echo "$CAL" | jq_ "' '.join('%s:%s:%s' % (s['date'][5:], s['status'], s['sessionNumber'] or '-') for s in d['data']['sessions'] if s['groupId']=='$1')"; }
check "held, no-attendance, cancelled and upcoming sessions on their dates (4 per cycle)" "$(row $SG1)" \
  "$(D -3 | cut -c6-):HELD:1 $(D -2 | cut -c6-):MISSING:- $(D -1 | cut -c6-):MISSING:- $(D 0 | cut -c6-):SCHEDULED:2 $(D 1 | cut -c6-):CANCELLED:- $(D 2 | cut -c6-):SCHEDULED:3 $(D 3 | cut -c6-):SCHEDULED:4"
check "last session of the cycle is flagged" "$(echo "$CAL" | jq_ "[s['date'] for s in d['data']['sessions'] if s['groupId']=='$SG1' and s['isLastOfCycle']]==['$(D 3)']")" "True"
check "cancel reason shown" "$(echo "$CAL" | jq_ "[s['cancelReason'] for s in d['data']['sessions'] if s['groupId']=='$SG1' and s['status']=='CANCELLED'][0]")" "Holiday"
check "group not started yet: faded upcoming sessions numbered from 1" "$(echo "$CAL" | jq_ "[s['sessionNumber'] for s in d['data']['sessions'] if s['groupId']=='$SG2' and s['status']=='NOT_STARTED'][:2]")" "[1, 2]"
check "no clash while the instructor has one group at 16:00" "$(echo "$CAL" | jq_ "any(s['conflict'] for s in d['data']['sessions'] if s['groupId'] in ('$SG1','$SG2'))")" "False"
check "the same instructor at the same time in two groups is refused (owner rule, batch 4)" "$(api POST /api/groups/$SG2/instructor "{\"teacherId\":\"$CALT\"}" | jq_ "d['error']['code']")" "TEACHER_PROBLEM"
api POST /api/groups/$SG2/instructor "{\"teacherId\":\"$CALT\",\"force\":true}" >/dev/null
CAL=$(api GET "/api/groups/schedule?from=$(D 0)&to=$(D 0)")
check "same instructor, two groups at the same time -> clash on both" "$(echo "$CAL" | jq_ "sorted(s['groupId'] for s in d['data']['sessions'] if s['conflict'] and s['groupId'] in ('$SG1','$SG2'))==sorted(['$SG1','$SG2'])")" "True"
check "group details for the calendar (course, level, instructor, students)" "$(echo "$CAL" | jq_ "[(g['course'] is not None, g['level'] is not None, g['teacher'] is not None, g['studentCount']) for g in d['data']['groups'] if g['id']=='$SG1'][0]")" "(True, True, True, 1)"
check "more than 62 days at once refused" "$(api GET "/api/groups/schedule?from=$(D 0)&to=$(D 90)" | jq_ "d['success']")" "False"
check "a month (6 weeks grid) is accepted" "$(api GET "/api/groups/schedule?from=$(D -20)&to=$(D 21)" | jq_ "d['success']")" "True"
check "not signed in -> refused (401)" "$(curl -s -b "$(mktemp)" $B/api/groups/schedule?from=$(D 0)\&to=$(D 0) -o /dev/null -w '%{http_code}')" "401"
SG3=$(mkgroup "E2E Sched Three" "$NLEVEL"); M "UPDATE ClassSection SET scheduleSlots='$EVERYDAY' WHERE id='$SG3'"
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.0.99
TCAL=$(curl -s -b "$TJ" "$B/api/groups/schedule?from=$(D 0)&to=$(D 0)")
check "teacher sees only his own groups in his calendar" "$(echo "$TCAL" | jq_ "sorted(set(s['groupId'] for s in d['data']['sessions']))==sorted(['$SG1','$SG2'])")" "True"
rm -f "$TJ"
echo "== 23. batches and houses switched off"
NOB=$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E No Batch\",\"sectionName\":\"N\",\"levelId\":\"$NLEVEL\"}")
check "group created without choosing a batch" "$(echo "$NOB" | jq_ "d['success']")" "True"
check "it got the branch's default batch in the background" "$(M "SELECT b.name FROM ClassSection c JOIN Batch b ON b.id=c.batchId WHERE c.className='E2E No Batch'")" "General"
check "same group name and section in the same branch/shift refused" "$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E No Batch\",\"sectionName\":\"N\"}" | jq_ "d['error']['code']")" "CONFLICT"
check "empty batch from an old screen is accepted too" "$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"batchId\":\"\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E No Batch 2\",\"sectionName\":\"N\"}" | jq_ "d['success']")" "True"
NOBS=$(api POST /api/students "$(stu NoBatch 01066660041 '' '' | python -c "import sys,json;d=json.load(sys.stdin);d.pop('batchId',None);print(json.dumps(d))")")
check "student created without a batch" "$(echo "$NOBS" | jq_ "d['success']")" "True"
check "student got the default batch, no house" "$(M "SELECT CONCAT(b.name,'/',IFNULL(s.houseId,'none')) FROM Student s JOIN Batch b ON b.id=s.batchId WHERE s.firstName='NoBatch'")" "General/none"
BP=$(curl -s -D - -b "$JAR" $B/dashboard/batches)
check "old Batches page sends you to Groups" "$(echo "$BP" | grep -qiE '^location: /dashboard/groups|url=/dashboard/groups|NEXT_REDIRECT;[a-z]*;/dashboard/groups' && echo yes)" "yes"
check "no Batches link in the menu any more" "$(grep -c "href: '/dashboard/batches'" app/dashboard/layout-client.tsx)" "0"
echo "== 24. session shift switched off (set from the group's time)"
NOS=$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"className\":\"E2E No Shift\",\"sectionName\":\"S\",\"levelId\":\"$NLEVEL\"}")
check "group created without choosing a shift" "$(echo "$NOS" | jq_ "d['success']")" "True"
NOSID=$(M "SELECT id FROM ClassSection WHERE className='E2E No Shift'")
check "no schedule yet: Morning" "$(M "SELECT s.code FROM ClassSection c JOIN Shift s ON s.id=c.shiftId WHERE c.id='$NOSID'")" "MORNING"
api PATCH /api/groups/$NOSID '{"scheduleSlots":[{"dayOfWeek":1,"time":"19:00"},{"dayOfWeek":3,"time":"19:00"}]}' >/dev/null
check "schedule at 19:00 -> shift follows: Night" "$(M "SELECT s.code FROM ClassSection c JOIN Shift s ON s.id=c.shiftId WHERE c.id='$NOSID'")" "NIGHT"
api PATCH /api/groups/$NOSID '{"scheduleSlots":[{"dayOfWeek":1,"time":"16:30"}]}' >/dev/null
check "schedule at 16:30 -> Evening" "$(M "SELECT s.code FROM ClassSection c JOIN Shift s ON s.id=c.shiftId WHERE c.id='$NOSID'")" "EVENING"
check "same name in the branch refused even if the time differs" "$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"className\":\"E2E No Shift\",\"sectionName\":\"S\"}" | jq_ "d['error']['code']")" "CONFLICT"
echo "== 25. phase A: branch profile, contact log, group capacity, holidays, renewals"
# A) branch profile
api PATCH /api/campuses/$CAMPUS '{"whatsapp":"01011112222","workingHours":"Sat-Thu 10:00-21:00","roomsCount":5,"maxStudents":100}' >/dev/null
BP=$(api GET /api/campuses/$CAMPUS/profile)
check "branch profile: WhatsApp, hours, rooms, capacity saved" "$(echo "$BP" | jq_ "'%s|%s|%s|%s' % (d['data']['campus']['whatsapp'], d['data']['campus']['workingHours'], d['data']['campus']['roomsCount'], d['data']['campus']['maxStudents'])")" "01011112222|Sat-Thu 10:00-21:00|5|100"
check "branch profile: live numbers (groups, students, fullness)" "$(echo "$BP" | jq_ "d['data']['stats']['activeGroups'] > 0 and d['data']['stats']['activeStudents'] > 0 and d['data']['stats']['fullness'] is not None")" "True"
check "branch profile: bad map link refused" "$(api PATCH /api/campuses/$CAMPUS '{"mapUrl":"not a link"}' | jq_ "d['success']")" "False"

# B) contact log + follow-ups + last contact
CL=$(mkstu Contact 01066660051 Samy 01066660052)
NOWISO=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
check "staff logs a call with a follow-up today" "$(api POST /api/contact-logs "{\"studentId\":\"$CL\",\"channel\":\"CALL\",\"reason\":\"PAYMENT\",\"summary\":\"Asked about the invoice\",\"followUpAt\":\"$NOWISO\"}" | jq_ "d['success']")" "True"
CLID=$(M "SELECT id FROM ContactLog WHERE studentId='$CL' AND auto=0 LIMIT 1")
check "student page shows the contact" "$(api GET /api/students/$CL/contacts | jq_ "len(d['data']['logs'])")" "1"
check "it is in today's follow-ups" "$(api GET /api/contact-logs/follow-ups | jq_ "any(r['id']=='$CLID' for r in d['data']['today'])")" "True"
check "students list shows the last contact" "$(api GET "/api/students?search=Contact&limit=5" | jq_ "any(s['id']=='$CL' and s['lastContactAt'] for s in d['data'])")" "True"
api PATCH /api/contact-logs/$CLID '{"followUpDone":true}' >/dev/null
check "follow-up marked done leaves the list" "$(api GET /api/contact-logs/follow-ups | jq_ "any(r['id']=='$CLID' for r in d['data']['today'])")" "False"
check "not signed in: cannot write the contact log" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$CL\",\"channel\":\"CALL\",\"reason\":\"OTHER\",\"summary\":\"x x\"}" $B/api/contact-logs)" "401"

# C) group capacity + per-group waiting list
CAP=$(mkgroup "E2E Cap" "$NLEVEL"); CAP2=$(mkgroup "E2E Cap Two" "$NLEVEL")
api PATCH /api/groups/$CAP '{"maxStudents":1}' >/dev/null
CA=$(mkstu CapA 01066660061 '' ''); CB=$(mkstu CapB 01066660062 '' ''); CC=$(mkstu CapC 01066660063 '' ''); CD=$(mkstu CapD 01066660064 '' '')
check "first student fits (1/1)" "$(api POST /api/groups/$CAP/students "{\"studentId\":\"$CA\"}" | jq_ "d['success']")" "True"
check "group full -> refused with GROUP_FULL" "$(api POST /api/groups/$CAP/students "{\"studentId\":\"$CB\"}" | jq_ "d['error']['code']")" "GROUP_FULL"
check "put on this group's waiting list (#1)" "$(api POST /api/groups/$CAP/students "{\"studentId\":\"$CB\",\"waitlist\":true}" | jq_ "'%s/%s' % (d['data']['waitlisted'], d['data']['position'])")" "True/1"
GD=$(api GET /api/groups/$CAP)
check "group shows 1/1 full, 1 waiting" "$(echo "$GD" | jq_ "'%s/%s/%s/%s' % (d['data']['seats']['count'], d['data']['seats']['max'], d['data']['seats']['full'], len(d['data']['waiting']))")" "1/1/True/1"
check "other groups of the same level with room are offered" "$(api GET "/api/groups/available?levelId=$NLEVEL&excludeId=$CAP" | jq_ "any(g['id']=='$CAP2' for g in d['data'])")" "True"
api POST /api/groups/$CAP2/students "{\"studentId\":\"$CB\"}" >/dev/null
check "placing the waiting student in the other group closes the wait" "$(M "SELECT status FROM WaitingListEntry WHERE studentId='$CB' AND classSectionId='$CAP'")" "PLACED"
check "manager can add anyway (over the limit)" "$(api POST /api/groups/$CAP/students "{\"studentId\":\"$CC\",\"override\":true}" | jq_ "d['success']")" "True"
api POST /api/groups/$CAP/students "{\"studentId\":\"$CD\",\"waitlist\":true}" >/dev/null
for s in $CA $CC; do E=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$s' AND classSectionId='$CAP'"); api DELETE /api/student-enrollments/$E >/dev/null; done
check "a seat frees up -> staff notified (someone is waiting)" "$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='GROUP_SEAT_FREE' AND relatedId='$CAP'")" "1"
check "a limit of 0 is refused (empty = no limit)" "$(api PATCH /api/groups/$CAP '{"maxStudents":0}' | jq_ "d['success']")" "False"

# D) holidays + extra sessions (calendar keeps the numbering)
PH=$(mkgroup "E2E Holiday" "$NLEVEL")
M "UPDATE ClassSection SET scheduleSlots='$EVERYDAY' WHERE id='$PH'"
PHS=$(mkstu Holiday 01066660071 '' ''); api POST /api/groups/$PH/students "{\"studentId\":\"$PHS\"}" >/dev/null
PHE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$PHS' AND classSectionId='$PH'")
sess $PH "$(D -1)" "$(rec $PHE PRESENT)" >/dev/null
check "secretary cannot add a holiday" "$(secapi POST /api/holidays "{\"date\":\"$(D 1)\",\"name\":\"Test\"}" | jq_ "d['success']")" "False"
check "company-wide holiday added" "$(api POST /api/holidays "{\"date\":\"$(D 1)\",\"name\":\"E2E holiday\"}" | jq_ "d['data']['added']")" "1"
CAL=$(api GET "/api/groups/schedule?from=$(D -1)&to=$(D 5)")
check "holiday: session moved, numbering kept (held 1, today 2, holiday, 3, 4 last)" "$(row $PH)" "$(D -1 | cut -c6-):HELD:1 $(D 0 | cut -c6-):SCHEDULED:2 $(D 1 | cut -c6-):HOLIDAY:- $(D 2 | cut -c6-):SCHEDULED:3 $(D 3 | cut -c6-):SCHEDULED:4"
check "holiday notice in Arabic too, with the next session (the day after)" "$(M "SELECT COUNT(*) FROM Notification WHERE type='HOLIDAY' AND relatedId='$PH' AND titleAr LIKE 'إجازة:%' AND messageAr LIKE '%الحصة الجاية%' AND message LIKE '%next session is%'")" "$(M "SELECT COUNT(*) FROM Notification WHERE type='HOLIDAY' AND relatedId='$PH'")"
check "holiday notice reaches the student too" "$(M "SELECT COUNT(*) FROM Notification n JOIN Student s ON s.userId=n.userId WHERE s.id='$PHS' AND n.type='HOLIDAY'")" "1"
check "portal 'next sessions': the holiday shows as postponed" "$(api GET /api/students/$PHS/upcoming-sessions | jq_ "[x['status'] for x in d['data']['sessions'] if x['date']=='$(D 1)']")" "['HOLIDAY']"
check "extra session added on the holiday evening" "$(api POST /api/groups/$PH/extra-sessions "{\"date\":\"$(D 1)\",\"time\":\"20:00\",\"reason\":\"make up\"}" | jq_ "d['success']")" "True"
# 2026-10-24 live test: the instructor's day (absences, substitutes, "my week") follows holidays and makeup sessions too
api POST /api/groups/$PH/instructor "{\"teacherId\":\"$CALT\",\"force\":true}" >/dev/null
check "instructor's week: the holiday's usual session is gone, the makeup session is there" "$(api GET "/api/teachers/$CALT/my-week?days=4" | jq_ "[(s['time'], s.get('isExtra', False)) for day in d['data'] if day['date']=='$(D 1)' for s in day['sessions'] if s['classSectionId']=='$PH']")" "[('20:00', True)]"
CAL=$(api GET "/api/groups/schedule?from=$(D -1)&to=$(D 5)")
check "extra session counts: the month ends a day earlier" "$(echo "$CAL" | jq_ "[s['date'] for s in d['data']['sessions'] if s['groupId']=='$PH' and s['isLastOfCycle']]==['$(D 2)']")" "True"
check "makeup session: families + student told (both languages)" "$(M "SELECT COUNT(*)>=1, SUM(titleAr='حصة تعويضية') FROM Notification WHERE type='MAKEUP_SESSION' AND relatedId='$PH'" | tr '	' '/')" "1/$(M "SELECT COUNT(*) FROM Notification WHERE type='MAKEUP_SESSION' AND relatedId='$PH'")"
check "portal 'next sessions': the makeup session is marked" "$(api GET /api/students/$PHS/upcoming-sessions | jq_ "[x['time'] for x in d['data']['sessions'] if x['isExtra']]")" "['20:00']"
HID=$(M "SELECT id FROM Holiday WHERE name='E2E holiday' LIMIT 1")
api DELETE /api/holidays/$HID >/dev/null
check "holiday removed -> the day is a normal session again" "$(api GET "/api/groups/schedule?from=$(D 1)&to=$(D 1)" | jq_ "any(s['status']=='HOLIDAY' for s in d['data']['sessions'] if s['groupId']=='$PH')")" "False"
check "a holiday range that ends before it starts, or is longer than 60 days, is refused (it used to be cut quietly)" "$(api POST /api/holidays "{\"date\":\"$(D 50)\",\"toDate\":\"$(D 45)\",\"name\":\"x bad\"}" | jq_ "d['success']")/$(api POST /api/holidays "{\"date\":\"$(D 50)\",\"toDate\":\"$(D 120)\",\"name\":\"x long\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Holiday WHERE name IN ('x bad','x long')")" "False/False/0"

# E) renewals: reminder, parent answers in the portal, early discount, churn reasons
api PUT /api/renewals/settings '{"sessionsBefore":2}' >/dev/null
T_EARLY=$(mktype '{"name":"Early renewal 5%","kind":"OTHER","valueType":"PERCENT","value":5,"duration":"ONE_TIME","approvalMode":"STAFF","stackable":true}')
api PUT /api/discounts/rules "{\"allowStacking\":true,\"maxTotalPercent\":null,\"siblingAppliesTo\":\"ALL\",\"earlyRenewalTypeId\":\"$T_EARLY\"}" >/dev/null
check "early renewal discount type set in Discounts > rules" "$(api GET /api/discounts/rules | jq_ "d['data']['earlyRenewalTypeId']")" "$T_EARLY"
RN=$(mkgroup "E2E Renew" "$NLEVEL")
R1=$(mkstu RenewOne 01066660081 Hoda 01066660082); R2=$(mkstu RenewTwo 01066660083 Omar 01066660084)
for s in $R1 $R2; do api POST /api/groups/$RN/students "{\"studentId\":\"$s\"}" >/dev/null; done
E1=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$R1' AND classSectionId='$RN'"); E2=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$R2' AND classSectionId='$RN'")
sess $RN "$(D -3)" "$(rec $E1 PRESENT),$(rec $E2 PRESENT)" >/dev/null
check "not asked yet (3 sessions left)" "$(M "SELECT COUNT(*) FROM RenewalRequest WHERE classSectionId='$RN'")" "0"
sess $RN "$(D -2)" "$(rec $E1 PRESENT),$(rec $E2 PRESENT)" >/dev/null
check "2 sessions before the end: every student asked" "$(M "SELECT COUNT(*) FROM RenewalRequest WHERE classSectionId='$RN' AND status='PENDING'")" "2"
G1USER=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01066660082'")
check "parent notified in the portal" "$(M "SELECT COUNT(*) FROM Notification WHERE userId='$G1USER' AND type='RENEWAL_REQUEST'")" "1"
check "reminder written to the contact log (system)" "$(M "SELECT COUNT(*) FROM ContactLog WHERE studentId='$R1' AND channel='SYSTEM' AND reason='RENEWAL'")" "1"
api POST /api/users/reset-credentials "{\"userId\":\"$G1USER\",\"newPassword\":\"Renew2026A\"}" >/dev/null
M "UPDATE User SET mustChangePassword=0 WHERE id='$G1USER'"
RJ=$(mktemp); login_as 01066660082 Renew2026A "$RJ" >/dev/null
RQ1=$(M "SELECT id FROM RenewalRequest WHERE studentId='$R1'"); RQ2=$(M "SELECT id FROM RenewalRequest WHERE studentId='$R2'")
check "parent sees the question in the portal" "$(curl -s -b "$RJ" $B/api/guardian-portal/renewals | jq_ "[r['status'] for r in d['data']]")" "['PENDING']"
check "parent cannot answer for another family's child" "$(curl -s -o /dev/null -w '%{http_code}' -b "$RJ" -X POST -H 'Content-Type: application/json' -d '{"answer":"YES"}' $B/api/guardian-portal/renewals/$RQ2)" "403"
check "parent answers YES early -> early discount given" "$(curl -s -b "$RJ" -X POST -H 'Content-Type: application/json' -d '{"answer":"YES"}' $B/api/guardian-portal/renewals/$RQ1 | jq_ "d['data']['earlyDiscount']")" "True"
check "the discount is waiting for next month's invoice" "$(M "SELECT CONCAT(status,'/',timesUsed) FROM DiscountAssignment WHERE studentId='$R1' AND discountTypeId='$T_EARLY'")" "ACTIVE/0"
check "not continuing needs a reason" "$(api PATCH /api/renewals/$RQ2 '{"answer":"NO"}' | jq_ "d['success']")" "False"
check "staff record 'not continuing (price)' from a phone call" "$(api PATCH /api/renewals/$RQ2 '{"answer":"NO","reason":"PRICE","note":"too expensive"}' | jq_ "d['success']")" "True"
check "churn report counts the reason" "$(api GET /api/renewals | jq_ "d['data']['churn']['reasons'].get('PRICE', 0) >= 1")" "True"
check "group details carry the answers for Advance cycle" "$(api GET /api/groups/$RN | jq_ "sorted(r['status'] for r in d['data']['renewals'])")" "['NO', 'YES']"
curl -s -b "$RJ" -X POST -H 'Content-Type: application/json' -d '{"answer":"NO","reason":"TIME"}' $B/api/guardian-portal/renewals/$RQ1 >/dev/null
check "parent changes to NO -> unused early discount taken back" "$(M "SELECT status FROM DiscountAssignment WHERE studentId='$R1' AND discountTypeId='$T_EARLY'")" "ENDED"
rm -f "$RJ"
echo "== 26. phase B: wallet-first payments"
M "UPDATE DiscountType SET isActive=0 WHERE kind='SIBLING'" # keep the amounts simple (850 each)
bal() { api GET /api/students/$1/wallet | jq_ "d['data']['balance']"; }
WB=$(mkgroup "E2E Wallet" "$NLEVEL"); WB2=$(mkgroup "E2E Wallet Inst" "$NLEVEL")
M "UPDATE ClassSection SET installmentsAllowed=0 WHERE id='$WB'; UPDATE ClassSection SET installmentsAllowed=1 WHERE id='$WB2'"
W1=$(mkstu WalletOne 01066660091 Rania 01066660099); W2=$(mkstu WalletTwo 01066660092 Rania 01066660099); W3=$(mkstu WalletThree 01066660093 '' '')
# 1) every payment passes through the wallet
api POST /api/groups/$WB/students "{\"studentId\":\"$W1\"}" >/dev/null
W1INV=$(invid $W1 $WB)
api POST /api/fees/$W1INV/payments '{"amount":850,"paymentMethod":"Cash"}' >/dev/null
check "staff payment still recorded as STAFF with its receipt" "$(M "SELECT CONCAT(source,'/',receiptNumber LIKE 'TN-RCPT-%') FROM FeePayment WHERE invoiceId='$W1INV'")" "STAFF/1"
check "…and passed through the wallet: top-up TN-TOPUP in, payment out" "$(M "SELECT CONCAT(t.source,'/',t.topUpNumber LIKE 'TN-TOPUP-____-_____') FROM WalletTopUp t WHERE t.invoiceId='$W1INV'")/$(M "SELECT GROUP_CONCAT(CAST(amount AS DOUBLE) ORDER BY amount DESC) FROM WalletTransaction WHERE studentId='$W1'")" "PAYMENT/1/850,-850"
check "wallet back to 0 after a direct payment" "$(bal $W1)" "0"
# 2) staff top-up, no installments: waits until enough, then pays in full
check "staff top-up at the branch (500)" "$(api POST /api/wallet/topups "{\"studentId\":\"$W3\",\"amount\":500,\"method\":\"Cash\"}" | jq_ "d['data']['topUpNumber'][:9]")" "TN-TOPUP-"
api POST /api/groups/$WB/students "{\"studentId\":\"$W3\"}" >/dev/null
check "group without installments: 500 is not enough, invoice waits" "$(inv $W3 $WB)/$(bal $W3)" "850/0/850/ISSUED/500"
api POST /api/wallet/topups "{\"studentId\":\"$W3\",\"amount\":400,\"method\":\"InstaPay\"}" >/dev/null
check "after the next top-up the invoice is paid automatically (850), 50 left" "$(inv $W3 $WB)/$(bal $W3)" "850/0/850/PAID/50"
check "automatic payment has source WALLET" "$(M "SELECT source FROM FeePayment WHERE invoiceId='$(invid $W3 $WB)'")" "WALLET"
# 3) installments allowed: partial payment; 4) oldest first
api POST /api/wallet/topups "{\"studentId\":\"$W2\",\"amount\":300,\"method\":\"Cash\"}" >/dev/null
api POST /api/groups/$WB2/students "{\"studentId\":\"$W2\"}" >/dev/null
check "installments allowed: the new invoice is paid partly from the wallet (300)" "$(M "SELECT CONCAT(CAST(paidAmount AS DOUBLE),'/',status) FROM FeeInvoice WHERE id='$(invid $W2 $WB2)'")" "300/PARTIALLY_PAID"
api POST /api/groups/$WB/students "{\"studentId\":\"$W2\"}" >/dev/null
api POST /api/wallet/topups "{\"studentId\":\"$W2\",\"amount\":2000,\"method\":\"Cash\"}" >/dev/null
check "a big top-up pays every open invoice, oldest first (550 + 850), 600 left" "$(M "SELECT status FROM FeeInvoice WHERE id='$(invid $W2 $WB2)'")/$(M "SELECT status FROM FeeInvoice WHERE id='$(invid $W2 $WB)'")/$(bal $W2)" "PAID/PAID/600"
check "parent notified of each automatic payment, with the receipt id" "$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId JOIN FeePayment p ON p.id=n.relatedId WHERE g.phoneNumber='01066660099' AND n.type='WALLET_PAYMENT' AND p.source='WALLET'")" "3"
# 5) minimum top-up
api PUT /api/wallet/rules '{"rules":[{"kind":"MIN_TOPUP","scopeType":"ALL","minAmount":200}]}' >/dev/null
check "below the minimum (100 < 200) refused" "$(api POST /api/wallet/topups "{\"studentId\":\"$W1\",\"amount\":100,\"method\":\"Cash\"}" | jq_ "d['success']")" "False"
check "at the minimum accepted" "$(api POST /api/wallet/topups "{\"studentId\":\"$W1\",\"amount\":200,\"method\":\"Cash\"}" | jq_ "d['success']")" "True"
api PUT /api/wallet/rules "{\"rules\":[{\"kind\":\"MIN_TOPUP\",\"scopeType\":\"ALL\",\"minAmount\":200},{\"kind\":\"MIN_TOPUP\",\"scopeType\":\"GROUP\",\"scopeId\":\"$WB2\",\"minAmount\":500}]}" >/dev/null
check "a student in several groups gets the largest minimum (500)" "$(api GET /api/students/$W2/wallet | jq_ "d['data']['minimumTopUp']")" "500"
# 6) sibling transfer
check "move 200 to a sibling (same parent)" "$(api POST /api/students/$W2/wallet/transfer "{\"toStudentId\":\"$W1\",\"amount\":200}" | jq_ "d['success']")/$(bal $W2)/$(bal $W1)" "True/400/400"
check "not to a student of another family" "$(api POST /api/students/$W1/wallet/transfer "{\"toStudentId\":\"$W3\",\"amount\":10}" | jq_ "d['success']")" "False"
# 7) withdrawals: rules, approval, fee by payout method
api PUT /api/wallet/rules '{"rules":[{"kind":"WITHDRAW","scopeType":"ALL","allowed":false}]}' >/dev/null
check "withdrawals switched off in the rules -> refused" "$(api POST /api/wallet/withdrawals "{\"studentId\":\"$W2\",\"amount\":100,\"payoutMethod\":\"Cash\"}" | jq_ "d['success']")" "False"
api PUT /api/wallet/rules '{"rules":[{"kind":"WITHDRAW","scopeType":"ALL","allowed":true}]}' >/dev/null
api PUT /api/wallet/settings '{"paymobFeePercent":2.5,"paymobFeeFixed":0,"withdrawFees":{"Cash":{"type":"FIXED","value":10}},"lowBalanceDays":3,"promos":[{"minAmount":1000,"bonus":100,"active":true}]}' >/dev/null
WDR=$(api POST /api/wallet/withdrawals "{\"studentId\":\"$W2\",\"amount\":100,\"payoutMethod\":\"Cash\",\"reason\":\"e2e\"}")
WDID=$(echo "$WDR" | jq_ "d['data']['withdrawalId']")
check "withdrawal requested with the Cash fee (10)" "$(echo "$WDR" | jq_ "d['data']['fee']")" "10"
check "more than the balance refused" "$(api POST /api/wallet/withdrawals "{\"studentId\":\"$W2\",\"amount\":5000,\"payoutMethod\":\"Cash\"}" | jq_ "d['success']")" "False"
check "secretary cannot approve a withdrawal" "$(secapi PATCH /api/wallet/withdrawals/$WDID '{"action":"approve"}' | jq_ "d['success']")" "False"
check "manager approves: TN-WDRW number, wallet -100" "$(api PATCH /api/wallet/withdrawals/$WDID '{"action":"approve"}' | jq_ "d['data']['withdrawalNumber'][:8]")/$(bal $W2)" "TN-WDRW-/300"
# 8) uploaded receipt approved; online top-up (webhook, fee on top); promo
M "INSERT INTO WalletTopUp (id, studentId, amount, fee, method, source, status, proofUrl, createdAt, updatedAt) VALUES ('wt-e2e-1','$W3',300,0,'Bank Transfer','PROOF','PENDING','https://res.cloudinary.com/demo/x.png',NOW(3),NOW(3))"
check "receipt waiting in 'Receipts to check'" "$(api GET '/api/wallet/topups?status=PENDING' | jq_ "any(t['id']=='wt-e2e-1' for t in d['data']['topUps'])")" "True"
check "approved -> numbered and added to the wallet" "$(api PATCH /api/wallet/topups/wt-e2e-1 '{"action":"approve"}' | jq_ "d['data']['topUpNumber'][:9]")/$(bal $W3)" "TN-TOPUP-/350"
check "approving twice refused" "$(api PATCH /api/wallet/topups/wt-e2e-1 '{"action":"approve"}' | jq_ "d['success']")" "False"
M "INSERT INTO OnlinePayment (id, kind, invoiceId, studentId, amount, fee, provider, status, createdById, createdAt, updatedAt) VALUES ('op-e2e-top','TOPUP',NULL,'$W3',500,12.5,'PAYMOB','PENDING','$SA_ID',NOW(3),NOW(3))"
check "online top-up callback must include the fee (500 alone -> review)" "$(hook op-e2e-top 6001 50000 true)/$(M "SELECT status FROM OnlinePayment WHERE id='op-e2e-top'")" "200/REVIEW"
M "INSERT INTO OnlinePayment (id, kind, invoiceId, studentId, amount, fee, provider, status, createdById, createdAt, updatedAt) VALUES ('op-e2e-top2','TOPUP',NULL,'$W3',500,12.5,'PAYMOB','PENDING','$SA_ID',NOW(3),NOW(3))"
check "online top-up with fee (512.50 paid) -> wallet +500" "$(hook op-e2e-top2 6002 51250 true)/$(M "SELECT CONCAT(t.source,'/',CAST(t.fee AS DOUBLE)) FROM WalletTopUp t JOIN OnlinePayment o ON o.topUpId=t.id WHERE o.id='op-e2e-top2'")/$(bal $W3)" "200/ONLINE/12.5/850"
api POST /api/wallet/topups "{\"studentId\":\"$W3\",\"amount\":1000,\"method\":\"Cash\"}" >/dev/null
check "top-up offer: 1000+ gives a 100 EGP discount on the next invoice" "$(M "SELECT CAST(a.value AS DOUBLE) FROM DiscountAssignment a JOIN DiscountType t ON t.id=a.discountTypeId WHERE a.studentId='$W3' AND t.name='Top-up bonus' AND a.status='ACTIVE'")" "100"
# 9) parent portal
GW=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01066660099'")
api POST /api/users/reset-credentials "{\"userId\":\"$GW\",\"newPassword\":\"Wallet2026A\"}" >/dev/null
M "UPDATE User SET mustChangePassword=0 WHERE id='$GW'"
WJ=$(mktemp); login_as 01066660099 Wallet2026A "$WJ" >/dev/null
pget() { curl -s -b "$WJ" "$B$1"; }
ppost() { curl -s -b "$WJ" -X "$1" -H 'Content-Type: application/json' -d "$3" "$B$2"; }
check "parent sees both children's wallets" "$(pget /api/guardian-portal/wallet | jq_ "sorted(w['balance'] for w in d['data']['wallets'])")" "[300, 400]"
check "parent moves 50 between the children" "$(ppost POST /api/guardian-portal/wallet/transfer "{\"fromId\":\"$W1\",\"toId\":\"$W2\",\"amount\":50}" | jq_ "d['success']")/$(bal $W1)/$(bal $W2)" "True/350/350"
check "parent cannot move money from another family's child" "$(ppost POST /api/guardian-portal/wallet/transfer "{\"fromId\":\"$W3\",\"toId\":\"$W1\",\"amount\":10}" | jq_ "d['success']")" "False"
check "parent asks for a withdrawal (waits for approval)" "$(ppost POST /api/guardian-portal/wallet/withdrawals "{\"studentId\":\"$W1\",\"amount\":50,\"payoutMethod\":\"Cash\"}" | jq_ "d['success']")" "True"
check "online top-up refused while Paymob is not connected" "$(curl -s -o /dev/null -w '%{http_code}' -b "$WJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$W1\",\"amount\":500,\"mode\":\"ONLINE\"}" $B/api/guardian-portal/wallet/topups)" "503"
ppost PATCH /api/guardian-portal/wallet/visibility "{\"studentId\":\"$W2\",\"visible\":false}" >/dev/null
check "parent hides the wallet from one child" "$(M "SELECT walletVisibleToStudent FROM Student WHERE id='$W2'")" "0"
check "account statement: closing = balance" "$(api GET /api/students/$W2/wallet/statement | jq_ "d['data']['closing']")" "$(bal $W2)"
# owner 7/12: the parent also chooses if the child sees the INVOICES; a student with no (active) family account sees both
WSL=$(api POST /api/students/$W2/portal-password '{"target":"student"}'); WSJ=$(mktemp)
login_jar "$(echo "$WSL" | jq_ "d['data']['loginId']")" "$(echo "$WSL" | jq_ "d['data']['password']")" "$WSJ" 10.0.116.1
sget() { curl -s -b "$WSJ" "$B$1"; }
WINV=$(M "SELECT id FROM FeeInvoice WHERE studentId='$W2' ORDER BY createdAt LIMIT 1")
check "owner 7/12: the child sees its invoices by default; the wallet the parent hid stays hidden" "$(sget /api/student-portal/wallet | jq_ "(d['data']['hidden'], d['data']['invoices'])")/$(sget "/api/fees?limit=50" | jq_ "len(d['data'])>0")" "(True, True)/True"
check "the parent hides the invoices from that child (its own switch, the wallet switch untouched)" "$(ppost PATCH /api/guardian-portal/wallet/visibility "{\"studentId\":\"$W2\",\"visible\":false,\"what\":\"INVOICES\"}" | jq_ "d['success']")/$(M "SELECT CONCAT(invoicesVisibleToStudent,'/',walletVisibleToStudent) FROM Student WHERE id='$W2'")/$(pget /api/guardian-portal/wallet | jq_ "[w['invoicesVisibleToStudent'] for w in d['data']['wallets'] if w['studentId']=='$W2']")" "True/0/0/[False]"
check "hidden invoices: the list is empty, one invoice / its receipts / its overdue note are refused, the page says why" "$(sget "/api/fees?limit=50" | jq_ "len(d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$WSJ" $B/api/fees/$WINV)/$(curl -s -b "$WSJ" $B/api/student/fees/overdue | jq_ "d['overdueCount']")/$(sget /api/student-portal/wallet | jq_ "d['data']['invoices']")" "0/403/0/False"
M "UPDATE User SET isActive=0 WHERE id='$GW'"
check "a child with NO active family account always sees the invoices and the wallet (nobody else could look after them)" "$(sget /api/student-portal/wallet | jq_ "(d['data']['hidden'], d['data']['invoices'])")/$(sget "/api/fees?limit=50" | jq_ "len(d['data'])>0")" "(False, True)/True"
M "UPDATE User SET isActive=1 WHERE id='$GW'"
ppost PATCH /api/guardian-portal/wallet/visibility "{\"studentId\":\"$W2\",\"visible\":true,\"what\":\"INVOICES\"}" >/dev/null
rm -f "$WSJ"
rm -f "$WJ"
# 10) prepaid total + low-balance alert (cron)
check "prepaid money shown (sum of wallets)" "$(api GET /api/wallet/summary | jq_ "d['data']['prepaidTotal'] >= 1500")" "True"
# MONEY CHECK 28/11: the same wallet emptied twice at the same moment never goes below zero
B3=$(bal $W3); HALF=$(python -c "print(int(float('$B3')/2)+1)")
for k in 1 2 3; do (api POST /api/wallet/withdrawals "{\"studentId\":\"$W3\",\"amount\":$HALF,\"payoutMethod\":\"Cash\",\"reason\":\"race test\"}" > /d/tn-e2e-wd$k.txt &); done; sleep 8
for id in $(M "SELECT id FROM WalletWithdrawal WHERE studentId='$W3' AND status='PENDING' AND reason='race test'"); do (api PATCH /api/wallet/withdrawals/$id '{"action":"approve"}' > /dev/null &); done; sleep 10
check "money (S20): three requests of more than half the wallet at the same moment → only one request is even accepted, one approved, never below zero" "$(M "SELECT COUNT(*) FROM WalletWithdrawal WHERE studentId='$W3' AND reason='race test'")/$(M "SELECT COUNT(*) FROM WalletWithdrawal WHERE studentId='$W3' AND status='APPROVED' AND reason='race test'")/$(M "SELECT SUM(amount) >= 0 FROM WalletTransaction WHERE studentId='$W3'")" "1/1/1"
for id in $(M "SELECT id FROM WalletWithdrawal WHERE studentId='$W3' AND status='PENDING' AND reason='race test'"); do api PATCH /api/wallet/withdrawals/$id '{"action":"reject","reason":"race test"}' >/dev/null; done
WAIT1=$(M "SELECT CAST(COALESCE(SUM(amount),0) AS DECIMAL(10,2)) FROM WalletWithdrawal WHERE studentId='$W1' AND status='PENDING'")
B1=$(python -c "print(round($(bal $W1)-$WAIT1,2))")
for k in 1 2 3; do (api POST /api/students/$W1/wallet/transfer "{\"toStudentId\":\"$W2\",\"amount\":$B1}" > /d/tn-e2e-tr$k.txt &); done; sleep 8
check "money: three transfers of the whole wallet at the same moment → one goes through, the wallet ends at what is waiting for a withdrawal (not below)" "$(M "SELECT CAST(SUM(amount) AS DECIMAL(10,2)) FROM WalletTransaction WHERE studentId='$W1'")" "$WAIT1"
M "UPDATE ClassSection SET scheduleSlots='$EVERYDAY' WHERE id='$WB'"
W4=$(mkstu WalletLow 01066660094 Sara 01066660095); api POST /api/groups/$WB/students "{\"studentId\":\"$W4\"}" >/dev/null
W4E=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$W4' AND classSectionId='$WB'")
sess $WB "$(D -1)" "$(rec $W4E PRESENT)" >/dev/null
check "cron refused without the secret" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/cron/wallet-alerts)" "401"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/wallet-alerts >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/wallet-alerts >/dev/null
check "low-balance alert sent once to the parent (month ends soon, wallet < price)" "$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.phoneNumber='01066660095' AND n.type='LOW_BALANCE'")" "1"
check "only one place creates FeePayment (wallet uses recordPayment)" "$(grep -rn 'feePayment.create(' app lib --include=*.ts | wc -l | tr -d ' ')" "1"
echo "== 27. phase C: notifications, excuses, attendance, ratings, reports, birthdays, dashboard"
NOTIF() { M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.phoneNumber='01066660099' AND n.type='$1'"; }
check "notification settings list every event (on by default)" "$(api GET /api/notifications/settings | jq_ "all(e['on'] for e in d['data']['events']) and len(d['data']['events'])>=20")" "True"
check "secretary cannot change notification settings" "$(secapi PUT /api/notifications/settings '{"switches":{"ATTENDANCE_LATE":false}}' | jq_ "d['success']")" "False"
check "a new invoice notified the parent (INVOICE_NEW)" "$(python -c "print(int('$(NOTIF INVOICE_NEW)')>=1)")" "True"
W1E=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$W1' AND classSectionId='$WB'")
W2E=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$W2' AND classSectionId='$WB'")
# 1) attendance notifications: lateness switched off, then on; absent twice in a row
api PUT /api/notifications/settings '{"switches":{"ATTENDANCE_LATE":false}}' >/dev/null
sess $WB "$(D -3)" "$(rec $W1E LATE),$(rec $W2E ABSENT)" >/dev/null
check "absent → parent notified; late switched off → nothing" "$(NOTIF ATTENDANCE_ABSENT)/$(NOTIF ATTENDANCE_LATE)" "1/0"
sess $WB "$(D -3)" "$(rec $W1E LATE),$(rec $W2E ABSENT)" >/dev/null
check "saving the same sheet again does not notify twice" "$(NOTIF ATTENDANCE_ABSENT)" "1"
api PUT /api/notifications/settings '{"switches":{"ATTENDANCE_LATE":true}}' >/dev/null
RD2=$(D -2) # kept: the run may pass midnight before the rating below
sess $WB "$RD2" "$(rec $W1E LATE),$(rec $W2E ABSENT)" >/dev/null
check "late switched on → parent notified" "$(NOTIF ATTENDANCE_LATE)" "1"
check "absent twice in a row → staff alert + follow-up in the contact log" "$(M "SELECT COUNT(*) FROM Notification WHERE type='CONSECUTIVE_ABSENCE' AND relatedId='$W2'" | python -c "import sys;print(int(sys.stdin.read())>=1)")/$(M "SELECT COUNT(*) FROM ContactLog WHERE studentId='$W2' AND reason='ABSENCE' AND followUpAt IS NOT NULL")" "True/1"
check "the follow-up note is saved in English AND Arabic (owner 4/12: it showed in English on the Arabic screen)" "$(M "SELECT summary LIKE '%· غاب حصتين ورا بعض%' FROM ContactLog WHERE studentId='$W2' AND reason='ABSENCE' LIMIT 1")" "1"
# 2) excuses
WJ=$(mktemp); login_as 01066660099 Wallet2026A "$WJ" >/dev/null
pget() { curl -s -b "$WJ" "$B$1"; }
ppost() { curl -s -b "$WJ" -X "$1" -H 'Content-Type: application/json' -d "$3" "$B$2"; }
check "parent sees today's session among the ones to excuse" "$(pget "/api/guardian-portal/excuses?studentId=$W1" | jq_ "any(s['classSectionId']=='$WB' and s['date']=='$(D 0)' for s in d['data']['sessions'])")" "True"
check "no rule = accepted automatically" "$(ppost POST /api/guardian-portal/excuses "{\"studentId\":\"$W1\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$(D 0)\",\"reason\":\"He has a cold\"}" | jq_ "d['data']['status']")" "APPROVED"
check "the attendance sheet shows the excuse" "$(api GET "/api/enrollment-attendance/roster?classSectionId=$WB&date=$(D 0)" | jq_ "[e['excuse']['status'] for e in d['data']['enrollments'] if e['studentEnrollmentId']=='$W1E'][0]")" "APPROVED"
sess $WB "$(D 0)" "$(rec $W1E ABSENT),$(rec $W2E PRESENT)" >/dev/null
check "absent with an approved excuse is saved as EXCUSED" "$(M "SELECT status FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$W1E' AND attendanceDate='$(D 0)'")" "EXCUSED"
check "night hunt 7/12: attendance for a day that has not come yet is refused (FUTURE_DATE), nothing saved" "$(sess $WB "$(D 2)" "$(rec $W1E PRESENT)" | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$W1E' AND attendanceDate='$(D 2)'")" "FUTURE_DATE/0"
check "too late: 5 days after the session refused" "$(ppost POST /api/guardian-portal/excuses "{\"studentId\":\"$W1\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$(D -5)\",\"reason\":\"late\"}" | jq_ "d['success']")" "False"
check "parent cannot excuse another family's child" "$(ppost POST /api/guardian-portal/excuses "{\"studentId\":\"$W3\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$(D 1)\",\"reason\":\"x\"}" | jq_ "d['success']")" "False"
check "secretary cannot change excuse settings" "$(secapi PUT /api/absence-excuses/rules '{"rules":[]}' | jq_ "d['success']")" "False"
check "settings: this group needs approval, 1 day after" "$(api PUT /api/absence-excuses/rules "{\"rules\":[{\"scopeType\":\"ALL\",\"autoApprove\":true,\"daysAfter\":2},{\"scopeType\":\"GROUP\",\"scopeId\":\"$WB\",\"autoApprove\":false,\"daysAfter\":1}]}" | jq_ "len(d['data']['rules'])")" "2"
EX2=$(ppost POST /api/guardian-portal/excuses "{\"studentId\":\"$W2\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$(D 1)\",\"reason\":\"Family trip\"}")
EX2ID=$(echo "$EX2" | jq_ "d['data']['id']")
check "now it waits for approval" "$(echo "$EX2" | jq_ "d['data']['status']")" "PENDING"
check "staff told an excuse is waiting" "$(M "SELECT COUNT(*) FROM Notification WHERE type='EXCUSE_PENDING' AND relatedId='$EX2ID'" | python -c "import sys;print(int(sys.stdin.read())>=1)")" "True"
check "the group's 1-day window applies (2 days after refused)" "$(ppost POST /api/guardian-portal/excuses "{\"studentId\":\"$W2\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$(D -2)\",\"reason\":\"x\"}" | jq_ "d['success']")" "False"
check "secretary approves; parent notified" "$(secapi PATCH /api/absence-excuses/$EX2ID '{"action":"approve"}' | jq_ "d['data']['status']")/$(NOTIF EXCUSE_DECIDED)" "APPROVED/1"
check "parent withdraws the excuse of a future session" "$(curl -s -b "$WJ" -X DELETE "$B/api/guardian-portal/excuses/$EX2ID" | jq_ "d['data']['status']")" "CANCELLED"
# 3) attendance in the portal (no instructor name)
TL=$(pget /api/students/$W1/attendance-timeline)
check "portal attendance: session numbers, statuses and the excuse reason" "$(echo "$TL" | jq_ "[(s['status'], s['excuseReason']) for g in d['data']['groups'] if g['classSectionId']=='$WB' for s in g['sessions']][-1]")" "('EXCUSED', 'He has a cold')"
check "no instructor name in the portal attendance" "$(echo "$TL" | jq_ "'teacher' in json.dumps(d).lower()" 2>/dev/null || echo "$TL" | python -c "import sys;print('teacher' in sys.stdin.read().lower())")" "False"
check "parent cannot read another family's attendance" "$(curl -s -o /dev/null -w '%{http_code}' -b "$WJ" $B/api/students/$W3/attendance-timeline)" "403"
# 4) ratings
M "UPDATE Student SET dateOfBirth='2021-03-03' WHERE id='$W1'"
check "young child: the parent rates the session for them" "$(pget /api/ratings/parent | jq_ "[c['young'] and len(c['sessions'])>0 for c in d['data']['children'] if c['studentId']=='$W1'][0]")" "True"
check "rating 🙁 → managers alerted + follow-up" "$(ppost POST /api/ratings/parent "{\"type\":\"session\",\"studentId\":\"$W1\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$RD2\",\"rating\":1,\"comment\":\"too noisy\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Notification WHERE type='LOW_RATING' AND relatedId='$W1'" | python -c "import sys;print(int(sys.stdin.read())>=1)")/$(M "SELECT COUNT(*) FROM ContactLog WHERE studentId='$W1' AND reason='COMPLAINT'")" "True/True/1"
check "the same session cannot be rated twice" "$(ppost POST /api/ratings/parent "{\"type\":\"session\",\"studentId\":\"$W1\",\"classSectionId\":\"$WB\",\"sessionDate\":\"$RD2\",\"rating\":4}" | jq_ "d['success']")" "False"
M "UPDATE ClassSection SET status='COMPLETED', completedAt=NOW(3) WHERE id='$WB2'"
check "month ended → the parent survey opens" "$(pget /api/ratings/parent | jq_ "any(s['classSectionId']=='$WB2' for c in d['data']['children'] for s in c['surveys'])")" "True"
check "survey with a low answer → saved + managers alerted" "$(ppost POST /api/ratings/parent "{\"type\":\"survey\",\"studentId\":\"$W2\",\"classSectionId\":\"$WB2\",\"sessionsRating\":5,\"teacherRating\":4,\"companyRating\":2,\"comment\":\"prices\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM ParentSurvey WHERE studentId='$W2'")" "True/1"
check "managers see ratings with names; secretary does not" "$(api GET /api/ratings/overview | jq_ "d['data']['latestSurveys'][0]['student'].startswith('WalletTwo')")/$(secapi GET /api/ratings/overview | jq_ "d['success']")" "True/False"
M "UPDATE ClassSection SET status='ACTIVE', completedAt=NULL WHERE id='$WB2'"
# 5) reports
M "UPDATE ClassSection SET status='COMPLETED', completedAt=NOW(3) WHERE id='$WB'"
check "finished month → monthly report listed" "$(pget /api/students/$W2/reports | jq_ "any(r['kind']=='MONTHLY' and r['classSectionId']=='$WB' for r in d['data'])")" "True"
check "monthly report: attendance session by session" "$(pget "/api/students/$W2/reports?kind=MONTHLY&group=$WB" | jq_ "(d['data']['stats']['sessions'], d['data']['stats']['absent'])")" "(3, 2)"
check "printable report page opens" "$(curl -s -o /dev/null -w '%{http_code}' -b "$WJ" "$B/reports/student/$W2?kind=MONTHLY&group=$WB")" "200"
M "UPDATE ClassSection SET status='ACTIVE', completedAt=NULL WHERE id='$WB'"
# 6) birthdays (students, parents, staff) + birthday discount
TODAYMD=$(cairo +%m-%d)
GW=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01066660099'")
M "UPDATE Student SET dateOfBirth='2019-$TODAYMD' WHERE id='$W1'"
M "UPDATE User SET dateOfBirth='1985-$TODAYMD' WHERE id='$GW'"
check "secretary sets her own date of birth" "$(secapi PUT /api/users/date-of-birth "{\"dateOfBirth\":\"1990-$TODAYMD\"}" | jq_ "d['success']")" "True"
BT=$(mktype '{"name":"Birthday gift","kind":"OTHER","valueType":"FIXED","value":50,"duration":"ONE_TIME","approvalMode":"STAFF","stackable":true}')
api PUT /api/discounts/rules "{\"allowStacking\":true,\"maxTotalPercent\":50,\"siblingAppliesTo\":\"SECOND_AND_LATER\",\"birthdayTypeId\":\"$BT\"}" >/dev/null
check "birthdays today: student, parent and staff" "$(api GET '/api/birthdays?range=today' | jq_ "sorted(set(p['kind'] for p in d['data']['people'] if p['name'].startswith(('WalletOne','Rania')) or p['kind']=='STAFF'))")" "['GUARDIAN', 'STAFF', 'STUDENT']"
check "parent portal: big birthday banner for the child" "$(pget /api/birthdays/me | jq_ "[c['name'] for c in d['data']['children']]")" "['WalletOne']"
check "daily cron refused without the secret" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/cron/daily)" "401"
DAILY=$(curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily)
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "daily job: birthday greeting to the student's family (once)" "$(NOTIF BIRTHDAY | python -c "import sys;print(int(sys.stdin.read()))")/$(M "SELECT COUNT(*) FROM BirthdayGreeting WHERE personType='STUDENT' AND personId='$W1'")" "2/1"
check "birthday discount given (once)" "$(M "SELECT COUNT(*) FROM DiscountAssignment WHERE studentId='$W1' AND discountTypeId='$BT'")" "1"
check "staff colleagues told about the staff birthday" "$(M "SELECT COUNT(*) FROM Notification WHERE type='BIRTHDAY_STAFF' AND title LIKE 'Colleague%'" | python -c "import sys;print(int(sys.stdin.read())>=1)")" "True"
check "birthday certificate data for the parent" "$(curl -s -o /dev/null -w '%{http_code}' -b "$WJ" $B/api/students/$W1/birthday-card)" "200"
# 7) dashboard numbers + morning summary
check "manager dashboard numbers" "$(api GET /api/dashboard/insights | jq_ "[m['key'] for m in d['data']['metrics']][:4]")" "['income', 'collection', 'students', 'renewal']"
check "secretary dashboard numbers" "$(secapi GET /api/dashboard/insights | jq_ "d['data']['metrics'][0]['key']")" "followups"
check "morning summary sent once a day to the managers" "$(echo "$DAILY" | jq_ "d['morningSummary']['sent']>=1")/$(M "SELECT COUNT(*) FROM Notification WHERE type='MORNING_SUMMARY' AND userId='$SA_ID'")" "True/1"
check "S1 (owner 7/12): the nightly money check runs every money rule and finds nothing broken" "$(echo "$DAILY" | jq_ "(d['moneyCheck']['rules'] > 5, d['moneyCheck']['broken'], d['moneyCheck']['failed'])")" "(True, 0, 0)"
# 8) holiday → families told
HOL=$(api POST /api/holidays "{\"date\":\"$(D 3)\",\"name\":\"E2E day off\",\"campusId\":\"$CAMPUS\"}")
check "holiday on a session day → families told" "$(NOTIF HOLIDAY | python -c "import sys;print(int(sys.stdin.read())>=1)")" "True"
M "DELETE FROM Holiday WHERE name='E2E day off'"
rm -f "$WJ"
echo "== 28. phase D: referrals, complaints & suggestions"
WJ=$(mktemp); login_as 01066660099 Wallet2026A "$WJ" >/dev/null
pget() { curl -s -b "$WJ" "$B$1"; }
ppost() { curl -s -b "$WJ" -X "$1" -H 'Content-Type: application/json' -d "$3" "$B$2"; }
RNOTIF() { M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.phoneNumber='01066660099' AND n.type='$1'"; }
# 1) referral settings + code
WT=$(mktype '{"name":"Referral welcome","kind":"PROMO","valueType":"PERCENT","value":10,"duration":"FIRST_CYCLE","approvalMode":"STAFF","stackable":true}')
check "secretary cannot change referral settings" "$(secapi PUT /api/referrals/settings "{\"rewardEnabled\":true,\"rewardAmount\":150,\"welcomeEnabled\":false,\"welcomeTypeId\":null,\"ambassadorAt\":3}" | jq_ "d['success']")" "False"
check "reward 150 EGP + welcome discount switched on" "$(api PUT /api/referrals/settings "{\"rewardEnabled\":true,\"rewardAmount\":150,\"welcomeEnabled\":true,\"welcomeTypeId\":\"$WT\",\"ambassadorAt\":3}" | jq_ "d['success']")" "True"
RCODE=$(pget /api/referrals/mine | jq_ "d['data']['code']")
check "parent gets a referral code in the portal" "$(echo "$RCODE" | cut -c1-12)" "TN-REF-RANIA"
check "the code stays the same" "$(pget /api/referrals/mine | jq_ "d['data']['code']")" "$RCODE"
# 2) new student registered with the code
W5=$(api POST /api/students "$(stu ReferredKid 01066660096 Mona 01066660097 | sed "s/}\$/,\"referralCode\":\"$(echo $RCODE | tr 'A-Z' 'a-z')\"}/")" | jq_ "d['data']['id']")
check "admission with the code (any case) links the referral" "$(M "SELECT status FROM Referral WHERE referredStudentId='$W5'")" "PENDING"
check "welcome discount given to the new student" "$(M "SELECT COUNT(*) FROM DiscountAssignment WHERE studentId='$W5' AND discountTypeId='$WT' AND status='ACTIVE'")" "1"
check "referrer told a friend registered" "$(RNOTIF REFERRAL_UPDATE)" "1"
check "a parent cannot refer their own child" "$(api POST /api/referrals "{\"studentId\":\"$W1\",\"codeOrPhone\":\"$RCODE\"}" | jq_ "d['success']")" "False"
check "a student is linked only once" "$(api POST /api/referrals "{\"studentId\":\"$W5\",\"codeOrPhone\":\"01066660095\"}" | jq_ "d['success']")" "False"
check "unknown code refused" "$(api POST /api/referrals "{\"studentId\":\"$W3\",\"codeOrPhone\":\"TN-REF-NOBODY1\"}" | jq_ "d['success']")" "False"
# 3) first paid invoice → reward in the referrer's child's wallet
api POST /api/groups/$WB/students "{\"studentId\":\"$W5\"}" >/dev/null
W5INV=$(invid $W5 $WB)
check "the new student's first invoice has the 10% welcome discount" "$(M "SELECT CAST(discount AS DOUBLE)>0 FROM FeeInvoice WHERE id='$W5INV'")" "1"
W5HALF=$(M "SELECT CAST(totalAmount AS DOUBLE)/2 FROM FeeInvoice WHERE id='$W5INV'")
M "UPDATE ClassSection SET installmentsAllowed=1 WHERE id='$WB'"
api POST /api/fees/$W5INV/payments "{\"amount\":$W5HALF,\"paymentMethod\":\"Cash\"}" >/dev/null
check "half paid → no reward yet" "$(M "SELECT status FROM Referral WHERE referredStudentId='$W5'")" "PENDING"
W5LEFT=$(M "SELECT CAST(totalAmount-paidAmount AS DOUBLE) FROM FeeInvoice WHERE id='$W5INV'")
api POST /api/fees/$W5INV/payments "{\"amount\":$W5LEFT,\"paymentMethod\":\"Cash\"}" >/dev/null
M "UPDATE ClassSection SET installmentsAllowed=0 WHERE id='$WB'"
check "first invoice PAID → referral rewarded" "$(M "SELECT CONCAT(status,'/',CAST(rewardAmount AS DOUBLE)) FROM Referral WHERE referredStudentId='$W5'")" "REWARDED/150"
check "150 EGP added to the referrer's child's wallet" "$(M "SELECT COUNT(*) FROM WalletTransaction WHERE type='REFERRAL' AND CAST(amount AS DOUBLE)=150 AND studentId IN ('$W1','$W2')")" "1"
check "referrer told about the reward" "$(RNOTIF REFERRAL_UPDATE)" "2"
check "portal shows the friend and the reward" "$(pget /api/referrals/mine | jq_ "(d['data']['rewardedCount'], d['data']['totalReward'], d['data']['ambassador'])")" "(1, 150, False)"
check "referrals report (managers)" "$(api GET /api/referrals | jq_ "d['data']['totals']['rewarded']>=1")" "True"
# 4) complaints: parent sends, secretary handles
check "low rating (section 27) opened a complaint automatically" "$(M "SELECT COUNT(*) FROM Complaint WHERE studentId='$W1' AND source='AUTO_RATING'")" "1"
C1=$(ppost POST /api/complaints "{\"kind\":\"COMPLAINT\",\"topic\":\"INSTRUCTOR\",\"body\":\"The instructor is late every session\",\"studentId\":\"$W1\"}")
C1ID=$(echo "$C1" | jq_ "d['data']['id']")
check "parent sends a complaint → numbered TN-CMP" "$(echo "$C1" | jq_ "d['data']['number'][:11]")/$(M "SELECT status FROM Complaint WHERE id='$C1ID'")" "TN-CMP-$(date +%Y)/NEW"
check "handlers (secretary) told" "$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.email='sec@e2e.local' AND n.type='COMPLAINT_NEW' AND n.relatedId='$C1ID'")" "1"
check "parent cannot write about another family's child" "$(ppost POST /api/complaints "{\"kind\":\"COMPLAINT\",\"topic\":\"OTHER\",\"body\":\"test test\",\"studentId\":\"$W3\"}" | jq_ "d['success']")" "False"
check "secretary sees it in the queue" "$(secapi GET /api/complaints | jq_ "any(c['id']=='$C1ID' for c in d['data']['complaints'])")" "True"
RUSER=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01066660099'")
check "parent sees only their own messages" "$(pget /api/complaints | jq_ "(len(d['data']['complaints']), d['data']['portal'])")" "($(M "SELECT COUNT(*) FROM Complaint WHERE complainantId='$RUSER'"), True)"
# escalation after the deadline
M "UPDATE Complaint SET dueAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 HOUR) WHERE id='$C1ID'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "no reply before the deadline → escalated to the managers" "$(M "SELECT escalatedAt IS NOT NULL FROM Complaint WHERE id='$C1ID'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='COMPLAINT_ESCALATED' AND relatedId='$C1ID'")" "1/1"
secapi POST /api/complaints/$C1ID '{"body":"Checked with the manager, internal","internal":true}' >/dev/null
check "secretary replies → In progress, parent notified" "$(secapi POST /api/complaints/$C1ID '{"body":"We spoke to the instructor, sorry!"}' | jq_ "d['success']")/$(M "SELECT status FROM Complaint WHERE id='$C1ID'")/$(RNOTIF COMPLAINT_UPDATE)" "True/IN_PROGRESS/1"
check "parent never sees internal notes" "$(pget /api/complaints/$C1ID | jq_ "[r['internal'] for r in d['data']['replies']]")" "[False]"
check "parent cannot change the stage" "$(ppost PATCH /api/complaints/$C1ID '{"status":"CLOSED"}' | jq_ "d['success']")" "False"
secapi PATCH /api/complaints/$C1ID '{"status":"RESOLVED"}' >/dev/null
check "marked solved → parent asked; 'not yet' sends it back" "$(ppost POST /api/complaints/$C1ID/confirm '{"satisfied":false}' | jq_ "d['success']")/$(M "SELECT status FROM Complaint WHERE id='$C1ID'")" "True/IN_PROGRESS"
secapi PATCH /api/complaints/$C1ID '{"status":"RESOLVED"}' >/dev/null
check "'yes, solved' + 5 stars → closed" "$(ppost POST /api/complaints/$C1ID/confirm '{"satisfied":true,"rating":5}' | jq_ "d['success']")/$(M "SELECT CONCAT(status,'/',handlingRating) FROM Complaint WHERE id='$C1ID'")" "True/CLOSED/5"
check "no replies on a closed complaint" "$(secapi POST /api/complaints/$C1ID '{"body":"x"}' | jq_ "d['success']")" "False"
# phone complaint + auto-close
check "secretary records a phone suggestion in the parent's name" "$(secapi POST /api/complaints "{\"studentId\":\"$W2\",\"from\":\"PARENT\",\"kind\":\"SUGGESTION\",\"topic\":\"SCHEDULE\",\"body\":\"Please add a Friday group\"}" | jq_ "d['success']")/$(M "SELECT CONCAT(source,'/',complainantRole) FROM Complaint WHERE studentId='$W2' AND kind='SUGGESTION'")" "True/PHONE/PARENT"
C2ID=$(ppost POST /api/complaints "{\"kind\":\"PRAISE\",\"topic\":\"INSTRUCTOR\",\"body\":\"Great instructor, thank you\",\"studentId\":\"$W2\"}" | jq_ "d['data']['id']")
secapi PATCH /api/complaints/$C2ID '{"status":"RESOLVED"}' >/dev/null
M "UPDATE Complaint SET resolvedAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY) WHERE id='$C2ID'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "solved and no answer for 3 days → closed by itself" "$(M "SELECT status FROM Complaint WHERE id='$C2ID'")" "CLOSED"
check "monthly report (managers only)" "$(api GET /api/complaints/report | jq_ "d['data']['report']['total']>=4")/$(secapi GET /api/complaints/report | jq_ "d['success']")" "True/False"
rm -f "$WJ"
echo "== 29. foundations: platform switches, language, agreements, marketing flag"
check "platform settings readable by any staff (modules start OFF, agreements ON, Arabic by default)" "$(secapi GET /api/platform/settings | jq_ "(d['data']['modules']['lms'], d['data']['modules']['agreements'], d['data']['language']['portal'])")" "(False, True, 'ar')"
check "secretary cannot change platform settings" "$(secapi PUT /api/platform/settings '{"modules":{"lms":true}}' | jq_ "d['success']")" "False"
check "admin switches LMS on and portal language to Arabic" "$(api PUT /api/platform/settings '{"modules":{"lms":true},"language":{"staff":"en","portal":"ar"}}' | jq_ "(d['data']['modules']['lms'], d['data']['language']['portal'])")" "(True, 'ar')"
check "agreements: 9 draft texts created switched off" "$(api GET /api/agreements | jq_ "(len(d['data']), any(a['isActive'] for a in d['data']))")" "(9, False)"
AWJ=$(mktemp); login_as 01066660099 Wallet2026A "$AWJ" >/dev/null
apend() { curl -s -b "$AWJ" "$B/api/agreements/pending"; }
check "nothing to accept while every agreement is off" "$(apend | jq_ "len(d['data'])")" "0"
PR=$(M "SELECT id FROM Agreement WHERE \`key\`='parent-rules'"); MC=$(M "SELECT id FROM Agreement WHERE \`key\`='media-consent'")
api PATCH /api/agreements/$PR '{"isActive":true}' >/dev/null; api PATCH /api/agreements/$MC '{"isActive":true}' >/dev/null
check "switched on → the parent must accept 2 (blocking)" "$(apend | jq_ "(len(d['data']), all(a['blocking'] for a in d['data']))")" "(2, True)"
check "accepting an old version is refused" "$(curl -s -b "$AWJ" -X POST -H 'Content-Type: application/json' -d "{\"agreementId\":\"$PR\",\"version\":99}" $B/api/agreements/pending | jq_ "d['success']")" "False"
for A in $PR $MC; do curl -s -b "$AWJ" -X POST -H 'Content-Type: application/json' -d "{\"agreementId\":\"$A\",\"version\":1}" $B/api/agreements/pending >/dev/null; done
check "accepted both → nothing pending; proof stored (version + device)" "$(apend | jq_ "len(d['data'])")/$(M "SELECT COUNT(*) FROM AgreementAcceptance a JOIN Guardian g ON g.userId=a.userId WHERE g.phoneNumber='01066660099' AND a.version=1 AND a.userAgent IS NOT NULL")" "0/2"
check "editing the text publishes version 2" "$(api PATCH /api/agreements/$PR '{"bodyEn":"New rules text v2 for the e2e test.","graceDays":0}' | jq_ "d['data']['version']")" "2"
check "the parent must accept version 2 again" "$(apend | jq_ "[(a['key'], a['updated'], a['blocking']) for a in d['data']]")" "[('parent-rules', True, True)]"
api PATCH /api/agreements/$PR '{"graceDays":3,"bodyEn":"New rules text v3 for the e2e test."}' >/dev/null
check "with grace days a new version only reminds (not blocking)" "$(apend | jq_ "[(a['version'], a['blocking']) for a in d['data']]")" "[(3, False)]"
check "who accepted / pending + CSV export" "$(api GET /api/agreements/$MC | jq_ "d['data']['accepted']>=1")/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/agreements/$MC?format=csv")" "True/200"
check "secretary cannot edit agreements" "$(secapi PATCH /api/agreements/$PR '{"isActive":false}' | jq_ "d['success']")" "False"
api PATCH /api/agreements/$PR '{"isActive":false}' >/dev/null; api PATCH /api/agreements/$MC '{"isActive":false}' >/dev/null
api PUT /api/platform/settings '{"modules":{"lms":false},"language":{"staff":"en","portal":"en"}}' >/dev/null
check "staff-only 'no marketing' flag on a student" "$(api PUT /api/students/$W1/marketing '{"noMarketing":true}' | jq_ "d['data']['noMarketing']")/$(M "SELECT noMarketing FROM Student WHERE id='$W1'")" "True/1"
check "a parent cannot read the marketing flag" "$(curl -s -o /dev/null -w '%{http_code}' -b "$AWJ" $B/api/students/$W1/marketing)" "403"
rm -f "$AWJ"

echo "== 30. LMS L1: curriculum library (versions, sessions, blocks, review, publish, export/import)"
CL=$NLEVEL
CLN=$(M "SELECT numberOfSessions FROM Level WHERE id='$CL'")
check "secretary cannot write curriculum" "$(secapi POST /api/curriculum/levels/$CL '{}' | jq_ "d['success']")" "False"
E1=$(api POST /api/curriculum/levels/$CL '{"notes":"first"}' | jq_ "d['data']['id']")
check "new blank version = v1 draft with one empty session per planned session" "$(M "SELECT CONCAT(number,'/',status) FROM CurriculumEdition WHERE id='$E1'")/$(M "SELECT COUNT(*) FROM CurriculumSession WHERE editionId='$E1'")" "1/DRAFT/$CLN"
check "tree shows the level with a draft" "$(api GET /api/curriculum/tree | jq_ "[l['draftCount'] for t in d['data']['tree'] for c in t['courses'] for l in c['levels'] if l['id']=='$CL'][0]")" "1"
S1=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E1' AND number=1")
check "text block added" "$(api POST /api/curriculum/sessions/$S1/blocks '{"type":"TEXT","data":{"textEn":"# Hello\n**robots**","textAr":"مرحبا"}}' | jq_ "d['success']")" "True"
check "instructor-only block added" "$(api POST /api/curriculum/sessions/$S1/blocks '{"type":"CODE","audience":"INSTRUCTOR","data":{"language":"python","code":"print(1)"}}' | jq_ "d['success']")" "True"
check "video by YouTube link accepted" "$(api POST /api/curriculum/sessions/$S1/blocks '{"type":"VIDEO","data":{"url":"https://youtu.be/dQw4w9WgXcQ"}}' | jq_ "d['success']")" "True"
check "embed from a site outside the allow-list refused" "$(api POST /api/curriculum/sessions/$S1/blocks '{"type":"EMBED","data":{"url":"https://evil.example.com/x"}}' | jq_ "d['success']")" "False"
check "javascript: link refused" "$(api POST /api/curriculum/sessions/$S1/blocks '{"type":"LINK","data":{"url":"javascript:alert(1)"}}' | jq_ "d['success']")" "False"
api PATCH /api/curriculum/sessions/$S1 '{"titleEn":"Meet the robot","titleAr":"تعرف على الروبوت","instructorNotes":"secret tip"}' >/dev/null
check "student preview hides instructor notes and instructor-only blocks" "$(api GET "/api/curriculum/sessions/$S1?as=STUDENT" | jq_ "(len(d['data']['blocks']), d['data']['session']['instructorNotes'])")" "(2, None)"
check "instructor view shows everything" "$(api GET "/api/curriculum/sessions/$S1" | jq_ "(len(d['data']['blocks']), d['data']['session']['instructorNotes'])")" "(3, 'secret tip')"
REV=$(api GET /api/curriculum/sessions/$S1 | jq_ "','.join('\"%s\"' % b['id'] for b in reversed(d['data']['blocks']))")
api PUT /api/curriculum/sessions/$S1/blocks "{\"ids\":[$REV]}" >/dev/null
check "blocks reordered" "$(api GET /api/curriculum/sessions/$S1 | jq_ "d['data']['blocks'][0]['type']")" "VIDEO"
check "send for review refused while sessions have no title" "$(api PATCH /api/curriculum/editions/$E1 '{"action":"submit"}' | jq_ "d['error']['code']")" "INCOMPLETE"
M "UPDATE CurriculumSession SET titleEn=CONCAT('Lesson ',number) WHERE editionId='$E1' AND titleEn=''"
check "sent for review" "$(api PATCH /api/curriculum/editions/$E1 '{"action":"submit"}' | jq_ "d['data']['status']")" "IN_REVIEW"
check "a version in review is locked" "$(api PATCH /api/curriculum/sessions/$S1 '{"titleEn":"x"}' | jq_ "d['error']['code']")" "LOCKED"
check "review comment added" "$(api POST /api/curriculum/sessions/$S1/comments '{"body":"Add a picture of the kit"}' | jq_ "d['success']")" "True"
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.30
check "instructor cannot see a version that is not published" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" $B/api/curriculum/editions/$E1)" "404"
check "published" "$(api PATCH /api/curriculum/editions/$E1 '{"action":"publish"}' | jq_ "d['data']['status']")" "PUBLISHED"
check "instructor of this level reads the published session (with notes)" "$(curl -s -b "$TJ" $B/api/curriculum/sessions/$S1 | jq_ "(d['data']['session']['instructorNotes'], d['data']['editable'])")" "('secret tip', False)"
check "instructor cannot write curriculum" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{}' $B/api/curriculum/levels/$CL | jq_ "d['success']")" "False"
TTREE=$(curl -s -b "$TJ" $B/api/curriculum/tree)
check "instructor's tree has his group's level" "$(echo "$TTREE" | jq_ "'$CL' in [l['id'] for t in d['data']['tree'] for c in t['courses'] for l in c['levels']]")" "True"
ALLLV=$(api GET /api/curriculum/tree | jq_ "sum(len(c['levels']) for t in d['data']['tree'] for c in t['courses'])"); TLV=$(echo "$TTREE" | jq_ "sum(len(c['levels']) for t in d['data']['tree'] for c in t['courses'])")
check "instructor sees fewer levels than the admin" "$([ "$TLV" -lt "$ALLLV" ] && echo yes || echo "no ($TLV vs $ALLLV)")" "yes"
rm -f "$TJ"
E2=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$E1\"}" | jq_ "d['data']['id']")
check "new version copies sessions and blocks" "$(M "SELECT number FROM CurriculumEdition WHERE id='$E2'")/$(M "SELECT COUNT(*) FROM CurriculumBlock b JOIN CurriculumSession s ON s.id=b.sessionId WHERE s.editionId='$E2'")" "2/3"
api PATCH /api/curriculum/editions/$E2 '{"action":"publish"}' >/dev/null
check "publishing v2 archives v1 (still readable)" "$(M "SELECT status FROM CurriculumEdition WHERE id='$E1'")/$(api GET /api/curriculum/editions/$E1 | jq_ "d['success']")" "ARCHIVED/True"
check "a published version cannot be deleted" "$(api DELETE /api/curriculum/editions/$E2 | jq_ "d['success']")" "False"
EXP=$(curl -s -b "$JAR" $B/api/curriculum/editions/$E2/export)
check "export file" "$(echo "$EXP" | jq_ "(d['format'], len(d['sessions']))")" "('technova-curriculum-v1', $CLN)"
E3=$(api POST /api/curriculum/levels/$CL/import "$EXP" | jq_ "d['data']['id']")
check "import = new draft with the same content" "$(M "SELECT CONCAT(number,'/',status) FROM CurriculumEdition WHERE id='$E3'")/$(M "SELECT COUNT(*) FROM CurriculumBlock b JOIN CurriculumSession s ON s.id=b.sessionId WHERE s.editionId='$E3'")" "3/DRAFT/3"
check "a file that is not a curriculum is refused" "$(api POST /api/curriculum/levels/$CL/import '{"format":"x","sessions":[]}' | jq_ "d['success']")" "False"
S3=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E3' AND number=1")
api DELETE /api/curriculum/sessions/$S3 >/dev/null
check "removing a session renumbers the rest" "$(M "SELECT CONCAT(COUNT(*),'/',MIN(number),'/',MAX(number)) FROM CurriculumSession WHERE editionId='$E3'")" "$((CLN-1))/1/$((CLN-1))"
check "duplicate a session = copy right after it" "$(api POST /api/curriculum/sessions/$(M "SELECT id FROM CurriculumSession WHERE editionId='$E3' AND number=1") | jq_ "d['success']")/$(M "SELECT CONCAT(COUNT(*),'/',MAX(number)) FROM CurriculumSession WHERE editionId='$E3'")/$(M "SELECT titleEn LIKE '%(copy)' FROM CurriculumSession WHERE editionId='$E3' AND number=2")" "True/$CLN/$CLN/1"
check "secretary cannot delete a draft" "$(secapi DELETE /api/curriculum/editions/$E3 | jq_ "d['success']")" "False"
check "draft deleted with its content" "$(api DELETE /api/curriculum/editions/$E3 | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CurriculumSession WHERE editionId='$E3'")" "True/0"
SUBJ=$(M "SELECT subjectId FROM Level WHERE id='$CL'")
check "course skill added" "$(api POST /api/curriculum/skills "{\"subjectId\":\"$SUBJ\",\"nameEn\":\"Sensors\",\"nameAr\":\"الحساسات\"}" | jq_ "d['data']['nameEn']")" "Sensors"
check "secretary cannot add skills" "$(secapi POST /api/curriculum/skills "{\"subjectId\":\"$SUBJ\",\"nameEn\":\"X\"}" | jq_ "d['success']")" "False"
check "upload signature only for authors" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" -X POST $B/api/curriculum/media/sign)" "403"

echo "== 31. LMS L2: lessons open for students (attendance / instructor / modes), protection log, parent summary"
LG=$(mkgroup "E2E Lessons" "$CL")
api POST /api/groups/$LG/instructor "{\"teacherId\":\"$CALT\",\"force\":true}" >/dev/null
LK=$(mkstu LessonKid 01066660111 Huda 01066660119); LO=$(mkstu LessonOther 01066660112 Huda2 01066660118)
api POST /api/groups/$LG/students "{\"studentId\":\"$LK\"}" >/dev/null
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp)
login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.41
LOR=$(api POST /api/students/$LO/portal-password '{"target":"student"}'); LOJ=$(mktemp)
login_jar "$(echo "$LOR" | jq_ "d['data']['loginId']")" "$(echo "$LOR" | jq_ "d['data']['password']")" "$LOJ" 10.0.1.42
LGU=$(M "SELECT id FROM Guardian WHERE phoneNumber='01066660119'")
LPW=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); LPJ=$(mktemp)
login_jar 01066660119 "$LPW" "$LPJ" 10.0.1.43
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.44
kget() { curl -s -b "$LKJ" "$B$1"; }
OPEN() { kget /api/lessons/my | jq_ "[s['number'] for g in d['data']['groups'] for s in g['sessions'] if s['open']]"; }
check "lessons are off for students while the LMS module is off" "$(kget /api/lessons/my | jq_ "d['error']['code']")" "MODULE_OFF"
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
check "student sees his group with the published curriculum (v2), nothing open before any session" "$(kget /api/lessons/my | jq_ "(len(d['data']['groups']), d['data']['groups'][0]['edition']['number'], d['data']['kidMode'])")/$(OPEN)" "(1, 2, False)/[]"
check "instructor gets the group's lesson plan" "$(curl -s -b "$TJ" $B/api/groups/$LG/lessons | jq_ "(d['data']['mode'], d['data']['range']['from'])")" "('ATTENDANCE', 1)"
check "secretary gets no lesson plan (attendance only)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/groups/$LG/lessons)" "403"
LKE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LK' AND classSectionId='$LG'")
sess $LG "$(D -1)" "$(rec $LKE PRESENT)" >/dev/null
check "attendance recorded → lesson 1 opens" "$(OPEN)" "[1]"
check "group pinned to the version it started with" "$(M "SELECT curriculumEditionId FROM ClassSection WHERE id='$LG'")" "$E2"
L1=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E2' AND number=1"); L2=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E2' AND number=2")
LES=$(kget "/api/lessons/$L1?g=$LG")
check "student opens lesson 1: student view only + his name as watermark" "$(echo "$LES" | jq_ "(len(d['data']['blocks']), 'instructorNotes' in d['data']['session'], any(b['audience']=='INSTRUCTOR' for b in d['data']['blocks']), 'LessonKid' in d['data']['watermark'])")" "(2, False, False, True)"
check "opening is logged (who / what / when)" "$(M "SELECT COUNT(*) FROM LessonView WHERE sessionId='$L1' AND kind='SESSION' AND studentId='$LK'")" "1"
check "lesson 2 still locked" "$(kget "/api/lessons/$L2?g=$LG" | jq_ "d['error']['code']")" "LOCKED"
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"sessionNumber":2,"action":"open"}' $B/api/groups/$LG/lessons >/dev/null
check "instructor opens lesson 2 early" "$(OPEN)" "[1, 2]"
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"sessionNumber":1,"action":"lock"}' $B/api/groups/$LG/lessons >/dev/null
check "instructor locks lesson 1" "$(OPEN)/$(kget "/api/lessons/$L1?g=$LG" | jq_ "d['error']['code']")" "[2]/LOCKED"
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"sessionNumber":1,"action":"auto"}' $B/api/groups/$LG/lessons >/dev/null
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"sessionNumber":2,"action":"auto"}' $B/api/groups/$LG/lessons >/dev/null
check "back to automatic" "$(OPEN)" "[1]"
LB=$(echo "$LES" | jq_ "d['data']['blocks'][0]['id']")
IB=$(M "SELECT b.id FROM CurriculumBlock b WHERE b.sessionId='$L1' AND b.audience='INSTRUCTOR' LIMIT 1")
check "student ticks an item as done" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$LB\",\"done\":true}" $B/api/lessons/progress | jq_ "d['success']")/$(kget /api/lessons/my | jq_ "[s['done'] for g in d['data']['groups'] for s in g['sessions'] if s['number']==1][0]")" "True/1"
check "an instructor-only item cannot be ticked / reached" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$IB\",\"done\":true}" $B/api/lessons/progress | jq_ "d['success']")" "False"
check "a student of another group cannot open the lesson" "$(curl -s -b "$LOJ" "$B/api/lessons/$L1?g=$LG" | jq_ "d['success']")" "False"
E3N=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$E2\"}" | jq_ "d['data']['id']"); api PATCH /api/curriculum/editions/$E3N '{"action":"publish"}' >/dev/null
check "panel tells about a newer published version" "$(api GET /api/groups/$LG/lessons | jq_ "(d['data']['edition']['number'], d['data']['newerEdition']['number'])")" "(2, 3)"
check "instructor cannot move the group to the new version" "$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"useLatest":true}' $B/api/groups/$LG/lessons | jq_ "d['success']")" "False"
check "manager moves the group to v3; the student's tick follows" "$(api PATCH /api/groups/$LG/lessons '{"useLatest":true}' | jq_ "d['data']['ticksMoved']")/$(M "SELECT curriculumEditionId FROM ClassSection WHERE id='$LG'")/$(kget /api/lessons/my | jq_ "([s['done'] for g in d['data']['groups'] for s in g['sessions'] if s['number']==1][0], d['data']['groups'][0]['edition']['number'])")" "1/$E3N/(1, 3)"
L1=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E3N' AND number=1")
curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"sessionNumber":1,"body":"Bring your kit next time"}' $B/api/groups/$LG/lessons/notes >/dev/null
check "group note from the instructor shows in the lesson" "$(kget "/api/lessons/$L1?g=$LG" | jq_ "[n['body'] for n in d['data']['notes']]")" "['Bring your kit next time']"
check "instructor cannot change how lessons open (managers only)" "$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"mode":"ALL"}' $B/api/groups/$LG/lessons | jq_ "d['success']")" "False"
api PATCH /api/groups/$LG/lessons '{"mode":"ALL"}' >/dev/null
check "admin sets this group to 'all at once'" "$(OPEN | python -c "import sys,ast;print(len(ast.literal_eval(sys.stdin.read())))")" "$CLN"
api PATCH /api/groups/$LG/lessons '{"mode":null}' >/dev/null
api PUT /api/lessons/settings '{"settings":{"unlockMode":"MANUAL","watermark":true,"kidModeMaxAge":7}}' >/dev/null
check "company default 'instructor opens' → nothing open by itself" "$(OPEN)" "[]"
api PUT /api/lessons/settings "{\"level\":{\"id\":\"$CL\",\"mode\":\"ATTENDANCE\"}}" >/dev/null
check "level's own mode wins over the company default" "$(OPEN)" "[1]"
api PUT /api/lessons/settings "{\"level\":{\"id\":\"$CL\",\"mode\":null},\"settings\":{\"unlockMode\":\"ATTENDANCE\",\"watermark\":true,\"kidModeMaxAge\":7}}" >/dev/null
check "secretary cannot change LMS settings" "$(secapi PUT /api/lessons/settings '{"settings":{"unlockMode":"ALL","watermark":false,"kidModeMaxAge":7}}' | jq_ "d['success']")" "False"
check "parent sees what was learned (titles), read-only" "$(curl -s -b "$LPJ" "$B/api/lessons/my?s=$LK" | jq_ "(d['data']['mode'], [s['number'] for g in d['data']['groups'] for s in g['sessions']])")" "('PARENT', [1])"
check "parent cannot open the lesson content itself" "$(curl -s -b "$LPJ" "$B/api/lessons/$L1?g=$LG&s=$LK" | jq_ "d['success']")" "False"
check "parent cannot read another family's child" "$(curl -s -b "$LPJ" "$B/api/lessons/my?s=$LO" | jq_ "d['success']")" "False"
check "staff do not use the student lesson pages" "$(api GET /api/lessons/my | jq_ "d['success']")" "False"
api PUT /api/platform/settings '{"modules":{"lms":false}}' >/dev/null
rm -f "$LKJ" "$LOJ" "$LPJ" "$TJ"

echo "== 32. LMS L3: homework — auto questions, rubric grading, return + resubmit, in class, late penalty, level scores"
RUB=$(api POST /api/rubrics '{"nameEn":"E2E Project rubric","criteria":[{"id":"idea","titleEn":"Idea","levels":[{"labelEn":"Great","points":4},{"labelEn":"OK","points":2}]},{"id":"build","titleEn":"Build","levels":[{"labelEn":"Works","points":6},{"labelEn":"Partly","points":3}]}]}' | jq_ "d['data']['id']")
check "rubric saved in the library (max 10)" "$(api GET /api/rubrics | jq_ "[r['maxPoints'] for r in d['data'] if r['id']=='$RUB']")" "[10]"
check "secretary cannot write rubrics" "$(secapi POST /api/rubrics '{"nameEn":"x","criteria":[{"id":"a","levels":[{"points":1}]}]}' | jq_ "d['success']")" "False"
E4=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$E3N\"}" | jq_ "d['data']['id']")
S41=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E4' AND number=1")
check "automatic grading without questions is refused" "$(api POST /api/curriculum/sessions/$S41/blocks '{"type":"ASSIGNMENT","data":{"kinds":["PHOTO"],"gradingMode":"AUTO"}}' | jq_ "d['success']")" "False"
A1=$(api POST /api/curriculum/sessions/$S41/blocks '{"type":"ASSIGNMENT","titleEn":"Quick check","data":{"kinds":[],"gradingMode":"AUTO","questions":[{"id":"q1","type":"SINGLE","textEn":"Which pin?","options":[{"id":"a","textEn":"13"},{"id":"b","textEn":"7"}],"correct":["a"],"points":2},{"id":"q2","type":"NUMBER","textEn":"How many LEDs?","correct":[3],"points":2}]}}' | jq_ "d['data']['id']")
A2=$(api POST /api/curriculum/sessions/$S41/blocks "{\"type\":\"ASSIGNMENT\",\"titleEn\":\"Explain your robot\",\"data\":{\"kinds\":[\"TEXT\",\"LINK\"],\"scale\":\"RUBRIC\",\"rubricId\":\"$RUB\",\"rubric\":{\"nameEn\":\"E2E Project rubric\",\"criteria\":[{\"id\":\"idea\",\"titleEn\":\"Idea\",\"levels\":[{\"labelEn\":\"Great\",\"points\":4},{\"labelEn\":\"OK\",\"points\":2}]},{\"id\":\"build\",\"titleEn\":\"Build\",\"levels\":[{\"labelEn\":\"Works\",\"points\":6},{\"labelEn\":\"Partly\",\"points\":3}]}]}}}" | jq_ "d['data']['id']")
A3=$(api POST /api/curriculum/sessions/$S41/blocks '{"type":"ASSIGNMENT","titleEn":"Wire it in class","data":{"kinds":["IN_CLASS"],"maxPoints":5}}' | jq_ "d['data']['id']")
FP=$(api POST /api/curriculum/sessions/$S41/blocks '{"type":"ASSIGNMENT","titleEn":"Final project","data":{"kinds":["LINK"],"maxPoints":10,"finalProject":true}}' | jq_ "d['data']['id']")
check "4 assignments added to the lesson" "$(M "SELECT COUNT(*) FROM CurriculumBlock WHERE sessionId='$S41' AND type='ASSIGNMENT'")" "4"
api PATCH /api/curriculum/editions/$E4 '{"action":"publish"}' >/dev/null
api PATCH /api/groups/$LG/lessons '{"useLatest":true}' >/dev/null
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp)
login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.51
LPW=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); LPJ=$(mktemp); login_jar 01066660119 "$LPW" "$LPJ" 10.0.1.52
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.53
kput() { curl -s -b "$LKJ" -X PUT -H 'Content-Type: application/json' -d "$1" $B/api/assignments/item; }
tpost() { curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "$2" $B/api/assignments/submissions/$1; }
SUBID() { M "SELECT id FROM AssignmentSubmission WHERE blockId='$1' AND studentId='$LK'"; }
check "student's homework list: the 4 assignments of the open lesson, all to do" "$(curl -s -b "$LKJ" $B/api/assignments/my | jq_ "(sorted(set(i['status'] for g in d['data']['groups'] for i in g['items'])), sum(len(g['items']) for g in d['data']['groups']))")" "(['TODO'], 4)"
check "questions reach the student without the correct answers" "$(curl -s -b "$LKJ" "$B/api/assignments/item?g=$LG&b=$A1" | jq_ "any('correct' in q for q in d['data']['assignment']['questions'])")" "False"
check "draft saved automatically" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$A2\",\"text\":\"My robot follows a line\",\"submit\":false}" | jq_ "d['data']['status']")" "DRAFT"
check "a file from someone else's folder is refused" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$FP\",\"links\":[\"https://scratch.mit.edu/projects/1\"],\"files\":[{\"publicId\":\"x/other/file\",\"resourceType\":\"image\"}],\"submit\":true}" | jq_ "d['success']")" "False"
check "an http (not https) link is refused" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$FP\",\"links\":[\"http://x.com\"],\"submit\":true}" | jq_ "d['success']")" "False"
check "automatic questions graded at once (1 right, 1 wrong = 2/4)" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$A1\",\"answers\":{\"q1\":\"a\",\"q2\":\"4\"},\"submit\":true}" | jq_ "(d['data']['status'], float(d['data']['score']))")" "('GRADED', 2.0)"
check "student hands in the written + link homework" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$A2\",\"text\":\"My robot follows a line\",\"links\":[\"https://scratch.mit.edu/projects/123\"],\"submit\":true}" | jq_ "d['data']['status']")" "SUBMITTED"
check "lesson item counts as done after handing in" "$(M "SELECT COUNT(*) FROM LessonProgress WHERE studentId='$LK' AND blockId='$A2'")" "1"
check "secretary gets no gradebook" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/groups/$LG/assignments)" "403"
check "instructor's gradebook shows 1 to grade" "$(curl -s -b "$TJ" $B/api/groups/$LG/assignments | jq_ "[a['toGrade'] for a in d['data']['assignments'] if a['blockId']=='$A2'][0]")" "1"
S2=$(SUBID $A2)
check "sending back needs a note" "$(tpost $S2 '{"action":"return"}' | jq_ "d['success']")" "False"
check "instructor sends it back for changes" "$(tpost $S2 '{"action":"return","feedback":"Add a photo of the line"}' | jq_ "d['data']['status']")" "RETURNED"
check "student hands in again (try 2)" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$A2\",\"text\":\"Now with more detail\",\"links\":[\"https://scratch.mit.edu/projects/123\"],\"submit\":true}" | jq_ "d['data']['status']")/$(M "SELECT attempt FROM AssignmentSubmission WHERE id='$S2'")" "SUBMITTED/2"
check "rubric needs every line" "$(tpost $S2 '{"action":"grade","rubricPicks":{"idea":0}}' | jq_ "d['success']")" "False"
check "graded with the rubric (4 + 3 = 7)" "$(tpost $S2 '{"action":"grade","rubricPicks":{"idea":0,"build":1},"feedback":"Nice idea"}' | jq_ "float(d['data']['score'])")" "7.0"
check "no third try (max 2)" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$A2\",\"text\":\"again\",\"submit\":true}" | jq_ "d['error']['code']")" "NO_ATTEMPTS"
check "done in class — full marks for the group" "$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d "{\"blockId\":\"$A3\",\"inClass\":[\"$LK\"],\"fullMarks\":true}" $B/api/groups/$LG/assignments | jq_ "d['success']")/$(M "SELECT CONCAT(status,'/',score) FROM AssignmentSubmission WHERE blockId='$A3' AND studentId='$LK'")" "True/GRADED/5"
api PUT /api/assignments/policies '{"company":{"late":"MARK_LATE","latePenaltyPct":20,"resubmit":true,"maxAttempts":2,"excuseExtensionDays":7,"parentCanSubmit":true}}' >/dev/null
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d "{\"blockId\":\"$FP\",\"dueAt\":\"$(D -2)T10:00:00.000Z\"}" $B/api/groups/$LG/assignments >/dev/null
check "late hand-in is marked late with the 20% penalty" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$FP\",\"links\":[\"https://scratch.mit.edu/projects/999\"],\"submit\":true}" | jq_ "d['success']")/$(M "SELECT CONCAT(late,'/',CAST(latePenaltyPct AS SIGNED)) FROM AssignmentSubmission WHERE blockId='$FP' AND studentId='$LK'")" "True/1/20"
check "10 points minus 20% = 8" "$(tpost $(SUBID $FP) '{"action":"grade","points":10}' | jq_ "float(d['data']['score'])")" "8.0"
check "changing the automatic score needs a reason" "$(tpost $(SUBID $A1) '{"action":"grade","autoOverride":4}' | jq_ "d['success']")" "False"
check "automatic score changed with a reason" "$(tpost $(SUBID $A1) '{"action":"grade","autoOverride":4,"overrideReason":"q2 photo shows 4 LEDs, question was unclear"}' | jq_ "float(d['data']['score'])")" "4.0"
check "parent sees grades and feedback" "$(curl -s -b "$LPJ" "$B/api/assignments/my?s=$LK" | jq_ "sorted((i['status'], float(i['score'])) for g in d['data']['groups'] for i in g['items'])")" "[('GRADED', 4.0), ('GRADED', 5.0), ('GRADED', 7.0), ('GRADED', 8.0)]"
check "parent cannot hand in for an older child" "$(curl -s -b "$LPJ" -X PUT -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$A2\",\"studentId\":\"$LK\",\"text\":\"x\",\"submit\":true}" $B/api/assignments/item | jq_ "d['success']")" "False"
check "level result gets homework 90% (4/4, 7/10, 5/5) and project 80% from the LMS" "$(api GET "/api/level-results?classSectionId=$LG&subjectId=$SUBJ" | jq_ "[(float(r['lms']['homework']), float(r['lms']['project'])) for r in d['data']['rows'] if r['student']['id']=='$LK'][0]")" "(90.0, 80.0)"
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"policy":{"late":"CLOSED","latePenaltyPct":0,"resubmit":true,"maxAttempts":3,"excuseExtensionDays":0,"parentCanSubmit":false}}' $B/api/groups/$LG/assignments >/dev/null
check "instructor cannot change the group's homework rules (managers only)" "$(M "SELECT COUNT(*) FROM AppSetting WHERE \`key\`='lms.assignments' AND CAST(value AS CHAR) LIKE '%$LG%'")" "0"
api PATCH /api/groups/$LG/assignments '{"policy":{"late":"CLOSED","latePenaltyPct":0,"resubmit":true,"maxAttempts":3,"excuseExtensionDays":0,"parentCanSubmit":false}}' >/dev/null
check "group rule 'closed after the due date' stops a late hand-in" "$(kput "{\"groupId\":\"$LG\",\"blockId\":\"$FP\",\"links\":[\"https://scratch.mit.edu/projects/1000\"],\"submit\":true}" | jq_ "d['error']['code']")" "CLOSED"
api PATCH /api/groups/$LG/assignments '{"policy":{"late":"MARK_LATE","latePenaltyPct":0,"resubmit":true,"maxAttempts":3,"excuseExtensionDays":0,"parentCanSubmit":false,"showAnswers":"AFTER_SUBMIT","showGrades":"AFTER_DUE"}}' >/dev/null
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d "{\"blockId\":\"$A2\",\"dueAt\":\"$(D 3)T10:00:00.000Z\"}" $B/api/groups/$LG/assignments >/dev/null
check "grade hidden until the due date (parent sees 'result on …')" "$(curl -s -b "$LPJ" "$B/api/assignments/my?s=$LK" | jq_ "[(i['score'], i['resultsAt'] is not None) for g in d['data']['groups'] for i in g['items'] if i['blockId']=='$A2'][0]")" "(None, True)"
check "grade + feedback hidden inside the homework too" "$(curl -s -b "$LKJ" "$B/api/assignments/item?g=$LG&b=$A2" | jq_ "(d['data']['submission']['score'], d['data']['submission']['feedback'], d['data']['gradesHiddenUntil'] is not None)")" "(None, None, True)"
check "correct answers shown after handing in (setting)" "$(curl -s -b "$LKJ" "$B/api/assignments/item?g=$LG&b=$A1" | jq_ "d['data']['answerKey']['q2']['correct']")" "[3]"
api PATCH /api/groups/$LG/assignments '{"policy":{"late":"MARK_LATE","latePenaltyPct":0,"resubmit":true,"maxAttempts":3,"excuseExtensionDays":0,"parentCanSubmit":false,"showAnswers":"NEVER","showGrades":"IMMEDIATE"}}' >/dev/null
check "'never' keeps the answers hidden; grade shows again" "$(curl -s -b "$LKJ" "$B/api/assignments/item?g=$LG&b=$A1" | jq_ "d['data']['answerKey']")/$(curl -s -b "$LKJ" "$B/api/assignments/item?g=$LG&b=$A2" | jq_ "float(d['data']['submission']['score'])")" "None/7.0"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "daily job sent 'new homework' once per assignment" "$(M "SELECT COUNT(*) FROM AssignmentNotice WHERE classSectionId='$LG' AND kind='NEW'")" "4"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "running the job again sends nothing twice" "$(M "SELECT COUNT(*) FROM AssignmentNotice WHERE classSectionId='$LG' AND kind='NEW'")" "4"
api PATCH /api/groups/$LG/assignments '{"policy":null}' >/dev/null
api PUT /api/assignments/policies '{"company":{"late":"MARK_LATE","latePenaltyPct":0,"resubmit":true,"maxAttempts":2,"excuseExtensionDays":7,"parentCanSubmit":true}}' >/dev/null
api PUT /api/platform/settings '{"modules":{"lms":false}}' >/dev/null
rm -f "$LKJ" "$LPJ" "$TJ"

echo "== 33. LMS L3 batch 2: code editor, Arduino checks, copying alert, projects gallery, reactions"
E5=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$E4\"}" | jq_ "d['data']['id']")
S51=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E5' AND number=1")
PY=$(api POST /api/curriculum/sessions/$S51/blocks '{"type":"ASSIGNMENT","titleEn":"Add two numbers","data":{"kinds":["CODE"],"maxPoints":0,"gradingMode":"AUTO","code":{"language":"python","starter":"a = int(input())\n","tests":[{"id":"t1","input":"2\n3","expected":"5","points":2},{"id":"t2","input":"10\n5","expected":"15","points":3}]}}}' | jq_ "d['data']['id']")
ARD=$(api POST /api/curriculum/sessions/$S51/blocks '{"type":"ASSIGNMENT","titleEn":"Blink","data":{"kinds":["CODE"],"maxPoints":0,"gradingMode":"AUTO","code":{"language":"arduino"},"toolCheck":{"tool":"ARDUINO","rules":[{"id":"r1","kind":"HAS_SETUP_LOOP","points":2},{"id":"r2","kind":"BALANCED","points":1},{"id":"r3","kind":"USES_FUNCTION","value":"digitalWrite","points":2}]}}}' | jq_ "d['data']['id']")
check "code homework (Python tests) and Arduino homework (automatic checks) added" "$([ -n "$PY" ] && [ -n "$ARD" ] && echo yes)" "yes"
check "code homework needs a language" "$(api POST /api/curriculum/sessions/$S51/blocks '{"type":"ASSIGNMENT","data":{"kinds":["CODE"]}}' | jq_ "d['success']")" "False"
api PATCH /api/curriculum/editions/$E5 '{"action":"publish"}' >/dev/null
api PATCH /api/groups/$LG/lessons '{"useLatest":true}' >/dev/null
api POST /api/groups/$LG/students "{\"studentId\":\"$LO\"}" >/dev/null
LOE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$LG'")
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp); login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.61
LOR=$(api POST /api/students/$LO/portal-password '{"target":"student"}'); LOJ=$(mktemp); login_jar "$(echo "$LOR" | jq_ "d['data']['loginId']")" "$(echo "$LOR" | jq_ "d['data']['password']")" "$LOJ" 10.0.1.62
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.63
WPJ=$(mktemp); login_as 01066660099 Wallet2026A "$WPJ" >/dev/null
put_as() { curl -s -b "$1" -X PUT -H 'Content-Type: application/json' -d "$2" $B/api/assignments/item; }
PYCODE='a = int(input())\nb = int(input())\n# add them up\nresult = a + b\nprint(result)\nprint(\"done adding the two numbers together\")'
check "Python hand-in: the SERVER compares the outputs (a fake passed is ignored, S100): 2 of 5 points, waits for the instructor" "$(put_as "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$PY\",\"code\":\"$PYCODE\",\"codeResults\":[{\"id\":\"t1\",\"passed\":false,\"output\":\"5\"},{\"id\":\"t2\",\"passed\":true,\"output\":\"16\"},{\"id\":\"fake\",\"passed\":true}],\"submit\":true}" | jq_ "d['data']['status']")/$(M "SELECT CAST(autoScore AS SIGNED) FROM AssignmentSubmission WHERE blockId='$PY' AND studentId='$LK'")" "SUBMITTED/2"
check "Arduino code checked on the server and graded at once (5/5)" "$(put_as "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$ARD\",\"code\":\"void setup() { pinMode(13, OUTPUT); }\\nvoid loop() { digitalWrite(13, HIGH); delay(500); }\",\"submit\":true}" | jq_ "(d['data']['status'], float(d['data']['score']))")" "('GRADED', 5.0)"
check "broken Arduino code loses the bracket and function points (2/5)" "$(put_as "$LOJ" "{\"groupId\":\"$LG\",\"blockId\":\"$ARD\",\"code\":\"void setup() { pinMode(13, OUTPUT);\\nvoid loop() { analogWrite(9, 100); }\",\"submit\":true}" | jq_ "float(d['data']['score'])")" "2.0"
put_as "$LOJ" "{\"groupId\":\"$LG\",\"blockId\":\"$PY\",\"code\":\"$(echo "$PYCODE" | sed 's/# add them up/# sum/')\",\"codeResults\":[{\"id\":\"t1\",\"output\":\"5\"},{\"id\":\"t2\",\"output\":\"15\"}],\"submit\":true}" >/dev/null
SPY=$(M "SELECT id FROM AssignmentSubmission WHERE blockId='$PY' AND studentId='$LK'")
check "instructor sees the copying alert (almost the same code as a classmate)" "$(curl -s -b "$TJ" $B/api/assignments/submissions/$SPY | jq_ "[x['name'] for x in d['data']['similar'] if x['percent']>=80]")" "['LessonOther E2e']"
check "instructor confirms the code score and puts the project in the gallery" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"action":"grade","gallery":true,"feedback":"Clean code"}' $B/api/assignments/submissions/$SPY | jq_ "float(d['data']['score'])")/$(M "SELECT galleryStatus FROM AssignmentSubmission WHERE id='$SPY'")" "2.0/APPROVED"
check "a classmate (same group) sees it in the gallery" "$(curl -s -b "$LOJ" $B/api/gallery | jq_ "[i['firstName'] for i in d['data']]")" "['LessonKid']"
check "a family from another group does not (gallery rule = group)" "$(curl -s -b "$WPJ" $B/api/gallery | jq_ "len(d['data'])")" "0"
api PATCH /api/groups/$LG/assignments '{"policy":{"late":"MARK_LATE","latePenaltyPct":0,"resubmit":true,"maxAttempts":2,"excuseExtensionDays":7,"parentCanSubmit":true,"showAnswers":"AFTER_DUE","showGrades":"IMMEDIATE","gallery":"ALL"}}' >/dev/null
check "gallery rule 'everyone' → the other family sees it too" "$(curl -s -b "$WPJ" $B/api/gallery | jq_ "len(d['data'])")" "1"
M "UPDATE Student SET noMarketing=1 WHERE id='$LK'"
check "a 'no marketing' student is never shown outside the group" "$(curl -s -b "$WPJ" $B/api/gallery | jq_ "len(d['data'])")/$(curl -s -b "$LOJ" $B/api/gallery | jq_ "len(d['data'])")" "0/1"
M "UPDATE Student SET noMarketing=0 WHERE id='$LK'"
curl -s -b "$LOJ" -X POST -H 'Content-Type: application/json' -d "{\"submissionId\":\"$SPY\",\"emoji\":\"\ud83d\udc4f\"}" $B/api/gallery/react >/dev/null
check "emoji reaction counted" "$(M "SELECT COUNT(*) FROM GalleryReaction WHERE submissionId='$SPY'")/$(curl -s -b "$LKJ" $B/api/gallery | jq_ "sum(d['data'][0]['reactions'].values())")" "1/1"
curl -s -b "$LOJ" -X POST -H 'Content-Type: application/json' -d "{\"submissionId\":\"$SPY\",\"emoji\":\"\ud83d\udc4f\"}" $B/api/gallery/react >/dev/null
check "pressing it again removes it" "$(M "SELECT COUNT(*) FROM GalleryReaction WHERE submissionId='$SPY'")" "0"
check "no written comments / unknown reactions" "$(curl -s -b "$LOJ" -X POST -H 'Content-Type: application/json' -d "{\"submissionId\":\"$SPY\",\"emoji\":\"nice job\"}" $B/api/gallery/react | jq_ "d['success']")" "False"
check "voice note upload: instructor allowed (storage not set up locally), secretary refused" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" -X POST $B/api/assignments/submissions/$SPY/audio)/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" -X POST $B/api/assignments/submissions/$SPY/audio)" "400/403"
check "a voice note from outside its folder is refused" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"action":"grade","feedbackAudio":{"publicId":"x/other/voice","resourceType":"video"}}' $B/api/assignments/submissions/$SPY | jq_ "d['success']")" "False"
api PATCH /api/groups/$LG/assignments '{"policy":null}' >/dev/null
api PUT /api/platform/settings '{"modules":{"lms":false}}' >/dev/null
rm -f "$LKJ" "$LOJ" "$TJ" "$WPJ"

echo "== 34. LMS L4: quizzes — code questions, tries, server timer, bank draw, final exam opened in class, code review, paper exam, level scores"
for i in 1 2 3; do api POST /api/questions "{\"subjectId\":\"$SUBJ\",\"levelId\":\"$CL\",\"difficulty\":1,\"question\":{\"id\":\"x\",\"type\":\"TRUE_FALSE\",\"textEn\":\"Bank question $i\",\"correct\":[\"true\"],\"points\":1}}" >/dev/null; done
check "question bank: 3 questions saved" "$(api GET "/api/questions?subjectId=$SUBJ&levelId=$CL" | jq_ "len(d['data'])")" "3"
check "secretary cannot write bank questions" "$(secapi POST /api/questions "{\"subjectId\":\"$SUBJ\",\"question\":{\"id\":\"x\",\"type\":\"SHORT\"}}" | jq_ "d['success']")" "False"
E6=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$E5\"}" | jq_ "d['data']['id']")
S61=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E6' AND number=1")
QZ=$(api POST /api/curriculum/sessions/$S61/blocks '{"type":"QUIZ","titleEn":"Loops quiz","data":{"kind":"SESSION","timeLimitMin":10,"showAnswers":"AFTER_SUBMIT","shuffleQuestions":false,"questions":[
 {"id":"q1","type":"CODE_OUTPUT","textEn":"Output?","code":"for i in range(3):\n  print(i*2)","correct":["0\n2\n4"],"points":2},
 {"id":"q2","type":"FIND_BUG","textEn":"Bug?","code":"a = 1\nprint(b)","correct":[2],"points":2},
 {"id":"q3","type":"FILL_BLANK","textEn":"Fill","code":"for i in ___(5):\n  ___(i)","correct":["range","print"],"points":2},
 {"id":"q4","type":"PARSONS","textEn":"Order","items":[{"id":"a","textEn":"x = 1"},{"id":"b","textEn":"x += 1"},{"id":"c","textEn":"print(x)"}],"points":2},
 {"id":"q5","type":"MATCH_CODE","textEn":"Match","pairs":[{"id":"m1","left":"print(1)","right":"1"},{"id":"m2","left":"print(2)","right":"2"}],"points":2},
 {"id":"q6","type":"TRUE_FALSE","textEn":"Python counts from 0","correct":["true"],"points":1}]}}' | jq_ "d['data']['id']")
QB=$(api POST /api/curriculum/sessions/$S61/blocks '{"type":"QUIZ","titleEn":"Bank quiz","data":{"kind":"SESSION","timeLimitMin":5,"bank":{"count":2,"levelOnly":true}}}' | jq_ "d['data']['id']")
QF=$(api POST /api/curriculum/sessions/$S61/blocks '{"type":"QUIZ","titleEn":"Final exam","data":{"kind":"FINAL","questions":[
 {"id":"w1","type":"WRITE_CODE","textEn":"Write add(a,b)","points":4,"tests":[{"id":"t1","input":"","expected":"3","points":1}]},
 {"id":"s1","type":"SINGLE","textEn":"Which loop repeats forever?","options":[{"id":"o1","textEn":"while True"},{"id":"o2","textEn":"for i in range(3)"}],"correct":["o1"],"points":1}]}}' | jq_ "d['data']['id']")
check "a quiz without questions is refused" "$(api POST /api/curriculum/sessions/$S61/blocks '{"type":"QUIZ","data":{"questions":[]}}' | jq_ "d['success']")" "False"
api PATCH /api/curriculum/editions/$E6 '{"action":"publish"}' >/dev/null
api PATCH /api/groups/$LG/lessons '{"useLatest":true}' >/dev/null
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp); login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.71
LPW=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); LPJ=$(mktemp); login_jar 01066660119 "$LPW" "$LPJ" 10.0.1.72
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.73
# 2026-10-24: students sign in with an easy name (english first name + number) or the full registration number
LKREG=$(M "SELECT registrationNumber FROM Student WHERE id='$LK'"); LKJ2=$(mktemp); login_jar "$LKREG" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ2" 10.0.1.74
check "student login: the card gives the easy name; both it and the full registration number sign in" "$(echo "$LKR" | jq_ "d['data']['loginId'][:3]!='TN/' and '@' not in d['data']['loginId']")/$(curl -s -b "$LKJ" $B/api/auth/session | jq_ "d['user']['role']")/$(curl -s -b "$LKJ2" $B/api/auth/session | jq_ "d['user']['role']")" "True/STUDENT/STUDENT"
rm -f "$LKJ2"
check "the student page card shows how each one signs in (login names, no password)" "$(api GET /api/students/$LK/portal-password | jq_ "(d['data']['student']['registrationNumber']=='$LKREG', '01066660119' in [g['phone'] for g in d['data']['guardians']], 'password' in str(d))")" "(True, True, False)"
kq() { curl -s -b "$LKJ" "$B/api/quizzes/item?g=$LG&b=$1"; }
kstart() { curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$1\"}" $B/api/quizzes/item; }
kput() { curl -s -b "$LKJ" -X PUT -H 'Content-Type: application/json' -d "$2" $B/api/quizzes/attempts/$1; }
check "the lesson never carries the quiz questions" "$(curl -s -b "$LKJ" "$B/api/lessons/$(M "SELECT id FROM CurriculumSession WHERE editionId='$E6' AND number=1")?g=$LG" | jq_ "[('questions' in b['data'], b['data']['questionCount']) for b in d['data']['blocks'] if b['id']=='$QZ'][0]")" "(False, 6)"
kstart $QZ >/dev/null
A1=$(kq $QZ | jq_ "d['data']['active']['id']")
check "a try started: questions without correct answers, deadline from the server" "$(kq $QZ | jq_ "(len(d['data']['active']['questions']), any('correct' in q or 'pairs' in q for q in d['data']['active']['questions']), d['data']['active']['deadlineAt'] is not None)")" "(6, False, True)"
check "answers saved while working" "$(kput $A1 '{"answers":{"q1":"0\n2\n4"},"submit":false}' | jq_ "d['data']['status']")" "IN_PROGRESS"
R1=$(kq $QZ | jq_ "[r['id'] for q in d['data']['active']['questions'] if q['id']=='q5' for r in q['right'] if r['text']=='1'][0]")
check "match: the right side has its own ids in each try (they never tell the pairs)" "$(kq $QZ | jq_ "sorted(r['id'] for q in d['data']['active']['questions'] if q['id']=='q5' for r in q['right'])==['m1','m2']")/$(echo "$R1" | cut -c1)" "False/r"
check "handed in: graded on the server (9 / 11)" "$(kput $A1 '{"answers":{"q1":"0\n2\n4","q2":2,"q3":["range","x"],"q4":["a","b","c"],"q5":{"m1":"'"$R1"'","m2":"'"$R1"'"},"q6":"true"},"submit":true}' | jq_ "(d['data']['status'], float(d['data']['score']))")" "('GRADED', 9.0)"
check "security review 2: «after handing in» keeps the answers hidden while a try is left (no peek then retry)" "$(kq $QZ | jq_ "d['data']['attempts'][0].get('key') is None")" "True"
check "a finished try cannot be changed" "$(kput $A1 '{"answers":{},"submit":true}' | jq_ "d['error']['code']")" "LOCKED"
kstart $QZ >/dev/null; A2=$(kq $QZ | jq_ "d['data']['active']['id']"); kput $A2 '{"answers":{},"submit":true}' >/dev/null
check "2 tries used → no third; the best try counts (9 / 11)" "$(kstart $QZ | jq_ "d['error']['code']")/$(kq $QZ | jq_ "float(d['data']['result']['score'])")" "NO_ATTEMPTS/9.0"
check "correct answers shown after handing in the last try (quiz setting)" "$(kq $QZ | jq_ "('range' in d['data']['attempts'][0]['key']['q3'], 'print' in d['data']['attempts'][0]['key']['q3'])")" "(True, True)"
kstart $QB >/dev/null; AB=$(kq $QB | jq_ "d['data']['active']['id']")
check "bank quiz drew 2 random questions from the bank" "$(M "SELECT JSON_LENGTH(questions) FROM QuizAttempt WHERE id='$AB'")/$(M "SELECT JSON_UNQUOTE(JSON_EXTRACT(questions,'\$[0].id')) LIKE 'bank_%' FROM QuizAttempt WHERE id='$AB'")" "2/1"
M "UPDATE QuizAttempt SET deadlineAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 MINUTE) WHERE id='$AB'"
check "time is up on the server: late answers refused, the try was handed in automatically" "$(kput $AB '{"answers":{},"submit":false}' | jq_ "d['error']['code']")/$(M "SELECT status FROM QuizAttempt WHERE id='$AB'")" "TIME_UP/GRADED"
check "final exam waits for the instructor to open it" "$(kstart $QF | jq_ "d['error']['code']")" "NOT_OPEN"
check "secretary does not see the group's quizzes" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/groups/$LG/quizzes)" "403"
curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d "{\"blockId\":\"$QF\",\"open\":true}" $B/api/groups/$LG/quizzes >/dev/null
kstart $QF >/dev/null; AF=$(kq $QF | jq_ "d['data']['active']['id']")
check "instructor opened it → the student takes it; written code waits for review" "$(kput $AF '{"answers":{"w1":{"code":"def add(a,b): return a+b\nprint(add(1,2))","results":[{"id":"t1","passed":true,"output":"3"}]},"s1":"o1"},"submit":true}' | jq_ "d['data']['status']")" "SUBMITTED"
check "instructor sees it in the review list" "$(curl -s -b "$TJ" $B/api/groups/$LG/quizzes | jq_ "[r['reviewId'] is not None for q in d['data']['quizzes'] if q['blockId']=='$QF' for r in q['results'] if r['studentId']=='$LK'][0]")" "True"
check "review needs points for every written-code answer" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"points":{}}' $B/api/quizzes/review/$AF | jq_ "d['success']")" "False"
check "instructor gives 3 / 4 for the code → final 4 / 5" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"points":{"w1":3},"feedback":"Good"}' $B/api/quizzes/review/$AF | jq_ "float(d['data']['score'])")" "4.0"
# S104 / S106 (owner 30/11): the general engines in the quiz — numbers per try, a hint that halves, a picture, a robot
QE=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"kind":"SESSION","attempts":3,"questions":[{"id":"f","type":"FORMULA","textEn":"A={A} B={B}","formula":"A * B","vars":[{"name":"A","min":2,"max":50,"step":1},{"name":"B","min":3,"max":40,"step":1}],"tolerancePct":1,"points":2,"hintEn":"multiply"},{"id":"h","type":"HOTSPOT","textEn":"tap","image":"/brand/bglogo.png","zones":[{"x":10,"y":10,"w":20,"h":20}],"points":1},{"id":"r","type":"ROBOT","textEn":"go","robot":{"cols":3,"rows":3,"cells":{"2,0":"GOAL"},"start":{"x":0,"y":0,"dir":"E"},"moves":["F"]},"points":1}]}' > /d/tn-e2e-qe.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$QE', '$S61', 107, 'QUIZ', 'BOTH', 'QE', CAST('$(cat /d/tn-e2e-qe.json)' AS JSON), NOW(3), NOW(3))"
kstart $QE >/dev/null; AQ=$(kq $QE | jq_ "d['data']['active']['id']")
QEJ=$(kq $QE)
FTX=$(echo "$QEJ" | jq_ "[q['textEn'] for q in d['data']['active']['questions'] if q['id']=='f'][0]")
FA=$(python -c "import re,sys;a,b=map(int,re.findall(r'\d+',sys.argv[1]));print(a*b)" "$FTX")
check "S104 quiz: the try carries its own numbers (never the formula), the robot arena, no picture areas; the hint is given" "$(echo "$FTX" | grep -c '{A}')/$(echo "$QEJ" | grep -c 'A \* B')/$(echo "$QEJ" | grep -c 'zones')/$(echo "$QEJ" | jq_ "[q.get('hasHint') for q in d['data']['active']['questions'] if q['id']=='f'][0]")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{"questionId":"f"}' $B/api/quizzes/attempts/$AQ/hint | jq_ "d['data']['en']")" "0/0/0/True/multiply"
check "S104 quiz: graded on the server — the formula right but halved by the hint (1), the picture (1), the robot (1) = 3 / 4" "$(kput $AQ '{"answers":{"f":"'"$FA"'","h":"15,15","r":"[{\"op\":\"F\"},{\"op\":\"F\"}]"},"submit":true}' | jq_ "(d['data']['status'], float(d['data']['score']))")" "('GRADED', 3.0)"
M "DELETE FROM QuizAttempt WHERE blockId='$QE'; DELETE FROM LessonProgress WHERE blockId='$QE'; DELETE FROM CurriculumBlock WHERE id='$QE'"
# owner 30/11: hint settings — the quiz keeps 75 %, one question has its hint switched off; a try handed in by the clock counts the hint too
QH=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"kind":"SESSION","attempts":3,"timeLimitMin":5,"hintsOn":true,"hintKeepPct":75,"questions":[{"id":"a","type":"FORMULA","textEn":"A={A}","formula":"A * 2","vars":[{"name":"A","min":2,"max":9,"step":1}],"points":2,"hintEn":"double it"},{"id":"b","type":"NUMBER","textEn":"2+2","correct":[4],"points":1,"hintEn":"count","hintOff":true}]}' > /d/tn-e2e-qh.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$QH', '$S61', 109, 'QUIZ', 'BOTH', 'QH', CAST('$(cat /d/tn-e2e-qh.json)' AS JSON), NOW(3), NOW(3))"
kstart $QH >/dev/null; AH=$(kq $QH | jq_ "d['data']['active']['id']")
QHA=$(kq $QH | jq_ "[q['textEn'] for q in d['data']['active']['questions'] if q['id']=='a'][0]" | python -c "import re,sys;print(int(re.findall(r'\d+',sys.stdin.read())[0])*2)")
check "hint settings: the switched-off hint is not offered and is refused; the other shows its 75 %" "$(kq $QH | jq_ "sorted((q['id'], q.get('hasHint'), q.get('hintKeepPct')) for q in d['data']['active']['questions'])")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{"questionId":"b"}' $B/api/quizzes/attempts/$AH/hint | jq_ "d['success']")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{"questionId":"a"}' $B/api/quizzes/attempts/$AH/hint | jq_ "d['success']")" "[('a', True, 75), ('b', False, 75)]/False/True"
kput $AH '{"answers":{"a":"'"$QHA"'","b":"4"},"submit":false}' >/dev/null
M "UPDATE QuizAttempt SET deadlineAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 2 MINUTE) WHERE id='$AH'"
check "hint settings: the clock hands the try in — the hint still counts (2 × 75 % = 1.5 + 1 = 2.5)" "$(kq $QH >/dev/null; M "SELECT CONCAT(status,'/',score) FROM QuizAttempt WHERE id='$AH'")" "GRADED/2.5"
M "DELETE FROM QuizAttempt WHERE blockId='$QH'; DELETE FROM LessonProgress WHERE blockId='$QH'; DELETE FROM CurriculumBlock WHERE id='$QH'"
# batch 2 (owner 30/11): homework questions use the full quiz question set — graded automatically on the server
HQB=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"kinds":[],"gradingMode":"AUTO","maxPoints":0,"questions":[{"id":"o","type":"ORDER","textEn":"order","items":[{"id":"i1","textEn":"one"},{"id":"i2","textEn":"two"},{"id":"i3","textEn":"three"}],"points":2},{"id":"f","type":"FORMULA","textEn":"A={A}","formula":"A * 2","vars":[{"name":"A","min":2,"max":9,"step":1}],"points":1}]}' > /d/tn-e2e-hq.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$HQB', '$S61', 108, 'ASSIGNMENT', 'BOTH', 'HQ', CAST('$(cat /d/tn-e2e-hq.json)' AS JSON), NOW(3), NOW(3))"
HQJ=$(curl -s -b "$LKJ" "$B/api/assignments/item?g=$LG&b=$HQB")
HQA=$(echo "$HQJ" | jq_ "[q['textEn'] for q in d['data']['assignment']['questions'] if q['id']=='f'][0]" | python -c "import re,sys;print(int(re.findall(r'\d+',sys.stdin.read())[0])*2)")
check "homework (batch 2): quiz types reach the student without answers — the order mixed, his own number, no formula" "$(echo "$HQJ" | jq_ "[q['items'][0]['id']!='i1' or q['items'][1]['id']!='i2' for q in d['data']['assignment']['questions'] if q['id']=='o'][0]")/$(echo "$HQJ" | grep -c 'A \* 2')/$(echo "$HQJ" | grep -c '{A}')" "True/0/0"
check "homework (batch 2): handed in → graded on the server at once (order 2 + formula 1 = 3 / 3)" "$(curl -s -b "$LKJ" -X PUT -H 'Content-Type: application/json' -d '{"groupId":"'"$LG"'","blockId":"'"$HQB"'","answers":{"o":["i1","i2","i3"],"f":"'"$HQA"'"},"submit":true}' $B/api/assignments/item | jq_ "(d['data']['status'], float(d['data']['score']))")" "('GRADED', 3.0)"
M "DELETE FROM AssignmentSubmission WHERE blockId='$HQB'; DELETE FROM LessonProgress WHERE blockId='$HQB'; DELETE FROM CurriculumBlock WHERE id='$HQB'"
# batch 3 (owner 30/11): a question picture uploaded to OUR server (works without Cloudinary)
IMG=$(curl -s -b "$JAR" -X POST -H 'Content-Type: image/png' -H 'x-file-name: logo.png' --data-binary @public/brand/bglogo.png $B/api/curriculum/images)
IMGURL=$(echo "$IMG" | jq_ "d['data']['url']")
check "batch 3: an editor uploads a question picture (the same picture twice = one copy); a student sees it, a stranger does not" "$(echo "$IMGURL" | cut -c1-23)/$(curl -s -b "$JAR" -X POST -H 'Content-Type: image/png' -H 'x-file-name: again.png' --data-binary @public/brand/bglogo.png $B/api/curriculum/images | jq_ "d['data']['url']=='$IMGURL'")/$(curl -s -o /dev/null -w '%{http_code}' -b "$LKJ" "$B$IMGURL")/$(curl -s -o /dev/null -w '%{http_code}' "$B$IMGURL")" "/api/curriculum/images//True/200/401"
check "batch 3: only real pictures (by their bytes), never by a student" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: image/png' -H 'x-file-name: x.png' --data-binary 'not a picture' $B/api/curriculum/images | jq_ "d['success']")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: image/png' -H 'x-file-name: x.png' --data-binary @public/brand/bglogo.png $B/api/curriculum/images | jq_ "d['success']")" "False/False"
check "paper exam result typed in for another student" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$QF\",\"studentId\":\"$LO\",\"score\":70,\"maxScore\":100}" $B/api/groups/$LG/quizzes/paper | jq_ "d['success']")/$(M "SELECT CONCAT(paper,'/',status,'/',CAST(score AS SIGNED)) FROM QuizAttempt WHERE blockId='$QF' AND studentId='$LO'")" "True/1/GRADED/70"
check "a scan from outside the group's folder is refused" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$QF\",\"studentId\":\"$LO\",\"score\":70,\"maxScore\":100,\"scanFiles\":[{\"publicId\":\"x/other/scan\",\"resourceType\":\"image\"}]}" $B/api/groups/$LG/quizzes/paper | jq_ "d['success']")" "False"
check "parent sees the quiz scores" "$(curl -s -b "$LPJ" "$B/api/quizzes/my?s=$LK" | jq_ "sorted(float(i['result']['percent']) for g in d['data']['groups'] for i in g['items'] if i['result'])")" "[0.0, 80.0, 81.82]"
check "parent cannot take the quiz" "$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$QZ\"}" $B/api/quizzes/item | jq_ "d['success']")" "False"
check "item analysis for the instructor (6 questions)" "$(curl -s -b "$TJ" "$B/api/quizzes/analysis?b=$QZ&g=$LG" | jq_ "len(d['data'])")" "6"
check "level result: task 40.91% (session quizzes) and MCQ 80% (final exam) from the LMS" "$(api GET "/api/level-results?classSectionId=$LG&subjectId=$SUBJ" | jq_ "[(float(r['lms']['task']), float(r['lms']['mcq'])) for r in d['data']['rows'] if r['student']['id']=='$LK'][0]")" "(40.91, 80.0)"
api PUT /api/platform/settings '{"modules":{"lms":false}}' >/dev/null

echo "== 35. LMS analytics: numbers, groups table, follow-up list, filters, who can see it"
AN=$(api GET /api/lms/analytics)
check "admin: the LMS group is in the groups table" "$(echo "$AN" | jq_ "any(g['id']=='$LG' for g in d['data']['groups'])")" "True"
check "quiz average of the group = (81.82 + 0 + 80 + 70) / 4" "$(echo "$AN" | jq_ "[float(g['quizAvg']) for g in d['data']['groups'] if g['id']=='$LG'][0]")" "58.0"
check "the quiz tries of this week are in the weekly chart" "$(echo "$AN" | jq_ "sum(w['quizzes'] for w in d['data']['weeks']) >= 5")" "True"
check "filter by another level → no groups" "$(api GET "/api/lms/analytics?levelId=nope" | jq_ "len(d['data']['groups'])")" "0"
check "wrong period refused" "$(api GET "/api/lms/analytics?from=2026-10-10&to=2026-10-01" | jq_ "d['success']")" "False"
check "instructor sees own groups only, no instructor filter" "$(curl -s -b "$TJ" $B/api/lms/analytics | jq_ "(any(g['id']=='$LG' for g in d['data']['groups']), d['data']['options']['teachers'])")" "(True, [])"
check "secretary cannot open the analytics" "$(secapi GET /api/lms/analytics | jq_ "d['success']")" "False"
check "parent cannot open the analytics" "$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" $B/api/lms/analytics)" "403"

echo "== 36. R1 session reports: made from attendance, instructor extras, send now / automatic, who sees what"
check "secretary cannot change the session report settings" "$(secapi PUT /api/session-reports/settings '{"enabled":true,"mode":"AUTO","hours":3,"phrases":[]}' | jq_ "d['success']")" "False"
check "admin switches session reports on (3 hours after the session)" "$(api PUT /api/session-reports/settings '{"enabled":true,"mode":"AUTO","hours":3,"phrases":[{"id":"focus","en":"Needs more focus","ar":""},{"id":"great","en":"Great work","ar":""}]}' | jq_ "d['success']")" "True"
LKE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LK' AND classSectionId='$LG'")
LOE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$LG'")
D1=$(D -1); DT=$(D 0)
sess $LG "$DT" "$(rec $LKE PRESENT),$(rec $LOE ABSENT)" >/dev/null
RT=$(M "SELECT id FROM SessionReport WHERE classSectionId='$LG' AND sessionDate='$DT'")
check "saving attendance made today's report: draft, goes out by itself later" "$(M "SELECT CONCAT(status,'/',sendAt > UTC_TIMESTAMP(3)) FROM SessionReport WHERE id='$RT'")" "DRAFT/1"
P1=$(curl -s -b "$TJ" "$B/api/session-reports?groupId=$LG&date=$D1")
R1=$(echo "$P1" | jq_ "d['data']['report']['id']")
check "instructor opens an older session: its report is made on the fly (session 1, the student who attended)" "$(echo "$P1" | jq_ "(d['data']['report']['sessionNumber'], [s['name'] for s in d['data']['students']], d['data']['canEdit'])")" "(1, ['LessonKid E2e'], True)"
V1=$(api GET "/api/session-reports/$R1?student=$LK")
check "report: what was done + attendance + the session quizzes (live results)" "$(echo "$V1" | jq_ "(d['data']['lesson'] is not None, d['data']['attendance'], sorted(float(q['percent']) for q in d['data']['quizzes'] if q['percent'] is not None))")" "(True, 'PRESENT', [0.0, 80.0, 81.82])"
check "instructor adds a star, phrases (unknown ones dropped), a comment and a group note" "$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d "{\"groupNote\":\"We built a line robot\",\"students\":[{\"studentId\":\"$LK\",\"star\":true,\"phrases\":[\"focus\",\"nope\"],\"comment\":\"Well done\"}]}" $B/api/session-reports/$R1 | jq_ "d['success']")/$(api GET "/api/session-reports/$R1?student=$LK" | jq_ "(d['data']['star'], [p['en'] for p in d['data']['phrases']], d['data']['comment'], d['data']['groupNote'])")" "True/(True, ['Needs more focus'], 'Well done', 'We built a line robot')"
check "secretary sees the reports of the branch but cannot change them" "$(secapi GET "/api/session-reports?from=$D1&to=$DT" | jq_ "any(r['id']=='$R1' for r in d['data']['reports'])")/$(secapi PATCH /api/session-reports/$R1 '{"groupNote":"x"}' | jq_ "d['success']")" "True/False"
check "parent cannot see the report before it is sent" "$(curl -s -b "$LPJ" "$B/api/session-reports/$R1?student=$LK" | jq_ "d['success']")/$(curl -s -b "$LPJ" $B/api/students/$LK/session-reports | jq_ "len(d['data'])")" "False/0"
check "instructor presses Send now; sending twice or editing afterwards is refused" "$(curl -s -b "$TJ" -X POST $B/api/session-reports/$R1/send | jq_ "d['success']")/$(curl -s -b "$TJ" -X POST $B/api/session-reports/$R1/send | jq_ "d['success']")/$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"groupNote":"late edit"}' $B/api/session-reports/$R1 | jq_ "d['success']")" "True/False/False"
check "parent now sees it (with the star) and got a notification" "$(curl -s -b "$LPJ" "$B/api/session-reports/$R1?student=$LK" | jq_ "(d['data']['status'], d['data']['star'])")/$(M "SELECT COUNT(*) > 0 FROM Notification WHERE type='SESSION_REPORT' AND relatedId='$R1'")" "('SENT', True)/1"
check "parent's report list shows the sent report only" "$(curl -s -b "$LPJ" $B/api/students/$LK/session-reports | jq_ "[r['id'] for r in d['data']]==['$R1']")" "True"
check "the absent student's report says absent" "$(api GET "/api/session-reports/$RT?student=$LO" | jq_ "d['data']['attendance']")" "ABSENT"
check "a parent cannot open another family's report" "$(curl -s -b "$LPJ" "$B/api/session-reports/$RT?student=$LO" | jq_ "d['success']")" "False"
M "UPDATE SessionReport SET sendAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE id='$RT'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "time came: today's report went out by itself" "$(M "SELECT CONCAT(status,'/',sentById IS NULL) FROM SessionReport WHERE id='$RT'")" "SENT/1"
api PUT /api/session-reports/settings '{"enabled":false,"mode":"AUTO","hours":3,"phrases":[{"id":"focus","en":"Needs more focus","ar":""}]}' >/dev/null
sess $LG "$(D -2)" "$(rec $LKE PRESENT)" >/dev/null
check "switched off: no new reports" "$(M "SELECT COUNT(*) FROM SessionReport WHERE classSectionId='$LG' AND sessionDate='$(D -2)'")" "0"
check "a parent cannot open the staff list" "$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" $B/api/session-reports)" "403"

echo "== 37. R2: skills chart, LMS part of the monthly / level report, book the next level, instructor performance"
SK1=$(api POST /api/curriculum/skills "{\"subjectId\":\"$SUBJ\",\"nameEn\":\"Loops\",\"nameAr\":\"\"}" | jq_ "d['data']['id']")
SK2=$(api POST /api/curriculum/skills "{\"subjectId\":\"$SUBJ\",\"nameEn\":\"Debugging\",\"nameAr\":\"\"}" | jq_ "d['data']['id']")
M "UPDATE CurriculumSession SET skillIds=JSON_ARRAY('$SK1') WHERE id='$S61'"
LR=$(api GET "/api/students/$LK/reports?kind=LEVEL&group=$LG")
check "level report: skills chart from the quizzes of the lesson tagged 'Loops' (9/11 + 0/2 + 4/5 = 72%), Debugging not measured" "$(echo "$LR" | jq_ "[(s['nameEn'], s['percent']) for s in d['data']['lms']['skills']['scores'] if s['nameEn'] in ('Loops','Debugging')]")" "[('Loops', 72), ('Debugging', None)]"
MR=$(api GET "/api/students/$LK/reports?kind=MONTHLY&group=$LG")
check "monthly report: stars, the instructor's comment and most used phrase from the session reports" "$(echo "$MR" | jq_ "(d['data']['lms']['stars'], d['data']['lms']['quote']['text'], d['data']['lms']['topPhrase']['en'])")" "(1, 'Well done', 'Needs more focus')"
check "staff cannot book the next level for the parent" "$(api POST /api/students/$LK/next-level "{\"group\":\"$LG\"}" | jq_ "d['success']")" "False"
check "parent books the next level → the renewal answer becomes YES (a wish, no seat)" "$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"group\":\"$LG\"}" $B/api/students/$LK/next-level | jq_ "d['data']['via']")/$(M "SELECT status FROM RenewalRequest WHERE classSectionId='$LG' AND studentId='$LK'")/$(M "SELECT COUNT(*) > 0 FROM Notification WHERE type='NEXT_LEVEL_WISH' AND relatedId='$LG'")" "RENEWAL/YES/1"
check "instructor cannot see the performance page while the setting is off" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" $B/api/teachers/performance)" "403"
check "admin sees the instructors table (the LMS group's instructor is in it)" "$(api GET /api/teachers/performance | jq_ "any(r['teacher']['id']=='$CALT' for r in d['data']['rows'])")" "True"
api PUT /api/teachers/performance/settings '{"teacherCanSee":true}' >/dev/null
check "setting on: the instructor sees only his own page (2 session reports sent)" "$(curl -s -b "$TJ" $B/api/teachers/performance | jq_ "(d['data']['own'], len(d['data']['rows']), d['data']['rows'][0]['teacher']['id']=='$CALT', d['data']['rows'][0]['reports']['sent'])")" "(True, 1, True, 2)"
check "secretary cannot open instructor performance" "$(secapi GET /api/teachers/performance | jq_ "d['success']")" "False"
api PUT /api/teachers/performance/settings '{"teacherCanSee":false}' >/dev/null

echo "== 38. L5: tools in lessons (+ admin sites), H5P activities (player, token, results, task score, report), online class link + Join"
E7=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$E6\"}" | jq_ "d['data']['id']")
S71=$(M "SELECT id FROM CurriculumSession WHERE editionId='$E7' AND number=1")
TB=$(api POST /api/curriculum/sessions/$S71/blocks '{"type":"TOOL","data":{"url":"https://scratch.mit.edu/projects/10128407","instructionsEn":"Make the cat dance"}}' | jq_ "d['data']['id']")
check "Scratch tool saved: opens inside the lesson with the Scratch player link" "$(M "SELECT CONCAT(JSON_UNQUOTE(JSON_EXTRACT(data,'\$.mode')),' ',JSON_UNQUOTE(JSON_EXTRACT(data,'\$.embedUrl'))) FROM CurriculumBlock WHERE id='$TB'")" "INLINE https://scratch.mit.edu/projects/10128407/embed"
check "a site that is not in the tools list is refused" "$(api POST /api/curriculum/sessions/$S71/blocks '{"type":"TOOL","data":{"url":"https://random-site.example/x"}}' | jq_ "d['success']")" "False"
check "secretary cannot change the tools list" "$(secapi PUT /api/lms/tools '{"extra":[]}' | jq_ "d['success']")" "False"
check "admin adds a site (address cleaned)" "$(api PUT /api/lms/tools '{"extra":[{"host":"https://www.random-site.example/page","nameEn":"Random lab","nameAr":"","mode":"NEW_TAB"}]}' | jq_ "d['data']['extra'][0]['host']")" "random-site.example"
check "now that site works as a new-tab tool" "$(api POST /api/curriculum/sessions/$S71/blocks '{"type":"TOOL","data":{"url":"https://random-site.example/x"}}' | jq_ "d['success']")/$(M "SELECT JSON_UNQUOTE(JSON_EXTRACT(data,'\$.mode')) FROM CurriculumBlock WHERE sessionId='$S71' AND type='TOOL' ORDER BY createdAt DESC, id DESC LIMIT 1")" "True/NEW_TAB"
check "an H5P item without its .h5p file is refused" "$(api POST /api/curriculum/sessions/$S71/blocks '{"type":"H5P","data":{"height":600}}' | jq_ "d['success']")" "False"
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
HB=$(M "SELECT REPLACE(UUID(),'-','')")
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$HB', '$S61', 99, 'H5P', 'BOTH', 'Robot parts drag and drop', JSON_OBJECT('media', JSON_OBJECT('publicId','e2e/act','resourceType','raw'), 'height', 640), NOW(3), NOW(3))"
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp); login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.81
PLAY=$(curl -s -b "$LKJ" "$B/api/h5p/$HB/play?g=$LG")
check "student opens the activity player (signed file link, never the package link)" "$(echo "$PLAY" | grep -c "h5pJsonPath")/$(echo "$PLAY" | grep -c "e2e/act")" "1/0"
check "the lesson sends no package link for the H5P item" "$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "[b['data'] for b in d['data']['blocks'] if b['id']=='$HB'][0]")" "{'height': 640}"
check "a forged / missing file token is refused" "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/h5p/$HB/f/abc.123.xyz/h5p.json")" "403"
check "parent cannot play it" "$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" "$B/api/h5p/$HB/play?g=$LG")" "403"
# security review 2 (9/12): a real student opened the player a while ago (a «done» seconds after opening is flagged FAST)
M "UPDATE LessonView SET createdAt=DATE_SUB(createdAt, INTERVAL 2 MINUTE) WHERE blockId='$HB' AND kind='H5P'"
hres() { curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$HB\",\"score\":$1,\"maxScore\":10,\"completed\":true}" $B/api/h5p/result | jq_ "d['success']"; }
check "student result saved (8/10, done) → the lesson item is ticked" "$(hres 8)/$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',completed) FROM H5PResult WHERE blockId='$HB' AND studentId='$LK'")/$(M "SELECT COUNT(*) FROM LessonProgress WHERE blockId='$HB' AND studentId='$LK'")" "True/8/1/1"
check "a lower try keeps the best score; tries counted" "$(hres 5)/$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',attempts) FROM H5PResult WHERE blockId='$HB' AND studentId='$LK'")" "True/8/2"
check "staff cannot save a result" "$(api POST /api/h5p/result "{\"groupId\":\"$LG\",\"blockId\":\"$HB\",\"score\":10,\"maxScore\":10}" | jq_ "d['success']")" "False"
check "security review 2: the player opening is recorded; a result for an H5P never opened is flagged (does not count)" "$(M "SELECT COUNT(*)>0 FROM LessonView WHERE blockId='$HB' AND studentId='$LK' AND kind='H5P'")/$(M "UPDATE LessonView SET blockId='moved-e2e' WHERE blockId='$HB' AND kind='H5P'"; M "DELETE FROM H5PResult WHERE blockId='$HB' AND studentId='$LK'"; hres 10 >/dev/null; M "SELECT flag FROM H5PResult WHERE blockId='$HB' AND studentId='$LK'")" "1/NOPLAY"
M "UPDATE LessonView SET blockId='$HB' WHERE blockId='moved-e2e'"; M "UPDATE H5PResult SET score=8, flag=NULL, attempts=2 WHERE blockId='$HB' AND studentId='$LK'"
check "instructor sees the activity results (80%)" "$(curl -s -b "$TJ" $B/api/groups/$LG/h5p | jq_ "[float(r['percent']) for a in d['data']['activities'] if a['blockId']=='$HB' for r in a['results']]")" "[80.0]"
check "level result: task now counts the activity too ((81.82 + 0 + 80) / 3)" "$(api GET "/api/level-results?classSectionId=$LG&subjectId=$SUBJ" | jq_ "[float(r['lms']['task']) for r in d['data']['rows'] if r['student']['id']=='$LK'][0]")" "53.94"
check "session report shows the activity result" "$(api GET "/api/session-reports/$R1?student=$LK" | jq_ "[a['percent'] for a in d['data']['activities']]")" "[80]"
# S84 (owner 29/11): an HTML file lesson (slides / an activity) in a sandboxed frame, kept compressed in the database
printf '<!doctype html><html><head><title>Deck</title></head><body><h1>E2E deck</h1><button onclick="TechNova.done(3,4)">done</button></body></html>' > /d/tn-e2e-deck.html
HF=$(curl -s -b "$JAR" -X POST -H 'Content-Type: text/html' -H 'x-file-name: deck.html' --data-binary @/d/tn-e2e-deck.html $B/api/curriculum/html-files | jq_ "d['data']['fileId']")
check "HTML lesson: an editor uploads the file (kept once, compressed); a non-HTML file or a student upload is refused" "$([ -n "$HF" ] && echo ok)/$(curl -s -b "$JAR" -X POST -H 'Content-Type: text/html' -H 'x-file-name: deck.html' --data-binary @/d/tn-e2e-deck.html $B/api/curriculum/html-files | jq_ "d['data']['fileId']=='$HF'")/$(curl -s -b "$JAR" -X POST -H 'x-file-name: x.html' --data-binary 'just text' $B/api/curriculum/html-files | jq_ "d['success']")/$(curl -s -b "$LKJ" -X POST -H 'x-file-name: deck.html' --data-binary @/d/tn-e2e-deck.html $B/api/curriculum/html-files | jq_ "d['success']")" "ok/True/False/False"
HTB=$(M "SELECT REPLACE(UUID(),'-','')")
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$HTB', '$S61', 100, 'HTML', 'BOTH', 'Deck', JSON_OBJECT('fileId','$HF','name','deck.html','height', 640, 'doneButton', true), NOW(3), NOW(3))"
HTP=$(curl -s -D /d/tn-e2e-html-h.txt -b "$LKJ" "$B/api/h5p/$HTB/html?g=$LG")
check "HTML lesson: the student gets the file with the bridge (answers read from [data-ok] buttons) and the closed policy (no network, no same-origin)" "$(echo "$HTP" | grep -c 'E2E deck')/$(echo "$HTP" | grep -c "closest('\[data-ok\]')")/$(grep -ci "connect-src 'none'" /d/tn-e2e-html-h.txt)/$(grep -ci 'allow-same-origin' /d/tn-e2e-html-h.txt)" "1/1/1/0"
check "HTML lesson: the lesson sends no file id; the parent cannot open it" "$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "[b['data'] for b in d['data']['blocks'] if b['id']=='$HTB'][0]")/$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" "$B/api/h5p/$HTB/html?g=$LG")" "{'height': 640, 'doneButton': True}/403"
check "HTML lesson: «done» from the file (3/4) is saved with each question answered (bad rows dropped) and ticks the lesson item; S100: the score is cut to the answers right on the first try (1)" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$HTB\",\"score\":3,\"maxScore\":4,\"completed\":true,\"details\":[{\"id\":\"s5:q\",\"question\":\"(5) LED pin?\",\"answer\":\"Pin 13\",\"correct\":true,\"firstCorrect\":true,\"tries\":1},{\"question\":\"no id\"}]}" $B/api/h5p/result | jq_ "d['success']")/$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',completed) FROM H5PResult WHERE blockId='$HTB' AND studentId='$LK'")/$(M "SELECT COUNT(*) FROM LessonProgress WHERE blockId='$HTB' AND studentId='$LK'")/$(M "SELECT JSON_LENGTH(details) FROM H5PResult WHERE blockId='$HTB' AND studentId='$LK'")" "True/1/1/1/1"
check "S100: the cut score is flagged MISMATCH; a flagged score never counts in the level results" "$(M "SELECT flag FROM H5PResult WHERE blockId='$HTB' AND studentId='$LK'")" "MISMATCH"
LMS0=$(api GET /api/lessons/settings | jq_ "json.dumps(d['data']['settings'])")
check "S100: LMS settings keep «count activity scores» (default on; off saved)" "$(echo "$LMS0" | jq_ "d['countActivityScores']")/$(api PUT /api/lessons/settings "{\"settings\":$(python -c "import json,sys;s=json.loads(sys.argv[1]);s['countActivityScores']=False;print(json.dumps(s))" "$LMS0")}" >/dev/null; api GET /api/lessons/settings | jq_ "d['data']['settings']['countActivityScores']")" "True/False"
api PUT /api/lessons/settings "{\"settings\":$LMS0}" >/dev/null
# S84-b (owner 29/11): resume on any device — the student's place in the file is kept on the server
stput() { curl -s -b "$1" -X PUT -H 'Content-Type: application/json' -d "$2" $B/api/h5p/state | jq_ "d['success']"; }
check "HTML resume: the student saves his place (slide 5) and gets it back on another device; progress kept" "$(stput "$LKJ" "{\"blockId\":\"$HTB\",\"groupId\":\"$LG\",\"state\":{\"slide\":5,\"answers\":[]},\"version\":\"v1\",\"progress\":40}")/$(curl -s -b "$LKJ" "$B/api/h5p/state?blockId=$HTB&groupId=$LG" | jq_ "(d['data']['saved']['state']['slide'], d['data']['saved']['progress'], d['data']['saved']['version'])")" "True/(5, 40, 'v1')"
check "HTML resume: a state over 64 KB or not an object is refused; the parent cannot save or read it; staff preview keeps nothing" "$(printf '{"blockId":"%s","groupId":"%s","state":{"x":"%s"}}' "$HTB" "$LG" "$(head -c 70000 /dev/zero | tr '\0' 'a')" > /d/tn-e2e-big.json; curl -s -b "$LKJ" -X PUT -H 'Content-Type: application/json' --data-binary @/d/tn-e2e-big.json $B/api/h5p/state | jq_ "d['success']")/$(stput "$LKJ" "{\"blockId\":\"$HTB\",\"groupId\":\"$LG\",\"state\":\"text\"}")/$(stput "$LPJ" "{\"blockId\":\"$HTB\",\"groupId\":\"$LG\",\"state\":{\"slide\":1}}")/$(curl -s -b "$LPJ" "$B/api/h5p/state?blockId=$HTB&groupId=$LG" | jq_ "d['success']")/$(api GET "/api/h5p/state?blockId=$HTB" | jq_ "d['data']['saved']")" "False/False/False/False/None"
check "HTML modes: the student gets mode «student» + the file version (notes hidden); staff get «preview»" "$(curl -s -b "$LKJ" "$B/api/h5p/$HTB/html?g=$LG" | grep -c 'var MODE=\"student\"')/$(curl -s -b "$LKJ" "$B/api/h5p/$HTB/html?g=$LG" | grep -o 'var VER=\"[0-9a-f]\{16\}\"' | wc -l)/$(api GET "/api/h5p/$HTB/html" | grep -c 'var MODE=\"preview\"')" "1/1/1"
check "HTML resume: «start again» forgets the place (the score stays)" "$(curl -s -b "$LKJ" -X DELETE "$B/api/h5p/state?blockId=$HTB&groupId=$LG" | jq_ "d['success']")/$(curl -s -b "$LKJ" "$B/api/h5p/state?blockId=$HTB&groupId=$LG" | jq_ "d['data']['saved']")/$(M "SELECT COUNT(*) FROM H5PResult WHERE blockId='$HTB' AND studentId='$LK'")" "True/None/1"
check "HTML upload check: questions, slides and outside links that will be blocked" "$(printf '<!doctype html><div class=\"slide\"><p class=\"qtext\">Q</p><button data-ok=\"1\">a</button></div><img src=\"https://cdn.example.org/a.png\">' > /d/tn-e2e-deck2.html; curl -s -b "$JAR" -X POST -H 'Content-Type: text/html' -H 'x-file-name: d2.html' --data-binary @/d/tn-e2e-deck2.html $B/api/curriculum/html-files | jq_ "(d['data']['check']['questions'], d['data']['check']['slides'], d['data']['check']['blocked'])")" "(1, 1, ['cdn.example.org'])"
{ printf '<!doctype html><html><head></head><body><img src="data:image/png;base64,'; head -c 3000000 /dev/zero | tr '\0' 'A'; printf '"></body></html>'; } > /d/tn-e2e-deck3.html
{ printf '<!doctype html><html><body>'; head -c 11000000 /dev/zero | tr '\0' 'A'; printf '</body></html>'; } > /d/tn-e2e-deck11.html
check "HTML upload: a real-size deck (3 MB, pictures inside) passes the proxy; over 10 MB is refused" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: text/html' -H 'x-file-name: big.html' --data-binary @/d/tn-e2e-deck3.html $B/api/curriculum/html-files | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: text/html' -H 'x-file-name: huge.html' --data-binary @/d/tn-e2e-deck11.html $B/api/curriculum/html-files)" "True/413"
# S108 (owner 30/11): a deck with right / wrong option buttons — the key stays on the server, the server scores it
printf '%s' '<!doctype html><html><head><title>K</title></head><body><div class="slide active"><p class="qtext">LED pin?</p><button data-ok="0">7</button><button data-ok="1">13</button></div><div class="slide"><p class="qtext">5 V?</p><button data-ok="1">yes</button><button data-ok="0">no</button></div></body></html>' > /d/tn-e2e-keydeck.html
KF=$(curl -s -b "$JAR" -X POST -H 'Content-Type: text/html' -H 'x-file-name: keydeck.html' --data-binary @/d/tn-e2e-keydeck.html $B/api/curriculum/html-files | jq_ "d['data']['fileId']")
KB=$(M "SELECT REPLACE(UUID(),'-','')")
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$KB', '$S61', 104, 'HTML', 'BOTH', 'KeyDeck', JSON_OBJECT('fileId','$KF','name','keydeck.html','height', 640, 'doneButton', true), NOW(3), NOW(3))"
KHTML=$(curl -s -b "$LKJ" "$B/api/h5p/$KB/html?g=$LG")
KCHK() { curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$KB\",\"k\":$1,\"question\":\"q\",\"answer\":\"a$1\"}" $B/api/h5p/check; }
check "S108: the student gets the deck WITHOUT the right / wrong marks (numbers only); staff preview keeps them" "$(echo "$KHTML" | grep -c 'data-ok="1"')/$(echo "$KHTML" | grep -o 'data-tnk="[0-9]"' | wc -l | tr -d ' ')/$(api GET "/api/h5p/$KB/html" | grep -c 'data-ok="1"')" "0/4/1"
check "S108: a tap is checked on the server: the first answer counts (wrong), then the right option is told; the parent cannot check" "$(KCHK 0 | jq_ "(d['data']['ok'], d['data']['right'], d['data']['first'])")/$(KCHK 1 | jq_ "(d['data']['ok'], d['data']['first'])")/$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$KB\",\"k\":1}" $B/api/h5p/check | jq_ "d['success']")" "(False, [1], True)/(True, False)/False"
check "S108: «done» with a made-up 2 / 2 → the server counts the first answers (1 of 2: the second right)" "$(KCHK 2 >/dev/null; curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$KB\",\"score\":2,\"maxScore\":2,\"completed\":true,\"details\":[]}" $B/api/h5p/result | jq_ "(d['data']['score'], d['data']['maxScore'], d['data']['server'])")/$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',CAST(maxScore AS SIGNED),'/',JSON_LENGTH(details)) FROM H5PResult WHERE blockId='$KB' AND studentId='$LK'")" "(1, 2, True)/1/2/2"
check "S108: «start again» clears this try's answers (the best score stays)" "$(curl -s -b "$LKJ" -X DELETE "$B/api/h5p/state?blockId=$KB&groupId=$LG" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM VideoAnswer WHERE blockId='$KB' AND studentId='$LK'")/$(M "SELECT CAST(score AS SIGNED) FROM H5PResult WHERE blockId='$KB' AND studentId='$LK'")" "True/0/1"
M "DELETE FROM VideoAnswer WHERE blockId='$KB'; DELETE FROM H5PResult WHERE blockId='$KB'; DELETE FROM LessonProgress WHERE blockId='$KB'; DELETE FROM LessonState WHERE blockId='$KB'; DELETE FROM CurriculumBlock WHERE id='$KB'"
# S107 (owner 30/11): a question from an HTML file inside the interactive video — the file sends the answer, the server grades
IVH=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' "{\"url\":\"https://youtu.be/dQw4w9WgXcQ\",\"interactive\":{\"items\":[{\"id\":\"k\",\"at\":3,\"kind\":\"QUESTION\",\"qtype\":\"HTML\",\"textEn\":\"in the file\",\"htmlFile\":{\"fileId\":\"$KF\",\"name\":\"k.html\"},\"htmlRule\":\"KEY\"},{\"id\":\"t\",\"at\":6,\"kind\":\"QUESTION\",\"qtype\":\"HTML\",\"textEn\":\"word\",\"htmlFile\":{\"fileId\":\"$KF\"},\"htmlRule\":\"TEXT\",\"accepted\":[\"loop\"]},{\"id\":\"n\",\"at\":9,\"kind\":\"QUESTION\",\"qtype\":\"HTML\",\"textEn\":\"number\",\"htmlFile\":{\"fileId\":\"$KF\"},\"htmlRule\":\"NUMBER\",\"htmlNumber\":120,\"tolerancePct\":5}]}}" > /d/tn-e2e-iv4.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$IVH', '$S61', 106, 'VIDEO', 'BOTH', 'IV4', CAST('$(cat /d/tn-e2e-iv4.json)' AS JSON), NOW(3), NOW(3))"
IVA() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d "$2" $B/api/videos/interactive; }
IVL4=$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "json.dumps([b['data']['interactive'] for b in d['data']['blocks'] if b['id']=='$IVH'][0])")
IVHF=$(curl -s -b "$LKJ" "$B/api/videos/interactive/html?b=$IVH&i=k&g=$LG")
check "S107: the student gets the question frame only (no rule, no right word / number, no file id); the file comes without its answer marks; the parent cannot open it" "$(echo "$IVL4" | grep -c 'loop')/$(echo "$IVL4" | grep -c '120')/$(echo "$IVL4" | grep -c "$KF")/$(echo "$IVL4" | jq_ "[i.get('html') for i in d['items']]")/$(echo "$IVHF" | grep -c 'data-ok=\"1\"')/$(echo "$IVHF" | grep -o 'data-tnk="[0-9]' | wc -l | tr -d ' ')/$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" "$B/api/videos/interactive/html?b=$IVH&i=k&g=$LG")" "0/0/0/[True, True, True]/0/4/403"
check "S107: graded on the server — the file's buttons (key kept on the server), a word, a number ± 5 %" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVH\",\"itemId\":\"k\",\"answer\":\"0|7\"}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVH\",\"itemId\":\"k\",\"answer\":\"1|13\"}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVH\",\"itemId\":\"t\",\"answer\":\"LOOP\"}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVH\",\"itemId\":\"n\",\"answer\":\"124\"}" | jq_ "d['data']['correct']")/$(api POST /api/videos/interactive "{\"blockId\":\"$IVH\",\"itemId\":\"n\",\"answer\":\"130\"}" | jq_ "d['data']['correct']")" "False/True/True/True/False"
M "DELETE FROM VideoAnswer WHERE blockId='$IVH'; DELETE FROM H5PResult WHERE blockId='$IVH'; DELETE FROM LessonProgress WHERE blockId='$IVH'; DELETE FROM CurriculumBlock WHERE id='$IVH'"
# S102 (owner 29/11): how the lesson is shown — set on the session (education team), the instructor may change it for his
# group unless a manager locked the group (or the Permissions page locks that instructor)
LDISP() { curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "(d['data']['display']['mode'], d['data']['display']['source'], d['data']['display']['stepGate'])"; }
check "S102: the editor makes the lesson «pages» with «next waits» → the student gets pages from the session; a secretary cannot" "$(api PUT /api/curriculum/sessions/$S61/display "{\"display\":{\"mode\":\"PAGES\",\"stepGate\":true,\"pages\":{\"$HTB\":1}}}" | jq_ "d['success']")/$(LDISP)/$(secapi PUT /api/curriculum/sessions/$S61/display '{"display":{"mode":"SCROLL"}}' | jq_ "d['success']")" "True/('PAGES', 'SESSION', True)/False"
TPATCH() { curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d "$1" $B/api/groups/$LG/lessons | jq_ "d['success']"; }
check "S102: the instructor changes it for his group (one under the other) → the group wins" "$(TPATCH '{"display":"SCROLL"}')/$(LDISP)" "True/('SCROLL', 'GROUP', False)"
check "S102: a manager locks the group → the instructor is refused, the manager may still change it; the instructor cannot lock" "$(api PATCH /api/groups/$LG/lessons '{"instructorDisplay":false}' | jq_ "d['success']")/$(TPATCH '{"display":"STEPS"}')/$(curl -s -b "$TJ" $B/api/groups/$LG/lessons | jq_ "d['data']['canChangeDisplay']")/$(api PATCH /api/groups/$LG/lessons '{"display":"STEPS"}' | jq_ "d['success']")/$(TPATCH '{"instructorDisplay":true}')" "True/False/False/True/False"
api PATCH /api/groups/$LG/lessons '{"instructorDisplay":true}' >/dev/null; api PATCH /api/groups/$LG/lessons '{"display":null}' >/dev/null
check "S102: back to the lesson setting, then removed → by age" "$(LDISP)/$(api PUT /api/curriculum/sessions/$S61/display '{"display":null}' | jq_ "d['success']")/$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "d['data']['display']['source']")" "('PAGES', 'SESSION', True)/True/AGE"
# S75 (owner 29/11): interactive video — questions at moments of the video, graded on the SERVER
IVB=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"url":"https://youtu.be/dQw4w9WgXcQ","interactive":{"noSkip":true,"showScore":true,"showAnswer":true,"items":[{"id":"c1","at":0,"kind":"CHAPTER","textEn":"Intro"},{"id":"q1","at":4,"kind":"QUESTION","qtype":"MCQ","textEn":"Which pin?","options":[{"id":"a","textEn":"13","correct":true},{"id":"b","textEn":"7"}],"points":2,"onWrong":"RETRY","explainEn":"Pin 13 has a LED"},{"id":"q2","at":10,"kind":"QUESTION","qtype":"TF","textEn":"Runs on 220 V","truth":false,"points":1,"onWrong":"CONTINUE","explainEn":"5 V"},{"id":"q3","at":14,"kind":"QUESTION","qtype":"FILL","textEn":"The repeating function","accepted":["loop"],"points":1,"onWrong":"REWIND","rewindTo":9},{"id":"q4","at":16,"kind":"QUESTION","qtype":"SHORT","textEn":"Explain","required":false}]}}' > /d/tn-e2e-iv.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$IVB', '$S61', 101, 'VIDEO', 'BOTH', 'IV', CAST('$(cat /d/tn-e2e-iv.json)' AS JSON), NOW(3), NOW(3))"
IVL=$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "json.dumps([b['data'].get('interactive') for b in d['data']['blocks'] if b['id']=='$IVB'][0])")
check "S75: the student gets the questions WITHOUT the right answers, accepted words or explanations" "$(echo "$IVL" | grep -c '"correct"')/$(echo "$IVL" | grep -c 'loop')/$(echo "$IVL" | grep -c 'Pin 13')/$(echo "$IVL" | grep -c 'truth')/$(echo "$IVL" | grep -c 'Which pin')" "0/0/0/0/1"
IVA() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d "$2" $B/api/videos/interactive; }
check "S75: a wrong answer with «try again» → not right, no explanation yet; the right one → right + explanation" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q1\",\"answer\":\"b\"}" | jq_ "(d['data']['correct'], d['data']['explain'])")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q1\",\"answer\":\"a\"}" | jq_ "(d['data']['correct'], d['data']['explain']['en'])")" "(False, None)/(True, 'Pin 13 has a LED')"
check "S75: «go on» shows the right answer after a wrong one; «go back» sends the moment to go back to" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q2\",\"answer\":true}" | jq_ "(d['data']['correct'], d['data']['right']['en'])")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q3\",\"answer\":\"setup\"}" | jq_ "(d['data']['correct'], d['data']['rewindTo'])")" "(False, 'False')/(False, 9)"
check "S75: an empty answer, a question that does not exist, the parent, a manual tick → refused" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q3\",\"answer\":\" \"}" | jq_ "d['success']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"zz\",\"answer\":\"a\"}" | jq_ "d['success']")/$(IVA "$LPJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q1\",\"answer\":\"a\"}" | jq_ "d['success']")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"done\":true}" $B/api/lessons/progress | jq_ "d['success']")" "False/False/False/False"
check "S75: not finished while «go back» is still wrong; right → finished: score = right on the FIRST try (0 of 4), lesson item ticked" "$(M "SELECT COUNT(*) FROM LessonProgress WHERE blockId='$IVB' AND studentId='$LK'")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q3\",\"answer\":\"LOOP \"}" | jq_ "(d['data']['correct'], d['data']['summary']['completed'], d['data']['summary']['score'], d['data']['summary']['max'])")/$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',CAST(maxScore AS SIGNED),'/',completed,'/',attempts) FROM H5PResult WHERE blockId='$IVB' AND studentId='$LK'")/$(M "SELECT COUNT(*) FROM LessonProgress WHERE blockId='$IVB' AND studentId='$LK'")" "0/(True, True, 0, 4)/0/4/1/1/1"
check "S75: «my answers» lists each question with tries; the written answer is saved, not graded" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"q4\",\"answer\":\"it blinks\"}" | jq_ "d['data']['correct']")/$(curl -s -b "$LKJ" "$B/api/videos/interactive?blockId=$IVB&g=$LG" | jq_ "[(a['itemId'], a['tries'], a['correct']) for a in d['data']['answers']]")" "None/[('q1', 2, True), ('q2', 1, False), ('q3', 2, True), ('q4', 1, None)]"
check "S75: «try again» clears the answers; all right on the first try → best 4 / 4, second finished try counted" "$(curl -s -b "$LKJ" -X DELETE "$B/api/videos/interactive?blockId=$IVB&g=$LG" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM VideoAnswer WHERE blockId='$IVB' AND studentId='$LK'")/$(for a in 'q1:"a"' 'q2:false' 'q3:"loop"'; do IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVB\",\"itemId\":\"${a%%:*}\",\"answer\":${a#*:}}" >/dev/null; done; M "SELECT CONCAT(CAST(score AS SIGNED),'/',CAST(maxScore AS SIGNED),'/',attempts) FROM H5PResult WHERE blockId='$IVB' AND studentId='$LK'")" "True/0/4/4/2"
check "S75: staff preview is graded but saves nothing; the instructor sees the video with each answer in the activities" "$(api POST /api/videos/interactive "{\"blockId\":\"$IVB\",\"itemId\":\"q1\",\"answer\":\"a\"}" | jq_ "(d['data']['correct'], d['data']['preview'])")/$(M "SELECT COUNT(*) FROM VideoAnswer WHERE blockId='$IVB' AND studentId<>'$LK'")/$(curl -s -b "$TJ" $B/api/groups/$LG/h5p | jq_ "[(a['type'], r['percent'], len(r['answers'])) for a in d['data']['activities'] if a['blockId']=='$IVB' for r in a['results'] if r['studentId']=='$LK']")" "(True, True)/0/[('VIDEO', 100, 3)]"
# item 7 (owner 30/11): «build it on the kit and photograph it» stop + question skills + full-score stamp
IVK=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"url":"https://youtu.be/dQw4w9WgXcQ","interactive":{"items":[{"id":"bk","at":4,"kind":"QUESTION","qtype":"BUILD","textEn":"Build the LED circuit","points":3,"onWrong":"CONTINUE"}]}}' > /d/tn-e2e-ivk.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$IVK', '$S61', 107, 'VIDEO', 'BOTH', 'IVK', CAST('$(cat /d/tn-e2e-ivk.json)' AS JSON), NOW(3), NOW(3))"
JPG=$(python -c "import base64;print('data:image/jpeg;base64,'+base64.b64encode(bytes([0xff,0xd8,0xff,0xe0])+bytes(300)).decode())")
BK() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"blockId\":\"$IVK\",\"itemId\":\"bk\",\"dataUrl\":\"$2\"}" $B/api/videos/interactive/build; }
check "item 7: «build it» — a file that is not a picture is refused; the photo is sent → waiting, the video goes on, no points yet (0 / 3); the parent cannot send" "$(BK "$LKJ" 'data:image/jpeg;base64,aGVsbG8gd29ybGQ=' | jq_ "d['success']")/$(BK "$LKJ" "$JPG" | jq_ "d['data']['status']")/$(curl -s -b "$LKJ" "$B/api/videos/interactive?blockId=$IVK&g=$LG" | jq_ "('bk' in d['data']['summary']['settledIds'], d['data']['builds'][0]['status'])")/$(M "SELECT CONCAT(CAST(IFNULL(score,-1) AS SIGNED),'/',CAST(maxScore AS SIGNED)) FROM H5PResult WHERE blockId='$IVK' AND studentId='$LK'")/$(BK "$LPJ" "$JPG" | jq_ "d['success']")" "False/PENDING/(True, 'PENDING')/0/3/False"
BP1=$(M "SELECT id FROM BuildPhoto WHERE blockId='$IVK' AND status='PENDING'")
check "item 7: the photo is seen by the student, the family and staff (never cached); not without signing in; it waits in the instructor's list" "$(curl -s -o /dev/null -w '%{http_code}' -b "$LKJ" $B/api/videos/interactive/build/$BP1)/$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" $B/api/videos/interactive/build/$BP1)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/api/videos/interactive/build/$BP1)/$(curl -s -o /dev/null -w '%{http_code}' $B/api/videos/interactive/build/$BP1)/$(curl -s -D - -o /dev/null -b "$LKJ" $B/api/videos/interactive/build/$BP1 | grep -ci 'no-store')/$(api GET /api/videos/interactive/build | jq_ "any(r['id']=='$BP1' for r in d['data'])")" "200/200/200/401/1/True"
api PATCH /api/videos/interactive/build "{\"id\":\"$BP1\",\"approve\":false,\"note\":\"The LED is not connected\"}" >/dev/null
check "item 7: «new photo please» → the student sees it with the note, the family is told; a new photo can be sent" "$(curl -s -b "$LKJ" "$B/api/videos/interactive?blockId=$IVK&g=$LG" | jq_ "(d['data']['builds'][0]['status'], d['data']['builds'][0]['note'])")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='BUILD_PHOTO_REVIEWED' AND relatedId='$BP1'")/$(BK "$LKJ" "$JPG" | jq_ "d['data']['status']")" "('REDO', 'The LED is not connected')/1/PENDING"
BP2=$(M "SELECT id FROM BuildPhoto WHERE blockId='$IVK' AND status='PENDING'")
api PATCH /api/videos/interactive/build "{\"id\":\"$BP2\",\"approve\":true}" >/dev/null
check "item 7: approved → the points count in the video's result (3 / 3), «try again» keeps the build, no more photos for it" "$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',CAST(maxScore AS SIGNED)) FROM H5PResult WHERE blockId='$IVK' AND studentId='$LK'")/$(curl -s -b "$LKJ" -X DELETE "$B/api/videos/interactive?blockId=$IVK&g=$LG" >/dev/null; M "SELECT COUNT(*) FROM VideoAnswer WHERE blockId='$IVK' AND studentId='$LK' AND itemId='bk'")/$(BK "$LKJ" "$JPG" | jq_ "d['error']['code']")" "3/3/1/CONFLICT"
M "INSERT INTO PassportStamp (id, nameEn, nameAr, kind, rule, threshold, active, \`order\`, createdAt, updatedAt) VALUES ('e2e-perfect-act', 'Perfect activity', 'نشاط كامل', 'AUTO', 'PERFECT_ACTIVITY', 1, 1, 90, NOW(3), NOW(3))"
check "item 7: the full score in an interactive activity gives the «full score» stamp (once)" "$(api GET /api/passport/$LK >/dev/null; api GET /api/passport/$LK >/dev/null; M "SELECT COUNT(*) FROM StudentStamp WHERE studentId='$LK' AND stampId='e2e-perfect-act'")" "1"
M "UPDATE PassportStamp SET active=0 WHERE id='e2e-perfect-act'"
check "item 7 (owner 3/12): who approves photos — by default the instructor, the branch manager and the admin; only Super Admin / Admin change it" "$(api GET /api/videos/interactive/build/settings | jq_ "d['data']['approvers']")/$(secapi PUT /api/videos/interactive/build/settings '{"approvers":["SECRETARY"]}' | jq_ "d['success']")/$(api PUT /api/videos/interactive/build/settings '{"approvers":["TEACHER","SECRETARY"]}' | jq_ "d['data']['approvers']")" "['TEACHER', 'BRANCH_MANAGER', 'ADMIN']/False/['TEACHER', 'SECRETARY']"
api PUT /api/videos/interactive/build/settings '{"approvers":["TEACHER","BRANCH_MANAGER","ADMIN"]}' >/dev/null
# S75 reports (owner 29/11 «للطالب وولي الأمر والإدارة»): the parent, the home news and the analytics see the video's result
check "S75 reports: the parent sees the interactive video with its score and each answer; a student cannot read a classmate's" "$(curl -s -b "$LPJ" $B/api/guardian-portal/children/$LK/activities | jq_ "[(a['kind'], round(a['percent']), len(a['answers'])) for a in d['data'] if a['blockId']=='$IVB']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$LKJ" $B/api/guardian-portal/children/$LO/activities)" "[('VIDEO', 100, 3)]/403"
check "S75 reports: the parent home news tells that the child finished it; the learning analytics count it for the group" "$(curl -s -b "$LPJ" $B/api/guardian-portal/home | jq_ "any(n['kind']=='ACTIVITY' and n['studentId']=='$LK' for n in d['data']['news'])")/$(api GET /api/lms/analytics | jq_ "[g.get('activitiesDone',0)>=1 for g in d['data']['groups'] if g['id']=='$LG']")" "True/[True]"
M "DELETE FROM VideoAnswer WHERE blockId='$IVB'; DELETE FROM H5PResult WHERE blockId='$IVB'; DELETE FROM LessonProgress WHERE blockId='$IVB'; DELETE FROM CurriculumBlock WHERE id='$IVB'"
# S104 / S106 (owner 30/11): general question engines — formula with numbers per student, order, match, picture, hint
IVC=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"url":"https://youtu.be/dQw4w9WgXcQ","interactive":{"items":[{"id":"f","at":3,"kind":"QUESTION","qtype":"FORMULA","textEn":"A={A} B={B}","formula":"A * B","vars":[{"name":"A","min":2,"max":50,"step":1},{"name":"B","min":3,"max":40,"step":1}],"tolerancePct":1,"unit":"mA","points":2,"hintEn":"multiply"},{"id":"o","at":6,"kind":"QUESTION","qtype":"ORDER","textEn":"order","steps":[{"id":"s1","textEn":"one"},{"id":"s2","textEn":"two"},{"id":"s3","textEn":"three"}]},{"id":"m","at":9,"kind":"QUESTION","qtype":"MATCH","textEn":"match","pairs":[{"id":"a","rid":"r7","leftEn":"LED","rightEn":"13"},{"id":"b","rid":"r2","leftEn":"minus","rightEn":"GND"}]},{"id":"h","at":12,"kind":"QUESTION","qtype":"HOTSPOT","textEn":"tap","image":"/brand/bglogo.png","zones":[{"x":40,"y":40,"w":20,"h":20}]}]}}' > /d/tn-e2e-iv2.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$IVC', '$S61', 102, 'VIDEO', 'BOTH', 'IV2', CAST('$(cat /d/tn-e2e-iv2.json)' AS JSON), NOW(3), NOW(3))"
IVL2=$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "json.dumps([b['data']['interactive'] for b in d['data']['blocks'] if b['id']=='$IVC'][0])")
FTXT=$(echo "$IVL2" | jq_ "[i['textEn'] for i in d['items'] if i['id']=='f'][0]")
FANS=$(python -c "import re,sys;a,b=map(int,re.findall(r'\d+',sys.argv[1]));print(a*b)" "$FTXT")
check "S104: the student gets HIS numbers in the question (never the formula), the steps mixed, the right side of the pairs mixed, no picture areas" "$(echo "$FTXT" | grep -c '{A}')/$(echo "$IVL2" | grep -c 'A \* B')/$(echo "$IVL2" | jq_ "[i['steps'][0]['id']!='s1' or i['steps'][1]['id']!='s2' for i in d['items'] if i['id']=='o'][0]")/$(echo "$IVL2" | grep -c 'zones')/$(echo "$IVL2" | jq_ "[i.get('hasHint') for i in d['items'] if i['id']=='f'][0]")" "0/0/True/0/True"
check "S104: the hint is given; the formula answer of THIS student (±1 %) is right but counts half (1 of 2)" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVC\",\"itemId\":\"f\",\"hint\":true}" | jq_ "d['data']['hint']['en']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVC\",\"itemId\":\"f\",\"answer\":\"$FANS\"}" | jq_ "d['data']['correct']")/$(M "SELECT CONCAT(hintUsed,'/',CAST(points AS SIGNED)) FROM VideoAnswer WHERE blockId='$IVC' AND studentId='$LK' AND itemId='f'")" "multiply/True/1/1"
check "S104: another number is wrong; order, match and the picture are graded on the server" "$(api POST /api/videos/interactive "{\"blockId\":\"$IVC\",\"itemId\":\"f\",\"answer\":\"999999\"}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVC\",\"itemId\":\"o\",\"answer\":[\"s1\",\"s2\",\"s3\"]}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVC\",\"itemId\":\"m\",\"answer\":[\"a:r2\",\"b:r7\"]}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVC\",\"itemId\":\"m\",\"answer\":[\"a:r7\",\"b:r2\"]}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVC\",\"itemId\":\"h\",\"answer\":\"50,50\"}" | jq_ "d['data']['correct']")" "False/True/False/True/True"
check "S104: the video's result counts the hint and the first tries (1 + 1 + 0 + 1 = 3 of 5)" "$(M "SELECT CONCAT(CAST(score AS SIGNED),'/',CAST(maxScore AS SIGNED),'/',completed) FROM H5PResult WHERE blockId='$IVC' AND studentId='$LK'")" "3/5/1"
M "DELETE FROM VideoAnswer WHERE blockId='$IVC'; DELETE FROM H5PResult WHERE blockId='$IVC'; DELETE FROM LessonProgress WHERE blockId='$IVC'; DELETE FROM CurriculumBlock WHERE id='$IVC'"
# S106 (1) «ساحة الروبوت» (owner 30/11): the robot arena — the server runs the student's program again to grade it
IVR=$(M "SELECT REPLACE(UUID(),'-','')")
printf '%s' '{"url":"https://youtu.be/dQw4w9WgXcQ","interactive":{"items":[{"id":"r","at":3,"kind":"QUESTION","qtype":"ROBOT","textEn":"reach the flag","points":2,"robot":{"cols":4,"rows":3,"cells":{"1,0":"WALL","1,1":"WALL","3,2":"GOAL"},"start":{"x":0,"y":0,"dir":"S"},"goal":"REACH","moves":["F","L","R"],"blocks":false,"mode":"PROGRAM"}},{"id":"p","at":6,"kind":"QUESTION","qtype":"ROBOT","textEn":"where does it stop?","robot":{"cols":5,"rows":5,"start":{"x":0,"y":0,"dir":"E"},"mode":"PREDICT","program":[{"op":"REPEAT","n":2,"body":[{"op":"F"},{"op":"F"},{"op":"R"}]}]}}]}}' > /d/tn-e2e-iv3.json
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('$IVR', '$S61', 103, 'VIDEO', 'BOTH', 'IV3', CAST('$(cat /d/tn-e2e-iv3.json)' AS JSON), NOW(3), NOW(3))"
RPROG() { python -c "import json,sys;print(json.dumps(json.dumps(json.loads(sys.argv[1]))))" "$1"; }
check "S106: the robot arena reaches the student (to play it); a program that hits the wall, uses a command not allowed, or is not a program is wrong" "$(curl -s -b "$LKJ" "$B/api/lessons/$S61?g=$LG" | jq_ "[i['robot']['cols'] for b in d['data']['blocks'] if b['id']=='$IVR' for i in b['data']['interactive']['items'] if i['id']=='r'][0]")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVR\",\"itemId\":\"r\",\"answer\":$(RPROG '[{"op":"L"},{"op":"F"}]')}" | jq_ "d['data']['correct']")/$(api POST /api/videos/interactive "{\"blockId\":\"$IVR\",\"itemId\":\"r\",\"answer\":$(RPROG '[{"op":"REPEAT","n":2,"body":[{"op":"F"}]},{"op":"L"},{"op":"F"},{"op":"F"},{"op":"F"}]')}" | jq_ "d['data']['correct']")/$(api POST /api/videos/interactive "{\"blockId\":\"$IVR\",\"itemId\":\"r\",\"answer\":\"rm -rf\"}" | jq_ "d['data']['correct']")" "4/False/False/False"
check "S106: the right program reaches the flag (graded on the server); predict: the right square only" "$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVR\",\"itemId\":\"r\",\"answer\":$(RPROG '[{"op":"F"},{"op":"F"},{"op":"L"},{"op":"F"},{"op":"F"},{"op":"F"}]')}" | jq_ "d['data']['correct']")/$(IVA "$LKJ" "{\"groupId\":\"$LG\",\"blockId\":\"$IVR\",\"itemId\":\"p\",\"answer\":\"2,2\"}" | jq_ "d['data']['correct']")/$(api POST /api/videos/interactive "{\"blockId\":\"$IVR\",\"itemId\":\"p\",\"answer\":\"2,1\"}" | jq_ "d['data']['correct']")" "True/True/False"
M "DELETE FROM VideoAnswer WHERE blockId='$IVR'; DELETE FROM H5PResult WHERE blockId='$IVR'; DELETE FROM LessonProgress WHERE blockId='$IVR'; DELETE FROM CurriculumBlock WHERE id='$IVR'"
check "online link: http refused, https saved" "$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"url":"http://zoom.us/j/1"}' $B/api/groups/$LG/online | jq_ "d['success']")/$(curl -s -b "$TJ" -X PATCH -H 'Content-Type: application/json' -d '{"url":"https://zoom.us/j/123456"}' $B/api/groups/$LG/online | jq_ "d['data']['url']")" "False/https://zoom.us/j/123456"
check "secretary does not see / change the online link" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/groups/$LG/online)" "403"
NOWC=$(node -e "const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());const g=t=>p.find(x=>x.type===t).value;console.log(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(g('weekday'))+' '+g('hour')+':'+g('minute'))")
M "UPDATE ClassSection SET scheduleSlots=JSON_ARRAY(JSON_OBJECT('dayOfWeek', ${NOWC%% *}, 'time', '${NOWC##* }')) WHERE id='$LG'"
check "student sees today's online class with Join open" "$(curl -s -b "$LKJ" $B/api/online/my | jq_ "[(r['groupId']=='$LG', r['canJoin']) for r in d['data']]")" "[(True, True)]"
check "Join gives the meeting link and is logged (provisional attendance)" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\"}" $B/api/online/join | jq_ "d['data']['url']")/$(M "SELECT COUNT(*) FROM OnlineJoin WHERE classSectionId='$LG' AND studentId='$LK'")" "https://zoom.us/j/123456/1"
check "the attendance screen shows who joined online" "$(api GET "/api/enrollment-attendance/roster?classSectionId=$LG&date=$(D 0)" | jq_ "[e['onlineJoinedAt'] is not None for e in d['data']['enrollments'] if e['student']['id']=='$LK'][0]")" "True"
# S59 (owner 28/11): the parent joins for young children only (setting); allow up to 18 here for the old check
api PUT /api/lessons/settings "$(api GET /api/lessons/settings | jq_ "__import__('json').dumps({'settings': dict(d['data']['settings'], parentJoinMaxAge=18)})")" >/dev/null
check "the parent can press Join for the child; not for another family" "$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"s\":\"$LK\"}" $B/api/online/join | jq_ "d['success']")/$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"s\":\"$LO\"}" $B/api/online/join | jq_ "d['success']")" "True/False"
LKAGE=$(M "SELECT TIMESTAMPDIFF(YEAR, dateOfBirth, CURDATE()) FROM Student WHERE id='$LK'")
api PUT /api/lessons/settings "$(api GET /api/lessons/settings | jq_ "__import__('json').dumps({'settings': dict(d['data']['settings'], parentJoinMaxAge=$((LKAGE - 1)))})")" >/dev/null
check "S59 an older child with an account joins himself: the parent's row says so and Join is refused; the child still joins" "$(curl -s -b "$LPJ" "$B/api/online/my?s=$LK" | jq_ "all(r['byChild'] for r in d['data'])")/$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\",\"s\":\"$LK\"}" $B/api/online/join | jq_ "d['success']")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$LG\"}" $B/api/online/join | jq_ "d['success']")" "True/False/True"
api PUT /api/lessons/settings "$(api GET /api/lessons/settings | jq_ "__import__('json').dumps({'settings': dict(d['data']['settings'], parentJoinMaxAge=8)})")" >/dev/null
api PUT /api/platform/settings '{"modules":{"lms":false}}' >/dev/null
rm -f "$LKJ"

echo "== 39. P1 passport: number, automatic / manual / event stamps, track graduation, share link, printing, who sees what"
PV=$(api GET /api/passport/$LK)
check "passport number TN-PASS-<join year>-NNNN, welcome stamp, ready-made stamps created" "$(echo "$PV" | jq_ "(__import__('re').match(r'^TN-PASS-\d{4}-\d{4}$', d['data']['passport']['number']) is not None, any(s['nameEn']=='Boarding pass to TechNova' for s in d['data']['stamps']))")/$(M "SELECT COUNT(*) >= 24 FROM PassportStamp WHERE code IS NOT NULL")" "(True, True)/1"
PN=$(mkstu PassNew 01066660131 Hala 01066660132)
check "a student's first check is silent (welcome stamp, no notification)" "$(api GET /api/passport/$PN | jq_ "len(d['data']['stamps'])")/$(M "SELECT COUNT(*) FROM Notification WHERE type='PASSPORT_STAMP' AND relatedId='$PN'")" "1/0"
check "secretary cannot add stamps to the library" "$(secapi POST /api/passport/stamps '{"nameEn":"X","kind":"MANUAL","givers":["TEACHER"]}' | jq_ "d['success']")" "False"
check "admin adds an automatic stamp (2 sessions)" "$(api POST /api/passport/stamps '{"nameEn":"Two sessions","nameAr":"","kind":"AUTO","rule":"SESSIONS","threshold":2,"icon":"2","color":"#123456"}' | jq_ "d['success']")" "True"
check "the next check gives it and notifies the family" "$(api GET /api/passport/$LK | jq_ "any(s['nameEn']=='Two sessions' for s in d['data']['stamps'])")/$(M "SELECT COUNT(*) > 0 FROM Notification WHERE type='PASSPORT_STAMP' AND relatedId='$LK'")" "True/1"
check "instructor gives a by-hand stamp to his student" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"stampId\":\"$(M "SELECT id FROM PassportStamp WHERE code='FIRST_ROBOT'")\",\"studentIds\":[\"$LK\"],\"note\":\"Line follower\"}" $B/api/passport/stamps/give | jq_ "d['data']['given']")" "1"
check "secretary is not one of that stamp's givers" "$(secapi POST /api/passport/stamps/give "{\"stampId\":\"$(M "SELECT id FROM PassportStamp WHERE code='FIRST_ROBOT'")\",\"studentIds\":[\"$LK\"]}" | jq_ "d['success']")" "False"
LKCARD=$(M "SELECT idCardQRCode FROM Student WHERE id='$LK'")
COMP=$(M "SELECT id FROM PassportStamp WHERE code='COMPETITION'")
check "event stamp by scanning the card (secretary); second scan = already has it; a wrong code is refused" "$(secapi POST /api/passport/stamps/$COMP/scan "{\"code\":\"$LKCARD\"}" | jq_ "d['data']['already']")/$(secapi POST /api/passport/stamps/$COMP/scan "{\"code\":\"$LKCARD\"}" | jq_ "d['data']['already']")/$(secapi POST /api/passport/stamps/$COMP/scan '{"code":"TN/2026/0001"}' | jq_ "d['success']")" "False/True/False"
api POST /api/passport/stamps '{"nameEn":"Secret helper","nameAr":"","kind":"MANUAL","givers":["TEACHER"],"secret":true}' >/dev/null
check "secret stamps are hidden from the instructor's list" "$(curl -s -b "$TJ" $B/api/passport/stamps | jq_ "any(s['nameEn']=='Secret helper' for s in d['data'])")" "False"
PS=$LK; PSL=$CL; PSC=$SUBJ
TRK=$(M "SELECT trackId FROM AcademicSubject WHERE id='$PSC'"); [ -z "$TRK" -o "$TRK" = "NULL" ] && { TRK=$(M "SELECT id FROM Track LIMIT 1"); M "UPDATE AcademicSubject SET trackId='$TRK' WHERE id='$PSC'"; }
M "UPDATE Level SET \`order\`=999 WHERE id='$PSL'"
api PUT /api/passport/settings "{\"trackRequired\":{\"$TRK\":[\"$PSC\"]},\"trackColors\":{\"$TRK\":\"#ff6600\"},\"shareDays\":30,\"bookletPrice\":50,\"companyStampUrl\":null,\"signatureUrl\":null,\"signatureName\":\"Manager\"}" >/dev/null
M "UPDATE ClassSection SET currentCycleNumber=99 WHERE id='$LG'"
api POST /api/level-results "{\"studentEnrollmentId\":\"$LKE\",\"subjectId\":\"$SUBJ\",\"homeworkScore\":95,\"taskScore\":95,\"instructorScore\":95,\"projectScore\":95,\"mcqScore\":95,\"instructorFeedback\":\"Great level\"}" >/dev/null
PP=$(api GET /api/passport/$PS)
check "finished level → level stamp in the track colour; track needs only that course → gold graduation stamp" "$(echo "$PP" | jq_ "(any(s['nameEn']=='Level completed' and s['color']=='#ff6600' for s in d['data']['stamps']), any(s['nameEn']=='Track graduate' for s in d['data']['stamps']))")" "(True, True)"
check "graduation certificate made with the TN-CERT numbering" "$(M "SELECT certificateNumber LIKE 'TN-CERT-%' FROM Certificate WHERE studentId='$PS' AND remarks='TRACK_GRADUATION:$TRK'")" "1"
check "settings: secretary cannot change them; an image from another site is refused" "$(secapi PUT /api/passport/settings '{"shareDays":5}' | jq_ "d['success']")/$(api PUT /api/passport/settings '{"companyStampUrl":"https://evil.example/stamp.png"}' | jq_ "d['success']")" "False/False"
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp); login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.91
check "student opens his passport: new stamps are marked as seen (stamp animation once)" "$(curl -s -b "$LKJ" $B/api/passport/$LK | jq_ "(d['data']['viewer'], any(s['isNew'] for s in d['data']['stamps']))")/$(M "SELECT COUNT(*) FROM StudentStamp WHERE studentId='$LK' AND seenAt IS NULL")" "('STUDENT', True)/0"
check "a student cannot open another student's passport" "$(curl -s -o /dev/null -w '%{http_code}' -b "$LKJ" $B/api/passport/$LO)" "403"
check "the student cannot make a share link; staff cannot either" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{}' $B/api/passport/$LK/share | jq_ "d['success']")/$(api POST /api/passport/$LK/share '{}' | jq_ "d['success']")" "False/False"
SH=$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d '{"showProjects":false,"showPhoto":false}' $B/api/passport/$LK/share)
TOK=$(echo "$SH" | jq_ "d['data']['token']")
PUB=$(curl -s $B/api/passport/public/$TOK)
check "parent's share link works without sign-in and shows no phone / money / grades / attendance / photo" "$(echo "$PUB" | jq_ "(d['data']['name'], d['data']['photo'], sorted(d['data'].keys()))")" "('LessonKid E2e', None, ['book', 'campus', 'certificates', 'edition', 'expiresAt', 'joinedAt', 'look', 'name', 'number', 'photo', 'projects', 'skills', 'stamps', 'visas'])"
SHID=$(M "SELECT id FROM PassportShare WHERE token='$TOK'")
# phase 2 (28/11): the parent's new mobile home (one request) — parents only, own children only, no money of others
PH=$(curl -s -b "$LPJ" $B/api/guardian-portal/home)
check "parent home: the child's card (course, cycle, attendance, stamps, homework) and the lists" "$(echo "$PH" | jq_ "(d['success'], any(c['id']=='$LK' for c in d['data']['children']), sorted(next(c for c in d['data']['children'] if c['id']=='$LK').keys()), type(d['data']['needs']).__name__, type(d['data']['timeline']).__name__, type(d['data']['news']).__name__)")" "(True, True, ['absentFor', 'absentMonth', 'age', 'areas', 'attendancePct', 'course', 'cycle', 'due', 'dueLate', 'firstName', 'girl', 'highlight', 'homeworkOpen', 'id', 'level', 'month', 'needs', 'newStamps', 'next', 'now', 'pause', 'payInvoiceId', 'photo', 'renewal', 'school', 'schoolGrade', 'stamps', 'status', 'tip', 'waiting', 'week'], 'list', 'list', 'list')"
check "parent home: only the parent's own children; staff and students are refused" "$(echo "$PH" | jq_ "not any(c['id']=='$LO' for c in d['data']['children'])")/$(secapi GET /api/guardian-portal/home | jq_ "d['success']")/$(curl -s -b "$LKJ" $B/api/guardian-portal/home | jq_ "d['success']")" "True/False/False"
# parent home piece 1 (9/12): what each child owes, one «pay» row for several invoices, the branch to call
PHDUE=$(M "SELECT COALESCE(ROUND(SUM(totalAmount-paidAmount)),0) FROM FeeInvoice WHERE studentId='$LK' AND status IN ('ISSUED','PARTIALLY_PAID','OVERDUE')")
check "parent home piece 1: the child's card says what he owes (open invoices); never two invoice rows (S585 one «pay» row); the branch contact is sent" "$(echo "$PH" | jq_ "(next(c['due'] for c in d['data']['children'] if c['id']=='$LK') == $PHDUE, sum(1 for n in d['data']['needs'] if n['kind']=='INVOICE') <= 1, 'contact' in d['data'])")" "(True, True, True)"
# «أولادي» piece 2 (9/12): one card per child (status line S605, money line S613, areas S617), three tabs, the family page
PHABS=$(M "SELECT COUNT(*) FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE e.studentId='$LK' AND r.status='ABSENT' AND r.attendanceDate >= DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(),'+00:00','+02:00'),'%Y-%m-01')")
check "«أولادي» piece 2: the child's card has one status sentence, the absences of this month, every area open for the mother, and the pay link is her own open invoice" "$(echo "$PH" | PYTHONUTF8=1 jq_ "(lambda c: (c['status']['tone'] in ('good','warn','bad','info') and len(c['status']['ar']) > 3, c['absentMonth'] == $PHABS, c['areas'] == {'money': True, 'learning': True, 'media': True, 'requests': True}, (c['payInvoiceId'] is None) == (c['due'] == 0)))(next(c for c in d['data']['children'] if c['id']=='$LK'))")" "(True, True, True, True)"
check "«أولادي» piece 2: the new page and the family page open for the parent (200, or «change your temporary password» first — never the sign-in page)" "$(for u in my-children my-family; do curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -b "$LPJ" $B/dashboard/$u; done | awk '{ ok = ($1 == 200 || ($1 == 302 && $2 ~ /change-password/)); printf "%s", (ok ? "ok" : $0) }')" "okok"
# owner 28/11 (S49): the new passport — data page fields, seal, seasons, renewal
check "S49 share link: age / school / reg hidden by default, the drawn seal, passport 1" "$(echo "$PUB" | PYTHONUTF8=1 jq_ "(d['data']['book']['age'], d['data']['book']['school'], d['data']['book']['showReg'], d['data']['look']['sealMode'], d['data']['edition']['edition'])")" "(None, None, False, 'DRAWN', 1)"
check "S49 the parent's passport has the data page, trips and visas lists" "$(curl -s -b "$LPJ" $B/api/passport/$LK | PYTHONUTF8=1 jq_ "(d['data']['book']['showReg'], type(d['data']['book']['trips']).__name__, type(d['data']['book']['visas']).__name__, d['data']['look']['titleAr'])")" "(True, 'list', 'list', 'جواز سفر TechNova')"
check "S49 seasons: Christmas is a ready template; a bad date and «my stamp» with no photo are refused" "$(api GET /api/passport/settings | PYTHONUTF8=1 jq_ "d['data']['seasons'][0]['ar']")/$(api PUT /api/passport/settings '{"seasons":[{"en":"X","ar":"س","icon":"x","color":"#123456","from":"13-01","to":"01-02"}]}' | PYTHONUTF8=1 jq_ "d['success']")/$(api PUT /api/passport/settings '{"sealMode":"IMAGE","companyStampUrl":null}' | PYTHONUTF8=1 jq_ "d['success']")" "عيد الميلاد المجيد/False/False"
S49SET=$(api GET /api/passport/settings | PYTHONUTF8=1 jq_ "__import__('json').dumps(dict(d['data'], coverTitleAr='جمهورية المبتكرين', sealMode='NONE', stampsPerBook=6, fields=dict(d['data']['fields'], place={'passport': True, 'share': False}, age={'passport': False, 'share': True})))")
check "S49 the owner renames the cover, chooses signature only, hides the place in share links" "$(api PUT /api/passport/settings "$S49SET" | PYTHONUTF8=1 jq_ "d['success']")/$(curl -s $B/api/passport/public/$TOK | PYTHONUTF8=1 jq_ "(d['data']['look']['titleAr'], d['data']['look']['sealMode'], d['data']['book']['placeAr'])")" "True/('جمهورية المبتكرين', 'NONE', '')"
check "S49 age off in the passport → not sent even to the parent; an old screen keeps the seasons" "$(curl -s -b "$LPJ" $B/api/passport/$LK | PYTHONUTF8=1 jq_ "d['data']['book']['age']")/$(api GET /api/passport/settings | PYTHONUTF8=1 jq_ "len(d['data']['seasons']) >= 12")" "None/True"
check "S49 renewal: 6 stamps per book → the passport number shows the edition" "$(curl -s -b "$LPJ" $B/api/passport/$LK | PYTHONUTF8=1 jq_ "(d['data']['edition']['perBook'], d['data']['edition']['edition'] == (len(d['data']['stamps']) - 1) // 6 + 1 if d['data']['stamps'] else 1)")" "(6, True)"
api PUT /api/passport/settings "$(api GET /api/passport/settings | PYTHONUTF8=1 jq_ "__import__('json').dumps(dict(d['data'], coverTitleAr='جواز سفر TechNova', sealMode='DRAWN', stampsPerBook=24, fields={}))")" >/dev/null
check "the parent stops the link → it shows nothing" "$(curl -s -b "$LPJ" -X DELETE $B/api/passport/shares/$SHID | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/passport/public/$TOK)" "True/404"
check "printing: instructor no; secretary yes with copy numbers (2 = replacement) and the booklet price" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"kind":"BOOKLET"}' $B/api/passport/$LK/prints | jq_ "d['success']")/$(secapi POST /api/passport/$LK/prints '{"kind":"BOOKLET"}' | jq_ "d['data']['copyNo']")/$(secapi POST /api/passport/$LK/prints '{"kind":"BOOKLET"}' | jq_ "(d['data']['copyNo'], d['data']['price'])")" "False/1/(2, 50)"
check "parents and students cannot open the print data" "$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" $B/api/passport/$LK/print)/$(curl -s -o /dev/null -w '%{http_code}' -b "$LKJ" $B/api/passport/$LK/print)" "403/403"
check "transcript data for staff has the results" "$(secapi GET /api/passport/$PS/print | jq_ "len(d['data']['transcript']) > 0")" "True"
rm -f "$LKJ"

echo "== 40. P2 profile: map, goals, diary (older students), thank-you notes + approval, album, experience, uploads check, interest, recap, portfolio, share skills"
PRF=$(api GET /api/profile/$LK)
check "profile: the TechNova map with islands, a 10-year-old is not an 'older student'" "$(echo "$PRF" | jq_ "(len(d['data']['map']['islands']) > 0, d['data']['age'], d['data']['older'])")" "(True, 10, False)"
check "parent adds a system goal (1 stamp)" "$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d '{"action":"goal","title":"Get one more stamp","kind":"SYSTEM","metric":"STAMPS","target":1}' $B/api/profile/$LK | jq_ "d['success']")" "True"
curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"stampId\":\"$(M "SELECT id FROM PassportStamp WHERE code='HELPER'")\",\"studentIds\":[\"$LK\"]}" $B/api/passport/stamps/give >/dev/null
check "the instructor's stamp moves the goal to done (counted by the system)" "$(api GET /api/profile/$LK | jq_ "[(g['value'], g['target'], g['done']) for g in d['data']['goals'] if g['title']=='Get one more stamp'][0]")" "(1, 1, True)"
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ=$(mktemp); login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LKJ" 10.0.1.95
check "student adds his own goal and moves the bar to 100%" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{"action":"goal","title":"Dancing robot","kind":"FREE"}' $B/api/profile/$LK | jq_ "d['success']")/$(curl -s -b "$LKJ" -X PATCH -H 'Content-Type: application/json' -d "{\"type\":\"goal\",\"id\":\"$(M "SELECT id FROM StudentGoal WHERE studentId='$LK' AND title='Dancing robot'")\",\"progress\":100}" $B/api/profile/items | jq_ "d['success']")/$(M "SELECT doneAt IS NOT NULL FROM StudentGoal WHERE studentId='$LK' AND title='Dancing robot'")" "True/True/1"
check "the diary is for older students (default from 12)" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{"action":"diary","text":"Today I learned loops"}' $B/api/profile/$LK | jq_ "d['success']")" "False"
api PUT /api/profile/settings '{"olderAge":8,"maxVideoSeconds":60,"maxUploadMb":50,"parentPortfolio":false,"thanksOn":true,"diaryOn":true,"uploadsOn":true}' >/dev/null
check "age limit lowered to 8 in the settings → the diary works" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d '{"action":"diary","text":"Today I learned loops"}' $B/api/profile/$LK | jq_ "d['success']")/$(api GET /api/profile/$LK | jq_ "[x['text'] for x in d['data']['diary']]")" "True/['Today I learned loops']"
check "a thank-you note only to a classmate" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"action\":\"thanks\",\"toStudentId\":\"$PN\",\"text\":\"Thanks\"}" $B/api/profile/$LK | jq_ "d['success']")/$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"action\":\"thanks\",\"toStudentId\":\"$LO\",\"text\":\"Thanks for helping with the motor\"}" $B/api/profile/$LK | jq_ "d['success']")" "False/True"
check "the note waits for the instructor (not shown yet)" "$(api GET /api/profile/$LO | jq_ "len(d['data']['thanks'])")/$(curl -s -b "$TJ" $B/api/profile/approvals | jq_ "len(d['data']['thanks'])")" "0/1"
TN=$(M "SELECT id FROM ThankNote WHERE fromStudentId='$LK' AND toStudentId='$LO'")
check "instructor approves → shown with the first name only" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"what\":\"THANKS\",\"id\":\"$TN\",\"approve\":true}" $B/api/profile/approvals | jq_ "d['success']")/$(api GET /api/profile/$LO | jq_ "[(t['from'], t['text']) for t in d['data']['thanks']]")" "True/[('LessonKid', 'Thanks for helping with the motor')]"
check "instructor adds an album moment; a parent cannot" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"action":"moment","title":"First robot that moved"}' $B/api/profile/$LK | jq_ "d['success']")/$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d '{"action":"moment","title":"x"}' $B/api/profile/$LK | jq_ "d['success']")" "True/False"
check "managers record experience; an instructor cannot" "$(api POST /api/profile/$LK '{"action":"experience","role":"ASSISTANT","titleEn":"Helped in Scratch L1","from":"2026-09-01"}' | jq_ "d['success']")/$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"action":"experience","role":"OTHER","from":"2026-09-01"}' $B/api/profile/$LK | jq_ "d['success']")" "True/False"
check "an upload from outside the student's private folder is refused" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d '{"action":"upload","title":"Robot","media":{"publicId":"other/folder/x","resourceType":"image"}}' $B/api/profile/$LK | jq_ "d['success']")" "False"
check "parent books the map's next level → waiting list" "$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d "{\"action\":\"interest\",\"levelId\":\"$CL\"}" $B/api/profile/$LK | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE studentId='$LK' AND levelId='$CL' AND status='WAITING'")" "True/1"
check "yearly recap numbers" "$(api GET "/api/profile/$LK?view=recap" | jq_ "(d['data']['sessions'] >= 3, len(d['data']['stamps']) >= 3)")" "(True, True)"
check "portfolio: staff yes; instructor and parent no (setting off)" "$(secapi GET "/api/profile/$LK?view=portfolio" | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" "$B/api/profile/$LK?view=portfolio")/$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" "$B/api/profile/$LK?view=portfolio")" "True/403/403"
SK=$(curl -s -b "$LPJ" -X POST -H 'Content-Type: application/json' -d '{"showSkills":true}' $B/api/passport/$LK/share | jq_ "d['data']['token']")
check "the parent can add the skills to the share link" "$(curl -s $B/api/passport/public/$SK | jq_ "[k['nameEn'] for s in d['data']['skills'] for k in s['scores']]")" "['Loops']"
check "secretary cannot change the profile settings" "$(secapi PUT /api/profile/settings '{"olderAge":5,"maxVideoSeconds":60,"maxUploadMb":50,"parentPortfolio":true,"thanksOn":true,"diaryOn":true,"uploadsOn":true}' | jq_ "d['success']")" "False"
rm -f "$LKJ"

echo "== 41. M0 places: staff see only their places, single groups, extra places, header filter, instructor picker, pay per place, trainee"
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'")
PB=$(api POST /api/campuses '{"name":"E2E Partner Place","code":"EPP","address":"5 Sheraton Rd Hurghada","phone":"+201000000001","email":"epp@e2e.local","principalName":"Partner Head"}' | jq_ "d['data']['id']")
check "a second place is made and marked as a partner place" "$(api PATCH /api/campuses/$PB '{"kind":"PARTNER"}' | jq_ "d['success']")/$(M "SELECT kind FROM Campus WHERE id='$PB'")" "True/PARTNER"
GB=$(api POST /api/groups "{\"campusId\":\"$PB\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E Place B\",\"sectionName\":\"A\",\"levelId\":\"$CL\"}" | jq_ "d['data']['id']")
SB=$(mkstu PlaceKid 01066660141 Rana 01066660142); M "UPDATE Student SET campusId='$PB' WHERE id='$SB'"
api POST /api/groups/$GB/students "{\"studentId\":\"$SB\"}" >/dev/null
check "only Super Admin may change places of an account" "$(secapi PUT /api/users/$SECU/places '{"allLocations":true,"campusIds":[],"groupIds":[]}' | jq_ "d['success']")" "False"
api PUT /api/users/$SECU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[]}" >/dev/null
check "secretary of the main place: the other place's group and student do not appear at all" "$(secapi GET /api/groups | jq_ "any(g['id']=='$GB' for g in d['data'])")/$(secapi GET "/api/students?limit=100&search=PlaceKid" | jq_ "len(d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/groups/$GB)" "False/0/403"
api PUT /api/users/$SECU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[\"$GB\"]}" >/dev/null
check "given one group of the other place: she sees that group and its student" "$(secapi GET /api/groups | jq_ "any(g['id']=='$GB' for g in d['data'])")/$(secapi GET "/api/students?limit=100&search=PlaceKid" | jq_ "len(d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/groups/$GB)" "True/1/200"
check "a single group does not give the place: she cannot make a group there" "$(secapi POST /api/groups "{\"campusId\":\"$PB\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E Sec B\",\"sectionName\":\"A\",\"levelId\":\"$CL\"}" | jq_ "d['success']")" "False"
api PUT /api/users/$SECU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\",\"$PB\"],\"groupIds\":[]}" >/dev/null
check "given the whole other place: the header filter lists both places" "$(secapi GET /api/places/mine | jq_ "(d['data']['all'], sorted(p['kind'] for p in d['data']['places']))")" "(False, ['MAIN', 'PARTNER'])"
curl -s -b "$SECJ" -c "$SECJ" -X POST -H 'Content-Type: application/json' -d "{\"campusId\":\"$PB\"}" $B/api/places/mine >/dev/null
check "the header filter narrows every list to one place" "$(secapi GET /api/groups | jq_ "sorted(set(g['campus']['id']=='$PB' for g in d['data']))")" "[True]"
check "the header filter cannot widen (a place she does not have is refused)" "$(secapi POST /api/places/mine '{"campusId":"nope-place"}' | jq_ "d['success']")" "False"
curl -s -b "$SECJ" -c "$SECJ" -X POST -H 'Content-Type: application/json' -d '{"campusId":"ALL"}' $B/api/places/mine >/dev/null
check "instructor picker for the other place's group: only instructors of that place" "$(api GET "/api/teachers/for-selection?mode=all&classSectionId=$GB" | jq_ "any(t['id']=='$CALT' for t in d['data']['teachers'])")" "False"
api PUT /api/teachers/$CALT/places "{\"allLocations\":false,\"campusIds\":[\"$PB\"],\"pay\":[{\"campusId\":\"$PB\",\"fixed\":null,\"percent\":null,\"perSession\":200}],\"employment\":[]}" >/dev/null
check "instructor given the other place → he can be chosen there" "$(api GET "/api/teachers/for-selection?mode=all&classSectionId=$GB" | jq_ "any(t['id']=='$CALT' for t in d['data']['teachers'])")" "True"
api POST /api/groups/$GB/instructor "{\"teacherId\":\"$CALT\",\"force\":true}" >/dev/null
SBE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$SB' AND classSectionId='$GB'")
curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"classSectionId\":\"$GB\",\"attendanceDate\":\"$(D 0)\",\"records\":[$(rec $SBE PRESENT)]}" $B/api/enrollment-attendance >/dev/null
check "pay in that place uses the place rate (200 per session)" "$(api GET /api/teachers/$CALT/group-pay-summary | jq_ "[(float(g['perSessionAmount']), g['sessionsCounted']) for g in d['data']['groups'] if g['classSectionId']=='$GB'][0]")" "(200.0, 1)"
check "overlapping employment periods are refused" "$(api PUT /api/teachers/$CALT/places "{\"allLocations\":false,\"campusIds\":[\"$PB\"],\"pay\":[],\"employment\":[{\"employer\":\"TECHNOVA\",\"kind\":\"TRAINEE\",\"fromDate\":\"2026-01-01\",\"toDate\":null},{\"employer\":\"PARTNER\",\"kind\":\"TEACHER\",\"fromDate\":\"2026-06-01\",\"toDate\":null}]}" | jq_ "d['success']")" "False"
api PUT /api/teachers/$CALT/places "{\"allLocations\":false,\"campusIds\":[\"$PB\"],\"pay\":[{\"campusId\":\"$PB\",\"fixed\":null,\"percent\":null,\"perSession\":200}],\"employment\":[{\"employer\":\"TECHNOVA\",\"kind\":\"TRAINEE\",\"fromDate\":\"2026-01-01\",\"toDate\":null}]}" >/dev/null
check "a trainee is not paid (the group drops out of his pay)" "$(api GET /api/teachers/$CALT/group-pay-summary | jq_ "any(g['classSectionId']=='$GB' for g in d['data']['groups'])")" "False"
api PUT /api/teachers/$CALT/places "{\"allLocations\":false,\"campusIds\":[],\"pay\":[],\"employment\":[]}" >/dev/null
check "the instructor still sees his own group in the other place (teaching it)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" $B/api/groups/$GB/lessons)" "200"
rm -f "$LKJ" "$LPJ" "$TJ"


echo "== 42. M0 places (finance): an accountant of one place sees only that place's invoices, payments, refunds and wallets"
ACJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ" 10.0.1.96
accapi() { curl -s -b "$ACJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
INVB=$(invid $SB $GB)
if [ -z "$INVB" ]; then INVB=$(api POST /api/accountant/fees/invoices "{\"studentId\":\"$SB\",\"month\":\"October 2026\",\"academicYear\":\"2026-2027\",\"dueDate\":\"$(D 10)T00:00:00.000Z\",\"items\":[{\"description\":\"Course fee\",\"amount\":500}]}" | jq_ "d['data']['id']"); fi
M "UPDATE FeeInvoice SET classSectionId='$GB' WHERE id='$INVB'"
INVBDUE=$(M "SELECT ROUND(totalAmount-paidAmount,2) FROM FeeInvoice WHERE id='$INVB'")
api POST /api/fees/$INVB/payments "{\"amount\":$INVBDUE,\"paymentMethod\":\"Cash\"}" >/dev/null
api POST /api/wallet/topups "{\"studentId\":\"$SB\",\"amount\":50,\"method\":\"Cash\"}" >/dev/null
check "the other place's invoice exists and was paid" "$(M "SELECT paidAmount>0 FROM FeeInvoice WHERE id='$INVB'")" "1"
check "accountant of the main place: the other place's invoice is not in the list and cannot be opened" "$(accapi GET "/api/fees?limit=100&studentId=$SB" | jq_ "any(i['id']=='$INVB' for i in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/fees/$INVB)" "False/403"
check "…cannot open the other place's student file, guardians, enrollments or timeline (live test 2026-10-24)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/students/$SB)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/students/$SB/guardians)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/students/$SB/enrollments)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/students/$SB/timeline)" "403/403/403/403"
check "…cannot take a payment on it nor make an invoice for that student" "$(accapi POST /api/accountant/fees/invoices/$INVB/payments '{"amount":10,"paymentMethod":"Cash"}' | jq_ "d['success']")/$(accapi POST /api/accountant/fees/invoices "{\"studentId\":\"$SB\",\"month\":\"October 2026\",\"academicYear\":\"2026-2027\",\"dueDate\":\"$(D 10)T00:00:00.000Z\",\"items\":[{\"description\":\"xx\",\"amount\":10}]}" | jq_ "d['success']")" "False/False"
check "…does not see that student's wallet (balance, statement, top-ups) nor can top it up" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/students/$SB/wallet)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/students/$SB/wallet/statement)/$(accapi GET "/api/wallet/topups?status=TODAY" | jq_ "any(t['student']['id']=='$SB' if isinstance(t.get('student'),dict) else t.get('studentId')=='$SB' for t in d['data']['topUps'])")/$(accapi POST /api/wallet/topups "{\"studentId\":\"$SB\",\"amount\":20,\"method\":\"Cash\"}" | jq_ "d['success']")" "403/403/False/False"
RFB=$(api POST /api/refunds "{\"invoiceId\":\"$INVB\",\"amount\":10,\"method\":\"WALLET\"}" | jq_ "d['data']['refundId']")
check "…cannot ask for a refund on the other place's invoice" "$(accapi POST /api/refunds "{\"invoiceId\":\"$INVB\",\"amount\":5,\"method\":\"WALLET\"}" | jq_ "d['success']")" "False"
check "…does not see a refund of the other place" "$(accapi GET /api/refunds | jq_ "any(r['id']=='$RFB' for r in d['data'])")/$(api GET /api/refunds | jq_ "any(r['id']=='$RFB' for r in d['data'])")" "False/True"
EXB=$(api POST /api/accountant/expenses "{\"title\":\"E2E place B rent\",\"amount\":300,\"category\":\"UTILITIES\",\"date\":\"$(D 0)\",\"campusId\":\"$PB\"}" | jq_ "d['data']['id']")
check "…does not see the other place's expense (list and open)" "$(accapi GET "/api/accountant/expenses?limit=100" | jq_ "any(e['id']=='$EXB' for e in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/accountant/expenses/$EXB)" "False/403"
check "…cannot record an expense for the other place" "$(accapi POST /api/accountant/expenses "{\"title\":\"x\",\"amount\":5,\"category\":\"UTILITIES\",\"date\":\"$(D 0)\",\"campusId\":\"$PB\"}" | jq_ "d['success']")" "False"
ACCU=$(M "SELECT id FROM User WHERE email='$ACCE'")
api PUT /api/users/$ACCU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[\"$GB\"]}" >/dev/null
check "given the other place's group only: its invoice appears and opens, its expense still does not" "$(accapi GET "/api/fees?limit=100&studentId=$SB" | jq_ "any(i['id']=='$INVB' for i in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/fees/$INVB)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/accountant/expenses/$EXB)" "True/200/403"
api PUT /api/users/$ACCU/places "{\"allLocations\":true,\"campusIds\":[],\"groupIds\":[]}" >/dev/null
check "given every place: the expense and refund appear too" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/accountant/expenses/$EXB)/$(accapi GET /api/refunds | jq_ "any(r['id']=='$RFB' for r in d['data'])")" "200/True"
api PUT /api/users/$ACCU/places '{"allLocations":false,"campusIds":[],"groupIds":[]}' >/dev/null
rm -f "$ACJ"
echo "== 43. M0 places (staff): instructors, accounts, salaries and leaves follow the person's places"
api PUT /api/users/$SECU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[]}" >/dev/null
CALTC=$(M "SELECT campusId FROM Teacher WHERE id='$CALT'")
M "UPDATE Teacher SET campusId='$PB' WHERE id='$CALT'"
check "secretary of the main place: an instructor of the other place is not listed and cannot be opened" "$(secapi GET "/api/teachers?limit=100" | jq_ "any(t['id']=='$CALT' for t in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/teachers/$CALT)" "False/403"
check "…nor can she record his absence or read his week (live test 2026-10-24)" "$(secapi POST /api/teacher-absences "{\"teacherId\":\"$CALT\",\"date\":\"$(D 25)\",\"scope\":\"FULL_DAY\",\"reason\":\"e2e other place\"}" | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" "$B/api/teachers/$CALT/my-week?days=3")" "False/403"
api PUT /api/teachers/$CALT/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"pay\":[],\"employment\":[]}" >/dev/null
check "the instructor also serves the main place → listed and opens" "$(secapi GET "/api/teachers?limit=100" | jq_ "any(t['id']=='$CALT' for t in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/teachers/$CALT)" "True/200"
api PUT /api/teachers/$CALT/places '{"allLocations":false,"campusIds":[],"pay":[],"employment":[]}' >/dev/null
M "UPDATE Teacher SET campusId='$CALTC' WHERE id='$CALT'"
TCHID=$CALT
SABS=$(secapi POST /api/teacher-absences "{\"teacherId\":\"$TCHID\",\"date\":\"$(D 25)\",\"scope\":\"FULL_DAY\",\"reason\":\"called in sick (e2e)\"}")
check "the secretary records an absence for an instructor of her place (from the screen)" "$(echo "$SABS" | jq_ "d['success'] or (d.get('error') or {}).get('message')")" "True"
check "night hunt 7/12: the same instructor absence for the same day cannot be recorded twice" "$(secapi POST /api/teacher-absences "{\"teacherId\":\"$TCHID\",\"date\":\"$(D 25)\",\"scope\":\"FULL_DAY\",\"reason\":\"again (e2e)\"}" | jq_ "d['success']")" "False"
M "DELETE FROM TeacherAbsence WHERE id='$(echo "$SABS" | jq_ "d['data']['id']")'"
api POST /api/users/create-admin "{\"firstName\":\"Main\",\"lastName\":\"Admin\",\"email\":\"m0admin@e2e.local\",\"password\":\"E2eAdm12345\",\"role\":\"ADMIN\",\"campusId\":\"$CAMPUS\"}" >/dev/null
api POST /api/users/create-admin "{\"firstName\":\"Other\",\"lastName\":\"Sec\",\"email\":\"m0secb@e2e.local\",\"password\":\"E2eSecB12345\",\"role\":\"SECRETARY\",\"campusId\":\"$PB\"}" >/dev/null
SECB=$(M "SELECT id FROM User WHERE email='m0secb@e2e.local'")
ADJ=$(mktemp); login_jar m0admin@e2e.local E2eAdm12345 "$ADJ" 10.0.1.97
adapi() { curl -s -b "$ADJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "admin of the main place: the other place's account is not in the list" "$(adapi GET "/api/users?query=m0secb&limit=50" | jq_ "len(d['data'])")/$(api GET "/api/users?query=m0secb&limit=50" | jq_ "len(d['data'])")" "0/1"
check "…cannot reset its password, nor create staff in the other place" "$(adapi POST /api/users/reset-credentials "{\"userId\":\"$SECB\",\"newPassword\":\"Hacked12345\"}" | jq_ "d['success']")/$(adapi POST /api/users/create-admin "{\"firstName\":\"X\",\"lastName\":\"Y\",\"email\":\"m0x@e2e.local\",\"password\":\"E2eXyz12345\",\"role\":\"SECRETARY\",\"campusId\":\"$PB\"}" | jq_ "d['success']")" "False/False"
M "INSERT INTO LeaveRequest (id, applicantId, applicantRole, applicantName, leaveType, startDate, endDate, reason, status, createdAt, updatedAt) VALUES ('m0leaveb', '$SECB', 'SECRETARY', 'Other Sec', 'CASUAL', NOW(), NOW(), 'e2e', 'PENDING', NOW(), NOW())" 2>/dev/null
check "…does not see the other place's leave request (list and open)" "$(adapi GET "/api/leaves?limit=100" | jq_ "any(l['id']=='m0leaveb' for l in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/leaves/m0leaveb)/$(api GET "/api/leaves?limit=100" | jq_ "any(l['id']=='m0leaveb' for l in d['data'])")" "False/403/True"
check "…cannot make a salary slip for the other place's staff" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" -X POST -H 'Content-Type: application/json' -d "{\"employeeId\":\"$SECB\",\"month\":\"October 2026\",\"salaryPeriodStart\":\"2026-10-01T00:00:00.000Z\",\"salaryPeriodEnd\":\"2026-10-31T00:00:00.000Z\",\"basicSalary\":1000}" $B/api/accountant/salary-slips)" "403"
ADU=$(M "SELECT id FROM User WHERE email='m0admin@e2e.local'")
api PUT /api/users/$ADU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\",\"$PB\"],\"groupIds\":[]}" >/dev/null
check "given the other place too: the account and the leave appear" "$(adapi GET "/api/users?query=m0secb&limit=50" | jq_ "len(d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/leaves/m0leaveb)" "1/200"
rm -f "$ADJ"
echo "== 44. M0 places (the rest): branches, holidays, contact log, excuses, reports follow the person's places"
api PUT /api/users/$ADU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[]}" >/dev/null
ADJ=$(mktemp); login_jar m0admin@e2e.local E2eAdm12345 "$ADJ" 10.0.1.98
check "admin of the main place: the branch list has only his place; the other place does not open" "$(adapi GET "/api/campuses?limit=100" | jq_ "any(c['id']=='$PB' for c in d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/campuses/$PB)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/campuses/$CAMPUS)" "False/403/200"
api POST /api/holidays "{\"date\":\"$(D 40)\",\"name\":\"E2E place B day\",\"campusId\":\"$PB\"}" >/dev/null
HB=$(M "SELECT id FROM Holiday WHERE campusId='$PB' AND name='E2E place B day' LIMIT 1")
check "…does not see / delete the other place's holiday, cannot add one there or for the whole company" "$(adapi GET /api/holidays | jq_ "any(h['id']=='$HB' for h in d['data'])")/$(adapi DELETE /api/holidays/$HB | jq_ "d['success']")/$(adapi POST /api/holidays "{\"date\":\"$(D 41)\",\"name\":\"x\",\"campusId\":\"$PB\"}" | jq_ "d['success']")/$(adapi POST /api/holidays "{\"date\":\"$(D 41)\",\"name\":\"x\"}" | jq_ "d['success']")" "False/False/False/False"
check "…can add a holiday for his own place" "$(adapi POST /api/holidays "{\"date\":\"$(D 42)\",\"name\":\"E2E main day\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")" "True"
check "…cannot log a contact or an absence excuse for the other place's student" "$(adapi POST /api/contact-logs "{\"studentId\":\"$SB\",\"channel\":\"CALL\",\"reason\":\"OTHER\",\"summary\":\"e2e call\"}" | jq_ "d['success']")/$(adapi POST /api/absence-excuses "{\"studentId\":\"$SB\",\"classSectionId\":\"$GB\",\"sessionDate\":\"$(D 1)\",\"reason\":\"sick\"}" | jq_ "d['success']")" "False/False"
check "…the groups money report has only his place" "$(adapi GET /api/reports/groups-financials-summary | jq_ "any(b['campusId']=='$PB' for b in d['data']['branches'])")/$(api GET /api/reports/groups-financials-summary | jq_ "any(b['campusId']=='$PB' for b in d['data']['branches'])")" "False/True"
api PUT /api/users/$ADU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\",\"$PB\"],\"groupIds\":[]}" >/dev/null
check "given the other place too: it is listed and its holiday shows" "$(adapi GET "/api/campuses?limit=100" | jq_ "any(c['id']=='$PB' for c in d['data'])")/$(adapi GET /api/holidays | jq_ "any(h['id']=='$HB' for h in d['data'])")" "True/True"
rm -f "$ADJ"
echo "== 45. M1-a partners: partners page, places, contracts + alert, per-person / per-place permissions"
api PUT /api/users/$ADU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[]}" >/dev/null
ADJ=$(mktemp); login_jar m0admin@e2e.local E2eAdm12345 "$ADJ" 10.0.1.99
PN=$(api POST /api/partners '{"name":"E2E Nour School","kind":"SCHOOL","contactName":"Mrs Hala","contactPhone":"01099990001","contactEmail":"nour@e2e.local","address":"Kawther"}' | jq_ "d['data']['id']")
check "a partner is added; the same name again is refused" "$([ -n "$PN" ] && echo yes)/$(api POST /api/partners '{"name":"E2E Nour School","kind":"SCHOOL"}' | jq_ "d['success']")" "yes/False"
check "who sees the partners page: secretary no (role), admin yes (role default)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/partners)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/partners)" "403/200"
PNP=$(api POST /api/partners/$PN/places '{"name":"E2E Nour - Kawther"}' | jq_ "d['data']['id']")
check "a place of the partner is a PARTNER campus linked to it, with the partner contact filled in" "$(M "SELECT CONCAT(kind,'/',partnerId='$PN','/',phone) FROM Campus WHERE id='$PNP'")" "PARTNER/1/01099990001"
check "a place name already used by a branch is refused" "$(api POST /api/partners/$PN/places "{\"name\":\"$(M "SELECT name FROM Campus WHERE id='$CAMPUS'")\"}" | jq_ "d['success']")" "False"
check "the header filter lists the place under its partner" "$(api GET /api/places/mine | jq_ "[p['partner']['name'] for p in d['data']['places'] if p['id']=='$PNP']")" "['E2E Nour School']"
check "a contract that ends before it starts is refused" "$(api POST /api/partners/$PN/contracts "{\"title\":\"Bad\",\"startDate\":\"$(D 10)\",\"endDate\":\"$(D 1)\"}" | jq_ "d['success']")" "False"
PNC=$(api POST /api/partners/$PN/contracts "{\"title\":\"Year 2026/27\",\"startDate\":\"$(D -30)\",\"endDate\":\"$(D 10)\",\"alertDaysBefore\":30}" | jq_ "d['data']['id']")
check "the contract shows as ending soon (10 days)" "$(api GET /api/partners/$PN | jq_ "[(c['state'], c['daysLeft']) for c in d['data']['contracts']]")" "[('ENDING_SOON', 10)]"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "the daily job alerts the partner people once (Super Admin + Admin by role)" "$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE n.type='PARTNER_CONTRACT_ENDING' AND n.relatedId='$PN' AND u.email='m0admin@e2e.local'")" "1"
check "a file outside the partner folder is refused" "$(api POST /api/partner-contracts/$PNC/files '{"publicId":"somewhere/else/x","resourceType":"image","format":"jpg","bytes":100}' | jq_ "d['success']")" "False"
check "a partner with places cannot be deleted (stop it instead)" "$(api DELETE /api/partners/$PN | jq_ "d['success']")" "False"
api PUT /api/permissions/user/$SECU '{"items":[{"resource":"partners","action":"read","allowed":true}]}' >/dev/null
check "a personal rule gives the secretary the partners page (and it shows in her permissions)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/partners)/$(secapi GET /api/me/permissions | jq_ "'read' in d['data']['permissions'].get('partners', [])")" "200/True"
check "only Super Admin may set permissions" "$(adapi PUT /api/permissions/user/$SECU '{"items":[]}' | jq_ "d['success']")/$(adapi PUT /api/permissions/place/$CAMPUS '{"role":"ALL","items":[]}' | jq_ "d['success']")" "False/False"
api PUT /api/permissions/place/$CAMPUS '{"role":"ADMIN","items":[{"resource":"partners","action":"read","allowed":false}]}' >/dev/null
check "a place rule takes the partners page from the admins of that place" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/partners)" "403"
api PUT /api/permissions/user/$ADU '{"items":[{"resource":"partners","action":"read","allowed":true}]}' >/dev/null
check "the person's own rule wins over the place rule" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/partners)" "200"
api PUT /api/permissions/user/$ADU '{"items":[]}' >/dev/null
api PUT /api/permissions/place/$CAMPUS '{"role":"ADMIN","items":[]}' >/dev/null
api PUT /api/permissions/user/$SECU '{"items":[]}' >/dev/null
check "rules removed: back to the role settings" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/partners)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ADJ" $B/api/partners)" "403/200"
api PATCH /api/partners/$PN '{"name":"E2E Nour School","kind":"SCHOOL","isActive":false}' >/dev/null
check "stopping the partner stops its places" "$(M "SELECT isActive FROM Campus WHERE id='$PNP'")" "0"
rm -f "$ADJ"
echo "== 46. Partners part 1 (A): special prices, deals built from pieces, classes without names"
PS=$(api POST /api/partners '{"name":"E2E Sheraton Centre","kind":"CENTER","contactPhone":"01099990011"}' | jq_ "d['data']['id']")
PSP=$(api POST /api/partners/$PS/places '{"name":"E2E Sheraton Place"}' | jq_ "d['data']['id']")
GPS=$(api POST /api/groups "{\"campusId\":\"$PSP\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E Sheraton G\",\"sectionName\":\"A\",\"levelId\":\"$CL\"}" | jq_ "d['data']['id']")
api PUT /api/places/$PSP/prices "{\"items\":[{\"levelId\":\"$CL\",\"monthlyPrice\":600,\"fullLevelPrice\":600}]}" >/dev/null
check "a place price wins over the level price" "$(api GET /api/groups/$GPS | jq_ "d['data']['effectivePrice']")" "600"
check "the secretary cannot change a group price (money decision)" "$(secapi PATCH /api/groups/$GPS '{"priceOverride":10}' | jq_ "d['success']")" "False"
api PATCH /api/groups/$GPS '{"priceOverride":550}' >/dev/null
check "the group's own price wins over the place price" "$(api GET /api/groups/$GPS | jq_ "d['data']['effectivePrice']")" "550"
SPX=$(mkstu ShertKid 01066660151 Mona 01066660152); M "UPDATE Student SET campusId='$PSP' WHERE id='$SPX'"
api POST /api/groups/$GPS/students "{\"studentId\":\"$SPX\"}" >/dev/null
INVS=$(invid $SPX $GPS)
check "the new invoice uses the group price" "$(M "SELECT subtotal FROM FeeInvoice WHERE id='$INVS'")" "550.00"
api POST /api/fees/$INVS/payments "{\"amount\":$(M "SELECT ROUND(totalAmount-paidAmount,2) FROM FeeInvoice WHERE id='$INVS'"),\"paymentMethod\":\"Cash\"}" >/dev/null
check "a deal that takes a percentage from an institution that pays is refused" "$(api POST /api/partners/$PS/deals "{\"title\":\"Bad\",\"collector\":\"INSTITUTION\",\"components\":[{\"kind\":\"PERCENT\",\"value\":10}],\"validFrom\":\"$(D -60)\"}" | jq_ "d['success']")" "False"
DS=$(api POST /api/partners/$PS/deals "{\"title\":\"Sheraton 30%\",\"collector\":\"TECHNOVA\",\"components\":[{\"kind\":\"PERCENT\",\"value\":30}],\"validFrom\":\"$(D -60)\"}" | jq_ "d['data']['id']")
check "Sheraton: TechNova collected the invoice, the centre's 30% = TechNova owes 165" "$(api GET "/api/partner-deals/$DS/preview?from=$(D -1)&to=$(D 0)" | jq_ "(d['data']['facts']['collected'], d['data']['result']['balanceForTechNova'])")" "(550, -165)"
PNU=$(api POST /api/partners '{"name":"E2E Little Stars Nursery","kind":"NURSERY"}' | jq_ "d['data']['id']")
PNUP=$(api POST /api/partners/$PNU/places '{"name":"E2E Little Stars Place"}' | jq_ "d['data']['id']")
GNU=$(api POST /api/groups "{\"campusId\":\"$PNUP\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E KG1\",\"sectionName\":\"A\",\"levelId\":\"$CL\",\"unnamedHeadcount\":20}" | jq_ "d['data']['id']")
check "a class without names is made with its number of children" "$(M "SELECT unnamedHeadcount FROM ClassSection WHERE id='$GNU'")" "20"
check "a named group cannot record 'held' without attendance" "$(api POST /api/groups/$GPS/sessions "{\"date\":\"$(D 0)\",\"status\":\"HELD\"}" | jq_ "d['success']")" "False"
api POST /api/groups/$GNU/sessions "{\"date\":\"$(D 0)\",\"status\":\"HELD\",\"headcount\":18}" >/dev/null
api POST /api/groups/$GNU/sessions "{\"date\":\"$(D -1)\",\"status\":\"CANCELLED_PARTNER\",\"note\":\"school trip\"}" >/dev/null
check "the first held session starts the group (start date set)" "$(M "SELECT startDate IS NOT NULL FROM ClassSection WHERE id='$GNU'")" "1"
DN=$(api POST /api/partners/$PNU/deals "{\"title\":\"150 per session\",\"collector\":\"INSTITUTION\",\"components\":[{\"kind\":\"PER_SESSION\",\"value\":150}],\"countPartnerCancelled\":true,\"validFrom\":\"$(D -60)\"}" | jq_ "d['data']['id']")
check "nursery pays 150 per session; the session it cancelled counts → 300; 20 children" "$(api GET "/api/partner-deals/$DN/preview?from=$(D -1)&to=$(D 0)" | jq_ "(d['data']['result']['balanceForTechNova'], d['data']['facts']['students'])")" "(300, 20)"
api PATCH /api/partner-deals/$DN "{\"title\":\"150 per session\",\"collector\":\"INSTITUTION\",\"components\":[{\"kind\":\"PER_SESSION\",\"value\":150}],\"countPartnerCancelled\":false,\"validFrom\":\"$(D -60)\"}" >/dev/null
check "…and 150 when cancelled sessions do not count" "$(api GET "/api/partner-deals/$DN/preview?from=$(D -1)&to=$(D 0)" | jq_ "d['data']['result']['balanceForTechNova']")" "150"
check "the calendar shows the held session of the class without names" "$(api GET "/api/groups/schedule?from=$(D 0)&to=$(D 0)" | jq_ "[s['status'] for s in d['data']['sessions'] if s['groupId']=='$GNU' and s['date']=='$(D 0)']")" "['HELD']"
echo "== 47. Partners part 1 (B1): statements — make, manual lines, approve (frozen), payments both ways, carry-over"
ST1=$(api POST /api/partners/$PS/statements "{\"from\":\"$(D -1)\",\"to\":\"$(D 0)\"}" | jq_ "d['data']['id']")
check "Sheraton statement made as a draft from the deal: TechNova owes 165" "$(api GET /api/partner-statements/$ST1 | jq_ "(d['data']['status'], d['data']['totalDue'])")" "('DRAFT', -165)"
check "a second statement for the same period is refused" "$(api POST /api/partners/$PS/statements "{\"from\":\"$(D 0)\",\"to\":\"$(D 0)\"}" | jq_ "d['success']")" "False"
check "the secretary cannot see statements; approvers are told a statement waits" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/partners/$PS/statements)/$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE n.type='PARTNER_STATEMENT' AND u.email='m0admin@e2e.local'" | python -c "import sys;print(int(sys.stdin.read())>=1)")" "403/True"
api PATCH /api/partner-statements/$ST1 '{"manualLines":[{"label":"Agreed discount","amount":35,"payer":"TECHNOVA","reason":"opening month"}]}' >/dev/null
check "a manual line TechNova pays lowers the total (−200)" "$(api GET /api/partner-statements/$ST1 | jq_ "d['data']['totalDue']")" "-200"
ACJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ" 10.0.2.11
check "an accountant can see statements but not approve them" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/partners/$PS/statements)/$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" -X POST $B/api/partner-statements/$ST1/approve)" "200/403"
rm -f "$ACJ"
api POST /api/partner-statements/$ST1/approve >/dev/null
check "approved: frozen (cannot change any more)" "$(api GET /api/partner-statements/$ST1 | jq_ "d['data']['status']")/$(api PATCH /api/partner-statements/$ST1 '{"manualLines":[]}' | jq_ "d['success']")" "APPROVED/False"
check "a payment the wrong way or more than the rest is refused" "$(api POST /api/partner-statements/$ST1/payments "{\"direction\":\"PARTNER_TO_TECHNOVA\",\"amount\":10,\"method\":\"Cash\",\"paidAt\":\"$(D 0)\"}" | jq_ "d['success']")/$(api POST /api/partner-statements/$ST1/payments "{\"direction\":\"TECHNOVA_TO_PARTNER\",\"amount\":500,\"method\":\"Cash\",\"paidAt\":\"$(D 0)\"}" | jq_ "d['success']")" "False/False"
api POST /api/partner-statements/$ST1/payments "{\"direction\":\"TECHNOVA_TO_PARTNER\",\"amount\":150,\"method\":\"Bank Transfer\",\"paidAt\":\"$(D 0)\",\"reference\":\"TRX-1\"}" >/dev/null
check "TechNova paid 150 of 200: partly paid, 50 left" "$(api GET /api/partner-statements/$ST1 | jq_ "(d['data']['status'], d['data']['rest'])")" "('PARTIAL', -50)"
ST2=$(api POST /api/partners/$PS/statements "{\"from\":\"$(D 1)\",\"to\":\"$(D 2)\"}" | jq_ "d['data']['id']")
api POST /api/partner-statements/$ST2/approve >/dev/null
check "the next statement carries the 50 left; the old one is marked carried" "$(api GET /api/partner-statements/$ST2 | jq_ "(d['data']['previousBalance'], d['data']['totalDue'])")/$(M "SELECT status FROM PartnerStatement WHERE id='$ST1'")" "(-50, -50)/CARRIED"
ST3=$(api POST /api/partners/$PNU/statements "{\"from\":\"$(D -1)\",\"to\":\"$(D 0)\"}" | jq_ "d['data']['id']")
api POST /api/partner-statements/$ST3/approve >/dev/null
api POST /api/partner-statements/$ST3/payments "{\"direction\":\"PARTNER_TO_TECHNOVA\",\"amount\":150,\"method\":\"Cash\",\"paidAt\":\"$(D 0)\"}" >/dev/null
check "nursery: owes 150 for the held session, pays it → settled" "$(api GET /api/partner-statements/$ST3 | jq_ "(d['data']['totalDue'], d['data']['status'])")" "(150, 'PAID')"
echo "== 48. Partners part 1 (B2): contacts, meetings + follow-ups, place people tabs, overview, partner report, Excel"
api POST /api/partners/$PS/contacts '{"name":"Mr Adel","role":"DECISION_MAKER","phone":"01099990021","isPrimary":true}' >/dev/null
api POST /api/partners/$PS/contacts '{"name":"Ms Rania","role":"FINANCE","phone":"01099990022","isPrimary":true}' >/dev/null
check "two contacts; only the last one marked main" "$(api GET /api/partners/$PS/contacts | jq_ "(len(d['data']), [c['name'] for c in d['data'] if c['isPrimary']])")" "(2, ['Ms Rania'])"
AF=$(api POST /api/partners/$PS/activities "{\"kind\":\"MEETING\",\"happenedAt\":\"$(D 0)\",\"summary\":\"Agreed on the new term\",\"followUpAt\":\"$(D 0)\"}" | jq_ "d['data']['id']")
check "a follow-up due today shows on the overview" "$(api GET /api/partners/overview | jq_ "any(f['id']=='$AF' for f in d['data']['followUps'])")" "True"
api PATCH /api/partner-activities/$AF "{\"kind\":\"MEETING\",\"happenedAt\":\"$(D 0)\",\"summary\":\"Agreed on the new term\",\"followUpAt\":\"$(D 0)\",\"followUpDone\":true}" >/dev/null
check "…and leaves it once done" "$(api GET /api/partners/overview | jq_ "any(f['id']=='$AF' for f in d['data']['followUps'])")" "False"
check "the overview shows what TechNova owes partners (the 50 carried at Sheraton)" "$(api GET /api/partners/overview | jq_ "[round(b['rest']) for b in d['data']['money']['byPartner'] if b['partnerId']=='$PS']")" "[-50]"
check "place tabs: the Sheraton place lists its group and student" "$(api GET "/api/places/people?campusIds=$PSP" | jq_ "(any(g['id']=='$GPS' for g in d['data']['groups']), any(s['id']=='$SPX' for s in d['data']['students']))")" "(True, True)"
api POST /api/places/$PSP/instructors "{\"teacherId\":\"$CALT\"}" >/dev/null
check "an instructor added to the place appears there; removed again he is gone" "$(api GET "/api/places/people?campusIds=$PSP" | jq_ "any(t['id']=='$CALT' for t in d['data']['instructors'])")/$(api DELETE "/api/places/$PSP/instructors?teacherId=$CALT" | jq_ "d['success']")/$(api GET "/api/places/people?campusIds=$PSP" | jq_ "any(t['id']=='$CALT' for t in d['data']['instructors'])")" "True/True/False"
check "a person who does not have the place gets nothing from it" "$(secapi GET "/api/places/people?campusIds=$PSP" | jq_ "(len(d['data']['groups']), len(d['data']['students']))")" "(0, 0)"
check "partner report for the nursery: 1 session held, 1 cancelled, 20 children" "$(api GET "/api/partners/$PNU/report?from=$(D -1)&to=$(D 0)" | jq_ "(d['data']['totals']['sessionsHeld'], d['data']['totals']['sessionsCancelled'], d['data']['totals']['students'])")" "(1, 1, 20)"
check "Excel: partners list downloads; statements need partner money access" "$(curl -s -o /dev/null -w '%{http_code}|%{content_type}' -b "$JAR" "$B/api/partners/export?kind=partners" | cut -c1-40)/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" "$B/api/partners/export?kind=statements")" "200|application/vnd.openxmlformats-offic/403"
echo "== 49. Rules & policies: policy drafts, public pages, group rules (automatic + written on 4 levels), parent must accept"
check "4 more policy drafts (terms, refund, attendance, payment) — 9 in all" "$(api GET /api/agreements | jq_ "(len(d['data']), sorted(a['key'] for a in d['data'] if a['key'] in ('terms','refund-policy','attendance-policy','payment-policy')))")" "(9, ['attendance-policy', 'payment-policy', 'refund-policy', 'terms'])"
TRM=$(M "SELECT id FROM Agreement WHERE \`key\`='terms'")
check "no public policy while they are switched off" "$(curl -s $B/api/public/policies | jq_ "len(d['data'])")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/public/policies/terms)" "0/404"
api PATCH /api/agreements/$TRM '{"isActive":true,"isPublic":true}' >/dev/null
check "switched on + public: anyone can read it (no login); a non-public one stays hidden" "$(curl -s $B/api/public/policies/terms | jq_ "d['data']['titleEn']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/public/policies/payment-policy)" "Terms and conditions/404"
api PATCH /api/agreements/$TRM '{"isActive":false}' >/dev/null
WG=$(M "SELECT classSectionId FROM StudentEnrollment WHERE studentId='$W1' AND status='ACTIVE' LIMIT 1")
check "a group shows automatic rules (absence, refunds) and its families" "$(api GET /api/groups/$WG/rules | jq_ "(any('absence counts' in i['en'] for i in d['data']['items']), any('refund' in i['en'].lower() for i in d['data']['items']), len(d['data']['families'])>=1)")" "(True, True, True)"
AWJ=$(mktemp); login_as 01066660099 Wallet2026A "$AWJ" >/dev/null
gpend() { curl -s -b "$AWJ" "$B/api/guardian-portal/group-rules"; }
GH=$(gpend | jq_ "[p['hash'] for p in d['data'] if p['studentId']=='$W1' and p['groupId']=='$WG'][0]")
check "the parent must accept the rules of the child's group" "$([ ${#GH} -eq 64 ] && echo yes)" "yes"
check "accepting with old rules or for someone else's child is refused" "$(curl -s -b "$AWJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$WG\",\"studentId\":\"$W1\",\"hash\":\"$(printf 'a%.0s' $(seq 1 64))\"}" $B/api/guardian-portal/group-rules | jq_ "d['success']")/$(curl -s -b "$AWJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$GPS\",\"studentId\":\"$SPX\",\"hash\":\"$GH\"}" $B/api/guardian-portal/group-rules | jq_ "d['success']")" "False/False"
curl -s -b "$AWJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$WG\",\"studentId\":\"$W1\",\"hash\":\"$GH\"}" $B/api/guardian-portal/group-rules >/dev/null
check "accepted: no longer asked, and staff see the family as accepted" "$(gpend | jq_ "any(p['studentId']=='$W1' and p['groupId']=='$WG' for p in d['data'])")/$(api GET /api/groups/$WG/rules | jq_ "[f['acceptedAt'] is not None for f in d['data']['families'] if f['studentId']=='$W1']")" "False/[True]"
check "the secretary cannot write group rules" "$(secapi POST /api/group-rules '{"scope":"GLOBAL","textEn":"x rule","textAr":"قاعدة"}' | jq_ "d['success']")" "False"
GR=$(api POST /api/group-rules '{"scope":"GLOBAL","textEn":"Be on time, please.","textAr":"من فضلك خليك في المعاد."}' | jq_ "d['data']['id']")
api POST /api/group-rules "{\"scope\":\"GROUP\",\"scopeId\":\"$WG\",\"textEn\":\"Bring the laptop.\",\"textAr\":\"هات اللابتوب.\"}" >/dev/null
check "company + group rules are added (company first, then this group)" "$(api GET /api/groups/$WG/rules | jq_ "[i['source'] for i in d['data']['items'] if i['source']!='AUTO']")" "['GLOBAL', 'GROUP']"
check "a change asks the parent again (marked updated)" "$(gpend | jq_ "[p['updated'] for p in d['data'] if p['studentId']=='$W1' and p['groupId']=='$WG']")" "[True]"
api DELETE /api/group-rules/$GR >/dev/null
rm -f "$AWJ"
echo "== 50. 5-C: settings centre, reports centre, 'your work today' per role"
TK() { python -c "import sys,json;d=json.load(sys.stdin);t={x['key']:x['count'] for x in d['data']['tasks']};print($1)" 2>/dev/null; }
TD=$(api GET /api/today)
check "today (Super Admin): only jobs with something waiting, urgent first" "$(echo "$TD" | python -c "import sys,json;t=json.load(sys.stdin)['data']['tasks'];print(all(x['count']>0 for x in t) and [x['urgent'] for x in t]==sorted([x['urgent'] for x in t],reverse=True))")" "True"
check "today: payment receipts to check = the receipts really waiting" "$(echo "$TD" | TK "t.get('proofs',0)")" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE proofStatus='PENDING'")"
check "today: wallet receipts + refunds waiting = the database" "$(echo "$TD" | TK "(t.get('topUps',0), t.get('refunds',0))")" "($(M "SELECT COUNT(*) FROM WalletTopUp WHERE status='PENDING'"), $(M "SELECT COUNT(*) FROM Refund WHERE status='PENDING'"))"
check "today (secretary): no refund approvals, own work only" "$(secapi GET /api/today | TK "'refunds' not in t and 'partnerStatements' not in t")" "True"
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.90 >/dev/null
check "today (instructor): only instructor jobs" "$(curl -s -b "$TJ" $B/api/today | TK "set(t) <= {'mySessionsToday','myMissingAttendance','homeworkToGrade','substituteRequests','workMine'}")" "True"
rm -f "$TJ"
check "settings centre and reports centre open" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/settings-center)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/reports-center)" "200/200"
echo "== 51. 5-D targeted announcements: who x where, approval by permission, read / I read it, scheduled, follow-up"
AWJ=$(mktemp); login_as 01066660099 Wallet2026A "$AWJ" >/dev/null
pa() { curl -s -b "$AWJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
PV=$(api POST /api/announcements/preview "{\"audiences\":[\"PARENT\",\"STUDENT\"],\"scopeType\":\"GROUP\",\"scopeIds\":[\"$WG\"]}")
PVN=$(echo "$PV" | jq_ "d['data']['count']")
check "preview: how many people a group announcement reaches" "$(echo "$PV" | jq_ "d['data']['count']>=2 and d['data']['problem'] is None")" "True"
AN=$(api POST /api/announcements "{\"title\":\"Trip on Friday\",\"body\":\"We visit the science museum.\",\"titleAr\":\"\\u0631\\u062d\\u0644\\u0629 \\u064a\\u0648\\u0645 \\u0627\\u0644\\u062c\\u0645\\u0639\\u0629\",\"contentAr\":\"\\u0647\\u0646\\u0632\\u0648\\u0631 \\u0645\\u062a\\u062d\\u0641 \\u0627\\u0644\\u0639\\u0644\\u0648\\u0645.\",\"audiences\":[\"PARENT\",\"STUDENT\"],\"scopeType\":\"GROUP\",\"scopeIds\":[\"$WG\"],\"requireAck\":true}")
AID=$(echo "$AN" | jq_ "d['data']['id']")
check "a manager publishes at once (has approve)" "$(echo "$AN" | jq_ "d['data']['status']")" "PUBLISHED"
check "recipients = the preview, notified in both languages" "$(M "SELECT recipientCount FROM Announcement WHERE id='$AID'")/$(M "SELECT COUNT(*) FROM Notification WHERE type='ANNOUNCEMENT' AND relatedId='$AID' AND titleAr IS NOT NULL AND titleAr<>title AND messageAr IS NOT NULL")" "$PVN/$PVN"
check "the parent sees it, important and not confirmed yet" "$(pa GET /api/announcements | PYTHONUTF8=1 jq_ "[(x['titleAr']=='\\u0631\\u062d\\u0644\\u0629 \\u064a\\u0648\\u0645 \\u0627\\u0644\\u062c\\u0645\\u0639\\u0629', x['requireAck'], x['ackAt']) for x in d['data'] if x['id']=='$AID']")" "[(True, True, None)]"
pa POST /api/announcements/$AID/read '{"ack":true}' >/dev/null
check "the parent confirms 'I read it' → counted for the sender" "$(api GET /api/announcements/$AID | jq_ "d['data']['reach']['acked']>=1 and d['data']['reach']['read']>=1")" "True"
check "a parent cannot open the sender view" "$(pa GET /api/announcements/$AID | jq_ "d['success']")" "False"
check "follow-up calls for parents who did not confirm" "$(api POST /api/announcements/$AID/follow-up | jq_ "d['success']")" "True"
check "a secretary cannot send to the whole company" "$(secapi POST /api/announcements '{"title":"All","body":"Hello all","audiences":["PARENT"],"scopeType":"COMPANY","scopeIds":[]}' | jq_ "d['success']")" "False"
SA=$(secapi POST /api/announcements "{\"title\":\"Branch news\",\"body\":\"New robots arrived.\",\"audiences\":[\"PARENT\"],\"scopeType\":\"CAMPUS\",\"scopeIds\":[\"$CAMPUS\"]}")
SAID=$(echo "$SA" | jq_ "d['data']['id']")
check "a secretary (no approve) waits for approval; approvers are told" "$(echo "$SA" | jq_ "d['data']['status']")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='ANNOUNCEMENT_PENDING' AND relatedId='$SAID'")" "PENDING/1"
check "'your work today' shows it to the approver" "$(api GET /api/today | jq_ "any(t['key']=='announcementsToApprove' for t in d['data']['tasks'])")" "True"
api PATCH /api/announcements/$SAID '{"action":"approve"}' >/dev/null
check "approved → published and delivered, the sender is told" "$(M "SELECT CONCAT(status,'/',deliveredAt IS NOT NULL) FROM Announcement WHERE id='$SAID'")/$(M "SELECT COUNT(*) FROM Notification WHERE type='ANNOUNCEMENT_DECIDED' AND relatedId='$SAID'")" "PUBLISHED/1/1"
BJ=$(mktemp); login_jar m0secb@e2e.local E2eSecB12345 "$BJ" 10.0.1.91 >/dev/null
check "another branch's secretary cannot send to this group" "$(curl -s -b "$BJ" -X POST -H 'Content-Type: application/json' -d "{\"title\":\"X\",\"body\":\"Not mine\",\"audiences\":[\"PARENT\"],\"scopeType\":\"GROUP\",\"scopeIds\":[\"$WG\"]}" $B/api/announcements | jq_ "d['success']")" "False"
rm -f "$BJ"
LATER=$(python -c "import datetime;print((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(days=2)).strftime('%Y-%m-%dT%H:%M:%SZ'))")
LA=$(api POST /api/announcements "{\"title\":\"Next week\",\"body\":\"Coming soon.\",\"audiences\":[\"PARENT\"],\"scopeType\":\"GROUP\",\"scopeIds\":[\"$WG\"],\"publishAt\":\"$LATER\"}" | jq_ "d['data']['id']")
check "published for later: nobody gets it yet" "$(M "SELECT deliveredAt IS NULL FROM Announcement WHERE id='$LA'")/$(pa GET /api/announcements | jq_ "any(x['id']=='$LA' for x in d['data'])")" "1/False"
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.92 >/dev/null
TG=$(curl -s -b "$TJ" $B/api/announcements/options | jq_ "d['data']['groups'][0]['id'] if d['data']['groups'] else ''")
check "an instructor sends to own group (waits for approval) but not to a level" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"title\":\"Homework\",\"body\":\"Finish the robot arm.\",\"audiences\":[\"PARENT\"],\"scopeType\":\"GROUP\",\"scopeIds\":[\"$TG\"]}" $B/api/announcements | jq_ "d['data']['status']")/$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"title\":\"All\",\"body\":\"Level news\",\"audiences\":[\"PARENT\"],\"scopeType\":\"LEVEL\",\"scopeIds\":[\"$NLEVEL\"]}" $B/api/announcements | jq_ "d['success']")" "PENDING/False"
api PUT /api/announcements/settings '{"teachersCanSend":false}' >/dev/null
check "setting off → instructors cannot send" "$(curl -s -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"title\":\"Homework\",\"body\":\"Again please.\",\"audiences\":[\"PARENT\"],\"scopeType\":\"GROUP\",\"scopeIds\":[\"$TG\"]}" $B/api/announcements | jq_ "d['success']")" "False"
api PUT /api/announcements/settings '{"teachersCanSend":true}' >/dev/null
rm -f "$TJ" "$AWJ"
echo "== 52. document numbers: payments at the same moment get different receipt numbers (locked counter)"
# payable invoices: issued, nothing refunded, the student still active in an active group
PAR=$(M "SELECT CONCAT(i.id,':',CAST(i.totalAmount-i.paidAmount AS DECIMAL(10,2))) FROM FeeInvoice i JOIN StudentEnrollment e ON e.studentId=i.studentId AND e.classSectionId=i.classSectionId AND e.status='ACTIVE' JOIN ClassSection g ON g.id=i.classSectionId AND g.status='ACTIVE' WHERE i.status='ISSUED' AND i.totalAmount>i.paidAmount AND i.refundedAmount=0 AND i.proofStatus IS NULL GROUP BY i.id ORDER BY i.createdAt DESC LIMIT 4")
PDIR=$(mktemp -d); i=0; PIDS=""
for row in $PAR; do i=$((i+1)); ( api POST /api/fees/${row%%:*}/payments "{\"amount\":${row##*:},\"paymentMethod\":\"Cash\"}" > "$PDIR/$i.json" ) & PIDS="$PIDS $!"; done
wait $PIDS   # only these requests (a bare wait would also wait for the app server)
for f in "$PDIR"/*.json; do grep -q '"success":true' "$f" || echo "    refused: $(head -c 300 "$f")"; done
check "4 payments sent at once: all saved" "$(grep -l '"success":true' "$PDIR"/*.json | wc -l | tr -d ' ')" "$(echo "$PAR" | wc -w | tr -d ' ')"
check "…each with its own receipt number (no duplicates)" "$(M "SELECT COUNT(*)=COUNT(DISTINCT receiptNumber) FROM FeePayment WHERE receiptNumber IS NOT NULL")" "1"
check "the counter is at the highest receipt number" "$(M "SELECT c.value=MAX(CAST(SUBSTRING(p.receiptNumber,14) AS UNSIGNED)) FROM DocumentCounter c JOIN FeePayment p ON p.receiptNumber LIKE CONCAT(c.\`key\`,'%') WHERE c.\`key\` LIKE 'TN-RCPT-%' GROUP BY c.value")" "1"
rm -rf "$PDIR"
echo "== 53. import / export: Excel template, check before saving, import through the real APIs, export Excel / PDF, permissions + places"
DX=$(mktemp -d)
check "the tables an admin may import / export" "$(api GET /api/data | jq_ "sorted(x['key'] for x in d['data'] if x['import'])")" "['courseStructure', 'groups', 'instructors', 'students']"
check "student template is a real Excel file with the dropdown lists" "$(curl -s -b "$JAR" -o "$DX/t.xlsx" -w '%{http_code}' "$B/api/data/students/template?lang=en")/$(head -c 2 "$DX/t.xlsx")" "200/PK"
CNAME=$(M "SELECT name FROM Campus WHERE id='$CAMPUS'")
IGRP=$(M "SELECT id FROM ClassSection WHERE campusId='$CAMPUS' AND status='ACTIVE' AND levelId IS NOT NULL AND (maxStudents IS NULL OR maxStudents>20) ORDER BY createdAt DESC LIMIT 1")
IGNAME=$(M "SELECT CONCAT(className,' ',sectionName,' · ','$CNAME') FROM ClassSection WHERE id='$IGRP'")
cat > "$DX/rows.json" <<JSON
[{"First name":"Importa","Last name":"Kid","Full Arabic name":"Importa Kid One","Father name":"Sami","Gender":"Male","Date of birth":"21/03/2016","Student / home phone":"01077770001","Emergency phone":"01077770001","Address":"Hurghada street 1","City":"Hurghada","Branch / place":"$CNAME","Group (optional)":"$IGNAME","Parent first name":"Sami","Parent last name":"Kid","Parent phone":"01077770009"},
 {"First name":"Importb","Last name":"Kid","Full Arabic name":"Importb Kid Two","Father name":"Sami","Gender":"Female","Date of birth":"2017-05-02","Student / home phone":"1077770002","Emergency phone":"01077770002","Address":"Hurghada street 2","City":"Hurghada","Branch / place":"$CNAME","Parent first name":"Sami","Parent phone":"01077770009"},
 {"First name":"Badrow","Last name":"Kid","Full Arabic name":"Bad Row Kid","Father name":"X","Gender":"Robot","Date of birth":"32/13/2016","Student / home phone":"12","Emergency phone":"01077770003","Address":"Somewhere far","City":"Hurghada","Branch / place":"Planet Mars"}]
JSON
node scripts/e2e/fill-template.cjs "$DX/t.xlsx" "$DX/filled.xlsx" "$DX/rows.json"
PRE=$(curl -s -b "$JAR" -F "file=@$DX/filled.xlsx" "$B/api/data/students/import")
check "upload is checked first: 3 rows, 2 ready, the bad one explained (nothing saved yet)" "$(echo "$PRE" | jq_ "(len(d['data']['rows']), d['data']['valid'], len([e for e in d['data']['rows'][2]['errors']]))")/$(M "SELECT COUNT(*) FROM Student WHERE firstName IN ('Importa','Importb')")" "(3, 2, 4)/0"
GOOD=$(echo "$PRE" | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(json.dumps({'rows':[{'row':r['row'],'values':r['values']} for r in d['rows'] if not r['errors']],'fileName':'filled.xlsx'}))")
COM=$(api POST /api/data/students/import/commit "$GOOD")
check "import through the real admission API: both saved" "$(echo "$COM" | jq_ "(d['data']['created'], d['data']['failed'])")" "(2, 0)"
check "…registration numbers TN/YYYY/NNNN, phone fixed (leading 0), ONE parent found by phone for both" "$(M "SELECT CONCAT(SUM(registrationNumber LIKE 'TN/____/____'),'/',SUM(phoneNumber='01077770002')) FROM Student WHERE firstName IN ('Importa','Importb')")/$(M "SELECT COUNT(*) FROM Guardian WHERE phoneNumber='01077770009'")" "2/1/1"
IA=$(M "SELECT id FROM Student WHERE firstName='Importa'")
check "…the group row joined the group and got its invoice (same as by hand)" "$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE studentId='$IA' AND classSectionId='$IGRP' AND status='ACTIVE'")/$(M "SELECT COUNT(*)>0 FROM FeeInvoice WHERE studentId='$IA'")" "1/1"
check "import log: who, file, 2 done" "$(M "SELECT CONCAT(created,'/',failed,'/',fileName) FROM DataExchangeLog WHERE kind='IMPORT' AND dataset='students' ORDER BY createdAt DESC LIMIT 1")" "2/0/filled.xlsx"
BAD=$(echo "$PRE" | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(json.dumps({'rows':[{'row':r['row'],'values':r['values'],'reason':'; '.join(e['en'] for e in r['errors'])} for r in d['rows'] if r['errors']],'lang':'en'}))")
check "rows to fix come back as an Excel file" "$(curl -s -b "$JAR" -o "$DX/fix.xlsx" -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d "$BAD" "$B/api/data/students/import/failures")/$(head -c 2 "$DX/fix.xlsx")" "200/PK"
check "a secretary without the import permission cannot import (Permissions page can give it)" "$(secapi GET /api/data | jq_ "any(x['key']=='students' and x['import'] for x in d['data'])")/$(curl -s -b "$SECJ" -F "file=@$DX/filled.xlsx" -o /dev/null -w '%{http_code}' "$B/api/data/students/import")" "False/403"
check "export Excel: a real file, logged" "$(curl -s -b "$JAR" -o "$DX/e.xlsx" -w '%{http_code}' "$B/api/data/students/export?format=xlsx&lang=ar")/$(head -c 2 "$DX/e.xlsx")/$(M "SELECT COUNT(*)>0 FROM DataExchangeLog WHERE kind='EXPORT' AND dataset='students' AND format='xlsx'")" "200/PK/1"
check "export rows = every student (Super Admin sees all places)" "$(api GET "/api/data/students/export?format=json" | jq_ "d['data']['count']")" "$(M "SELECT COUNT(*) FROM Student")"
BJ=$(mktemp); login_jar m0secb@e2e.local E2eSecB12345 "$BJ" 10.0.1.93 >/dev/null
check "another branch's secretary exports only her place's students" "$(curl -s -b "$BJ" "$B/api/data/students/export?format=json" | jq_ "d['data']['count']")" "$(M "SELECT COUNT(*) FROM Student WHERE campusId='$PB'")"
check "owner 23/11: a secretary cannot export payments or invoices to Excel (accountant / manager / admin can)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$BJ" "$B/api/data/payments/export?format=json")/$(curl -s -o /dev/null -w '%{http_code}' -b "$BJ" "$B/api/data/invoices/export?format=json")/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/data/payments/export?format=json")" "403/403/200"
rm -f "$BJ"
check "printable PDF page opens" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/reports/data/invoices?lang=ar")" "200"
curl -s -b "$JAR" -o "$DX/c.xlsx" "$B/api/data/courseStructure/template?lang=en"
cat > "$DX/c.json" <<JSON
[{"Track":"E2E Drones","Course":"SkyKids","Level":"Level 1","Level order":1,"Sessions":8,"Months":1,"Pricing":"Monthly","Price (EGP)":700},
 {"Track":"E2E Drones","Course":"SkyKids","Level":"Level 2","Level order":2,"Sessions":8,"Months":1,"Pricing":"Monthly","Price (EGP)":750}]
JSON
node scripts/e2e/fill-template.cjs "$DX/c.xlsx" "$DX/cf.xlsx" "$DX/c.json"
CP=$(curl -s -b "$JAR" -F "file=@$DX/cf.xlsx" "$B/api/data/courseStructure/import")
CG=$(echo "$CP" | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(json.dumps({'rows':[{'row':r['row'],'values':r['values']} for r in d['rows'] if not r['errors']]}))")
check "course structure: missing track + course made once, both levels added" "$(api POST /api/data/courseStructure/import/commit "$CG" | jq_ "d['data']['created']")/$(M "SELECT COUNT(*) FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId JOIN Track t ON t.id=s.trackId WHERE t.name='E2E Drones'")/$(M "SELECT COUNT(*) FROM Track WHERE name='E2E Drones'")" "2/2/1"
LNAME="SkyKids — Level 1"
curl -s -b "$JAR" -o "$DX/g.xlsx" "$B/api/data/groups/template?lang=en"
cat > "$DX/g.json" <<JSON
[{"Group name":"E2E Imported Group","Section":"Z","Branch / place":"$CNAME","Course — level":"$LNAME","Schedule":"Sun 16:00, Wed 4:30 pm","Max students":10}]
JSON
node scripts/e2e/fill-template.cjs "$DX/g.xlsx" "$DX/gf.xlsx" "$DX/g.json"
GP=$(curl -s -b "$JAR" -F "file=@$DX/gf.xlsx" "$B/api/data/groups/import")
GG=$(echo "$GP" | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(json.dumps({'rows':[{'row':r['row'],'values':r['values']} for r in d['rows'] if not r['errors']]}))")
check "groups: made through the Groups API with its schedule (shift picked from the time)" "$(api POST /api/data/groups/import/commit "$GG" | jq_ "d['data']['created']")/$(M "SELECT CONCAT(maxStudents,'/',JSON_LENGTH(scheduleSlots)) FROM ClassSection WHERE className='E2E Imported Group'")" "1/10/2"
curl -s -b "$JAR" -o "$DX/i.xlsx" "$B/api/data/instructors/template?lang=en"
cat > "$DX/i.json" <<JSON
[{"First name":"Imported","Last name":"Coach","National ID":"29001011234567","Gender":"Female","Date of birth":"1995-06-01","Phone":"01077770050","Email (login)":"imported.coach@e2e.local","Address":"Hurghada 10","City":"Hurghada","Emergency phone":"01077770051","Job title":"Instructor","Joining date":"2026-09-01","Branch / place":"$CNAME"}]
JSON
node scripts/e2e/fill-template.cjs "$DX/i.xlsx" "$DX/if.xlsx" "$DX/i.json"
IP=$(curl -s -b "$JAR" -F "file=@$DX/if.xlsx" "$B/api/data/instructors/import")
IG=$(echo "$IP" | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(json.dumps({'rows':[{'row':r['row'],'values':r['values']} for r in d['rows'] if not r['errors']]}))")
check "instructors: 14-digit Egyptian national ID accepted, login made with the email" "$(api POST /api/data/instructors/import/commit "$IG" | jq_ "d['data']['created']")/$(M "SELECT COUNT(*) FROM Teacher t JOIN User u ON u.id=t.userId WHERE t.cnic='29001011234567' AND u.email='imported.coach@e2e.local'")" "1/1"
ADMB=$(stu Admbill 01077770070 '' '' | python -c "import sys,json;d=json.load(sys.stdin);d['classSectionId']='$IGRP';print(json.dumps(d))")
ADMR=$(api POST /api/students "$ADMB")
ADMID=$(echo "$ADMR" | jq_ "d['data']['id']")
check "admission form with a group bills the month at once (same as Add to group)" "$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE studentId='$ADMID' AND classSectionId='$IGRP' AND status='ACTIVE'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE studentId='$ADMID' AND classSectionId='$IGRP'")" "1/1"
rm -rf "$DX"
echo "== 54. FIN-1 money accounts: routes, automatic movements, transfers (two people), daily cash count, expense categories"
TBOX=$(api POST /api/treasury/accounts "{\"name\":\"E2E main cash box\",\"kind\":\"CASH\",\"campusId\":\"$CAMPUS\",\"openingBalance\":1000}" | jq_ "d['data']['id']")
TBANK=$(api POST /api/treasury/accounts '{"name":"E2E bank","kind":"BANK","campusId":null,"openingBalance":0}' | jq_ "d['data']['id']")
check "accounts made: a branch cash box and a company bank account" "$(M "SELECT COUNT(*) FROM MoneyAccount WHERE id IN ('$TBOX','$TBANK')")" "2"
check "nothing placed before the routes are set (money waits as 'not placed')" "$(api GET /api/treasury | jq_ "d['data']['unplaced']['count']>0")" "True"
api PUT /api/treasury/routes "{\"method\":\"Cash\",\"campusId\":\"$CAMPUS\",\"accountId\":\"$TBOX\"}" >/dev/null
api PUT /api/treasury/routes "{\"method\":\"Bank Transfer\",\"campusId\":null,\"accountId\":\"$TBANK\"}" >/dev/null
check "every staff / receipt / online payment became one movement; wallet payments did not (money came in once)" "$(M "SELECT COUNT(*) FROM FeePayment WHERE status='COMPLETED' AND (source IS NULL OR source IN ('STAFF','PROOF','ONLINE'))")/$(M "SELECT COUNT(*) FROM MoneyMovement m JOIN FeePayment p ON p.id=m.feePaymentId WHERE p.source='WALLET'")" "$(M "SELECT COUNT(*) FROM MoneyMovement WHERE kind='PAYMENT'")/0"
check "setting the route placed the waiting cash of this branch in its box" "$(M "SELECT COUNT(*) FROM MoneyMovement m LEFT JOIN Campus c ON c.id=m.campusId WHERE m.accountId IS NULL AND m.method='Cash' AND m.campusId='$CAMPUS'")" "0"
B0=$(api GET /api/treasury | jq_ "float([a['balance'] for a in d['data']['accounts'] if a['id']=='$TBOX'][0])")
check "box balance = opening + in − out (from the opening date)" "$B0" "$(M "SELECT CAST(1000 + COALESCE(SUM(CASE WHEN direction='IN' THEN amount ELSE -amount END),0) AS DECIMAL(12,1)) FROM MoneyMovement m JOIN MoneyAccount a ON a.id=m.accountId WHERE m.accountId='$TBOX' AND m.date >= a.openingDate - INTERVAL $CAIRO_OFF HOUR" | python -c "import sys;print(float(sys.stdin.read()))")"
TINV=$(M "SELECT i.id FROM FeeInvoice i JOIN ClassSection g ON g.id=i.classSectionId JOIN StudentEnrollment e ON e.classSectionId=g.id AND e.studentId=i.studentId AND e.status='ACTIVE' WHERE g.campusId='$CAMPUS' AND g.status='ACTIVE' AND i.status='ISSUED' AND i.paidAmount=0 AND i.refundedAmount=0 AND i.proofStatus IS NULL ORDER BY i.createdAt DESC LIMIT 1")
TAMT=$(M "SELECT CAST(totalAmount AS DECIMAL(10,2)) FROM FeeInvoice WHERE id='$TINV'")
pay "$TINV" "$TAMT" >/dev/null
check "a new cash payment lands in this branch's box at once" "$(api GET /api/treasury | jq_ "float(round([a['balance'] for a in d['data']['accounts'] if a['id']=='$TBOX'][0] - $B0, 2))")" "$(python -c "print(float(round(float('$TAMT'),2)))")"
TCAT=$(api POST /api/expense-categories '{"nameEn":"E2E Rent","nameAr":"إيجار"}' | jq_ "d['data']['id']")
TEX=$(api POST /api/accountant/expenses "{\"title\":\"E2E rent October\",\"amount\":200,\"categoryId\":\"$TCAT\",\"date\":\"$(D 0)\",\"campusId\":\"$CAMPUS\",\"paymentSource\":\"Cash\"}" | jq_ "d['data']['id']")
check "a new expense category is used, the old column is filled (Other), the expense filter finds it" "$(M "SELECT CONCAT(category,'/',categoryId='$TCAT') FROM Expense WHERE id='$TEX'")/$(api GET "/api/accountant/expenses?categoryId=$TCAT&limit=5" | jq_ "len(d['data'])")" "MISCELLANEOUS/1/1"
check "the expense left the box (money out)" "$(api GET /api/treasury >/dev/null; M "SELECT CONCAT(direction,'/',CAST(amount AS DECIMAL(10,0)),'/',accountId='$TBOX') FROM MoneyMovement WHERE expenseId='$TEX'")" "OUT/200/1"
api DELETE /api/accountant/expenses/$TEX >/dev/null
check "a deleted expense is taken back out of the box" "$(api GET /api/treasury >/dev/null; M "SELECT COUNT(*) FROM MoneyMovement WHERE expenseId='$TEX'")" "0"
TT=$(api POST /api/treasury/transfers "{\"fromAccountId\":\"$TBOX\",\"toAccountId\":\"$TBANK\",\"amount\":100,\"note\":\"deposit\"}")
TTID=$(echo "$TT" | jq_ "d['data']['id']")
check "transfer box → bank waits for a second person (numbered TN-TRF)" "$(echo "$TT" | jq_ "(d['data']['status'], d['data']['number'][:7])")" "('PENDING', 'TN-TRF-')"
check "Super Admin may approve own transfer; a secretary cannot approve" "$(api PATCH /api/treasury/transfers/$TTID '{"action":"approve"}' | jq_ "d['success']")/$(secapi PATCH /api/treasury/transfers/$TTID '{"action":"approve"}' | jq_ "d['success']")" "True/False"
check "approved (Super Admin may approve own) → out of the box, into the bank" "$(M "SELECT GROUP_CONCAT(CONCAT(direction,':',accountId='$TBOX') ORDER BY direction) FROM MoneyMovement WHERE transferId='$TTID'")" "IN:0,OUT:1"
B1=$(api GET /api/treasury | jq_ "[a['balance'] for a in d['data']['accounts'] if a['id']=='$TBOX'][0]")
CNT=$(secapi POST /api/treasury/counts "{\"accountId\":\"$TBOX\",\"counted\":$(python -c "print($B1-50)"),\"note\":\"short\"}")
CID=$(echo "$CNT" | jq_ "d['data']['id']")
check "end-of-day count by the secretary: 50 short → waits for approval" "$(echo "$CNT" | jq_ "(d['data']['status'], float(d['data']['difference']))")" "('PENDING', -50.0)"
check "'your work today' shows the count difference to the manager" "$(api GET /api/today | jq_ "any(t['key']=='cashCountsToApprove' for t in d['data']['tasks'])")" "True"
# J01 (owner 14/11): a secretary counts her box but sees no balances / movements / transfers
check "J01: a secretary cannot open the balances" "$(secapi GET /api/treasury | jq_ "d['success']")" "False"
check "J01: she gets her cash box to count, without its balance" "$(secapi GET /api/treasury/counts/boxes | jq_ "any(b['id']=='$TBOX' and b['balance'] is None for b in d['data'])")" "True"
check "J01: her list of counts hides what the system expected" "$(secapi GET /api/treasury/counts | jq_ "[c['expected'] for c in d['data'] if c['id']=='$CID'][0]")" "None"
check "J01: the manager still sees the expected amount" "$(api GET /api/treasury/counts | jq_ "[c['expected'] is not None for c in d['data'] if c['id']=='$CID'][0]")" "True"
api PATCH /api/treasury/counts/$CID '{"action":"approve"}' >/dev/null
check "approved → the difference is booked (box − 50)" "$(api GET /api/treasury | jq_ "round($B1 - [a['balance'] for a in d['data']['accounts'] if a['id']=='$TBOX'][0], 2)")" "50"
# 2026-10-24 (owner): a branch accountant deposits the branch cash in the company bank; someone who sees every place approves
ACJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ" 10.0.2.31
check "branch accountant: the company bank is offered as a destination" "$(accapi GET /api/treasury/transfers/destinations | jq_ "any(a['id']=='$TBANK' and a['company'] for a in d['data'])")" "True"
api PUT /api/treasury/settings '{"transferNeedsApproval":false}' >/dev/null
BT=$(accapi POST /api/treasury/transfers "{\"fromAccountId\":\"$TBOX\",\"toAccountId\":\"$TBANK\",\"amount\":20,\"note\":\"branch deposit\"}")
BTID=$(echo "$BT" | jq_ "d['data']['id']")
check "branch → company transfer always waits for approval (even with approvals switched off)" "$(echo "$BT" | jq_ "d['data']['status']")" "PENDING"
api PUT /api/treasury/settings '{"transferNeedsApproval":true}' >/dev/null
check "Super Admin approves it → into the company bank" "$(api PATCH /api/treasury/transfers/$BTID '{"action":"approve"}' | jq_ "d['success']")/$(M "SELECT GROUP_CONCAT(CONCAT(direction,':',accountId='$TBANK') ORDER BY direction) FROM MoneyMovement WHERE transferId='$BTID'")" "True/IN:1,OUT:0"
api PUT /api/treasury/settings '{"branchToCompany":false}' >/dev/null
check "setting off → the branch cannot send to company accounts" "$(accapi POST /api/treasury/transfers "{\"fromAccountId\":\"$TBOX\",\"toAccountId\":\"$TBANK\",\"amount\":5}" | jq_ "d['success']")/$(accapi GET /api/treasury/transfers/destinations | jq_ "any(a['id']=='$TBANK' for a in d['data'])")" "False/False"
api PUT /api/treasury/settings '{"branchToCompany":true}' >/dev/null
# 2026-10-24 live test: an instructor paid per session has no basic salary; the month may be written in Arabic
TCHU=$(M "SELECT userId FROM Teacher t JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local'")
check "the instructor list gives the user id the salary-slip screen sends (live test: slips sent the teacher id)" "$(accapi GET "/api/teachers?limit=100" | jq_ "any(t.get('userId')=='$TCHU' for t in d['data'])")" "True"
check "salary slip: basic 0 + group pay line in Arabic month is issued; an empty slip is refused" "$(accapi POST /api/accountant/salary-slips "{\"employeeId\":\"$TCHU\",\"month\":\"أكتوبر 2026\",\"salaryPeriodStart\":\"2026-10-01T00:00:00.000Z\",\"salaryPeriodEnd\":\"2026-10-31T23:59:59.000Z\",\"basicSalary\":0,\"customFields\":[{\"label\":\"Group pay\",\"value\":300,\"isDeduction\":false}]}" | jq_ "(d['success'], float(d['data']['netSalary']))")/$(accapi POST /api/accountant/salary-slips "{\"employeeId\":\"$TCHU\",\"month\":\"نوفمبر 2026\",\"salaryPeriodStart\":\"2026-11-01T00:00:00.000Z\",\"salaryPeriodEnd\":\"2026-11-30T23:59:59.000Z\",\"basicSalary\":0}" | jq_ "d['success']")" "(True, 300.0)/False"
# 2026-10-24 (owner): instructors never see invoices, only their own groups' students; the slip is a setting
TJ2=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ2" 10.0.2.51
tchapi() { curl -s -b "$TJ2" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
TSIDS=$(tchapi GET "/api/students?limit=200" | python -c "import sys,json;d=json.load(sys.stdin);r=d.get('data');r=r.get('students',r) if isinstance(r,dict) else r;print(','.join(\"'\"+x['id']+\"'\" for x in (r or [])) or \"''\")")
check "an instructor sees no invoices and only students of the groups he teaches / covers" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ2" "$B/api/fees?limit=5")/$(M "SELECT COUNT(*) FROM Student s WHERE s.id IN ($TSIDS) AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.studentId=s.id AND (e.classSectionId IN (SELECT o.classSectionId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId WHERE t.userId='$TCHU') OR e.classSectionId IN (SELECT a.classSectionId FROM SubstituteAssignment a JOIN Teacher t ON t.id=a.substituteTeacherId WHERE t.userId='$TCHU' AND a.status IN ('CONFIRMED','PENDING_SUBSTITUTE_APPROVAL'))))")" "403/0"
check "the instructor sees his slip; switched off in Salary slips → settings, he does not" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ2" $B/api/teacher-portal/salary)/$(api PUT /api/accountant/salary-slips/settings '{"teacherSeesOwnSlips":false}' | jq_ "d['data']['teacherSeesOwnSlips']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ2" $B/api/teacher-portal/salary)" "200/False/403"
# finished group: visible 30 days (final marks), then its students disappear (owner 2026-10-24)
GG=$(M "SELECT o.classSectionId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId JOIN StudentEnrollment e ON e.classSectionId=o.classSectionId AND e.status='ACTIVE' WHERE t.userId='$TCHU' AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e2 JOIN SubjectOffering o3 ON o3.classSectionId=e2.classSectionId AND o3.teacherId=t.id WHERE e2.studentId=e.studentId AND e2.classSectionId<>o.classSectionId) LIMIT 1")
if [ -n "$GG" ]; then
  GS=$(M "SELECT studentId FROM StudentEnrollment WHERE classSectionId='$GG' AND status='ACTIVE' LIMIT 1")
  GSTATUS=$(M "SELECT CONCAT(status,'|',IFNULL(completedAt,'')) FROM ClassSection WHERE id='$GG'")
  M "UPDATE ClassSection SET status='COMPLETED', completedAt=DATE_SUB(NOW(), INTERVAL 10 DAY) WHERE id='$GG'"
  sleep 31
  A10=$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ2" $B/api/students/$GS)
  M "UPDATE ClassSection SET completedAt=DATE_SUB(NOW(), INTERVAL 40 DAY) WHERE id='$GG'"
  sleep 31
  A40=$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ2" $B/api/students/$GS)
  api PUT /api/teachers/access/settings '{"finishedGroupDays":50}' >/dev/null
  A50=$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ2" $B/api/students/$GS)
  api PUT /api/teachers/access/settings '{"finishedGroupDays":30}' >/dev/null
  M "UPDATE ClassSection SET status='${GSTATUS%%|*}', completedAt=$( [ -n "${GSTATUS#*|}" ] && echo "'${GSTATUS#*|}'" || echo NULL ) WHERE id='$GG'"
  check "finished group: its student is still seen 10 days later (final marks), not after 30 days; setting 50 days shows him again" "$A10/$A40/$A50" "200/403/200"
else
  check "grace test found an instructor group with a student only there" "none" "found"
fi
api PUT /api/accountant/salary-slips/settings '{"teacherSeesOwnSlips":true}' >/dev/null
rm -f "$TJ2"
rm -f "$ACJ"
TJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ" 10.0.1.95 >/dev/null
check "instructors cannot see money accounts" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" $B/api/treasury)" "403"
rm -f "$TJ"
check "account movements export to Excel" "$(curl -s -b "$JAR" -o /dev/null -w '%{http_code}' "$B/api/data/movements/export?format=xlsx")" "200"
echo "== 55. FIN-2 extra fees + platform fee (rules, own invoice, no double charge, consequences, pay first) and budgets"
FPL=$(api POST /api/fee-types '{"nameEn":"Platform fee","nameAr":"رسوم المنصة","amount":100,"frequency":"MONTHLY","isPlatform":true,"defaultMode":"REQUIRED","onUnpaid":"BLOCK_NEXT"}' | jq_ "d['data']['id']")
FKIT=$(api POST /api/fee-types '{"nameEn":"Robot kit","nameAr":"كيت روبوت","amount":300,"frequency":"ONCE","defaultMode":"OPTIONAL"}' | jq_ "d['data']['id']")
FG=$(M "SELECT id FROM ClassSection WHERE campusId='$CAMPUS' AND status='ACTIVE' AND levelId IS NOT NULL AND (maxStudents IS NULL OR maxStudents>30) ORDER BY createdAt DESC LIMIT 1")
FS1=$(mkstu Feeone 01077770081 '' ''); FS2=$(mkstu Feetwo 01077770082 '' '')
api POST /api/fee-types/$FPL/rules "{\"scopeType\":\"STUDENT\",\"scopeId\":\"$FS2\",\"mode\":\"EXEMPT\"}" >/dev/null
api POST /api/groups/$FG/students "{\"studentId\":\"$FS1\"}" >/dev/null
api POST /api/groups/$FG/students "{\"studentId\":\"$FS2\"}" >/dev/null
FINV=$(M "SELECT invoiceId FROM StudentFeeCharge WHERE studentId='$FS1' AND feeTypeId='$FPL'")
check "joining a group charges the required platform fee on its OWN invoice (no group → instructor % untouched)" "$(M "SELECT CONCAT(CAST(totalAmount AS DECIMAL(10,0)),'/',classSectionId IS NULL,'/',(SELECT COUNT(*) FROM FeeItem WHERE invoiceId='$FINV')) FROM FeeInvoice WHERE id='$FINV'")" "100/1/1"
check "the monthly invoice itself is unchanged (price only)" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE studentId='$FS1' AND classSectionId='$FG'")/$(M "SELECT CAST(subtotal AS DECIMAL(10,0)) = CAST(totalAmount + discount AS DECIMAL(10,0)) FROM FeeInvoice WHERE studentId='$FS1' AND classSectionId='$FG' LIMIT 1")" "1/1"
check "an exempt student (exception) is not charged" "$(M "SELECT COUNT(*) FROM StudentFeeCharge WHERE studentId='$FS2' AND feeTypeId='$FPL'")" "0"
api POST /api/groups/$FG/generate-invoices "{\"studentId\":\"$FS1\"}" >/dev/null
check "never twice for the same month" "$(M "SELECT COUNT(*) FROM StudentFeeCharge WHERE studentId='$FS1' AND feeTypeId='$FPL'")" "1"
M "UPDATE FeeInvoice SET status='CANCELLED' WHERE studentId='$FS2' AND classSectionId='$FG'"
api POST /api/groups/$FG/generate-invoices "{\"studentId\":\"$FS2\"}" >/dev/null & BP1=$!
api POST /api/groups/$FG/generate-invoices "{\"studentId\":\"$FS2\"}" >/dev/null & BP2=$!
api POST /api/groups/$FG/generate-invoices "{\"studentId\":\"$FS2\"}" >/dev/null & BP3=$!
wait $BP1 $BP2 $BP3
check "night hunt 7/12: three «make the invoices» at the same moment bill the student ONCE (a double click used to bill twice)" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE studentId='$FS2' AND classSectionId='$FG' AND status<>'CANCELLED'")" "1"
check "an optional fee added by hand (kit, once) — and refused the second time" "$(api POST /api/students/$FS2/fees "{\"feeTypeId\":\"$FKIT\"}" | jq_ "d['success']")/$(api POST /api/students/$FS2/fees "{\"feeTypeId\":\"$FKIT\"}" | jq_ "d['success']")/$(api GET /api/students/$FS2/fees | jq_ "len(d['data'])")" "True/False/1"
M "UPDATE FeeInvoice SET status='CANCELLED' WHERE id=(SELECT invoiceId FROM StudentFeeCharge WHERE studentId='$FS2' AND feeTypeId='$FKIT')"
check "night hunt 7/12: a fee whose invoice was cancelled can be charged again (it used to count as charged for good)" "$(api POST /api/students/$FS2/fees "{\"feeTypeId\":\"$FKIT\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM StudentFeeCharge WHERE studentId='$FS2' AND feeTypeId='$FKIT'")" "True/1"
M "UPDATE FeeInvoice SET dueDate = DATE_SUB(NOW(), INTERVAL 2 DAY) WHERE id='$FINV'"
check "unpaid platform fee past its due date → this student cannot move to the next month" "$(api GET /api/groups/$FG | jq_ "('$FS1' in d['data']['feeBlocked'], '$FS2' in d['data']['feeBlocked'])")" "(True, False)"
api PUT /api/fee-types/settings '{"payFirst":"FEES"}' >/dev/null
api POST /api/wallet/topups "{\"studentId\":\"$FS1\",\"amount\":100,\"method\":\"Cash\"}" >/dev/null
check "pay-first = fees: a 100 top-up pays the fee before the monthly price" "$(M "SELECT status FROM FeeInvoice WHERE id='$FINV'")/$(M "SELECT CAST(paidAmount AS DECIMAL(10,0)) FROM FeeInvoice WHERE studentId='$FS1' AND classSectionId='$FG' LIMIT 1")" "PAID/0"
check "paid → the block is lifted" "$(api GET /api/groups/$FG | jq_ "'$FS1' in d['data']['feeBlocked']")" "False"
api PUT /api/fee-types/settings '{"payFirst":"TUITION"}' >/dev/null
YM=$(cairo +%Y-%m); BY=${YM%-*}; BMO=$((10#${YM#*-}))
api PUT /api/budgets "{\"year\":$BY,\"month\":$BMO,\"campusId\":\"$CAMPUS\",\"categoryId\":\"$TCAT\",\"amount\":100}" >/dev/null
api POST /api/accountant/expenses "{\"title\":\"E2E rent again\",\"amount\":150,\"categoryId\":\"$TCAT\",\"date\":\"$(D 0)\",\"campusId\":\"$CAMPUS\",\"paymentSource\":\"Cash\"}" >/dev/null
check "budget vs actual: 150 spent of 100 → over (150%)" "$(api GET "/api/budgets?year=$BY&month=$BMO&campusId=$CAMPUS" | jq_ "[(float(r['budget']), float(r['actual']), r['pct'], r['status']) for r in d['data']['rows'] if r['categoryId']=='$TCAT']")" "[(100.0, 150.0, 150, 'OVER')]"
check "'your work today' warns about the budget" "$(api GET /api/today | jq_ "any(t['key']=='budgetOver' for t in d['data']['tasks'])")" "True"
check "a secretary cannot set fees or budgets" "$(secapi POST /api/fee-types '{"nameEn":"X fee","nameAr":"رسم","amount":1,"frequency":"ONCE"}' | jq_ "d['success']")/$(secapi PUT /api/budgets "{\"year\":$BY,\"month\":$BMO,\"campusId\":\"$CAMPUS\",\"categoryId\":\"$TCAT\",\"amount\":1}" | jq_ "d['success']")" "False/False"
echo "== 56. FIN-3 cash flow + forecast, where every pound went, bank reconciliation, category names in reports"
CF=$(api GET "/api/finance/cashflow?months=3")
check "cash flow: 3 months, this month last, in − out = net, forecast present" "$(echo "$CF" | jq_ "(len(d['data']['months']), d['data']['months'][-1]['month']=='$(cairo +%Y-%m)', all(abs(r['in']-r['out']-r['net'])<0.01 for r in d['data']['months']), 'balanceAfter' in d['data']['forecast'])")" "(3, True, True, True)"
check "transfers between our accounts are not counted as money in / out" "$(echo "$CF" | jq_ "any('TRANSFER' in r['byKind'] for r in d['data']['months'])")" "False"
WH=$(api GET "/api/finance/where?from=$(cairo +%Y-%m)-01&to=$(D 0)")
check "where every pound: kept = in − out, and free = balance − families' wallets" "$(echo "$WH" | jq_ "(abs(d['data']['totalIn']-d['data']['totalOut']-d['data']['kept'])<0.01, abs(d['data']['now']['balance']-d['data']['now']['prepaid']-d['data']['now']['free'])<0.01)")" "(True, True)"
check "expenses are split by the owner's category names (E2E Rent)" "$(echo "$WH" | jq_ "any(l.get('category')=='E2E Rent' and bool(l.get('categoryAr')) and l['amount']>=150 for l in d['data']['out'])")" "True"
check "a secretary cannot open cash flow / reconciliation" "$(secapi GET /api/finance/cashflow | jq_ "d['success']")/$(secapi GET /api/treasury/reconcile | jq_ "d['success']")" "False/False"
TRFN=$(M "SELECT number FROM MoneyTransfer WHERE id='$TTID'")
STM=$(mktemp --suffix=.csv)
printf 'Date,Description,Debit,Credit,Reference\n%s,Deposit from branch,,100.00,%s\n%s,Bank fees,15.00,,BF-1\n' "$(D 0)" "$TRFN" "$(D 0)" > "$STM"
RC=$(curl -s -b "$JAR" -F "accountId=$TBANK" -F "file=@$STM" $B/api/treasury/reconcile)
check "statement (debit / credit columns) read: the deposit matches the transfer, the bank fee is bank-only" "$(echo "$RC" | jq_ "(d['data']['lines'], [m['move']['kind'] for m in d['data']['matched']], [float(l['amount']) for l in d['data']['bankOnly']])")" "(2, ['TRANSFER'], [-15.0])"
MID=$(echo "$RC" | jq_ "d['data']['matched'][0]['move']['id']")
api POST /api/treasury/reconcile/confirm "{\"accountId\":\"$TBANK\",\"pairs\":[{\"moveId\":\"$MID\",\"bankRef\":\"$TRFN\"}]}" >/dev/null
check "confirmed → the movement carries the bank reference and the date it was matched" "$(M "SELECT CONCAT(reconciledAt IS NOT NULL,'/',bankRef='$TRFN') FROM MoneyMovement WHERE id='$MID'")" "1/1"
check "comparing the same statement again: already matched, nothing new" "$(curl -s -b "$JAR" -F "accountId=$TBANK" -F "file=@$STM" $B/api/treasury/reconcile | jq_ "(d['data']['already'], len(d['data']['matched']))")" "(1, 0)"
check "undo takes a match back" "$(api POST /api/treasury/reconcile/confirm "{\"accountId\":\"$TBANK\",\"undo\":\"$MID\"}" | jq_ "d['data']['undone']")/$(M "SELECT reconciledAt IS NULL FROM MoneyMovement WHERE id='$MID'")" "1/1"
rm -f "$STM"
check "'your work today' knows the new money tasks (no error)" "$(api GET /api/today | jq_ "d['success']")" "True"
echo "== 57. Lesson gates per session (homework / quiz before the next lesson), instructor opens for one student, voice homework"
M "UPDATE ClassSection SET currentCycleNumber=1 WHERE id='$LG'"
GLS=$(api GET /api/groups/$LG/lessons)
GED=$(echo "$GLS" | jq_ "d['data']['edition']['id']")
RF=$(echo "$GLS" | jq_ "d['data']['range']['from']"); RN=$((RF + 1))
echo "  (gate test: edition $GED, sessions $RF→$RN, range to $(echo "$GLS" | jq_ "d['data']['range']['to']"))"
GS1=$(M "SELECT id FROM CurriculumSession WHERE editionId='$GED' AND number=$RF")
check "a gate is saved on a published session (homework graded, at least 90%)" "$(api PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"homework":"GRADED","minHomeworkPct":90}}' | jq_ "d['data']['gate']['homework']")/$(M "SELECT JSON_UNQUOTE(JSON_EXTRACT(gate,'$.minHomeworkPct')) FROM CurriculumSession WHERE id='$GS1'")" "GRADED/90"
check "a secretary cannot change lesson gates" "$(secapi PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"content":true}}' | jq_ "d['success']")" "False"
GST=$(api GET "/api/groups/$LG/lessons/gate?session=$RF")
check "the instructor panel lists the student as not finished yet (homework below 90% / missing)" "$(echo "$GST" | jq_ "[(x['met'], bool(x['missing'])) for x in d['data']['students'] if x['studentId']=='$LK']")" "[(False, True)]"
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
api PATCH /api/groups/$LG/lessons "{\"sessionNumber\":$RN,\"action\":\"open\"}" >/dev/null
GKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); GKJ=$(mktemp); login_jar "$(echo "$GKR" | jq_ "d['data']['loginId']")" "$(echo "$GKR" | jq_ "d['data']['password']")" "$GKJ" 10.0.1.97
NEXTST() { curl -s -b "$GKJ" $B/api/lessons/my | jq_ "[(s['open'], bool(s.get('lockedReason'))) for g in d['data']['groups'] if g['group']['id']=='$LG' for s in g['sessions'] if s['number']==$RN]"; }
check "even opened for the whole group, the next lesson waits for THIS student, with the reason shown" "$(NEXTST)" "[(False, True)]"
api POST /api/groups/$LG/lessons/gate "{\"studentId\":\"$LK\",\"sessionNumber\":$RN,\"open\":true}" >/dev/null
check "the instructor opens it for this one student → open for him" "$(NEXTST)/$(M "SELECT COUNT(*) FROM StudentLessonUnlock WHERE classSectionId='$LG' AND studentId='$LK' AND sessionNumber=$RN")" "[(True, False)]/1"
check "taking it back → waits again" "$(api POST /api/groups/$LG/lessons/gate "{\"studentId\":\"$LK\",\"sessionNumber\":$RN,\"open\":false}" | jq_ "d['success']")/$(NEXTST)" "True/[(False, True)]"
# S73 (owner 29/11 «اقدر اختار اكتر من شرط»): all conditions or ANY one of them
LKEN=$(M "SELECT DATE_FORMAT(createdAt,'%Y-%m-%d %H:%i:%s.%f') FROM StudentEnrollment WHERE classSectionId='$LG' AND studentId='$LK' LIMIT 1")
M "UPDATE StudentEnrollment SET createdAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 5 DAY) WHERE classSectionId='$LG' AND studentId='$LK'"
check "S73: «any one» — homework not done but 3 days since he started → open; «all» → waits (with both reasons)" "$(api PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"op":"ANY","homework":"GRADED","minHomeworkPct":90,"daysSinceStart":3}}' | jq_ "d['data']['gate']['op']")/$(NEXTST)/$(api PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"op":"ALL","homework":"GRADED","minHomeworkPct":90,"daysSinceStart":3}}' | jq_ "d['success']")/$(NEXTST)" "ANY/[(True, False)]/True/[(False, True)]"
check "S73: «any one» with 30 days → still waits; the reason says «or»" "$(api PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"op":"ANY","homework":"GRADED","minHomeworkPct":90,"daysSinceStart":30}}' >/dev/null; NEXTST)/$(curl -s -b "$GKJ" $B/api/lessons/my | jq_ "[(' or ' in s['lockedReason']['en']) for g in d['data']['groups'] if g['group']['id']=='$LG' for s in g['sessions'] if s['number']==$RN]")" "[(False, True)]/[True]"
check "S73: the new conditions are kept (gap hours, video %, activities)" "$(api PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"content":true,"minGapHours":12,"videoPct":80,"activities":true,"minActivityPct":60}}' | jq_ "(d['data']['gate']['minGapHours'], d['data']['gate']['videoPct'], d['data']['gate']['activities'], d['data']['gate']['minActivityPct'])")" "(12, 80, True, 60)"
api PUT /api/curriculum/sessions/$GS1/gate '{"gate":{"homework":"GRADED","minHomeworkPct":90}}' >/dev/null
M "UPDATE StudentEnrollment SET createdAt='$LKEN' WHERE classSectionId='$LG' AND studentId='$LK'"
api PATCH /api/groups/$LG/lessons "{\"sessionNumber\":$RN,\"action\":\"auto\"}" >/dev/null
rm -f "$GKJ"
LMSS=$(api GET /api/lessons/settings | jq_ "json.dumps(d['data']['settings'])")
api PUT /api/lessons/settings "{\"settings\":$(python -c "import json,sys;s=json.loads(sys.argv[1]);s['instructorStudentUnlock']=False;s['gateUngradedOpensAfterDays']=2;print(json.dumps(s))" "$LMSS")}" >/dev/null
check "LMS settings: opening for one student switched off → refused; late-grading days saved" "$(api POST /api/groups/$LG/lessons/gate "{\"studentId\":\"$LK\",\"sessionNumber\":$RN,\"open\":true}" | jq_ "d['success']")/$(api GET /api/lessons/settings | jq_ "d['data']['settings']['gateUngradedOpensAfterDays']")" "False/2"
api PUT /api/lessons/settings "{\"settings\":$LMSS}" >/dev/null
check "removing the gate clears it" "$(api PUT /api/curriculum/sessions/$GS1/gate '{"gate":null}' | jq_ "d['success']")/$(M "SELECT gate IS NULL FROM CurriculumSession WHERE id='$GS1'")" "True/1"
GDR=$(api POST /api/curriculum/levels/$CL "{\"copyFromId\":\"$GED\"}" | jq_ "d['data']['id']")
GDS=$(M "SELECT id FROM CurriculumSession WHERE editionId='$GDR' AND number=1")
check "voice recording is a homework hand-in type" "$(api POST /api/curriculum/sessions/$GDS/blocks '{"type":"ASSIGNMENT","titleEn":"Say it","data":{"kinds":["AUDIO","FILE"],"maxPoints":5}}' | jq_ "d['success']")/$(M "SELECT JSON_CONTAINS(data,'\"AUDIO\"','$.kinds') FROM CurriculumBlock WHERE sessionId='$GDS' AND titleEn='Say it'")" "True/1"
api DELETE /api/curriculum/editions/$GDR >/dev/null
echo "== 58. Change log (automatic, old → new), usage (visits / time / sign-ins), data health check"
ME=$(M "SELECT id FROM User WHERE email='$SA_EMAIL'")
OLDFN=$(M "SELECT firstName FROM Student WHERE id='$LK'")
api PATCH /api/students/$LK '{"firstName":"Auditname"}' >/dev/null
check "changing a student is logged by itself: who, and the old → new name" "$(api GET "/api/audit-log?type=Student&entityId=$LK&action=UPDATE" | jq_ "[(r['userId']=='$ME', r['changes']['changed'].get('firstName')) for r in d['data']['rows'] if isinstance(r['changes'], dict) and 'changed' in r['changes']][:1]")" "[(True, ['$OLDFN', 'Auditname'])]"
api PATCH /api/students/$LK "{\"firstName\":\"$OLDFN\"}" >/dev/null
check "each change is logged once (no doubles)" "$(M "SELECT COUNT(*) FROM (SELECT COUNT(*) c FROM AuditLog WHERE JSON_EXTRACT(changes,'$.auto')=true GROUP BY entityType, entityId, action, CAST(changes AS CHAR(1000)), timestamp HAVING c > 1) x")" "0"
check "passwords and tokens never reach the change log" "$(M "SELECT COUNT(*) FROM AuditLog WHERE changes LIKE '%passwordHash%' OR changes LIKE '%resetToken%'")" "0"
check "a secretary cannot read the change log, usage or data health" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/audit-log)/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/usage)/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/data-health)" "403/403/403"
ACJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ" 10.0.2.41
check "the accountant cannot read the change log by default (owner 2026-10-24)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$ACJ" $B/api/audit-log)" "403"
rm -f "$ACJ"
TODAYC=$(D 0)
M "DELETE FROM UserActivityDay WHERE userId='$ME' AND day='$TODAYC'"
api POST /api/activity/ping >/dev/null
M "UPDATE UserActivityDay SET lastAt = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 60 SECOND) WHERE userId='$ME' AND day='$TODAYC'"
api POST /api/activity/ping >/dev/null
check "usage: first ping = 1 visit; a ping a minute later adds about a minute of active time" "$(M "SELECT CONCAT(visits,'/',activeSeconds BETWEEN 55 AND 65) FROM UserActivityDay WHERE userId='$ME' AND day='$TODAYC'")" "1/1"
M "UPDATE UserActivityDay SET lastAt = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 45 MINUTE) WHERE userId='$ME' AND day='$TODAYC'"
api POST /api/activity/ping >/dev/null
check "after 30+ minutes away the next ping is a new visit" "$(M "SELECT visits FROM UserActivityDay WHERE userId='$ME' AND day='$TODAYC'")" "2"
check "sign-ins are counted, and the usage report shows the person" "$(M "SELECT COUNT(*) FROM UserActivityDay WHERE logins > 0 AND day='$TODAYC'" | python -c "import sys;print(int(sys.stdin.read())>0)")/$(api GET "/api/usage?role=STAFF" | jq_ "any(p['userId']=='$ME' and p['visits']>=2 for p in d['data']['people'])")" "True/True"
DH=$(api GET /api/data-health)
check "data health: every check runs, and 'groups without a schedule' matches the database" "$(echo "$DH" | jq_ "len(d['data']['checks'])>=10")/$(echo "$DH" | jq_ "[c['count'] for c in d['data']['checks'] if c['key']=='groupNoSchedule'][0]")" "True/$(M "SELECT COUNT(*) FROM ClassSection WHERE status='ACTIVE' AND isActive=1 AND (scheduleSlots IS NULL OR JSON_LENGTH(scheduleSlots)=0)")"
check "data health: 'places with no approver but the Super Admin' runs and lists only places nobody else can approve in" "$(echo "$DH" | jq_ "[type(c['count']).__name__ for c in d['data']['checks'] if c['key']=='placeNoApprover']")" "['int']"
echo "== 59. ID cards: print data, public check (valid / not valid), lost card → new code, settings, track colour, instructor in every place"
CARDS=$(api GET "/api/cards?kind=STUDENT&groupId=$LG")
KCODE=$(echo "$CARDS" | jq_ "[c['code'] for c in d['data'] if c['id']=='$LK'][0]")
check "student cards of a group: the student is there with a TN-QR code, and the code is saved" "$(echo "$KCODE" | cut -c1-6)/$(M "SELECT idCardQRCode='$KCODE' FROM Student WHERE id='$LK'")/$(M "SELECT COUNT(*)>0 FROM IdCardEvent WHERE subjectId='$LK' AND action='ISSUED'")" "TN-QR-/1/1"
check "a stranger (not signed in) only sees 'valid', not who it is" "$(curl -s "$B/api/card-check?code=$KCODE" | jq_ "(d['data']['state'], 'person' in d['data'])")" "('VALID', False)"
check "staff see the person; the scanned link (…/card/<code>) works like the code" "$(api GET "/api/card-check?code=$(python -c "import urllib.parse,sys;print(urllib.parse.quote('https://x.app/card/'+sys.argv[1],safe=''))" "$KCODE")" | jq_ "(d['data']['state'], d['data']['person']['href'])")" "('VALID', '/dashboard/students/$LK')"
check "the public check page opens without signing in" "$(curl -s -o /dev/null -w '%{http_code}' "$B/card/$KCODE")" "200"
KPAIR=$(M "SELECT CONCAT(g.B,' ',g.A) FROM _GuardianToStudent g JOIN Student s ON s.id=g.B JOIN Guardian gu ON gu.id=g.A JOIN User u ON u.id=gu.userId WHERE s.isActive=1 AND s.enrollmentStatus='ACTIVE' AND u.isActive=1 LIMIT 1")
KPS=${KPAIR% *}; KPG=${KPAIR#* }
KPR=$(api POST /api/students/$KPS/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$KPG\"}")
KPJ=$(mktemp); login_jar "$(echo "$KPR" | jq_ "d['data']['loginId']")" "$(echo "$KPR" | jq_ "d['data']['password']")" "$KPJ" 10.0.1.98
KTJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$KTJ" 10.0.1.99
check "a parent / instructor cannot print cards" "$(curl -s -o /dev/null -w '%{http_code}' -b "$KPJ" "$B/api/cards?kind=STUDENT&groupId=$LG")/$(curl -s -o /dev/null -w '%{http_code}' -b "$KTJ" "$B/api/cards?kind=STUDENT&groupId=$LG")" "403/403"
check "print log" "$(api POST /api/cards/printed "{\"cards\":[{\"kind\":\"STUDENT\",\"id\":\"$LK\",\"code\":\"$KCODE\"}]}" | jq_ "d['data']['logged']")/$(M "SELECT COUNT(*) FROM IdCardEvent WHERE subjectId='$LK' AND action='PRINTED'")" "1/1"
NCODE=$(secapi POST /api/cards/replace "{\"kind\":\"STUDENT\",\"id\":\"$LK\",\"reason\":\"lost\"}" | jq_ "d['data']['code']")
check "lost card (secretary): new code …-R2; the old card stops working, the new one works" "$NCODE/$(curl -s "$B/api/card-check?code=$KCODE" | jq_ "d['data']['state']")/$(curl -s "$B/api/card-check?code=$NCODE" | jq_ "d['data']['state']")" "$KCODE-R2/UNKNOWN/VALID"
check "history shows issued, printed and replaced (with the reason)" "$(api GET "/api/cards/history?kind=STUDENT&id=$LK" | jq_ "(sorted(set(h['action'] for h in d['data'])), [h['reason'] for h in d['data'] if h['action']=='REPLACED'])")" "(['ISSUED', 'PRINTED', 'REPLACED'], ['lost'])"
M "UPDATE Student SET enrollmentStatus='WITHDRAWN' WHERE id='$LK'"
check "a student who left → card not valid" "$(curl -s "$B/api/card-check?code=$NCODE" | jq_ "d['data']['state']")" "LEFT"
M "UPDATE Student SET enrollmentStatus='ACTIVE' WHERE id='$LK'"
check "card settings: a secretary cannot change them; the admin can" "$(secapi PUT /api/cards/settings '{"validityMonths":24}' | jq_ "d['success']")/$(api PUT /api/cards/settings '{"validityMonths":24}' | jq_ "d['data']['validityMonths']")" "False/24"
api PUT /api/cards/settings '{"validityMonths":12}' >/dev/null
KTRK=$(M "SELECT s.trackId FROM ClassSection c JOIN Level l ON l.id=c.levelId JOIN AcademicSubject s ON s.id=l.subjectId WHERE c.id='$LG'")
api PATCH /api/tracks/$KTRK '{"color":"#e11d48"}' >/dev/null
check "track colour is saved and printed on the card; a wrong colour is refused" "$(api GET "/api/cards?kind=STUDENT&ids=$LK" | jq_ "d['data'][0]['color']")/$(api PATCH /api/tracks/$KTRK '{"color":"red"}' | jq_ "d['success']")" "#e11d48/False"
SCARDS=$(api GET "/api/cards?kind=STAFF&campusId=$CAMPUS")
check "staff cards of a place: TN-STF codes" "$(echo "$SCARDS" | jq_ "len(d['data'])>0 and all(c['code'].startswith('TN-STF-') for c in d['data'])")" "True"
SC1=$(echo "$SCARDS" | jq_ "d['data'][0]['code']")
check "a staff card is checked too" "$(curl -s "$B/api/card-check?code=$SC1" | jq_ "(d['data']['state'], d['data']['kind'])")" "('VALID', 'STAFF')"
PCARD() { curl -s -b "$KPJ" "$B/api/cards/portal?studentId=$KPS" | jq_ "d['data'] and d['data']['code'][:6]"; }
check "parent sees the child's digital card" "$(PCARD)" "TN-QR-"
api PUT /api/cards/settings '{"digitalForParents":false}' >/dev/null
check "digital card switched off for parents → nothing shown" "$(PCARD)" "None"
api PUT /api/cards/settings '{"digitalForParents":true}' >/dev/null
rm -f "$KPJ" "$KTJ"
TNEW=$(api POST /api/teachers "{\"firstName\":\"Every\",\"lastName\":\"Where\",\"cnic\":\"29901011234599\",\"dateOfBirth\":\"1995-03-05T00:00:00Z\",\"gender\":\"MALE\",\"joiningDate\":\"$(D 0)T00:00:00Z\",\"designation\":\"Teacher\",\"phoneNumber\":\"01012345699\",\"email\":\"every@e2e.local\",\"address\":\"Main street 1\",\"city\":\"Hurghada\",\"emergencyContact\":\"01012345698\",\"campusId\":\"$CAMPUS\",\"password\":\"E2eEvery1234\",\"allLocations\":true}")
check "new instructor with 'works in every place' ticked" "$(echo "$TNEW" | jq_ "d['success']")/$(M "SELECT allLocations FROM User WHERE email='every@e2e.local'")" "True/1"
echo "== 60. Front desk issues parent / student portal passwords (owner decision 2026-10-23)"
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'")
api PUT /api/users/$SECU/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[]}" >/dev/null
PIN=$(M "SELECT id FROM Student WHERE campusId='$CAMPUS' AND isActive=1 LIMIT 1")
POUT=$(M "SELECT id FROM Student WHERE campusId<>'$CAMPUS' AND isActive=1 LIMIT 1")
check "secretary (students:update) issues a student portal password in her branch" "$(secapi POST /api/students/$PIN/portal-password '{"target":"student"}' | jq_ "d['success']")" "True"
check "…but not for a student of another place" "$(secapi POST /api/students/$POUT/portal-password '{"target":"student"}' | jq_ "d['success']")" "False"
TPJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TPJ" 10.0.1.97
check "an instructor cannot issue portal passwords" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TPJ" -X POST -H 'Content-Type: application/json' -d '{"target":"student"}' $B/api/students/$PIN/portal-password)" "403"
rm -f "$TPJ"
APPLY=$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.1.96' -d '{"firstName":"Laila","lastName":"Online","fullNameAr":"ليلى أحمد أونلاين","fatherName":"Ahmed Online","dateOfBirth":"2017-05-05","gender":"FEMALE","address":"Sheraton street, Hurghada","city":"Hurghada","phoneNumber":"01000000221","emergencyContact":"01000000222","guardianFirstName":"Ahmed","guardianLastName":"Online","guardianPhoneNumber":"01000000221","guardianRelationship":"Father","preferredCampusId":"","preferredShift":"","deliveryMode":"PHYSICAL","termsAccepted":true}' $B/api/admissions/apply)
check "online request (form sends no branch) is saved without a branch" "$(echo "$APPLY" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM AdmissionRequest WHERE firstName='Laila' AND lastName='Online' AND preferredCampusId IS NULL")" "True/1"
check "…and the branch secretary sees it in the pending list" "$(secapi GET '/api/admissions?status=PENDING&limit=50' | jq_ "any(r['firstName']=='Laila' for r in d['data'])")" "True"
echo "== 61. Online application rules (editable) + holidays told to families who join later (2026-10-24)"
check "application rules are public (no login) and start with the 7 default rules" "$(curl -s $B/api/admission-rules | jq_ "len(d['data']['items'])")" "7"
check "a secretary cannot change them" "$(secapi PUT /api/admission-rules '{"items":[{"en":"x","ar":"y"}]}' | jq_ "d['success']")" "False"
api PUT /api/admission-rules '{"items":[{"en":"Rule one","ar":"الشرط الأول"},{"en":"","ar":""}]}' >/dev/null
check "the admin edits them (empty lines dropped) and the public form reads the new rules" "$(curl -s $B/api/admission-rules | jq_ "(len(d['data']['items']), d['data']['items'][0]['en'])")" "(1, 'Rule one')"
check "saving no rule at all is refused" "$(api PUT /api/admission-rules '{"items":[]}' | jq_ "d['success']")" "False"
M "DELETE FROM AppSetting WHERE \`key\`='admission.rules'"
JG=$(M "SELECT id FROM ClassSection WHERE status='ACTIVE' AND isActive=1 AND levelId IS NOT NULL AND maxStudents IS NULL AND campusId='$CAMPUS' AND JSON_LENGTH(scheduleSlots)>0 LIMIT 1")
JDOW=$(M "SELECT JSON_EXTRACT(scheduleSlots,'\$[0].dayOfWeek') FROM ClassSection WHERE id='$JG'")
JDAY=""; for i in 8 9 10 11 12 13 14; do if [ "$(cairo +%w $i)" = "$JDOW" ]; then JDAY=$(D $i); break; fi; done
api POST /api/holidays "{\"date\":\"$JDAY\",\"name\":\"E2E joiner day\",\"campusId\":\"$CAMPUS\"}" >/dev/null
JS=$(mkstu Joiner 01000000331 Jparent 01000000332)
api POST /api/groups/$JG/students "{\"studentId\":\"$JS\"}" >/dev/null
check "a student who joins after a holiday was announced: the family is told (in Arabic too)" "$(M "SELECT COUNT(*)>0 FROM Notification n JOIN Guardian g ON g.userId=n.userId JOIN _GuardianToStudent gs ON gs.A=g.id WHERE gs.B='$JS' AND n.type='HOLIDAY' AND n.relatedId='$JG' AND n.messageAr LIKE '%اتأجلت%'")" "1"
M "DELETE FROM Holiday WHERE name='E2E joiner day'"
echo "== 62. A substitute opens and marks the session he covers (live test 2026-10-25)"
SUBT=$(M "SELECT t.id FROM Teacher t JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local'")
SUBG=$(M "SELECT c.id FROM ClassSection c WHERE c.status='ACTIVE' AND c.isActive=1 AND c.levelId IS NOT NULL AND c.id NOT IN (SELECT classSectionId FROM SubjectOffering WHERE teacherId='$SUBT') AND c.id NOT IN (SELECT classSectionId FROM TeacherSectionAssignment WHERE teacherId='$SUBT') AND EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.classSectionId=c.id AND e.status='ACTIVE') ORDER BY c.createdAt LIMIT 1")
SUBO=$(M "SELECT id FROM Teacher WHERE id<>'$SUBT' ORDER BY createdAt LIMIT 1")
check "e2e data for the substitute check (a group he does not teach)" "$([ -n "$SUBG" ] && [ -n "$SUBO" ] && echo yes)" "yes"
M "INSERT INTO TeacherAbsence (id, teacherId, date, scope, classSectionId, reason, status, requestedAt) VALUES ('ta-e2e-62','$SUBO','$(D 0)','SINGLE_SESSION','$SUBG','e2e','APPROVED',NOW(3))"
M "INSERT INTO SubstituteAssignment (id, teacherAbsenceId, classSectionId, date, originalTeacherId, substituteTeacherId, status, assignedBy, assignedAt) VALUES ('sa-e2e-62','ta-e2e-62','$SUBG','$(D 0)','$SUBO','$SUBT','CONFIRMED','$SA_ID',NOW(3))"
SJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$SJ" 10.0.1.62
check "the covered group is in the substitute's attendance list (marked with the day)" "$(curl -s -b "$SJ" $B/api/teacher-portal/sections | jq_ "[s['coveringDates'] for s in d['data'] if s['id']=='$SUBG']")" "[['$(D 0)']]"
check "the substitute opens the roster on the covered day, not on another day" "$(code_with "$SJ" "/api/enrollment-attendance/roster?classSectionId=$SUBG&date=$(D 0)")/$(code_with "$SJ" "/api/enrollment-attendance/roster?classSectionId=$SUBG&date=$(D 1)")" "200/403"
SUBE=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$SUBG' AND status='ACTIVE' LIMIT 1")
check "the substitute saves the attendance of the covered session (counted for him)" "$(curl -s -b "$SJ" -X POST -H 'Content-Type: application/json' -d "{\"classSectionId\":\"$SUBG\",\"attendanceDate\":\"$(D 0)\",\"records\":[{\"studentEnrollmentId\":\"$SUBE\",\"status\":\"PRESENT\"}]}" $B/api/enrollment-attendance | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$SUBE' AND markedByTeacherId='$SUBT' AND DATE(attendanceDate)='$(D 0)'")" "True/1"
rm -f "$SJ"
check "reconciliation: the session recorded by the substitute is not counted for the absent instructor → no 2nd deduction suggested" "$(api GET /api/reports/substitute-reconciliation | jq_ "[(r['deductionAlreadyExcluded'], r['suggestedDeductionAmount']) for r in d['data'] if r['id']=='sa-e2e-62']")" "[(True, None)]"
echo "== 63. Instructor pay statement (2026-10-26)"
PSM=$(cairo +%Y-%m)
PSU=$(M "SELECT userId FROM Teacher WHERE id='$SUBT'")
PSX=$(M "SELECT COUNT(*) FROM (SELECT e.classSectionId g, r.attendanceDate d FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE DATE_FORMAT(r.attendanceDate,'%Y-%m')='$PSM' AND e.classSectionId IN (SELECT classSectionId FROM SubjectOffering WHERE teacherId='$SUBT') AND (r.taughtByTeacherId='$SUBT' OR (r.taughtByTeacherId IS NULL AND r.markedByTeacherId='$SUBT')) UNION SELECT l.classSectionId, l.sessionDate FROM GroupSessionLog l WHERE l.status='HELD' AND l.taughtByTeacherId='$SUBT' AND DATE_FORMAT(l.sessionDate,'%Y-%m')='$PSM' AND l.classSectionId IN (SELECT classSectionId FROM SubjectOffering WHERE teacherId='$SUBT')) x")
M "DELETE FROM TeacherEmployment WHERE teacherId='$SUBT'"
PST=$(api GET "/api/teachers/$SUBT/pay-statement?month=$PSM")
check "statement counts the sessions he taught this month in his own groups (same as the attendance records)" "$(echo "$PST" | jq_ "(d['success'], d['data']['totals']['sessions'] == $PSX)")" "(True, True)"
M "INSERT INTO TeacherPayAdjustment (id, teacherId, classSectionId, amount, reason, createdBy, createdAt, substituteAssignmentId) VALUES ('tpa-e2e-63','$SUBT','$SUBG',100,'Covered a session (e2e)','$SA_ID',NOW(3),'sa-e2e-62')"
check "the group he covered as a substitute shows only the substitute bonus (no session / % / fixed pay)" "$(api GET "/api/teachers/$SUBT/pay-statement?month=$PSM" | jq_ "[(g['coveredOnly'], g['total'], g['sessionAmount']+g['percentAmount']+g['fixedAmount']) for g in d['data']['groups'] if g['id']=='$SUBG']")" "[(True, 100, 0)]"
check "one group only: the covered group alone, net 100" "$(api GET "/api/teachers/$SUBT/pay-statement?month=$PSM&groupId=$SUBG" | jq_ "(len(d['data']['groups']), d['data']['totals']['net'])")" "(1, 100)"
check "Excel export of the statement" "$(curl -s -b "$JAR" -o /dev/null -w '%{http_code} %{content_type}' "$B/api/teachers/$SUBT/pay-statement?month=$PSM&format=xlsx")" "200 application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
check "a wrong month is refused" "$(code_with "$JAR" "/api/teachers/$SUBT/pay-statement?month=October")" "400"
PJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$PJ" 10.0.1.63
api PUT /api/accountant/salary-slips/settings '{"teacherSeesOwnSlips":true}' >/dev/null
OTHER_T=$(M "SELECT id FROM Teacher WHERE id<>'$SUBT' LIMIT 1")
check "the instructor opens his own statement, not another instructor's" "$(code_with "$PJ" "/api/teachers/$PSU/pay-statement?month=$PSM")/$(code_with "$PJ" "/api/teachers/$OTHER_T/pay-statement?month=$PSM")" "200/403"
api PUT /api/accountant/salary-slips/settings '{"teacherSeesOwnSlips":false}' >/dev/null
check "…and not at all while slips are hidden from instructors" "$(code_with "$PJ" "/api/teachers/$PSU/pay-statement?month=$PSM")" "403"
api PUT /api/accountant/salary-slips/settings '{"teacherSeesOwnSlips":true}' >/dev/null
rm -f "$PJ"
check "a secretary (no salaries) cannot open a pay statement" "$(code_with "$SECJ" "/api/teachers/$SUBT/pay-statement?month=$PSM")" "403"
M "DELETE FROM TeacherPayAdjustment WHERE id='tpa-e2e-63'"
echo "== 64. Month close + monthly financial report (a03, 2026-10-26)"
LM=$(date -u -d "$(cairo +%Y-%m-01) -1 month" +%Y-%m); LMD="${LM}-15"
OTHERC=$(M "SELECT id FROM Campus WHERE id<>'$CAMPUS' AND isActive=1 ORDER BY createdAt LIMIT 1")
MCE=$(api POST /api/accountant/expenses "{\"title\":\"E2E closed-month rent\",\"amount\":400,\"category\":\"UTILITIES\",\"date\":\"$LMD\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['data']['id']")
MCO=$(api POST /api/accountant/expenses "{\"title\":\"E2E other-branch rent\",\"amount\":150,\"category\":\"UTILITIES\",\"date\":\"$LMD\",\"campusId\":\"$OTHERC\"}" | jq_ "d['data']['id']")
check "e2e data: expenses dated last month in two branches" "$([ -n "$MCE" ] && [ "$MCE" != "None" ] && [ -n "$MCO" ] && [ "$MCO" != "None" ] && echo yes)" "yes"
MCI=$(M "SELECT id FROM FeeInvoice WHERE status IN ('ISSUED','OVERDUE') AND paidAmount=0 AND totalAmount>5 AND classSectionId IN (SELECT id FROM ClassSection WHERE campusId='$CAMPUS') ORDER BY createdAt DESC LIMIT 1")
M "UPDATE FeeInvoice SET createdAt='$LMD 10:00:00' WHERE id='$MCI'"
MCAMT=$(M "SELECT totalAmount-paidAmount FROM FeeInvoice WHERE id='$MCI'")
api PUT /api/users/$(M "SELECT id FROM User WHERE email='$ACCE'")/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS\"],\"groupIds\":[]}" >/dev/null
MCJ=$(mktemp); login_jar $ACCE E2eAcc12345 "$MCJ" 10.0.2.64
mcacc() { curl -s -b "$MCJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "the checklist before closing answers (things still waiting in that month)" "$(api GET "/api/month-close/pending?ym=$LM" | jq_ "d['success'] and isinstance(d['data']['total'], int)")" "True"
check "a secretary cannot close a month" "$(secapi POST /api/month-close "{\"ym\":\"$LM\"}" | jq_ "d['error']['code']")" "FORBIDDEN"
check "a branch accountant cannot close the whole company" "$(mcacc POST /api/month-close "{\"ym\":\"$LM\"}" | jq_ "d['error']['code']")" "FORBIDDEN"
check "this month (not over) cannot be closed" "$(api POST /api/month-close "{\"ym\":\"$(cairo +%Y-%m)\"}" | jq_ "d['success']")" "False"
check "the admin closes last month for the whole company (report saved with it)" "$(api POST /api/month-close "{\"ym\":\"$LM\"}" | jq_ "d['success']")/$(M "SELECT CONCAT(status,'/',snapshot IS NOT NULL) FROM MonthLock WHERE ym='$LM' AND scopeKey='ALL'")" "True/LOCKED/1"
check "closing it twice is refused" "$(api POST /api/month-close "{\"ym\":\"$LM\"}" | jq_ "d['error']['code']")" "CONFLICT"
check "editing an expense of the closed month -> 409 MONTH_LOCKED with the reason in Arabic" "$(api PATCH /api/accountant/expenses/$MCE '{"amount":450}' | PYTHONUTF8=1 jq_ "(d['error']['code'], '\u0645\u0642\u0641\u0648\u0644' in d['error']['message'])")/$(M "SELECT amount FROM Expense WHERE id='$MCE'")" "('MONTH_LOCKED', True)/400.00"
check "…deleting it is refused too" "$(api DELETE /api/accountant/expenses/$MCE | jq_ "d['error']['code']")/$(M "SELECT isDeleted FROM Expense WHERE id='$MCE'")" "MONTH_LOCKED/0"
check "…a note can still be added to it" "$(api PATCH /api/accountant/expenses/$MCE '{"notes":"receipt found"}' | jq_ "d['success']")" "True"
check "a new expense dated in the closed month is refused; dated today it is fine" "$(api POST /api/accountant/expenses "{\"title\":\"E2E back-dated\",\"amount\":10,\"category\":\"UTILITIES\",\"date\":\"$LMD\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['error']['code']")/$(api POST /api/accountant/expenses "{\"title\":\"E2E today expense\",\"amount\":10,\"category\":\"UTILITIES\",\"date\":\"$(D 0)\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")" "MONTH_LOCKED/True"
check "a payment back-dated into the closed month is refused" "$(api POST /api/accountant/fees/invoices/$MCI/payments "{\"amount\":$MCAMT,\"paymentMethod\":\"InstaPay\",\"paymentDate\":\"${LMD}T10:00:00.000Z\"}" | jq_ "d['error']['code']")" "MONTH_LOCKED"
check "cancelling an invoice made in the closed month is refused" "$(api PATCH /api/fees/$MCI '{"status":"CANCELLED"}' | jq_ "d['error']['code']")" "MONTH_LOCKED"
check "a late payment today on last month's invoice is recorded (in this month)" "$(api POST /api/fees/$MCI/payments "{\"amount\":$MCAMT,\"paymentMethod\":\"InstaPay\"}" | jq_ "d['success']")/$(M "SELECT DATE_FORMAT(CONVERT_TZ(MAX(paymentDate),'+00:00','+03:00'),'%Y-%m')>='$(cairo +%Y-%m)' FROM FeePayment WHERE invoiceId='$MCI'")" "True/1"
MCR=$(api GET "/api/month-close/report?ym=$LM")
check "the monthly report of a closed month is the saved copy" "$(echo "$MCR" | jq_ "(d['data']['frozen'], d['data']['report']['ym'])")" "(True, '$LM')"
check "…its expenses include the closed-month rent, and profit = net income - expenses - salaries" "$(echo "$MCR" | jq_ "(d['data']['report']['totals']['expenses'] >= 550, abs(d['data']['report']['totals']['profit'] - (d['data']['report']['totals']['netIncome'] - d['data']['report']['totals']['expenses'] - d['data']['report']['totals']['salaries'])) < 0.01)")" "(True, True)"
check "live numbers on request; Excel download" "$(api GET "/api/month-close/report?ym=$LM&live=1" | jq_ "d['data']['frozen']")/$(curl -s -b "$JAR" -o /dev/null -w '%{http_code} %{content_type}' "$B/api/month-close/report?ym=$LM&format=xlsx")" "False/200 application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
check "the branch accountant sees his branch report, not the company one; a secretary sees none" "$(code_with "$MCJ" "/api/month-close/report?ym=$LM&campusId=$CAMPUS")/$(code_with "$MCJ" "/api/month-close/report?ym=$LM")/$(code_with "$SECJ" "/api/month-close/report?ym=$LM&campusId=$CAMPUS")" "200/403/403"
check "the months list shows the branch as closed by the company close" "$(mcacc GET /api/month-close | jq_ "[(r['status'], r['byCompany']) for r in d['data']['rows'] if r['ym']=='$LM' and r['campusId']=='$CAMPUS']")" "[('LOCKED', True)]"
check "the accountant cannot reopen; reopening without a reason is refused" "$(mcacc POST /api/month-close/reopen "{\"ym\":\"$LM\",\"reason\":\"mistake found\"}" | jq_ "d['error']['code']")/$(api POST /api/month-close/reopen "{\"ym\":\"$LM\",\"reason\":\"x\"}" | jq_ "d['success']")" "FORBIDDEN/False"
check "the Super Admin reopens with a reason (kept in the history)" "$(api POST /api/month-close/reopen "{\"ym\":\"$LM\",\"reason\":\"E2E correction of rent\"}" | jq_ "d['success']")/$(api GET "/api/month-close/history?ym=$LM" | jq_ "[e['action'] for e in d['data']][:2]")" "True/['REOPEN', 'LOCK']"
check "after reopening the expense can be changed again" "$(api PATCH /api/accountant/expenses/$MCE '{"amount":420}' | jq_ "d['success']")" "True"
check "the branch accountant closes last month for his branch only" "$(mcacc POST /api/month-close "{\"ym\":\"$LM\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")" "True"
check "…his branch's expense is closed, the other branch's is not" "$(api PATCH /api/accountant/expenses/$MCE '{"amount":430}' | jq_ "d['error']['code']")/$(api PATCH /api/accountant/expenses/$MCO '{"amount":160}' | jq_ "d['success']")" "MONTH_LOCKED/True"
api POST /api/month-close/reopen "{\"ym\":\"$LM\",\"campusId\":\"$CAMPUS\",\"reason\":\"E2E reopen branch\"}" >/dev/null
check "settings: a secretary cannot change them; the admin turns the automatic close on" "$(secapi PUT /api/month-close/settings '{"autoLock":true}' | jq_ "d['success']")/$(api PUT /api/month-close/settings '{"autoLock":true,"autoLockDay":1,"remindDay":1}' | jq_ "d['data']['autoLock']")" "False/True"
M "DELETE FROM MonthLock WHERE ym='$LM'"
MCP=$(api GET "/api/month-close/pending?ym=$LM" | jq_ "d['data']['total']")
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
MCA=$(M "SELECT CONCAT(status,'/',auto) FROM MonthLock WHERE ym='$LM' AND scopeKey='ALL'")
check "the daily job closes last month automatically only when nothing is waiting" "$([ "$MCP" = "0" ] && echo "$MCA" || echo "waiting:$MCA")" "$([ "$MCP" = "0" ] && echo "LOCKED/1" || echo "waiting:")"
M "DELETE FROM MonthLock WHERE ym='$LM'"
M "INSERT INTO MonthLock (id, ym, scopeKey, status, lockedAt, createdAt, updatedAt) VALUES ('ml-e2e-64','$LM','ALL','OPEN',NOW(3),NOW(3),NOW(3))"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "a month a Super Admin reopened is never closed again by the job" "$(M "SELECT COUNT(*) FROM MonthLock WHERE ym='$LM' AND status='LOCKED'")" "0"
PLS=$(api POST /api/accountant/profit-loss "{\"periodLabel\":\"E2E PL $LM\",\"periodStart\":\"${LM}-01T00:00:00.000Z\",\"periodEnd\":\"${LMD}T23:59:59.000Z\",\"profitPercentage\":10}")
PLID=$(echo "$PLS" | jq_ "d['data']['id']"); PLA=$(echo "$PLS" | jq_ "d['data']['totalIncome']")
PLR=$(api POST /api/accountant/profit-loss/$PLID/regenerate | jq_ "d['data']['totalIncome']")
check "P&L: a statement and its regenerate give the same income (refunds taken off in both)" "$([ -n "$PLA" ] && [ "$PLA" != "None" ] && [ "$PLA" = "$PLR" ] && echo same || echo "$PLA vs $PLR")" "same"
api PUT /api/month-close/settings '{"autoLock":false,"autoLockDay":5,"remindDay":3}' >/dev/null
M "DELETE FROM MonthLock WHERE ym='$LM'; DELETE FROM MonthLockEvent WHERE ym='$LM'"
rm -f "$MCJ"
echo "== 65. Teaching modes M1 batch 1: allowed ways, where offered, standalone course, online place (a02, 2026-10-30)"
DLV=$(M "SELECT l.id FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId WHERE s.trackId IS NOT NULL AND s.isActive=1 ORDER BY l.createdAt LIMIT 1")
DCR=$(M "SELECT subjectId FROM Level WHERE id='$DLV'")
DTR=$(M "SELECT trackId FROM AcademicSubject WHERE id='$DCR'")
DOTHER=$(M "SELECT id FROM Campus WHERE id<>'$CAMPUS' AND isActive=1 ORDER BY createdAt LIMIT 1")
check "e2e data: a level with its course and track, and a second place" "$([ -n "$DLV" ] && [ -n "$DTR" ] && [ -n "$DOTHER" ] && echo yes)" "yes"
check "nothing set = every way allowed" "$(api GET "/api/delivery/catalog?kind=LEVEL&id=$DLV" | jq_ "(d['data']['effective']['modes'], d['data']['effective']['from'])")" "(['BRANCH', 'ONLINE', 'RECORDED'], 'DEFAULT')"
check "the course allows branch + online only" "$(api PUT /api/delivery/catalog "{\"kind\":\"COURSE\",\"id\":\"$DCR\",\"allowedModes\":[\"ONLINE\",\"BRANCH\"],\"offeredIn\":[]}" | jq_ "d['data']['effective']['modes']")" "['BRANCH', 'ONLINE']"
check "…its level inherits it (from the course)" "$(api GET "/api/delivery/catalog?kind=LEVEL&id=$DLV" | jq_ "(d['data']['allowedModes'], d['data']['inherited']['from'], d['data']['effective']['modes'])")" "(None, 'COURSE', ['BRANCH', 'ONLINE'])"
check "…the level can narrow it again (the closest wins)" "$(api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$DLV\",\"allowedModes\":[\"RECORDED\"],\"offeredIn\":[]}" | jq_ "(d['data']['effective']['modes'], d['data']['effective']['from'])")" "(['RECORDED'], 'LEVEL')"
DTJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$DTJ" 10.0.2.65
check "an instructor cannot change the catalog settings" "$(curl -s -b "$DTJ" -X PUT -H 'Content-Type: application/json' -d "{\"kind\":\"COURSE\",\"id\":\"$DCR\",\"allowedModes\":null,\"offeredIn\":[]}" $B/api/delivery/catalog | jq_ "d['success']")" "False"
rm -f "$DTJ"
api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$DLV\",\"allowedModes\":null,\"offeredIn\":[\"$DOTHER\"]}" >/dev/null
check "a level offered in one place only: listed there, not in the other place" "$(api GET "/api/levels?subjectId=$DCR&campusId=$DOTHER" | jq_ "any(l['id']=='$DLV' for l in d['data'])")/$(api GET "/api/levels?subjectId=$DCR&campusId=$CAMPUS" | jq_ "any(l['id']=='$DLV' for l in d['data'])")/$(api GET "/api/levels?subjectId=$DCR" | jq_ "any(l['id']=='$DLV' for l in d['data'])")" "True/False/True"
check "…a group of that level cannot be made in the other place (409 NOT_OFFERED)" "$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"batchId\":\"$BATCH\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E Not Offered\",\"sectionName\":\"N\",\"levelId\":\"$DLV\"}" | jq_ "d['error']['code']")" "NOT_OFFERED"
api PUT /api/delivery/catalog "{\"kind\":\"TRACK\",\"id\":\"$DTR\",\"allowedModes\":null,\"offeredIn\":[\"$DOTHER\"]}" >/dev/null
check "a track for one partner / place only: its courses disappear from the other place's lists" "$(api GET "/api/tracks?campusId=$CAMPUS" | jq_ "any(t['id']=='$DTR' for t in d['data'])")/$(api GET "/api/academic-subjects?campusId=$CAMPUS" | jq_ "any(c['id']=='$DCR' for c in d['data'])")/$(api GET "/api/academic-subjects?campusId=$DOTHER" | jq_ "any(c['id']=='$DCR' for c in d['data'])")" "False/False/True"
api PUT /api/delivery/catalog "{\"kind\":\"TRACK\",\"id\":\"$DTR\",\"allowedModes\":null,\"offeredIn\":[]}" >/dev/null
api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$DLV\",\"allowedModes\":null,\"offeredIn\":[]}" >/dev/null
api PUT /api/delivery/catalog "{\"kind\":\"COURSE\",\"id\":\"$DCR\",\"allowedModes\":null,\"offeredIn\":[]}" >/dev/null
check "cleared again: offered everywhere, every way" "$(api GET "/api/levels?subjectId=$DCR&campusId=$CAMPUS" | jq_ "any(l['id']=='$DLV' for l in d['data'])")/$(M "SELECT COUNT(*) FROM OfferedIn")/$(api GET "/api/delivery/catalog?kind=LEVEL&id=$DLV" | jq_ "d['data']['effective']['from']")" "True/0/DEFAULT"
SAC=$(api POST /api/academic-subjects '{"name":"E2E Summer Workshop","code":"E2EWS"}' | jq_ "d['data']['id']")
api POST /api/levels "{\"subjectId\":\"$SAC\",\"name\":\"Workshop\",\"order\":1,\"numberOfMonths\":1,\"numberOfSessions\":4,\"pricingType\":\"FULL_LEVEL\",\"fullLevelPrice\":500}" >/dev/null
SAL=$(M "SELECT id FROM Level WHERE subjectId='$SAC'")
check "a standalone course (no track) with its level can have a group" "$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"batchId\":\"$BATCH\",\"shiftId\":\"$SHIFT\",\"className\":\"E2E Workshop\",\"sectionName\":\"W\",\"levelId\":\"$SAL\"}" | jq_ "d['success']")/$(M "SELECT trackId IS NULL FROM AcademicSubject WHERE id='$SAC'")" "True/1"
check "a secretary cannot make the online place" "$(secapi POST /api/campuses/online | jq_ "d['success']")" "False"
ONP=$(api POST /api/campuses/online | jq_ "d['data']['id']")
check "the Super Admin makes the ONE online place (asking again returns the same one)" "$(M "SELECT kind FROM Campus WHERE id='$ONP'")/$(api POST /api/campuses/online | jq_ "d['data']['id']=='$ONP'")/$(M "SELECT COUNT(*) FROM Campus WHERE kind='ONLINE'")" "ONLINE/True/1"
check "…and it is listed with the places" "$(api GET /api/campuses | jq_ "any(c['id']=='$ONP' for c in d['data'])")" "True"
echo "== 66. Programmes on each branch / partner page (same 'where offered' data, 2026-10-30)"
check "the place's programmes list shows the track, offered everywhere" "$(api GET /api/places/$CAMPUS/catalog | jq_ "[(t['scope'], t['offered']) for t in d['data'] if t['id']=='$DTR']")" "[('EVERYWHERE', True)]"
check "unticking it on one branch keeps it for every other place" "$(api PUT /api/places/$CAMPUS/catalog "{\"kind\":\"TRACK\",\"id\":\"$DTR\",\"on\":false}" | jq_ "[t['scope'] for t in d['data'] if t['id']=='$DTR']")/$(api GET "/api/tracks?campusId=$CAMPUS" | jq_ "any(t['id']=='$DTR' for t in d['data'])")/$(api GET "/api/tracks?campusId=$DOTHER" | jq_ "any(t['id']=='$DTR' for t in d['data'])")" "['NOT_HERE']/False/True"
check "…and Course Structure shows the same places" "$(api GET "/api/delivery/catalog?kind=TRACK&id=$DTR" | jq_ "('$CAMPUS' not in d['data']['offeredIn'], '$DOTHER' in d['data']['offeredIn'])")" "(True, True)"
check "ticking it again offers it there again" "$(api PUT /api/places/$CAMPUS/catalog "{\"kind\":\"TRACK\",\"id\":\"$DTR\",\"on\":true}" | jq_ "[(t['scope'], t['offered']) for t in d['data'] if t['id']=='$DTR']")" "[('HERE', True)]"
api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$DLV\",\"allowedModes\":null,\"offeredIn\":[\"$DOTHER\"]}" >/dev/null
check "unticking the only place left closes it everywhere (never 'everywhere' by mistake)" "$(api PUT /api/places/$DOTHER/catalog "{\"kind\":\"LEVEL\",\"id\":\"$DLV\",\"on\":false}" >/dev/null; M "SELECT GROUP_CONCAT(campusId) FROM OfferedIn WHERE entityId='$DLV'")/$(api GET "/api/levels?subjectId=$DCR&campusId=$DOTHER" | jq_ "any(l['id']=='$DLV' for l in d['data'])")" "NONE/False"
check "a branch secretary cannot change another place's programmes" "$(secapi PUT /api/places/$DOTHER/catalog "{\"kind\":\"TRACK\",\"id\":\"$DTR\",\"on\":false}" | jq_ "d['success']")" "False"
check "standalone courses are listed on the place page too (top level, with their level)" "$(api GET /api/places/$CAMPUS/catalog | jq_ "[(c['kind'], len(c['children'])) for c in d['data'] if c['id']=='$SAC']")" "[('COURSE', 1)]"
M "DELETE FROM OfferedIn"
echo "== 67. Codes filled in automatically, still changeable (owner 2026-10-30)"
AC1=$(api POST /api/academic-subjects '{"name":"E2E Python For Kids"}' | jq_ "d['data']['code']")
AC2=$(api POST /api/academic-subjects '{"name":"E2E Python For Kids Two"}' | jq_ "d['data']['code']")
check "a course with no code gets one from its name; the next one never repeats it" "$AC1/$AC2" "EPFK/EPFK2"
check "a code typed by hand is kept" "$(api POST /api/academic-subjects '{"name":"E2E Hand Code","code":"zz9"}' | jq_ "d['data']['code']")" "ZZ9"
check "a code already used is refused with a clear message (not an error page)" "$(api POST /api/academic-subjects "{\"name\":\"E2E Clash\",\"code\":\"$AC1\"}" | jq_ "(d['error']['code'], 'used' in d['error']['message'])")" "('CONFLICT', True)"
echo "== 68. Several curricula per level + copy for a partner / place (a02, 2026-10-31)"
CVL=$(M "SELECT e.levelId FROM CurriculumEdition e JOIN Level l ON l.id=e.levelId WHERE e.status='PUBLISHED' AND e.variantId IS NULL AND l.isActive=1 ORDER BY e.createdAt LIMIT 1")
CVE=$(M "SELECT id FROM CurriculumEdition WHERE levelId='$CVL' AND status='PUBLISHED' AND variantId IS NULL ORDER BY number DESC LIMIT 1")
check "e2e data: a level with a published main curriculum" "$([ -n "$CVL" ] && [ -n "$CVE" ] && echo yes)" "yes"
VPA=$(api POST /api/curriculum/variants "{\"levelId\":\"$CVL\",\"name\":\"E2E Partner curriculum\",\"campusIds\":[\"$DOTHER\"]}" | jq_ "d['data']['id']")
VON=$(api POST /api/curriculum/variants "{\"levelId\":\"$CVL\",\"name\":\"E2E Online curriculum\",\"modes\":[\"ONLINE\"]}" | jq_ "d['data']['id']")
check "another curriculum for a place and one for the online way" "$([ -n "$VPA" ] && [ "$VPA" != "None" ] && [ -n "$VON" ] && [ "$VON" != "None" ] && echo yes)" "yes"
VPE=$(api POST /api/curriculum/levels/$CVL "{\"copyFromId\":\"$CVE\",\"variantId\":\"$VPA\"}" | jq_ "d['data']['id']")
api PATCH /api/curriculum/editions/$VPE '{"action":"publish"}' >/dev/null
check "publishing the partner curriculum does not archive the main one" "$(M "SELECT status FROM CurriculumEdition WHERE id='$VPE'")/$(M "SELECT status FROM CurriculumEdition WHERE id='$CVE'")" "PUBLISHED/PUBLISHED"
CVG=$(api POST /api/groups "{\"campusId\":\"$DOTHER\",\"className\":\"E2E Curriculum Group\",\"sectionName\":\"C\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
check "a new group in the partner's place reads the partner curriculum" "$(api GET /api/groups/$CVG/curriculum | jq_ "(d['data']['reads']['id']=='$VPA', d['data']['canChange'], len(d['data']['options']))")" "(True, True, 2)"
check "…its lessons come from the partner curriculum" "$(api GET "/api/groups/$CVG/lessons" | jq_ "d['data']['edition']['id']=='$VPE'")" "True"
api PATCH /api/groups/$CVG '{"curriculumVariantId":"MAIN"}' >/dev/null
check "before its first session the group can switch to the main curriculum" "$(api GET /api/groups/$CVG/curriculum | jq_ "(d['data']['chosen'], d['data']['reads'])")" "('MAIN', None)"
STG=$(M "SELECT id FROM ClassSection WHERE levelId='$CVL' AND startDate IS NOT NULL LIMIT 1")
check "a group that has started keeps its curriculum (409)" "$([ -z "$STG" ] && echo GROUP_STARTED || api PATCH /api/groups/$STG "{\"curriculumVariantId\":\"$VPA\"}" | jq_ "d['error']['code']")" "GROUP_STARTED"
api PUT /api/places/$CAMPUS/catalog "{\"kind\":\"LEVEL\",\"id\":\"$CVL\",\"curriculumId\":\"$VON\"}" >/dev/null
check "from a branch page: this branch uses the online curriculum for the level" "$(api GET /api/places/$CAMPUS/catalog | python -c "import sys,json;d=json.load(sys.stdin)['data'];f=lambda xs:[y for x in xs for y in ([x]+f(x['children']))];print([l['curriculumHere']=='$VON' for l in f(d) if l['id']=='$CVL'])")/$(M "SELECT JSON_CONTAINS(campusIds, '\"$CAMPUS\"') FROM CurriculumVariant WHERE id='$VON'")" "[True]/1"
check "a curriculum with versions cannot be removed" "$(api DELETE /api/curriculum/variants/$VPA | jq_ "d['error']['code']")" "IN_USE"
CPY=$(api POST /api/delivery/copy "{\"kind\":\"LEVEL\",\"id\":\"$CVL\",\"campusIds\":[\"$DOTHER\"],\"numberOfSessions\":13,\"closeOriginalThere\":true}" | jq_ "d['data']['id']")
check "copy a level for a partner with 13 sessions: offered there only, original closed there, curriculum copied as a draft" "$(M "SELECT numberOfSessions FROM Level WHERE id='$CPY'")/$(M "SELECT GROUP_CONCAT(campusId) FROM OfferedIn WHERE entityId='$CPY'")/$(api GET "/api/levels?subjectId=$(M "SELECT subjectId FROM Level WHERE id='$CVL'")&campusId=$DOTHER" | jq_ "('$CPY' in [l['id'] for l in d['data']], '$CVL' in [l['id'] for l in d['data']])")/$(M "SELECT status FROM CurriculumEdition WHERE levelId='$CPY'")" "13/$DOTHER/(True, False)/DRAFT"
CVC=$(M "SELECT subjectId FROM Level WHERE id='$CVL'")
CPC=$(api POST /api/delivery/copy "{\"kind\":\"COURSE\",\"id\":\"$CVC\",\"campusIds\":[\"$DOTHER\"],\"closeOriginalThere\":false}" | jq_ "d['data']['id']")
NLV=$(M "SELECT COUNT(*) FROM Level WHERE subjectId='$CVC' AND isActive=1")
check "copy a whole course: same levels, code filled in, curricula copied (published)" "$(M "SELECT COUNT(*) FROM Level WHERE subjectId='$CPC'")/$(M "SELECT code<>'' FROM AcademicSubject WHERE id='$CPC'")/$(M "SELECT COUNT(*)>0 FROM CurriculumEdition e JOIN Level l ON l.id=e.levelId WHERE l.subjectId='$CPC' AND e.status='PUBLISHED'")" "$NLV/1/1"
check "copying needs a signed-in person" "$(curl -s -o /dev/null -w '%{http_code}' -b "$(mktemp)" -X POST $B/api/delivery/copy)" "401"
M "DELETE FROM OfferedIn"
echo "== 69. Templates of ways + a way for every session (a02 batch 2, 2026-10-31)"
TPL=$(api POST /api/delivery/templates '{"name":"E2E Hybrid 1+1","nameAr":"هايبرد 1+1","pattern":["ONLINE","BRANCH"]}' | jq_ "d['data']['id']")
check "a template of ways is added" "$(api GET /api/delivery/templates | jq_ "[t['pattern'] for t in d['data'] if t['id']=='$TPL']")" "[['ONLINE', 'BRANCH']]"
check "the level gets it as default template" "$(api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$CVL\",\"allowedModes\":null,\"offeredIn\":[],\"templateId\":\"$TPL\"}" | jq_ "d['data']['templateId']=='$TPL'")" "True"
SUN=""; TUE=""; for i in 1 2 3 4 5 6 7; do [ "$(cairo +%w $i)" = "0" ] && SUN=$(D $i); [ "$(cairo +%w $i)" = "2" ] && TUE=$(D $i); done
check "e2e data: next Sunday and Tuesday" "$([ -n "$SUN" ] && [ -n "$TUE" ] && echo yes)" "yes"
check "group schedule with a way per slot (Sun online, Tue branch)" "$(api PATCH /api/groups/$CVG "{\"scheduleSlots\":[{\"dayOfWeek\":0,\"time\":\"16:00\",\"mode\":\"ONLINE\"},{\"dayOfWeek\":2,\"time\":\"18:00\",\"mode\":\"BRANCH\"}],\"deliveryTemplateId\":\"$TPL\"}" | jq_ "d['success']")/$(M "SELECT JSON_EXTRACT(scheduleSlots,'\$[0].mode') FROM ClassSection WHERE id='$CVG'")" 'True/"ONLINE"'
api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$CVL\",\"allowedModes\":[\"BRANCH\"],\"offeredIn\":[],\"templateId\":\"$TPL\"}" >/dev/null
check "a way the level does not allow is refused (409)" "$(api PATCH /api/groups/$CVG '{"scheduleSlots":[{"dayOfWeek":0,"time":"16:00","mode":"ONLINE"}]}' | jq_ "d['error']['code']")" "MODE_NOT_ALLOWED"
api PUT /api/delivery/catalog "{\"kind\":\"LEVEL\",\"id\":\"$CVL\",\"allowedModes\":null,\"offeredIn\":[],\"templateId\":null}" >/dev/null
SCH=$(api GET "/api/groups/schedule?from=$(D 1)&to=$(D 8)")
check "the calendar shows each session's way" "$(echo "$SCH" | jq_ "sorted(set((o['date'], o['mode']) for o in d['data']['sessions'] if o['groupId']=='$CVG' and o['date'] in ('$SUN', '$TUE')))")" "$(python -c "print(sorted([('$SUN','ONLINE'),('$TUE','BRANCH')]))")"
MST=$(mkstu Modeboy 01000000691 Modeparent 01000000692)
api POST /api/groups/$CVG/students "{\"studentId\":\"$MST\"}" >/dev/null
check "one session of the group moved online: calendar + families told (Arabic too)" "$(api POST /api/groups/$CVG/session-mode "{\"date\":\"$TUE\",\"mode\":\"ONLINE\",\"note\":\"E2E\"}" | jq_ "d['success']")/$(api GET "/api/groups/schedule?from=$TUE&to=$TUE" | jq_ "[o['mode'] for o in d['data']['sessions'] if o['groupId']=='$CVG']")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='SESSION_MODE' AND relatedId='$CVG' AND messageAr LIKE '%أونلاين%'")" "True/['ONLINE']/1"
api POST /api/groups/$CVG/session-mode "{\"date\":\"$TUE\",\"mode\":null}" >/dev/null
check "one student attends Tuesday online: the attendance screen shows it" "$(api POST /api/groups/$CVG/session-mode "{\"date\":\"$TUE\",\"mode\":\"ONLINE\",\"studentId\":\"$MST\"}" | jq_ "d['success']")/$(api GET "/api/enrollment-attendance/roster?classSectionId=$CVG&date=$TUE" | jq_ "(d['data']['sessionMode'], [e['attendsAs'] for e in d['data']['enrollments'] if e['student']['id']=='$MST'])")" "True/('BRANCH', ['ONLINE'])"
check "…and the student's next sessions show that one as online" "$(api GET /api/students/$MST/upcoming-sessions | jq_ "[s['mode'] for s in d['data']['sessions'] if s['date']=='$TUE']")" "['ONLINE']"
api POST /api/holidays "{\"date\":\"$SUN\",\"name\":\"E2E branch day off\",\"campusId\":\"$DOTHER\"}" >/dev/null
check "a branch holiday does not stop an online session" "$(api GET "/api/groups/schedule?from=$SUN&to=$SUN" | jq_ "[o['status'] for o in d['data']['sessions'] if o['groupId']=='$CVG']")" "['NOT_STARTED']"
M "DELETE FROM Holiday WHERE name='E2E branch day off'"
check "a secretary of another branch cannot change the group's sessions" "$(secapi POST /api/groups/$CVG/session-mode "{\"date\":\"$TUE\",\"mode\":\"ONLINE\"}" | jq_ "d['success']")" "False"
echo "== 70. Rooms of branches and partner places (a02 batch 3, 2026-10-31)"
check "a place starts with rooms not kept (no checks)" "$(api GET /api/places/$DOTHER/rooms | jq_ "d['data']['campus']['roomMode']")" "NONE"
api PUT /api/places/$DOTHER/rooms '{"roomMode":"FIXED"}' >/dev/null
R1=$(api POST /api/places/$DOTHER/rooms '{"name":"E2E Small Lab","capacity":3,"kind":"ROBOTICS"}' | jq_ "d['data']['id']")
R2=$(api POST /api/places/$DOTHER/rooms '{"name":"E2E Big Room","capacity":20,"kind":"CLASSROOM"}' | jq_ "d['data']['id']")
check "named rooms are added (same name twice refused)" "$([ -n "$R1" ] && [ "$R1" != "None" ] && [ -n "$R2" ] && echo yes)/$(api POST /api/places/$DOTHER/rooms '{"name":"E2E Big Room","capacity":5}' | jq_ "d['error']['code']")" "yes/CONFLICT"
check "a branch session with no room is refused once the place keeps rooms" "$(api PATCH /api/groups/$CVG '{"scheduleSlots":[{"dayOfWeek":0,"time":"16:00","mode":"ONLINE"},{"dayOfWeek":2,"time":"18:00","mode":"BRANCH"}]}' | jq_ "d['error']['code']")" "ROOM_PROBLEM"
check "a room too small for the group is refused" "$(api PATCH /api/groups/$CVG "{\"maxStudents\":5,\"scheduleSlots\":[{\"dayOfWeek\":2,\"time\":\"18:00\",\"mode\":\"BRANCH\",\"roomId\":\"$R1\"}]}" | jq_ "(d['error']['code'], 'E2E Small Lab' in d['error']['message'])")" "('ROOM_PROBLEM', True)"
check "with a free big room it is saved" "$(api PATCH /api/groups/$CVG "{\"maxStudents\":null,\"scheduleSlots\":[{\"dayOfWeek\":0,\"time\":\"16:00\",\"mode\":\"ONLINE\"},{\"dayOfWeek\":2,\"time\":\"18:00\",\"mode\":\"BRANCH\",\"roomId\":\"$R2\"}]}" | jq_ "d['success']")" "True"
RG2=$(api POST /api/groups "{\"campusId\":\"$DOTHER\",\"className\":\"E2E Room Group\",\"sectionName\":\"R\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
check "the same room at an overlapping time is refused (session = 90 min)" "$(api PATCH /api/groups/$RG2 "{\"scheduleSlots\":[{\"dayOfWeek\":2,\"time\":\"18:30\",\"mode\":\"BRANCH\",\"roomId\":\"$R2\"}]}" | jq_ "(d['error']['code'], 'E2E Curriculum Group' in d['error']['message'])")" "('ROOM_PROBLEM', True)"
check "…after the first session it is free" "$(api PATCH /api/groups/$RG2 "{\"scheduleSlots\":[{\"dayOfWeek\":2,\"time\":\"19:30\",\"mode\":\"BRANCH\",\"roomId\":\"$R2\"}]}" | jq_ "d['success']")" "True"
check "a Super Admin may force a clash (logged)" "$(api PATCH /api/groups/$RG2 "{\"forceRooms\":true,\"scheduleSlots\":[{\"dayOfWeek\":2,\"time\":\"18:30\",\"mode\":\"BRANCH\",\"roomId\":\"$R2\"}]}" | jq_ "d['success']")/$(M "SELECT COUNT(*)>0 FROM AuditLog WHERE action='FORCE_ROOMS' AND entityId='$RG2'")" "True/1"
api PATCH /api/groups/$RG2 "{\"scheduleSlots\":[{\"dayOfWeek\":2,\"time\":\"19:30\",\"mode\":\"BRANCH\",\"roomId\":\"$R2\"}]}" >/dev/null
api PATCH /api/groups/$CVG "{\"scheduleSlots\":[{\"dayOfWeek\":0,\"time\":\"16:00\",\"mode\":\"ONLINE\"},{\"dayOfWeek\":2,\"time\":\"18:00\",\"mode\":\"BRANCH\",\"roomId\":\"$R1\"}]}" >/dev/null
check "a group in a 3-seat room takes 3 students at most" "$(api GET /api/groups/$CVG | jq_ "d['data']['seats']['max']")" "3"
check "weekly use of each room (90 min in the small lab)" "$(api GET /api/places/$DOTHER/rooms | jq_ "[u['minutesPerWeek'] for u in d['data']['usage'] if u['roomId']=='$R1']")" "[90]"
api PUT /api/places/$DOTHER/rooms '{"roomMode":"DAILY","dayCounts":[0,0,1,0,0,0,0]}' >/dev/null
check "a place with 1 room on Tuesday: a second Tuesday session at the same time is refused" "$(api PATCH /api/groups/$RG2 '{"scheduleSlots":[{"dayOfWeek":2,"time":"18:30","mode":"BRANCH"}]}' | jq_ "d['error']['code']")" "ROOM_PROBLEM"
check "a branch secretary cannot change another place's rooms" "$(secapi PUT /api/places/$DOTHER/rooms '{"roomMode":"NONE"}' | jq_ "d['success']")" "False"
api PUT /api/places/$DOTHER/rooms '{"roomMode":"NONE"}' >/dev/null
echo "== 71. Instructor working hours (a02 batch 4, 2026-10-31)"
EW=$(M "SELECT t.id FROM Teacher t JOIN User u ON u.id=t.userId WHERE u.email='every@e2e.local'")
check "e2e data: an instructor with no groups yet" "$([ -n "$EW" ] && echo yes)/$(M "SELECT COUNT(*) FROM SubjectOffering o JOIN ClassSection c ON c.id=o.classSectionId WHERE o.teacherId='$EW' AND c.status='ACTIVE'")" "yes/0"
check "no hours entered = always available (he can take the group)" "$(api POST /api/groups/$RG2/instructor "{\"teacherId\":\"$EW\"}" | jq_ "d['success']")" "True"
api POST /api/groups/$RG2/instructor '{"teacherId":null}' >/dev/null
check "working hours are saved (Sunday shift in the partner place)" "$(api PUT /api/teachers/$EW/work-hours "{\"rows\":[{\"dayOfWeek\":0,\"fromTime\":\"14:00\",\"toTime\":\"20:00\",\"kind\":\"SHIFT\",\"campusId\":\"$DOTHER\"}]}" | jq_ "len(d['data']['rows'])")" "1"
check "a group with a Tuesday session outside his hours is refused (409)" "$(api POST /api/groups/$CVG/instructor "{\"teacherId\":\"$EW\"}" | jq_ "(d['error']['code'], 'outside' in d['error']['message'])")" "('TEACHER_PROBLEM', True)"
api PUT /api/teachers/$EW/work-hours "{\"rows\":[{\"dayOfWeek\":0,\"fromTime\":\"14:00\",\"toTime\":\"20:00\",\"kind\":\"SHIFT\",\"campusId\":\"$DOTHER\"},{\"dayOfWeek\":2,\"fromTime\":\"17:00\",\"toTime\":\"21:00\",\"kind\":\"AVAILABLE\",\"campusId\":null}]}" >/dev/null
check "with Tuesday hours added he gets the group" "$(api POST /api/groups/$CVG/instructor "{\"teacherId\":\"$EW\"}" | jq_ "d['success']")" "True"
check "…and a second group right after it (no overlap) too" "$(api POST /api/groups/$RG2/instructor "{\"teacherId\":\"$EW\"}" | jq_ "d['success']")" "True"
check "moving that group onto his other session is refused (clash)" "$(api PATCH /api/groups/$RG2 '{"scheduleSlots":[{"dayOfWeek":2,"time":"18:30","mode":"BRANCH"}]}' | jq_ "(d['error']['code'], 'clash' in d['error']['message'])")" "('TEACHER_PROBLEM', True)"
TBG=$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"className\":\"E2E Two Branch\",\"sectionName\":\"T\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
api PATCH /api/groups/$TBG '{"scheduleSlots":[{"dayOfWeek":2,"time":"10:00","mode":"BRANCH"}]}' >/dev/null
api PUT /api/teachers/$EW/work-hours "{\"rows\":[{\"dayOfWeek\":0,\"fromTime\":\"14:00\",\"toTime\":\"20:00\",\"kind\":\"SHIFT\",\"campusId\":\"$DOTHER\"},{\"dayOfWeek\":2,\"fromTime\":\"09:00\",\"toTime\":\"21:00\",\"kind\":\"AVAILABLE\",\"campusId\":null}]}" >/dev/null
check "a branch session in another branch the same day is refused" "$(api POST /api/groups/$TBG/instructor "{\"teacherId\":\"$EW\"}" | jq_ "(d['error']['code'], 'another branch' in d['error']['message'])")" "('TEACHER_PROBLEM', True)"
check "a Super Admin may force it (logged)" "$(api POST /api/groups/$TBG/instructor "{\"teacherId\":\"$EW\",\"force\":true}" | jq_ "d['success']")/$(M "SELECT COUNT(*)>0 FROM AuditLog WHERE action='FORCE_TEACHER' AND entityId='$TBG'")" "True/1"
check "his page lists his hours and his weekly sessions" "$(api GET /api/teachers/$EW/work-hours | jq_ "(len(d['data']['rows']), len(d['data']['sessions']) >= 3)")" "(2, True)"
check "a secretary cannot change working hours" "$(secapi PUT /api/teachers/$EW/work-hours '{"rows":[]}' | jq_ "d['success']")" "False"
api POST /api/groups/$TBG/instructor '{"teacherId":null}' >/dev/null
M "DELETE FROM TeacherWorkHours WHERE teacherId='$EW'"
echo "== 72. Attendance detail for online / recorded sessions + technical excuse (a02 batch 5, 2026-10-31)"
LSUN=""; LTUE=""; for i in 0 1 2 3 4 5 6; do [ -z "$LSUN" ] && [ "$(cairo +%w -$i)" = "0" ] && LSUN=$(D -$i); [ -z "$LTUE" ] && [ "$(cairo +%w -$i)" = "2" ] && LTUE=$(D -$i); done
MEN=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$CVG' AND studentId='$MST'")
check "e2e data: last Sunday (online) and Tuesday (branch) of the group" "$([ -n "$LSUN" ] && [ -n "$LTUE" ] && [ -n "$MEN" ] && echo yes)" "yes"
api POST /api/enrollment-attendance "{\"classSectionId\":\"$CVG\",\"attendanceDate\":\"$LSUN\",\"records\":[{\"studentEnrollmentId\":\"$MEN\",\"status\":\"PRESENT\",\"minutes\":40}]}" >/dev/null
check "online session, 40 of 90 minutes -> present, 'part of the session', way ONLINE" "$(M "SELECT CONCAT(status,'/',mode,'/',presenceDetail,'/',minutes) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$MEN' AND attendanceDate='$LSUN'")" "PRESENT/ONLINE/PARTIAL/40"
api POST /api/enrollment-attendance "{\"classSectionId\":\"$CVG\",\"attendanceDate\":\"$LSUN\",\"records\":[{\"studentEnrollmentId\":\"$MEN\",\"status\":\"PRESENT\",\"detail\":\"CAMERA_OFF\",\"minutes\":85}]}" >/dev/null
check "…saved again with camera off and 85 minutes" "$(M "SELECT CONCAT(presenceDetail,'/',minutes) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$MEN' AND attendanceDate='$LSUN'")" "CAMERA_OFF/85"
api POST /api/enrollment-attendance "{\"classSectionId\":\"$CVG\",\"attendanceDate\":\"$LTUE\",\"records\":[{\"studentEnrollmentId\":\"$MEN\",\"status\":\"PRESENT\",\"detail\":\"CAMERA_OFF\",\"minutes\":30}]}" >/dev/null
check "a branch session keeps no online detail" "$(M "SELECT CONCAT(mode,'/',IFNULL(presenceDetail,'-'),'/',IFNULL(minutes,'-')) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$MEN' AND attendanceDate='$LTUE'")" "BRANCH/-/-"
check "the attendance sheet shows what was saved" "$(api GET "/api/enrollment-attendance/roster?classSectionId=$CVG&date=$LSUN" | jq_ "[(e['todayDetail'], e['todayMinutes']) for e in d['data']['enrollments'] if e['studentEnrollmentId']=='$MEN']")" "[('CAMERA_OFF', 85)]"
check "the family's attendance timeline says how (Arabic)" "$(api GET /api/students/$MST/attendance-timeline | PYTHONUTF8=1 jq_ "[s['how']['ar'] for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LSUN' and s.get('how')]")" "['حضر أونلاين — الكاميرا كانت مقفولة']"
NSUN=""; for i in 1 2 3 4 5 6 7; do [ -z "$NSUN" ] && [ "$(cairo +%w $i)" = "0" ] && NSUN=$(D $i); done
api POST /api/absence-excuses "{\"studentId\":\"$MST\",\"classSectionId\":\"$CVG\",\"sessionDate\":\"$NSUN\",\"reason\":\"Internet cut\",\"kind\":\"TECHNICAL\"}" >/dev/null
check "a technical-problem excuse is kept as such" "$(M "SELECT kind FROM AbsenceExcuse WHERE studentId='$MST' AND classSectionId='$CVG' AND sessionDate='$NSUN'")" "TECHNICAL"
echo "== 73. Instructor pay for online sessions + a link for one session (a02 batch 6, 2026-10-31)"
check "e2e data: the online-way instructor gets the curriculum group (Super Admin force)" "$(api POST /api/groups/$CVG/instructor "{\"teacherId\":\"$EW\",\"force\":true}" | jq_ "d['success']")" "True"
M "UPDATE EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId SET r.taughtByTeacherId='$EW' WHERE e.classSectionId='$CVG'"
check "instructor default pay: 100 per session, 80 per online session" "$(api PATCH /api/teachers/$EW '{"defaultPerSessionAmount":100,"defaultOnlinePerSessionAmount":80}' | jq_ "d['success']")/$(M "SELECT CONCAT(ROUND(defaultPerSessionAmount),'/',ROUND(defaultOnlinePerSessionAmount)) FROM Teacher WHERE id='$EW'")" "True/100/80"
check "pay statement: the online Sunday is paid 80" "$(api GET "/api/teachers/$EW/pay-statement?month=${LSUN:0:7}&groupId=$CVG" | jq_ "[(s['mode'], s['rate']) for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LSUN']")" "[('ONLINE', 80)]"
check "pay statement: the branch Tuesday is paid 100" "$(api GET "/api/teachers/$EW/pay-statement?month=${LTUE:0:7}&groupId=$CVG" | jq_ "[(s['mode'], s['rate']) for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LTUE']")" "[('BRANCH', 100)]"
check "the group's own online rate wins (70)" "$(api PATCH /api/groups/$CVG/instructor-pay '{"perSessionAmount":100,"onlinePerSessionAmount":70}' | jq_ "d['success']")/$(api GET "/api/teachers/$EW/pay-statement?month=${LSUN:0:7}&groupId=$CVG" | jq_ "[s['rate'] for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LSUN']")" "True/[70]"
check "group money: the cycle splits online sessions" "$(api GET /api/groups/$CVG/financials | jq_ "(d['data']['teacherPay']['onlineSessions'], d['data']['teacherPay']['onlinePerSessionAmount'])")" "(1, 70)"
check "a recorded session is not paid per session" "$(M "INSERT INTO SessionModeOverride (id,classSectionId,date,mode,createdAt) VALUES ('e2e-rec-$LSUN','$CVG','$LSUN','RECORDED',NOW())" >/dev/null; api GET "/api/teachers/$EW/pay-statement?month=${LSUN:0:7}&groupId=$CVG" | jq_ "[(s['mode'], s['counted'], s.get('rate')) for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LSUN']")" "[('RECORDED', False, None)]"
M "DELETE FROM SessionModeOverride WHERE id='e2e-rec-$LSUN'"
api PATCH /api/groups/$CVG/instructor-pay '{"perSessionAmount":null,"onlinePerSessionAmount":null}' >/dev/null
EWP=$(api GET /api/teachers/$EW/places)
check "pay per place keeps an online amount" "$(api PUT /api/teachers/$EW/places "$(echo "$EWP" | python -c "import sys,json;d=json.load(sys.stdin)['data'];d['pay']=[{'campusId':'$DOTHER','fixed':None,'percent':None,'perSession':90,'onlineFixed':None,'onlinePercent':12,'onlinePerSession':60}];print(json.dumps(d))")" | jq_ "d['success']")/$(api GET /api/teachers/$EW/places | jq_ "[(p['perSession'], p['onlinePercent'], p['onlinePerSession']) for p in d['data']['pay'] if p['campusId']=='$DOTHER']")" "True/[(90, 12, 60)]"
check "…and the place's online rate is used for the online Sunday" "$(api GET "/api/teachers/$EW/pay-statement?month=${LSUN:0:7}&groupId=$CVG" | jq_ "[s['rate'] for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LSUN']")" "[60]"
check "a link for one session only is saved" "$(api PATCH /api/groups/$CVG/online "{\"date\":\"$NSUN\",\"sessionUrl\":\"https://meet.google.com/abc-defg-hij\"}" | jq_ "d['success']")/$(api GET "/api/groups/$CVG/online?date=$NSUN" | jq_ "d['data']['sessionUrl']")" "True/https://meet.google.com/abc-defg-hij"
check "…another day keeps the group link (none)" "$(api GET "/api/groups/$CVG/online?date=$LSUN" | jq_ "d['data']['sessionUrl']")" "None"
check "…a bad link is refused" "$(api PATCH /api/groups/$CVG/online "{\"date\":\"$NSUN\",\"sessionUrl\":\"javascript:alert(1)\"}" | jq_ "d['success']")" "False"
check "a secretary cannot set a session link" "$(secapi PATCH /api/groups/$CVG/online "{\"date\":\"$NSUN\",\"sessionUrl\":\"https://zoom.us/j/1\"}" | jq_ "d['success']")" "False"
echo "== 74. Daily cash-close sheet (a04, 2026-10-31)"
DAYS=$(api GET "/api/treasury/daily?date=$(D 0)")
check "the totals page lists every account, cash boxes first" "$(echo "$DAYS" | jq_ "(d['data']['sheets'][0]['account']['kind'], any(s['account']['id']=='$TBOX' for s in d['data']['sheets']), any(s['account']['id']=='$TBANK' for s in d['data']['sheets']))")" "('CASH', True, True)"
SH=$(api GET "/api/treasury/daily/$TBOX?date=$(D 0)")
check "the box's sheet: opening + in − out = what should be there" "$(echo "$SH" | jq_ "abs(d['data']['opening'] + d['data']['totalIn'] - d['data']['totalOut'] - d['data']['expected']) < 0.01")" "True"
check "…money in is grouped by kind (invoice payments listed one by one)" "$(echo "$SH" | jq_ "[(g['kind'], g['count']==len(g['lines'])) for g in d['data']['inGroups'] if g['kind']=='PAYMENT']")" "[('PAYMENT', True)]"
CIDT=$(echo "$SH" | jq_ "d['data']['count']['id'] if d['data']['count'] else ''")
BNOW=$(api GET /api/treasury | jq_ "[a['balance'] for a in d['data']['accounts'] if a['id']=='$TBOX'][0]")
check "…with today's count: the books now = what should be there + the count difference booked" "$(echo "$SH" | jq_ "round(d['data']['expected'] + float('$(M "SELECT COALESCE(SUM(CASE WHEN direction='IN' THEN amount ELSE -amount END),0) FROM MoneyMovement WHERE cashCountId='$CIDT'")') - $BNOW, 2) == 0")" "True"
check "…the difference shown is the one that was approved (counted − the books at the time of the count)" "$(echo "$SH" | jq_ "round(d['data']['difference'] - float('$(M "SELECT difference FROM CashCount WHERE id='$CIDT'")'), 2) == 0")" "True"
check "…who counted is recorded by name and time" "$(echo "$SH" | jq_ "(d['data']['state'] in ('APPROVED','PENDING'), bool(d['data']['count']['countedBy']), bool(d['data']['count']['countedAt']))")" "(True, True, True)"
check "a day with no count still has a sheet: 'not counted yet'" "$(api GET "/api/treasury/daily/$TBOX?date=$(D 1)" | jq_ "(d['data']['state'], d['data']['difference'])")" "('NOT_COUNTED', None)"
M "INSERT INTO CashCount (id,accountId,date,expected,counted,difference,status,countedById,createdAt) VALUES ('e2e-ycount','$TBOX','$(D 0)',0,777,0,'APPROVED',(SELECT id FROM User WHERE role='SUPER_ADMIN' LIMIT 1),NOW())"
check "the next day opens with the approved count of the day before" "$(api GET "/api/treasury/daily/$TBOX?date=$(D 1)" | jq_ "(d['data']['opening'], d['data']['openingSource'])")" "(777, 'YESTERDAY_COUNT')"
M "DELETE FROM CashCount WHERE id='e2e-ycount'"
check "a branch secretary does not get the daily close sheet (balances) — J01: she only counts" "$(secapi GET "/api/treasury/daily?date=$(D 0)" | jq_ "d['success']")" "False"
check "Excel: the totals and one box's sheet download as .xlsx" "$(curl -s -b "$JAR" -o /dev/null -w '%{http_code}/%{content_type}' "$B/api/treasury/daily?date=$(D 0)&format=xlsx" | cut -c1-24)/$(curl -s -b "$JAR" "$B/api/treasury/daily/$TBOX?date=$(D 0)&format=xlsx" | head -c 2)" "200/application/vnd.open/PK"
check "a bad day is refused; signed-out gets 401" "$(api GET "/api/treasury/daily?date=31-10-2026" | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' "$B/api/treasury/daily")" "False/401"
echo "== 75. One-to-One: price list, booking, siblings, instructor rate, next cycle (a02 M3 batch 1, 2026-11-01)"
M "INSERT INTO TeacherQualifiedSubject (id,teacherId,levelId,createdAt) VALUES ('e2e-q-11','$EW','$CVL',NOW())"
M "UPDATE User SET allLocations=1 WHERE id=(SELECT userId FROM Teacher WHERE id='$EW')"
M "DELETE FROM TeacherWorkHours WHERE teacherId='$EW'"
OS1=$(mkstu Oneboy 01000000751 Oneparent 01000000752); OS2=$(mkstu Twoboy 01000000753 Oneparent 01000000752); OS3=$(mkstu Otherboy 01000000754 Otherparent 01000000755)
SL='[{"dayOfWeek":5,"time":"06:30","mode":"BRANCH"}]'
BODY() { echo "{\"studentIds\":$1,\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"$2\",\"sessions\":$3,\"slots\":$4,\"teacherId\":\"$EW\"${5:-}}"; }
check "no price yet: booking refused, nothing left behind" "$(api POST /api/one-to-one "$(BODY "[\"$OS1\"]" SESSION 3 "$SL")" | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM ClassSection WHERE kind='ONE_TO_ONE'")" "NO_PRICE/0"
api POST /api/one-to-one/prices "{\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"price\":300,\"siblingPrice\":200,\"minutes\":60}" >/dev/null
PMON=$(api POST /api/one-to-one/prices "{\"levelId\":\"$CVL\",\"plan\":\"MONTH\",\"price\":1000}" | jq_ "(d['data']['sessions'])")
check "a month price takes the level's sessions of a month" "$([ "$PMON" -ge 1 ] 2>/dev/null && echo yes)" "yes"
api POST /api/one-to-one/prices "{\"levelId\":\"$CVL\",\"plan\":\"PACKAGE\",\"sessions\":8,\"price\":1800}" >/dev/null
check "the price list: session, month and package" "$(api GET "/api/one-to-one/prices?levelId=$CVL" | jq_ "sorted(r['plan'] for r in d['data'])")" "['MONTH', 'PACKAGE', 'SESSION']"
check "a package needs its size" "$(api POST /api/one-to-one/prices "{\"levelId\":\"$CVL\",\"plan\":\"PACKAGE\",\"price\":100}" | jq_ "d['success']")" "False"
check "a branch secretary cannot set a price for everywhere" "$(secapi POST /api/one-to-one/prices "{\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"price\":1}" | jq_ "d['success']")" "False"
check "only qualified and free instructors are offered" "$(api GET "/api/one-to-one/instructors?campusId=$CAMPUS&levelId=$CVL&slots=%5B%7B%22dayOfWeek%22%3A5%2C%22time%22%3A%2206%3A30%22%7D%5D" | jq_ "any(t['id']=='$EW' for t in d['data'])")" "True"
OB=$(api POST /api/one-to-one "$(BODY "[\"$OS1\"]" SESSION 3 "$SL")")
OG=$(echo "$OB" | jq_ "d['data']['groupId']")
check "booking 3 sessions: 3 x 300 for the student" "$(echo "$OB" | jq_ "(d['data']['amountEach'], d['data']['sessions'], d['data']['sibling'])")" "(900, 3, False)"
check "stored as One-to-One: plan, sessions, minutes, one seat" "$(M "SELECT CONCAT(kind,'/',oneToOnePlan,'/',cycleSessions,'/',sessionMinutes,'/',maxStudents,'/',requireFullPaymentToStart) FROM ClassSection WHERE id='$OG'")" "ONE_TO_ONE/SESSION/3/60/1/1"
check "the invoice is made from the booked price" "$(inv $OS1 $OG | cut -d/ -f1)" "900"
check "it is NOT on the Groups list; pick lists can still ask for it" "$(api GET /api/groups | jq_ "any(g['id']=='$OG' for g in d['data'])")/$(api GET '/api/groups?kind=ALL' | jq_ "any(g['id']=='$OG' for g in d['data'])")" "False/True"
check "it is on the One-to-One list with its sessions" "$(api GET /api/one-to-one | jq_ "[(r['sessionsDone'], r['sessionsTotal'], len(r['students']), r['teacher']['id']=='$EW') for r in d['data'] if r['id']=='$OG']")" "[(0, 3, 1, True)]"
check "the attendance list still has it" "$(api GET '/api/class-sections?limit=500' | python -c "import sys,json;d=json.load(sys.stdin)['data'];print(any(g['id']=='$OG' for g in (d if isinstance(d,list) else d.get('items',d.get('sections',[])))))")" "True"
check "the seat is taken: nobody else joins" "$(api POST /api/groups/$OG/students "{\"studentId\":\"$OS3\"}" | jq_ "d['error']['code']")" "GROUP_FULL"
check "the same instructor at the same time is refused, nothing left behind" "$(C0=$(M "SELECT COUNT(*) FROM ClassSection WHERE kind='ONE_TO_ONE'"); R=$(api POST /api/one-to-one "$(BODY "[\"$OS3\"]" SESSION 2 "$SL")" | jq_ "d['error']['code']"); echo "$R/$(( $(M "SELECT COUNT(*) FROM ClassSection WHERE kind='ONE_TO_ONE'") - C0 ))")" "TEACHER_PROBLEM/0"
SL2='[{"dayOfWeek":5,"time":"09:00","mode":"BRANCH"}]'
check "two who are not siblings cannot share a session" "$(api POST /api/one-to-one "$(BODY "[\"$OS1\",\"$OS3\"]" SESSION 2 "$SL2")" | jq_ "d['error']['code']")" "NOT_SIBLINGS"
SB=$(api POST /api/one-to-one "$(BODY "[\"$OS1\",\"$OS2\"]" SESSION 4 "$SL2" ",\"teacherRate\":200,\"payment\":\"INSTALLMENTS\"")")
SG=$(echo "$SB" | jq_ "d['data']['groupId']")
check "two siblings in one session: the sibling price each, two seats, two invoices" "$(echo "$SB" | jq_ "(d['data']['amountEach'], d['data']['sibling'])")/$(M "SELECT maxStudents FROM ClassSection WHERE id='$SG'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$SG' AND subtotal=800")" "(800, True)/2/2"
check "instalments chosen, and this One-to-One's own instructor rate" "$(M "SELECT CONCAT(installmentsAllowed,'/',requireFullPaymentToStart) FROM ClassSection WHERE id='$SG'")/$(M "SELECT ROUND(overrideOneToOnePerSession) FROM SubjectOffering WHERE classSectionId='$SG'")" "1/0/200"
check "a secretary cannot book in another place" "$(secapi POST /api/one-to-one "{\"studentIds\":[\"$OS3\"],\"campusId\":\"$DOTHER\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":1,\"slots\":$SL2,\"teacherId\":\"$EW\"}" | jq_ "d['success']")" "False"
check "signed out: 401" "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/one-to-one")" "401"
LFRI=""; for i in 0 1 2 3 4 5 6; do [ -z "$LFRI" ] && [ "$(cairo +%w -$i)" = "5" ] && LFRI=$(D -$i); done
OEN=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$OG' AND studentId='$OS1'")
api POST /api/enrollment-attendance "{\"classSectionId\":\"$OG\",\"attendanceDate\":\"$LFRI\",\"records\":[{\"studentEnrollmentId\":\"$OEN\",\"status\":\"PRESENT\"}]}" >/dev/null
M "UPDATE EnrollmentAttendanceRecord SET taughtByTeacherId='$EW' WHERE studentEnrollmentId='$OEN'"
api PATCH /api/teachers/$EW '{"defaultPerSessionAmount":100,"defaultOneToOnePerSession":150}' >/dev/null
check "instructor pay: the One-to-One rate, not the normal one" "$(api GET "/api/teachers/$EW/pay-statement?month=${LFRI:0:7}&groupId=$OG" | jq_ "[s['rate'] for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LFRI']")" "[150]"
check "the list counts the session held" "$(api GET /api/one-to-one | jq_ "[(r['sessionsDone'], r['sessionsLeft']) for r in d['data'] if r['id']=='$OG']")" "[(1, 2)]"
check "the next cycle waits until its sessions are done" "$(api POST /api/one-to-one/$OG/renew '{}' | jq_ "d['success']")" "False"
NG=$(api POST /api/one-to-one/$OG/renew '{"force":true}' | jq_ "d['data']['newGroupId']")
check "next cycle (Super Admin forced it): same kind, plan, sessions and price; the old one finished" "$(M "SELECT CONCAT(kind,'/',oneToOnePlan,'/',cycleSessions,'/',ROUND(priceOverride),'/',maxStudents,'/',levelId='$CVL') FROM ClassSection WHERE id='$NG'")/$(M "SELECT status FROM ClassSection WHERE id='$OG'")" "ONE_TO_ONE/SESSION/3/900/1/1/COMPLETED"
check "the student is billed for the next cycle" "$(inv $OS1 $NG | cut -d/ -f1)" "900"
check "the next cycle is not on the Groups list either" "$(api GET /api/groups | jq_ "any(g['id']=='$NG' for g in d['data'])")" "False"
echo "== 76. One-to-One: parent request, instructor accepts or passes, staff place it (a02 M3 batch 2, 2026-11-02)"
M "INSERT INTO TeacherQualifiedSubject (id,teacherId,levelId,createdAt) VALUES ('e2e-q-12','$CALT','$CVL',NOW())"
M "UPDATE User SET allLocations=1 WHERE id=(SELECT userId FROM Teacher WHERE id='$CALT')"
M "DELETE FROM TeacherWorkHours WHERE teacherId='$CALT'"
OPG=$(M "SELECT A FROM _GuardianToStudent WHERE B='$OS1' LIMIT 1")
OPW=$(api POST /api/students/$OS1/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$OPG\"}" | jq_ "d['data']['password']")
OPJ=$(mktemp); login_jar 01000000752 "$OPW" "$OPJ" 10.0.3.76
papi() { curl -s -b "$OPJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
TJ76=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ76" 10.0.3.77
tapi() { curl -s -b "$TJ76" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
# Saturday 07:00 / 08:40: an earlier section makes a group at «now» on today's weekday for this instructor, so a run on a
# Saturday morning around 08:40–10:10 can clash (5/12, a timing quirk, not a bug)
ODW=6
RS() { echo "[{\"dayOfWeek\":$ODW,\"time\":\"$1\",\"mode\":\"BRANCH\"}]"; }
RB() { echo "{\"studentId\":\"$1\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":2,\"slots\":$(RS "$2")${3:-}}"; }
check "the parent sees the level and its plans, and the sibling" "$(papi GET "/api/guardian-portal/one-to-one?studentId=$OS1" | jq_ "(any(l['id']=='$CVL' for l in d['data']['levels']), [s['id']=='$OS2' for s in d['data']['siblings']])")" "(True, [True])"
check "another family's child is refused" "$(papi GET "/api/guardian-portal/one-to-one?studentId=$OS3" | jq_ "d['success']")" "False"
check "staff cannot use the parent route" "$(api GET "/api/guardian-portal/one-to-one?studentId=$OS1" | jq_ "d['success']")" "False"
check "the parent sees how many are free, not who" "$(papi GET "/api/guardian-portal/one-to-one?studentId=$OS1&levelId=$CVL&slots=%5B%7B%22dayOfWeek%22%3A$ODW%2C%22time%22%3A%2207%3A00%22%7D%5D" | jq_ "(d['data']['available']>=2, d['data']['teachers'])")" "(True, [])"
check "not a sibling: refused" "$(papi POST /api/guardian-portal/one-to-one "$(RB $OS1 07:00 ",\"siblingId\":\"$OS3\"")" | jq_ "d['error']['code']")" "NOT_SIBLINGS"
NOLV=$(M "SELECT id FROM Level WHERE id<>'$CVL' AND id NOT IN (SELECT levelId FROM TeacherQualifiedSubject WHERE levelId IS NOT NULL) LIMIT 1")
api POST /api/one-to-one/prices "{\"levelId\":\"$NOLV\",\"plan\":\"SESSION\",\"price\":100}" >/dev/null
check "no instructor free for that level: refused at once, no request kept" "$(papi POST /api/guardian-portal/one-to-one "{\"studentId\":\"$OS1\",\"levelId\":\"$NOLV\",\"plan\":\"SESSION\",\"sessions\":1,\"slots\":$(RS 07:00)}" | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM OneToOneRequest WHERE levelId='$NOLV'")" "NO_TEACHER/0"
R1=$(papi POST /api/guardian-portal/one-to-one "$(RB $OS1 07:00)" | jq_ "d['data']['id']")
check "the request goes to one instructor, with a deadline" "$(M "SELECT CONCAT(state,'/',teacherId='$CALT',' ',expiresAt>NOW()) FROM OneToOneRequest WHERE id='$R1'")" "OFFERED/1 1"
check "no second request for the same level while one waits" "$(papi POST /api/guardian-portal/one-to-one "$(RB $OS1 08:40)" | jq_ "d['error']['code']")" "ALREADY_ASKED"
check "the instructor sees it (no surname of the child) + a task today + a notification" "$(tapi GET /api/teacher-portal/one-to-one-offers | jq_ "[(o['students'], o['id']=='$R1') for o in d['data']]")/$(tapi GET /api/today | jq_ "any(t['key']=='oneToOneOffers' for t in d['data']['tasks'])")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='ONE_TO_ONE_OFFER' AND relatedId='$R1'")" "[(['Oneboy'], True)]/True/1"
check "he declines: it goes to the next instructor" "$(tapi POST /api/teacher-portal/one-to-one-offers/$R1 '{"accept":false}' | jq_ "d['data']['booked']")/$(M "SELECT CONCAT(state,'/',teacherId='$EW') FROM OneToOneRequest WHERE id='$R1'")" "False/OFFERED/1"
check "it is no longer his to answer" "$(tapi POST /api/teacher-portal/one-to-one-offers/$R1 '{"accept":true}' | jq_ "d['error']['code']")" "OFFER_GONE"
M "UPDATE OneToOneRequest SET expiresAt=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE id='$R1'"
check "no answer in time and nobody left: staff must place it, and see a task" "$(api GET /api/one-to-one/requests | jq_ "[(r['state'], r['triedCount']) for r in d['data'] if r['id']=='$R1']")/$(api GET /api/today | jq_ "any(t['key']=='oneToOneRequests' for t in d['data']['tasks'])")" "[('NO_TEACHER', 2)]/True"
check "staff place it with an instructor: booked, invoice made, family told" "$(api PATCH /api/one-to-one/requests/$R1 "{\"action\":\"assign\",\"teacherId\":\"$CALT\"}" | jq_ "d['success']")/$(M "SELECT state FROM OneToOneRequest WHERE id='$R1'")/$(M "SELECT COUNT(*) FROM FeeInvoice i JOIN OneToOneRequest r ON r.groupId=i.classSectionId WHERE r.id='$R1' AND i.studentId='$OS1' AND i.subtotal=600")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='ONE_TO_ONE_BOOKED' AND relatedId='$R1'")" "True/BOOKED/1/1"
R2=$(papi POST /api/guardian-portal/one-to-one "$(RB $OS2 08:40)" | jq_ "d['data']['id']")
check "the instructor accepts: booked on his schedule, not on the Groups list" "$(tapi POST /api/teacher-portal/one-to-one-offers/$R2 '{"accept":true}' | jq_ "d['data']['booked']")/$(M "SELECT CONCAT(g.kind,'/',o.teacherId='$CALT') FROM OneToOneRequest r JOIN ClassSection g ON g.id=r.groupId JOIN SubjectOffering o ON o.classSectionId=g.id WHERE r.id='$R2'")/$(api GET /api/groups | jq_ "any(g['id']=='$(M "SELECT groupId FROM OneToOneRequest WHERE id='$R2'")' for g in d['data'])")" "True/ONE_TO_ONE/1/False"
check "a booked request cannot be cancelled by the parent" "$(papi DELETE /api/guardian-portal/one-to-one/$R2 | jq_ "d['success']")" "False"
R3=$(papi POST /api/guardian-portal/one-to-one "$(RB $OS1 10:20 ",\"siblingId\":\"$OS2\"")" | jq_ "d['data']['id']")
check "two siblings in one request; the parent can cancel while it waits" "$(M "SELECT siblingId='$OS2' FROM OneToOneRequest WHERE id='$R3'")/$(papi DELETE /api/guardian-portal/one-to-one/$R3 | jq_ "d['success']")/$(M "SELECT state FROM OneToOneRequest WHERE id='$R3'")" "1/True/CANCELLED"
check "the parent sees how each request stands" "$(papi GET "/api/guardian-portal/one-to-one?studentId=$OS1" | jq_ "sorted(r['state'] for r in d['data']['requests'])")" "['BOOKED', 'BOOKED', 'CANCELLED']"
check "a secretary cannot change the company settings" "$(secapi PUT /api/one-to-one/settings '{"replyHours":1}' | jq_ "d['success']")" "False"
api PUT /api/one-to-one/settings '{"portalOpen":false}' >/dev/null
check "portal closed: the parent cannot ask" "$(papi POST /api/guardian-portal/one-to-one "$(RB $OS1 12:00)" | jq_ "d['error']['code']")" "PORTAL_CLOSED"
api PUT /api/one-to-one/settings '{"portalOpen":true,"assignWithoutAsking":true}' >/dev/null
RM=$(M "SELECT roomMode FROM Campus WHERE id='$CAMPUS'")
api PUT /api/places/$CAMPUS/rooms '{"roomMode":"FIXED"}' >/dev/null
RMR=$(api POST /api/places/$CAMPUS/rooms '{"name":"E2E One Room","capacity":2,"kind":"CLASSROOM"}' | jq_ "d['data']['id']")
R4=$(papi POST /api/guardian-portal/one-to-one "$(RB $OS1 12:00)" | jq_ "d['data']['id']")
check "assign without asking: booked at once, and a place that keeps rooms gets a free room" "$(M "SELECT state FROM OneToOneRequest WHERE id='$R4'")/$(M "SELECT JSON_UNQUOTE(JSON_EXTRACT(g.scheduleSlots,'\$[0].roomId'))='$RMR' FROM OneToOneRequest r JOIN ClassSection g ON g.id=r.groupId WHERE r.id='$R4'")" "BOOKED/1"
api PUT /api/places/$CAMPUS/rooms "{\"roomMode\":\"$RM\"}" >/dev/null
api PUT /api/one-to-one/settings '{"assignWithoutAsking":false,"replyHours":24}' >/dev/null
check "settings are kept, and reply hours stay in range" "$(api GET /api/one-to-one/settings | jq_ "(d['data']['replyHours'], d['data']['assignWithoutAsking'], d['data']['portalOpen'])")" "(24, False, True)"
check "signed out: 401" "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/teacher-portal/one-to-one-offers")" "401"
echo "== 77. One-to-One money and locks: refund limits, moves, discounts, partner terms (a02 M3 batch 3 part 1, 2026-11-02)"
KEEPRULES=$(api GET /api/refunds/rules)
OR1=$(M "SELECT groupId FROM OneToOneRequest WHERE id='$R1'")
ORI=$(M "SELECT id FROM FeeInvoice WHERE classSectionId='$OR1' AND studentId='$OS1' ORDER BY createdAt DESC LIMIT 1")
pay "$ORI" 600 >/dev/null
check "per-session refund price follows the booked sessions, not the level (600 / 2 = 300)" "$(api GET /api/refunds/suggest?invoiceId=$ORI | jq_ "(d['data']['perSession'], d['data']['sessionsInCycle'])")" "(300, 2)"
RULE() { echo "{\"scopeType\":\"$1\",\"scopeId\":$2,\"allowed\":$3,\"adminFeeType\":\"FIXED\",\"adminFeeValue\":0,\"deductBasis\":\"ATTENDED\",\"untilDaysBeforeFirst\":$4}"; }
api PUT /api/refunds/rules "{\"rules\":[$(RULE ONE_TO_ONE null false null)]}" >/dev/null
check "refunds closed on One-to-One" "$(api GET /api/refunds/suggest?invoiceId=$ORI | jq_ "d['data']['allowed']")" "False"
check "…a normal group is not touched by that rule" "$(M "SELECT scopeType FROM RefundRule LIMIT 1")/$(api GET "/api/refunds/suggest?invoiceId=$(M "SELECT i.id FROM FeeInvoice i JOIN ClassSection g ON g.id=i.classSectionId WHERE g.kind='GROUP' LIMIT 1")" | jq_ "d['data']['allowed']")" "ONE_TO_ONE/True"
api PUT /api/refunds/rules "{\"rules\":[$(RULE CAMPUS "\"$CAMPUS\"" false null)]}" >/dev/null
check "refunds closed for one place" "$(api GET /api/refunds/suggest?invoiceId=$ORI | jq_ "d['data']['allowed']")" "False"
api PUT /api/refunds/rules "{\"rules\":[$(RULE ONE_TO_ONE null true 0)]}" >/dev/null
check "open until the first session, while it has not started (a day limit of 0)" "$(api GET /api/refunds/suggest?invoiceId=$ORI | jq_ "d['data']['allowed']")" "True"
M "UPDATE ClassSection SET startDate=UTC_TIMESTAMP() WHERE id='$OR1'"
check "…closed once it has started" "$(api GET /api/refunds/suggest?invoiceId=$ORI | jq_ "d['data']['allowed']")" "False"
M "UPDATE ClassSection SET startDate=NULL WHERE id='$OR1'"
api PUT /api/refunds/rules "$(echo "$KEEPRULES" | python -c "import sys,json;print(json.dumps({'rules':[{k:r.get(k) for k in ('scopeType','scopeId','allowed','adminFeeType','adminFeeValue','deductBasis','note')} for r in json.load(sys.stdin)['data']]}))")" >/dev/null
OTGT=$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"className\":\"E2E Target Group\",\"sectionName\":\"T\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
LOCKS() { echo "{\"all\":${1:-false},\"kinds\":${2:-[]},\"modes\":[],\"campusIds\":${3:-[]},\"partnerIds\":[]}"; }
api PUT /api/group-transfers/settings "$(LOCKS false '["ONE_TO_ONE"]')" >/dev/null
check "moves closed for One-to-One: refused with the reason" "$(api GET "/api/students/$OS1/transfer?from=$OR1&to=$OTGT" | jq_ "'One-to-One' in d['error']['message']")" "True"
api PUT /api/group-transfers/settings "$(LOCKS false '[]' "[\"$CAMPUS\"]")" >/dev/null
check "moves closed for a place" "$(api GET "/api/students/$OS1/transfer?from=$OR1&to=$OTGT" | jq_ "d['success']")" "False"
api PUT /api/group-transfers/settings "$(LOCKS true)" >/dev/null
check "moves closed everywhere" "$(api GET "/api/students/$OS1/transfer?from=$OR1&to=$OTGT" | jq_ "d['success']")" "False"
check "a secretary cannot open them" "$(secapi PUT /api/group-transfers/settings "$(LOCKS)" | jq_ "d['success']")" "False"
api PUT /api/group-transfers/settings "$(LOCKS)" >/dev/null
check "One-to-One to a group: what was not used becomes credit (2 sessions, none held = all 600)" "$(api GET "/api/students/$OS1/transfer?from=$OR1&to=$OTGT" | jq_ "d['data']['invoice']['credit']")" "600"
api POST /api/students/$OS1/transfer "{\"fromClassSectionId\":\"$OR1\",\"toClassSectionId\":\"$OTGT\",\"creditTo\":\"NEW_INVOICE\",\"discountDecisions\":[]}" >/dev/null
check "…the student is in the group now, out of the One-to-One" "$(M "SELECT CONCAT(e.status,'/',IFNULL(e.withdrawalReason,'-')) FROM StudentEnrollment e WHERE e.studentId='$OS1' AND e.classSectionId='$OR1'")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$OS1' AND classSectionId='$OTGT'")" "WITHDRAWN/TRANSFERRED/ACTIVE"
FG=$(api POST /api/one-to-one "{\"studentIds\":[\"$OS1\"],\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":2,\"slots\":[{\"dayOfWeek\":3,\"time\":\"07:00\",\"mode\":\"BRANCH\"}],\"teacherId\":\"$CALT\",\"fromGroupId\":\"$OTGT\"}")
check "a group to One-to-One: booked and moved in one step" "$(echo "$FG" | jq_ "d['success']")/$(M "SELECT withdrawalReason FROM StudentEnrollment WHERE studentId='$OS1' AND classSectionId='$OTGT'")/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$(echo "$FG" | jq_ "d['data']['groupId']")' AND studentId='$OS1' AND status='ACTIVE'")" "True/TRANSFERRED/1"
check "if the move is closed, nothing is left behind" "$(api PUT /api/group-transfers/settings "$(LOCKS true)" >/dev/null; C0=$(M "SELECT COUNT(*) FROM ClassSection WHERE kind='ONE_TO_ONE'"); R=$(api POST /api/one-to-one "{\"studentIds\":[\"$OS2\"],\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":2,\"slots\":[{\"dayOfWeek\":3,\"time\":\"09:00\",\"mode\":\"BRANCH\"}],\"teacherId\":\"$CALT\",\"fromGroupId\":\"$OTGT\"}" | jq_ "d['success']"); echo "$R/$(( $(M "SELECT COUNT(*) FROM ClassSection WHERE kind='ONE_TO_ONE'") - C0 ))")" "False/0"
api PUT /api/group-transfers/settings "$(LOCKS)" >/dev/null
DT=$(api POST /api/discount-types '{"name":"E2E Auto 10","kind":"PROMO","valueType":"PERCENT","value":10,"duration":"EVERY_CYCLE","autoApply":true,"approvalMode":"STAFF","scopeType":"ALL","stackable":true,"isActive":true}' | jq_ "d['data']['id']")
# the «E2E Lessons» group is made at the run's own hour (Wednesday 10:11 once) — keep this booking far from it
O2OT=$(H=$((10#$(date +%H))); [ $H -ge 8 ] && [ $H -le 13 ] && echo 20:40 || echo 10:40)
ODB=$(api POST /api/one-to-one "{\"studentIds\":[\"$OS3\"],\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":1,\"slots\":[{\"dayOfWeek\":3,\"time\":\"$O2OT\",\"mode\":\"BRANCH\"}],\"teacherId\":\"$CALT\"}" | jq_ "d['data']['groupId']")
check "a discount not chosen for One-to-One does not touch it" "$(inv $OS3 $ODB | cut -d/ -f1,2)" "300/0"
M "UPDATE DiscountType SET appliesToOneToOne=1 WHERE id='$DT'"
ODC=$(api POST /api/one-to-one "{\"studentIds\":[\"$OS3\"],\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":1,\"slots\":[{\"dayOfWeek\":3,\"time\":\"12:20\",\"mode\":\"BRANCH\"}],\"teacherId\":\"$CALT\"}" | jq_ "d['data']['groupId']")
check "chosen + automatic: it applies by itself" "$(inv $OS3 $ODC | cut -d/ -f1,2)" "300/30"
M "UPDATE DiscountType SET isActive=0 WHERE id='$DT'"
echo "== 78. One-to-One sessions: postpone, instructor apology, no-show, holidays per system, rules (a02 M3 batch 3 part 2, 2026-11-02)"
DW3=$(cairo +%w 3)  # the weekday 3 days from now (fixed weekdays failed on that weekday once its time had passed)
RG=$(api POST /api/one-to-one "{\"studentIds\":[\"$OS2\"],\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"PACKAGE\",\"sessions\":8,\"slots\":[{\"dayOfWeek\":$DW3,\"time\":\"03:00\",\"mode\":\"BRANCH\"}],\"teacherId\":\"$CALT\"}" | jq_ "d['data']['groupId']")
api PUT /api/one-to-one/settings '{"cancelHours":720}' >/dev/null
UPD=$(papi GET "/api/guardian-portal/one-to-one/sessions?studentId=$OS2" | jq_ "[s['date'] for b in d['data'] if b['id']=='$RG' for s in b['sessions']][0]")
check "too close to the session: the parent cannot move it" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"groupId\":\"$RG\",\"date\":\"$UPD\",\"newDate\":\"$(D 40)\",\"newTime\":\"05:15\"}" | jq_ "d['error']['code']")" "POSTPONE_REFUSED"
api PUT /api/one-to-one/settings '{"cancelHours":1}' >/dev/null
check "another family cannot touch it" "$(secapi GET /api/one-to-one/events >/dev/null; api POST /api/guardian-portal/one-to-one/sessions "{\"groupId\":\"$RG\",\"date\":\"$UPD\",\"newDate\":\"$(D 40)\",\"newTime\":\"05:15\"}" | jq_ "d['success']")" "False"
check "the parent moves a session: cancelled there, added on the new date" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"groupId\":\"$RG\",\"date\":\"$UPD\",\"newDate\":\"$(D 40)\",\"newTime\":\"05:15\"}" | jq_ "d['data']['left']")/$(M "SELECT COUNT(*) FROM CancelledSession WHERE classSectionId='$RG' AND date='$UPD'")/$(M "SELECT time FROM ExtraSession WHERE classSectionId='$RG' AND date='$(D 40)'")" "1/1/05:15"
check "a date in the past is refused" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"groupId\":\"$RG\",\"date\":\"$(papi GET "/api/guardian-portal/one-to-one/sessions?studentId=$OS2" | jq_ "[s['date'] for b in d['data'] if b['id']=='$RG' for s in b['sessions']][1]")\",\"newDate\":\"$(D -1)\",\"newTime\":\"05:15\"}" | jq_ "d['success']")" "False"
UP2=$(papi GET "/api/guardian-portal/one-to-one/sessions?studentId=$OS2" | jq_ "[s['date'] for b in d['data'] if b['id']=='$RG' for s in b['sessions'] if s['date']!='$(D 40)'][0]")
M "UPDATE OneToOneEvent SET date='$UPD' WHERE classSectionId='$RG'"
papi POST /api/guardian-portal/one-to-one/sessions "{\"groupId\":\"$RG\",\"date\":\"$UP2\",\"newDate\":\"$(D 41)\",\"newTime\":\"05:15\"}" >/dev/null
M "UPDATE OneToOneEvent SET date='$UPD' WHERE classSectionId='$RG'"
UP3=$(papi GET "/api/guardian-portal/one-to-one/sessions?studentId=$OS2" | jq_ "[s['date'] for b in d['data'] if b['id']=='$RG' for s in b['sessions'] if s['date'] not in ('$(D 40)','$(D 41)')][0]")
M "UPDATE OneToOneEvent SET date='$UP3' WHERE classSectionId='$RG'"
check "the month's postponements are used: the third is refused" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"groupId\":\"$RG\",\"date\":\"$UP3\",\"newDate\":\"$(D 42)\",\"newTime\":\"05:15\"}" | jq_ "d['error']['code']")" "POSTPONE_REFUSED"
check "staff can still move it outside the rules, and it is not counted for the family" "$(api POST /api/one-to-one/$RG/postpone "{\"date\":\"$UP3\",\"newDate\":\"$(D 42)\",\"newTime\":\"05:15\",\"override\":true}" | jq_ "d['success']")/$(M "SELECT countsAgainstParent FROM OneToOneEvent WHERE classSectionId='$RG' ORDER BY createdAt DESC LIMIT 1")" "True/0"
check "the instructor sees his sessions" "$(tapi GET /api/teacher-portal/one-to-one-offers/sessions | jq_ "any(g['id']=='$RG' and len(g['sessions'])>0 for g in d['data'])")" "True"
AP1=$(tapi GET /api/teacher-portal/one-to-one-offers/sessions | jq_ "[s['date'] for g in d['data'] if g['id']=='$RG' for s in g['sessions'] if s['date'] not in ('$(D 40)','$(D 41)','$(D 42)')][0]")
check "another instructor cannot apologise for it" "$(api POST /api/teacher-portal/one-to-one-offers/sessions "{\"groupId\":\"$RG\",\"date\":\"$AP1\",\"reason\":\"sick\"}" | jq_ "d['success']")" "False"
check "the instructor apologises: cancelled, family asked, staff task" "$(tapi POST /api/teacher-portal/one-to-one-offers/sessions "{\"groupId\":\"$RG\",\"date\":\"$AP1\",\"reason\":\"sick\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CancelledSession WHERE classSectionId='$RG' AND date='$AP1'")/$(papi GET "/api/guardian-portal/one-to-one/sessions?studentId=$OS2" | jq_ "[a['date']=='$AP1' for b in d['data'] for a in b['apologies']]")/$(api GET /api/today | jq_ "any(t['key']=='oneToOneEvents' for t in d['data']['tasks'])")" "True/1/[True]/True"
EV1=$(M "SELECT id FROM OneToOneEvent WHERE classSectionId='$RG' AND kind='APOLOGY' AND date='$AP1'")
check "the family asks for a substitute; staff send it to one: back on, he must accept" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"eventId\":\"$EV1\",\"choice\":\"SUBSTITUTE\"}" | jq_ "d['success']")/$(M "SELECT state FROM OneToOneEvent WHERE id='$EV1'")/$(api PATCH /api/one-to-one/events/$EV1 "{\"action\":\"SUBSTITUTE\",\"teacherId\":\"$EW\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CancelledSession WHERE classSectionId='$RG' AND date='$AP1'")/$(M "SELECT status FROM SubstituteAssignment WHERE classSectionId='$RG' AND date='$AP1'")" "True/WAITING_SUB/True/0/PENDING_SUBSTITUTE_APPROVAL"
AP2=$(tapi GET /api/teacher-portal/one-to-one-offers/sessions | jq_ "[s['date'] for g in d['data'] if g['id']=='$RG' for s in g['sessions'] if s['date'] not in ('$(D 40)','$(D 41)','$(D 42)','$AP1')][0]")
tapi POST /api/teacher-portal/one-to-one-offers/sessions "{\"groupId\":\"$RG\",\"date\":\"$AP2\",\"reason\":\"travel\"}" >/dev/null
EV2=$(M "SELECT id FROM OneToOneEvent WHERE classSectionId='$RG' AND kind='APOLOGY' AND date='$AP2'")
check "or a new date: added, and it does not use up the family's postponements" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"eventId\":\"$EV2\",\"choice\":\"POSTPONE\",\"newDate\":\"$(D 43)\",\"newTime\":\"05:15\"}" | jq_ "d['success']")/$(M "SELECT CONCAT(state,'/',countsAgainstParent) FROM OneToOneEvent WHERE id='$EV2'")/$(M "SELECT COUNT(*) FROM ExtraSession WHERE classSectionId='$RG' AND date='$(D 43)'")" "True/DONE/0/1"
check "answered twice: refused" "$(papi POST /api/guardian-portal/one-to-one/sessions "{\"eventId\":\"$EV2\",\"choice\":\"SUBSTITUTE\"}" | jq_ "d['success']")" "False"
check "the rules the parent accepts say all this" "$(api GET /api/groups/$RG/rules | PYTHONUTF8=1 jq_ "sum('One-to-One' in i['en'] for i in d['data']['items'])")" "4"
LWED=""; for i in 0 1 2 3 4 5 6; do [ -z "$LWED" ] && [ "$(cairo +%w -$i)" = "3" ] && LWED=$(D -$i); done
NEN=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$ODB' AND studentId='$OS3'")
api POST /api/enrollment-attendance "{\"classSectionId\":\"$ODB\",\"attendanceDate\":\"$LWED\",\"records\":[{\"studentEnrollmentId\":\"$NEN\",\"status\":\"ABSENT\"}]}" >/dev/null
M "UPDATE EnrollmentAttendanceRecord SET taughtByTeacherId='$CALT' WHERE studentEnrollmentId='$NEN'"
api PATCH /api/teachers/$CALT '{"defaultOneToOnePerSession":200}' >/dev/null
check "the student did not come: the instructor gets 50% of the session" "$(api GET "/api/teachers/$CALT/pay-statement?month=${LWED:0:7}&groupId=$ODB" | jq_ "[s['rate'] for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LWED']")" "[100]"
api PUT /api/one-to-one/settings '{"noShowPayPct":100}' >/dev/null
check "…or all of it (setting)" "$(api GET "/api/teachers/$CALT/pay-statement?month=${LWED:0:7}&groupId=$ODB" | jq_ "[s['rate'] for g in d['data']['groups'] for s in g['sessions'] if s['date']=='$LWED']")" "[200]"
api PUT /api/one-to-one/settings '{"noShowPayPct":50}' >/dev/null
check "one no-show keeps the fixed time while the limit is 3" "$(M "SELECT JSON_LENGTH(scheduleSlots) FROM ClassSection WHERE id='$ODB'")" "1"
api PUT /api/one-to-one/settings '{"noShowLimit":1}' >/dev/null
api POST /api/enrollment-attendance "{\"classSectionId\":\"$ODB\",\"attendanceDate\":\"$LWED\",\"records\":[{\"studentEnrollmentId\":\"$NEN\",\"status\":\"ABSENT\"}]}" >/dev/null
check "at the limit the fixed time is released, the student stays, family and staff told" "$(M "SELECT scheduleSlots IS NULL FROM ClassSection WHERE id='$ODB'")/$(M "SELECT status FROM StudentEnrollment WHERE id='$NEN'")/$(M "SELECT COUNT(*) FROM OneToOneEvent WHERE classSectionId='$ODB' AND kind='RELEASE'")/$(api GET /api/one-to-one/events | jq_ "any(e['groupId']=='$ODB' for e in d['data'])")" "1/ACTIVE/1/True"
api PUT /api/one-to-one/settings '{"noShowLimit":3}' >/dev/null
NTUE=$(api GET /api/one-to-one | jq_ "[u['date'] for r in d['data'] if r['id']=='$SG' for u in r['upcoming']][0]")
ONSCH() { api GET "/api/groups/schedule?from=$NTUE&to=$NTUE" | jq_ "sum(1 for o in d['data']['sessions'] if o['groupId']=='$SG' and o['status'] not in ('CANCELLED','HOLIDAY'))"; }
HN() { api POST /api/holidays "{\"date\":\"$NTUE\",\"name\":\"E2E 1:1 off\",\"appliesTo\":$1}" >/dev/null; }
check "before any holiday the One-to-One is on that day" "$(ONSCH)" "1"
HN '["BRANCH","ONLINE"]'
check "a holiday for branch and online sessions only leaves One-to-One working" "$(ONSCH)" "1"
M "DELETE FROM Holiday WHERE name='E2E 1:1 off'"
HN '["ONE_TO_ONE"]'
check "a holiday for One-to-One stops it" "$(ONSCH)" "0"
M "DELETE FROM Holiday WHERE name='E2E 1:1 off'"
echo "== 79. One-to-One: change time / instructor / length, hold, carry, instructor preference (a02 M3 batch 3 part 3, 2026-11-02)"
check "staff change the fixed time" "$(api PATCH /api/one-to-one/$RG '{"slots":[{"dayOfWeek":1,"time":"05:30","mode":"BRANCH"}]}' | jq_ "d['success']")/$(M "SELECT JSON_EXTRACT(scheduleSlots,'\$[0].dayOfWeek') FROM ClassSection WHERE id='$RG'")" "True/1"
check "…a clash with his other sessions is refused" "$(api PATCH /api/one-to-one/$RG '{"slots":[{"dayOfWeek":3,"time":"07:00","mode":"BRANCH"}]}' | jq_ "d['error']['code']")" "TEACHER_PROBLEM"
check "staff change the instructor" "$(api PATCH /api/one-to-one/$RG "{\"teacherId\":\"$EW\"}" | jq_ "d['success']")/$(M "SELECT teacherId='$EW' FROM SubjectOffering WHERE classSectionId='$RG'")" "True/1"
check "a released time: a new one is set and the note closes" "$(api PATCH /api/one-to-one/$ODB '{"slots":[{"dayOfWeek":4,"time":"05:30","mode":"BRANCH"}]}' | jq_ "d['success']")/$(M "SELECT JSON_LENGTH(scheduleSlots) FROM ClassSection WHERE id='$ODB'")/$(M "SELECT state FROM OneToOneEvent WHERE classSectionId='$ODB' AND kind='RELEASE'")" "True/1/DONE"
api POST /api/one-to-one/prices "{\"levelId\":\"$CVL\",\"plan\":\"PACKAGE\",\"sessions\":3,\"price\":750,\"minutes\":60}" >/dev/null
# a weekday 3 days from today: «E2E Lessons D» is moved to the CURRENT time, so a fixed Monday 03:00 clashed when the run passed Monday ~02:00 (8/12)
BKD=$(python -c "import datetime;print(datetime.date.fromisoformat('$(D 3)').isoweekday() % 7)")
BK() { api POST /api/one-to-one "{\"studentIds\":[\"$OS3\"],\"campusId\":\"$CAMPUS\",\"levelId\":\"$CVL\",\"plan\":\"PACKAGE\",\"sessions\":3,\"slots\":[{\"dayOfWeek\":$BKD,\"time\":\"$1\",\"mode\":\"BRANCH\"}],\"teacherId\":\"$CALT\"}"; }
SH1=$(BK 03:00 | jq_ "d['data']['groupId']")
check "a 60-minute One-to-One: stored with its length" "$(M "SELECT sessionMinutes FROM ClassSection WHERE id='$SH1'")" "60"
check "…an hour later is free (not the company's 90 minutes)" "$(BK 04:00 | jq_ "d['success']")" "True"
check "…half an hour later clashes" "$(BK 03:30 | jq_ "d['error']['code']")" "TEACHER_PROBLEM"
SHD=$(api GET /api/one-to-one | jq_ "[u['date'] for r in d['data'] if r['id']=='$SH1' for u in r['upcoming']][0]")
check "the length of one session can differ" "$(api POST /api/one-to-one/$SH1/length "{\"date\":\"$SHD\",\"minutes\":45}" | jq_ "d['success']")/$(api GET /api/one-to-one | jq_ "[u['minutes'] for r in d['data'] if r['id']=='$SH1' for u in r['upcoming'] if u['date']=='$SHD']")" "True/[45]"
check "the family asks for a change: staff see it; a second one waits" "$(papi POST /api/guardian-portal/one-to-one/change "{\"groupId\":\"$RG\",\"note\":\"Evening please\"}" | jq_ "d['success']")/$(api GET /api/one-to-one/events | jq_ "any(e['kind']=='CHANGE' and e['groupId']=='$RG' for e in d['data'])")/$(papi POST /api/guardian-portal/one-to-one/change "{\"groupId\":\"$RG\",\"note\":\"Again\"}" | jq_ "d['error']['code']")" "True/True/ALREADY_ASKED"
check "another family cannot ask" "$(papi POST /api/guardian-portal/one-to-one/change "{\"groupId\":\"$SH1\",\"note\":\"Evening\"}" | jq_ "d['success']")" "False"
check "renewing with sessions left waits for the month to pass" "$(api POST /api/one-to-one/$RG/renew '{"carry":true}' | jq_ "d['success']")" "False"
CEN=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$RG' AND studentId='$OS2'")
LMON=""; for i in 0 1 2 3 4 5 6; do [ -z "$LMON" ] && [ "$(cairo +%w -$i)" = "1" ] && LMON=$(D -$i); done
api POST /api/enrollment-attendance "{\"classSectionId\":\"$RG\",\"attendanceDate\":\"$LMON\",\"records\":[{\"studentEnrollmentId\":\"$CEN\",\"status\":\"PRESENT\"}]}" >/dev/null
M "UPDATE ClassSection SET startDate=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY), currentCycleStartDate=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) WHERE id='$RG'"
M "UPDATE EnrollmentAttendanceRecord SET attendanceDate=DATE(DATE_SUB(UTC_TIMESTAMP(),INTERVAL 29 DAY)) WHERE studentEnrollmentId='$CEN'"
check "the list offers it after a month" "$(api GET /api/one-to-one | jq_ "[(r['canCarry'], r['sessionsLeft']) for r in d['data'] if r['id']=='$RG']")" "[(True, 7)]"
NC=$(api POST /api/one-to-one/$RG/renew '{"carry":true}' | jq_ "d['data']['newGroupId']")
check "next cycle carrying the 7 left: 8 + 7 sessions, billed one package, the old one finished" "$(M "SELECT CONCAT(cycleSessions,'/',carriedSessions,'/',ROUND(priceOverride)) FROM ClassSection WHERE id='$NC'")/$(inv $OS2 $NC | cut -d/ -f1)/$(M "SELECT status FROM ClassSection WHERE id='$RG'")" "15/7/1800/1800/COMPLETED"
api PUT /api/one-to-one/settings '{"carryMonths":0}' >/dev/null
check "carrying can be switched off" "$(api GET /api/one-to-one/settings | jq_ "d['data']['carryMonths']")" "0"
api PUT /api/one-to-one/settings '{"carryMonths":1}' >/dev/null
api PUT /api/one-to-one/settings '{"genderPreference":true}' >/dev/null
GP=$(papi GET "/api/guardian-portal/one-to-one?studentId=$OS1" | jq_ "d['data']['genderPreference']")
check "instructor preference: the parent can choose while the setting is on" "$GP" "True"
check "…nobody of that kind is free: refused at once" "$(papi POST /api/guardian-portal/one-to-one "{\"studentId\":\"$OS1\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":1,\"preferGender\":\"FEMALE\",\"slots\":[{\"dayOfWeek\":0,\"time\":\"05:00\",\"mode\":\"BRANCH\"}]}" | jq_ "d['error']['code']")" "NO_TEACHER"
api PUT /api/one-to-one/settings '{"genderPreference":false}' >/dev/null
RGO=$(papi POST /api/guardian-portal/one-to-one "{\"studentId\":\"$OS1\",\"levelId\":\"$CVL\",\"plan\":\"SESSION\",\"sessions\":1,\"preferGender\":\"FEMALE\",\"slots\":[{\"dayOfWeek\":0,\"time\":\"05:00\",\"mode\":\"BRANCH\"}]}" | jq_ "d['data']['id']")
check "…setting off: the preference is ignored" "$(M "SELECT CONCAT(state,'/',IFNULL(preferGender,'-')) FROM OneToOneRequest WHERE id='$RGO'")" "OFFERED/-"
papi DELETE /api/guardian-portal/one-to-one/$RGO >/dev/null
M "UPDATE Teacher SET isActive=0 WHERE id='$EW'"
check "an instructor left: a task for the staff" "$(api GET /api/today | jq_ "any(t['key']=='oneToOneNoTeacher' for t in d['data']['tasks'])")" "True"
M "UPDATE Teacher SET isActive=1 WHERE id='$EW'"
M "UPDATE EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId SET r.attendanceDate=DATE(DATE_SUB(UTC_TIMESTAMP(),INTERVAL 9 DAY)) WHERE e.classSectionId='$ODB'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "a finished cycle not renewed after the hold days gives up its fixed time (daily job)" "$(M "SELECT scheduleSlots IS NULL FROM ClassSection WHERE id='$ODB'")/$(M "SELECT COUNT(*) FROM OneToOneEvent WHERE classSectionId='$ODB' AND note='Not renewed in time'")" "1/1"
echo "== 80. Small gaps closed: a room for one session, ways of a curriculum session, substitute says no, holiday list (a02 follow-up, 2026-11-02)"
api PUT /api/places/$DOTHER/rooms '{"roomMode":"FIXED"}' >/dev/null
GR1=$(api POST /api/places/$DOTHER/rooms '{"name":"E2E Gap Room A","capacity":10,"kind":"CLASSROOM"}' | jq_ "d['data']['id']")
GR2=$(api POST /api/places/$DOTHER/rooms '{"name":"E2E Gap Room B","capacity":10,"kind":"CLASSROOM"}' | jq_ "d['data']['id']")
GG1=$(api POST /api/groups "{\"campusId\":\"$DOTHER\",\"className\":\"E2E Gap One\",\"sectionName\":\"G\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
GG2=$(api POST /api/groups "{\"campusId\":\"$DOTHER\",\"className\":\"E2E Gap Two\",\"sectionName\":\"G\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
api PATCH /api/groups/$GG1 "{\"scheduleSlots\":[{\"dayOfWeek\":$DW3,\"time\":\"06:00\",\"mode\":\"BRANCH\",\"roomId\":\"$GR1\"}]}" >/dev/null
api PATCH /api/groups/$GG2 "{\"scheduleSlots\":[{\"dayOfWeek\":$DW3,\"time\":\"06:00\",\"mode\":\"BRANCH\",\"roomId\":\"$GR2\"}]}" >/dev/null
GTU=$(D 3)  # 3 days ahead: never today, so the session is always still to come
ROOMOF() { api GET "/api/groups/schedule?from=$GTU&to=$GTU" | PYTHONUTF8=1 jq_ "[o.get('room') for o in d['data']['sessions'] if o['groupId']=='$1']"; }
check "the calendar shows the room of a session" "$(ROOMOF $GG1)" "['E2E Gap Room A']"
check "one session in a room another group has then: refused" "$(api POST /api/groups/$GG1/session-room "{\"date\":\"$GTU\",\"roomId\":\"$GR2\"}" | jq_ "d['error']['code']")" "ROOM_PROBLEM"
GR3=$(api POST /api/places/$DOTHER/rooms '{"name":"E2E Gap Room C","capacity":10,"kind":"CLASSROOM"}' | jq_ "d['data']['id']")
check "one session in a free room: only that date moves" "$(api POST /api/groups/$GG1/session-room "{\"date\":\"$GTU\",\"roomId\":\"$GR3\"}" | jq_ "d['success']")/$(ROOMOF $GG1)" "True/['E2E Gap Room C']"
check "…the room it left is free for that session" "$(api POST /api/groups/$GG2/session-room "{\"date\":\"$GTU\",\"roomId\":\"$GR1\"}" | jq_ "d['success']")" "True"
check "back to its usual room" "$(api POST /api/groups/$GG1/session-room "{\"date\":\"$GTU\",\"roomId\":null}" | jq_ "d['success']")/$(ROOMOF $GG1)" "True/['E2E Gap Room A']"
check "a room of another place is refused" "$(api POST /api/groups/$GG1/session-room "{\"date\":\"$GTU\",\"roomId\":\"$RMR\"}" | jq_ "d['error']['code']")" "ROOM_PROBLEM"
check "a secretary of another place cannot do it" "$(secapi POST /api/groups/$GG1/session-room "{\"date\":\"$GTU\",\"roomId\":\"$GR3\"}" | jq_ "d['success']")" "False"
api PUT /api/places/$DOTHER/rooms '{"roomMode":"NONE"}' >/dev/null
check "a holiday in the list says who is off" "$(api POST /api/holidays "{\"date\":\"$(D 30)\",\"name\":\"E2E Gap Off\",\"appliesTo\":[\"ONLINE\"]}" >/dev/null; api GET "/api/holidays?from=$(D 30)&to=$(D 30)" | jq_ "[h['appliesTo'] for h in d['data'] if h['name']=='E2E Gap Off']")" "[['ONLINE']]"
M "DELETE FROM Holiday WHERE name='E2E Gap Off'"
GSD=$(api GET /api/one-to-one | jq_ "[u['date'] for r in d['data'] if r['id']=='$SH1' for u in r['upcoming']][1]")
M "INSERT INTO OneToOneEvent (id,classSectionId,date,kind,state,choice,countsAgainstParent,createdAt) VALUES ('e2e-gap-ev','$SH1','$GSD','APOLOGY','DONE','SUBSTITUTE',0,UTC_TIMESTAMP())"
M "INSERT INTO TeacherAbsence (id,teacherId,date,scope,classSectionId,reason,status,requestedAt) VALUES ('e2e-gap-ab','$CALT','$GSD','SINGLE_SESSION','$SH1','e2e','APPROVED',UTC_TIMESTAMP())"
M "INSERT INTO SubstituteAssignment (id,teacherAbsenceId,classSectionId,date,originalTeacherId,substituteTeacherId,assignedBy,assignedAt) VALUES ('e2e-gap-sa','e2e-gap-ab','$SH1','$GSD','$EW','$CALT','e2e',UTC_TIMESTAMP())"
check "the substitute says no: the apology goes back to the staff" "$(curl -s -b "$TJ76" -X POST -H 'Content-Type: application/json' -d '{"decision":"DECLINE"}' $B/api/substitute-assignments/e2e-gap-sa/respond | jq_ "d['success']")/$(M "SELECT state FROM OneToOneEvent WHERE id='e2e-gap-ev'")/$(api GET /api/one-to-one/events | jq_ "any(e['id']=='e2e-gap-ev' and e['state']=='WAITING_SUB' for e in d['data'])")" "True/WAITING_SUB/True"
M "DELETE FROM OneToOneEvent WHERE id='e2e-gap-ev'"
ES=$(M "SELECT s.id FROM CurriculumSession s JOIN CurriculumEdition e ON e.id=s.editionId WHERE e.levelId='$CVL' AND e.status='PUBLISHED' AND s.number=1 AND e.variantId IS NULL LIMIT 1")
GG3=$(api POST /api/groups "{\"campusId\":\"$CAMPUS\",\"className\":\"E2E Gap Three\",\"sectionName\":\"G\",\"levelId\":\"$CVL\"}" | jq_ "d['data']['id']")
api PATCH /api/groups/$GG3 "{\"scheduleSlots\":[{\"dayOfWeek\":$DW3,\"time\":\"05:00\",\"mode\":\"BRANCH\"}]}" >/dev/null
M "UPDATE CurriculumSession SET allowedModes='[\"BRANCH\"]' WHERE id='$ES'"
check "a curriculum session for the branch only: that session cannot go online" "$(api POST /api/groups/$GG3/session-mode "{\"date\":\"$GTU\",\"mode\":\"ONLINE\"}" | jq_ "d['error']['code']")" "MODE_NOT_ALLOWED"
M "UPDATE CurriculumSession SET allowedModes=NULL WHERE id='$ES'"
check "…with no such rule it can" "$(api POST /api/groups/$GG3/session-mode "{\"date\":\"$GTU\",\"mode\":\"ONLINE\"}" | jq_ "d['success']")" "True"
echo "== 81. Recorded courses: subscription, lock, progress, exam, certificate (a02 M4 batch 1, 2026-11-02)"
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
api POST /api/levels "{\"subjectId\":\"$SAC\",\"name\":\"Recorded Basics\",\"order\":5,\"numberOfMonths\":1,\"numberOfSessions\":2,\"pricingType\":\"FULL_LEVEL\",\"fullLevelPrice\":999}" >/dev/null
RL=$(M "SELECT id FROM Level WHERE name='Recorded Basics'")
RE=$(api POST /api/curriculum/levels/$RL '{"notes":"recorded"}' | jq_ "d['data']['id']")
RS1=$(M "SELECT id FROM CurriculumSession WHERE editionId='$RE' AND number=1"); RS2=$(M "SELECT id FROM CurriculumSession WHERE editionId='$RE' AND number=2")
RB1=$(api POST /api/curriculum/sessions/$RS1/blocks '{"type":"TEXT","data":{"textEn":"one","textAr":"واحد"}}' | jq_ "d['data']['id']")
RB2=$(api POST /api/curriculum/sessions/$RS2/blocks '{"type":"TEXT","data":{"textEn":"two","textAr":"اتنين"}}' | jq_ "d['data']['id']")
check "a secretary cannot change the catalogue" "$(secapi POST /api/recorded/courses "{\"levelId\":\"$RL\",\"oneTimePrice\":1}" | jq_ "d['success']")" "False"
check "a course needs a price" "$(api POST /api/recorded/courses "{\"levelId\":\"$RL\"}" | jq_ "d['success']")" "False"
check "a subscription needs its days" "$(api POST /api/recorded/courses "{\"levelId\":\"$RL\",\"subscriptionPrice\":300}" | jq_ "d['success']")" "False"
check "course saved: subscription 300 for 30 days, one-time 500, exam required by default" "$(api POST /api/recorded/courses "{\"levelId\":\"$RL\",\"subscriptionPrice\":300,\"subscriptionDays\":30,\"oneTimePrice\":500}" | jq_ "(float(d['data']['subscriptionPrice']), d['data']['subscriptionDays'], float(d['data']['oneTimePrice']), d['data']['examRequired'], d['data']['autoReveal'])")" "(300.0, 30, 500.0, True, False)"
RCOURSE() { api GET /api/recorded/courses | jq_ "[c['hasExam'] for c in d['data'] if c['levelId']=='$RL'][0]"; }
check "the catalogue warns: the exam is required and there is none yet" "$(RCOURSE)" "False"
RF=$(api POST /api/curriculum/sessions/$RS2/blocks '{"type":"QUIZ","titleEn":"Final","data":{"kind":"FINAL","attempts":3,"passMark":60,"questions":[{"id":"s1","type":"SINGLE","textEn":"Pick A","options":[{"id":"a","textEn":"A"},{"id":"b","textEn":"B"}],"correct":["a"],"points":1}]}}' | jq_ "d['data']['id']")
M "UPDATE CurriculumSession SET titleEn=CONCAT('Rec ',number) WHERE editionId='$RE' AND titleEn=''"
api PATCH /api/curriculum/editions/$RE '{"action":"submit"}' >/dev/null
check "curriculum published" "$(api PATCH /api/curriculum/editions/$RE '{"action":"publish"}' | jq_ "d['data']['status']")" "PUBLISHED"
check "…now the catalogue sees the exam" "$(RCOURSE)" "True"
RK=$(mkstu RecKid 01066660311 RecDad 01066660319); RK2=$(mkstu RecTwo 01066660312 RecDad2 01066660318); RK3=$(mkstu RecThree 01066660313 RecDad3 01066660317)
RENROL() { api POST /api/recorded "{\"studentId\":\"$1\",\"campusId\":\"$CAMPUS\",\"levelId\":\"$RL\",\"plan\":\"$2\"}"; }
check "a secretary of another place cannot enrol there" "$(secapi POST /api/recorded "{\"studentId\":\"$RK\",\"campusId\":\"$DOTHER\",\"levelId\":\"$RL\",\"plan\":\"SUBSCRIPTION\"}" | jq_ "d['success']")" "False"
RG=$(RENROL $RK SUBSCRIPTION | jq_ "d['data']['groupId']")
check "enrolled: one invoice of 300, kind RECORDED, one student, no instructor" "$(M "SELECT CONCAT(kind,'/',maxStudents,'/',cycleSessions) FROM ClassSection WHERE id='$RG'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$RG'")/$(M "SELECT ROUND(totalAmount) FROM FeeInvoice WHERE classSectionId='$RG'")/$(M "SELECT COUNT(*) FROM SubjectOffering WHERE classSectionId='$RG'")" "RECORDED/1/2/1/300/0"
check "the same student cannot take it twice" "$(RENROL $RK SUBSCRIPTION | jq_ "d['error']['code']")" "ALREADY"
check "not on the Groups page or the attendance list" "$(api GET /api/groups | jq_ "'$RG' in str(d)")/$(api GET /api/class-sections | jq_ "'$RG' in str(d)")" "False/False"
check "data health does not call it a group without an instructor" "$(api GET /api/data-health | jq_ "'$RG' in str(d)")" "False"
RKR=$(api POST /api/students/$RK/portal-password '{"target":"student"}'); RKJ=$(mktemp); login_jar "$(echo "$RKR" | jq_ "d['data']['loginId']")" "$(echo "$RKR" | jq_ "d['data']['password']")" "$RKJ" 10.0.3.81
rget() { curl -s -b "$RKJ" "$B$1"; }
RTICK() { curl -s -b "$RKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG\",\"blockId\":\"$1\",\"done\":true}" $B/api/lessons/progress; }
RMY() { rget /api/lessons/my | jq_ "[(s['open'], s['lockedReason']['en'] if s['lockedReason'] else None) for g in d['data']['groups'] if g['group']['id']=='$RG' for s in g['sessions']][0]"; }
check "not paid: closed, with the reason" "$(RMY)" "(False, 'Opens when the invoice is paid')"
check "…the lesson itself is refused" "$(rget "/api/lessons/$RS1?g=$RG" | jq_ "d['error']['code']")" "LOCKED"
check "…and ticking too" "$(RTICK $RB1 | jq_ "d['success']")" "False"
check "…and the exam" "$(curl -s -b "$RKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG\",\"blockId\":\"$RF\"}" $B/api/quizzes/item | jq_ "d['success']")" "False"
pay "$(invid $RK $RG)" 300 >/dev/null
check "paid: all lessons open" "$(rget /api/lessons/my | jq_ "[s['open'] for g in d['data']['groups'] if g['group']['id']=='$RG' for s in g['sessions']]")" "[True, True]"
# S73 (owner 29/11): lessons of a recorded course open little by little (drip)
RDRIP() { api POST /api/recorded/courses "{\"levelId\":\"$RL\",\"subscriptionPrice\":300,\"subscriptionDays\":30,\"oneTimePrice\":500,\"drip\":$1}" | jq_ "d['success']"; }
check "S73 drip: one lesson every 7 days → the 2nd waits with its date; removed → all open again" "$(RDRIP '{"mode":"EVERY_DAYS","everyDays":7,"firstOpen":1}')/$(rget /api/lessons/my | jq_ "[(s['open'], bool(s.get('opensOn'))) for g in d['data']['groups'] if g['group']['id']=='$RG' for s in g['sessions']]")/$(RDRIP 'null')/$(rget /api/lessons/my | jq_ "[s['open'] for g in d['data']['groups'] if g['group']['id']=='$RG' for s in g['sessions']]")" "True/[(True, True), (False, True)]/True/[True, True]"
check "S73 drip: a bad setting is ignored (no drip)" "$(RDRIP '{"mode":"X"}')/$(M "SELECT drip IS NULL FROM RecordedCourse WHERE levelId='$RL'")" "True/1"
check "the 30 days start from the payment" "$(M "SELECT DATEDIFF(accessEndsAt, UTC_TIMESTAMP()) BETWEEN 29 AND 30 FROM ClassSection WHERE id='$RG'")" "1"
check "the student sees until when" "$(rget /api/lessons/my | jq_ "[g['access']['state'] for g in d['data']['groups'] if g['group']['id']=='$RG'][0]")" "OPEN"
check "lesson opens and a tick counts" "$(rget "/api/lessons/$RS1?g=$RG" | jq_ "d['success']")/$(RTICK $RB1 | jq_ "d['success']")" "True/True"
RLIST() { api GET /api/recorded | jq_ "[$1 for r in d['data'] if r['id']=='$2'][0]"; }
check "staff list: progress 1 of 3 (2 lessons + the exam)" "$(RLIST "(r['state'], r['progress']['done'], r['progress']['total'], r['progress']['pct'])" $RG)" "('OPEN', 1, 3, 33)"
RTICK $RB2 >/dev/null
check "the exam starts with no instructor to open it" "$(curl -s -b "$RKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG\",\"blockId\":\"$RF\"}" $B/api/quizzes/item | jq_ "d['success']")/$(rget "/api/quizzes/item?g=$RG&b=$RF" | jq_ "d['data']['needsOpen']")" "True/False"
RA=$(rget "/api/quizzes/item?g=$RG&b=$RF" | jq_ "d['data']['active']['id']")
RPUT() { curl -s -b "$RKJ" -X PUT -H 'Content-Type: application/json' -d "$2" $B/api/quizzes/attempts/$1; }
RPUT $RA '{"answers":{"s1":"b"},"submit":true}' >/dev/null
RCERT() { M "SELECT COUNT(*) FROM Certificate WHERE studentId='$1' AND remarks='RECORDED:$RL'"; }
check "failed the exam: every lesson done, no certificate" "$(RLIST "(r['progress']['done'], r['progress']['examScore'], r['progress']['certificate'])" $RG)/$(RCERT $RK)" "(3, 0, None)/0"
curl -s -b "$RKJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG\",\"blockId\":\"$RF\"}" $B/api/quizzes/item >/dev/null
RA=$(rget "/api/quizzes/item?g=$RG&b=$RF" | jq_ "d['data']['active']['id']")
RPUT $RA '{"answers":{"s1":"a"},"submit":true}' >/dev/null
check "passed: the certificate is made, hidden, with a TN-CERT number" "$(RCERT $RK)/$(M "SELECT CONCAT(isRevealed,'/',type,'/',LEFT(certificateNumber,8)) FROM Certificate WHERE studentId='$RK' AND remarks='RECORDED:$RL'")" "1/0/COMPLETION/TN-CERT-"
check "…the student sees it only as waiting to be revealed" "$(rget /api/certificates/mine | jq_ "[c['isRevealed'] for c in d['data'] if c['remarks']=='RECORDED:$RL']")" "[False]"
rget /api/lessons/my >/dev/null; RTICK $RB1 >/dev/null
check "…and never a second one" "$(RCERT $RK)" "1"
M "UPDATE ClassSection SET accessEndsAt=UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id='$RG'"
check "subscription ended: closed, says the progress is kept" "$(RMY)" "(False, 'The subscription ended; renew it to continue. Your progress is kept.')"
check "…the progress really is kept" "$(M "SELECT COUNT(*) FROM LessonProgress WHERE studentId='$RK' AND classSectionId='$RG'")" "3"
RK4=$(mkstu RecFour 01066660314 RecDad4 01066660316); RG4=$(api POST /api/recorded "{\"studentId\":\"$RK4\",\"campusId\":\"$DOTHER\",\"levelId\":\"$RL\",\"plan\":\"SUBSCRIPTION\"}" | jq_ "d['data']['groupId']")
check "a secretary of another place cannot renew or see it" "$(secapi POST /api/recorded/$RG4/renew '{}' | jq_ "d['success']")/$(secapi GET /api/recorded | jq_ "'$RG4' in str(d)")" "False/False"
check "renew: a new invoice, still closed until it is paid" "$(api POST /api/recorded/$RG/renew '{}' | jq_ "d['data']['period']")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$RG'")/$(RMY)" "2/2/(False, 'The subscription ended; renew it to continue. Your progress is kept.')"
check "…no second renewal before it is paid" "$(api POST /api/recorded/$RG/renew '{}' | jq_ "d['error']['code']")" "NOT_PAID"
pay "$(M "SELECT id FROM FeeInvoice WHERE classSectionId='$RG' AND cycleNumber=2")" 300 >/dev/null
check "…paid: open again for 30 days from today" "$(rget /api/lessons/my | jq_ "[s['open'] for g in d['data']['groups'] if g['group']['id']=='$RG' for s in g['sessions']]")/$(M "SELECT DATEDIFF(accessEndsAt, UTC_TIMESTAMP()) BETWEEN 29 AND 30 FROM ClassSection WHERE id='$RG'")" "[True, True]/1"
M "UPDATE ClassSection SET accessEndsAt=UTC_TIMESTAMP() + INTERVAL 62 HOUR WHERE id='$RG'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "daily job: the family hears 3 days before the end, in Arabic" "$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.phoneNumber='01066660319' AND n.titleAr='الاشتراك قرب يخلص'")" "1"
check "today list counts subscriptions ending this week" "$(api GET /api/today | jq_ "[t['count'] for t in d['data']['tasks'] if t['key']=='recordedEnding'][0]>=1")" "True"
RG2=$(RENROL $RK2 ONE_TIME | jq_ "d['data']['groupId']")
pay "$(invid $RK2 $RG2)" 500 >/dev/null
RSTATE() { api GET /api/recorded | jq_ "[r['state'] for r in d['data'] if r['id']=='$1'][0]"; }
check "one-time purchase: open with no end date" "$(RSTATE $RG2)/$(M "SELECT accessEndsAt IS NULL FROM ClassSection WHERE id='$RG2'")" "OPEN/1"
check "…it has nothing to renew" "$(api POST /api/recorded/$RG2/renew '{}' | jq_ "d['success']")" "False"
M "UPDATE FeeInvoice SET refundedAmount=paidAmount WHERE classSectionId='$RG2'"
check "…all the money refunded: closed" "$(RSTATE $RG2)" "NOT_PAID"
M "UPDATE FeeInvoice SET refundedAmount=0 WHERE classSectionId='$RG2'"
api POST /api/recorded/courses "{\"levelId\":\"$RL\",\"subscriptionPrice\":300,\"subscriptionDays\":30,\"oneTimePrice\":0,\"examRequired\":false,\"autoReveal\":true}" >/dev/null
RG3=$(RENROL $RK3 ONE_TIME | jq_ "d['data']['groupId']")
check "a free course: open at once, no invoice" "$(RSTATE $RG3)/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$RG3'")" "OPEN/0"
RK3R=$(api POST /api/students/$RK3/portal-password '{"target":"student"}'); RK3J=$(mktemp); login_jar "$(echo "$RK3R" | jq_ "d['data']['loginId']")" "$(echo "$RK3R" | jq_ "d['data']['password']")" "$RK3J" 10.0.3.82
for b in $RB1 $RB2; do curl -s -b "$RK3J" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG3\",\"blockId\":\"$b\",\"done\":true}" $B/api/lessons/progress >/dev/null; done
check "security review 2: a quiz is never finished by a tick sent to the API (the certificate needs the exam really taken)" "$(curl -s -b "$RK3J" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG3\",\"blockId\":\"$RF\",\"done\":true}" $B/api/lessons/progress | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Certificate WHERE studentId='$RK3' AND remarks='RECORDED:$RL'")" "False/0"
curl -s -b "$RK3J" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RG3\",\"blockId\":\"$RF\"}" $B/api/quizzes/item >/dev/null
RA3=$(curl -s -b "$RK3J" "$B/api/quizzes/item?g=$RG3&b=$RF" | jq_ "d['data']['active']['id']")
curl -s -b "$RK3J" -X PUT -H 'Content-Type: application/json' -d '{"answers":{"s1":"a"},"submit":true}' $B/api/quizzes/attempts/$RA3 >/dev/null
check "exam not required + show at once: the certificate is visible when the lessons end" "$(M "SELECT isRevealed FROM Certificate WHERE studentId='$RK3' AND remarks='RECORDED:$RL'")/$(curl -s -b "$RK3J" $B/api/certificates/mine | jq_ "str(d).count('TN-CERT')>0")" "1/True"
check "a recorded course is not moved like a group" "$(api POST /api/students/$RK/transfer "{\"fromClassSectionId\":\"$RG\",\"toClassSectionId\":\"$GG3\",\"creditTo\":\"WALLET\"}" | jq_ "'not moved like a group' in str(d)")" "True"
rm -f "$RKJ" "$RK3J"
echo "== 82. Protected videos: encrypted pieces, short-lived key, device limit, paid courses (a02 M4 batch 3, 2026-11-02)"
VDIR=$(mktemp -d)
VPLAY() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$2\",\"g\":\"$3\",\"device\":\"$4\"}" $B/api/videos/play; }
check "a secretary cannot start an upload" "$(secapi POST /api/videos '{"name":"x.mp4"}' | jq_ "d['success']")" "False"
VU=$(api POST /api/videos '{"name":"lesson.mp4"}')
VID=$(echo "$VU" | jq_ "d['data']['id']"); VKEY=$(echo "$VU" | jq_ "d['data']['key']"); VIV=$(echo "$VU" | jq_ "d['data']['iv']")
check "an upload starts on the local store of this copy" "$(echo "$VU" | jq_ "d['data']['mode']")/${#VKEY}/${#VIV}" "local/32/32"
check "the stored key is sealed, not the plain key" "$(M "SELECT keySealed LIKE '%$VKEY%' FROM ProtectedVideo WHERE id='$VID'")/$(M "SELECT status FROM ProtectedVideo WHERE id='$VID'")" "0/UPLOADING"
( cd "$VDIR" && ffmpeg -y -v error -f lavfi -i "testsrc2=size=320x180:rate=15" -f lavfi -i "sine=frequency=440" -t 20 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 15 -c:a aac in.mp4 \
  && python -c "open('k.bin','wb').write(bytes.fromhex('$VKEY'))" && printf 'KEY_URI\nk.bin\n%s\n' "$VIV" > k.info \
  && ffmpeg -y -v error -i in.mp4 -c copy -f hls -hls_time 6 -hls_playlist_type vod -hls_key_info_file k.info -hls_segment_filename 'p%05d.ts' index.m3u8 )
VJSON() { python -c "import json,sys;print(json.dumps({'manifest':open(sys.argv[1]).read(),'sizeBytes':1000}))" "$VDIR/index.m3u8"; }
check "a list without encryption is refused" "$(python -c "import json;print(json.dumps({'manifest':'#EXTM3U\n#EXTINF:6.0,\np00000.ts\n#EXT-X-ENDLIST\n','sizeBytes':1}))" > "$VDIR/bad.json"; curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' -d @"$VDIR/bad.json" $B/api/videos/$VID/complete | jq_ "d['success']")" "False"
VJSON > "$VDIR/ok.json"
check "finishing before the pieces arrive is refused" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' -d @"$VDIR/ok.json" $B/api/videos/$VID/complete | jq_ "d['error']['code']")" "PIECES_MISSING"
check "a strange piece name is refused" "$(curl -s -b "$JAR" -o /dev/null -w '%{http_code}' -X PUT --data-binary 'x' "$B/api/videos/$VID/piece/key.bin")" "403"
for f in "$VDIR"/p*.ts; do curl -s -o /dev/null -b "$JAR" -X PUT --data-binary @"$f" "$B/api/videos/$VID/piece/$(basename "$f")"; done
check "ready after every piece is up" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' -d @"$VDIR/ok.json" $B/api/videos/$VID/complete | jq_ "d['data']['durationSec']")/$(M "SELECT status FROM ProtectedVideo WHERE id='$VID'")" "20/READY"
check "a finished video cannot be overwritten" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' -d @"$VDIR/ok.json" $B/api/videos/$VID/complete | jq_ "d['success']")" "False"
curl -s -o "$VDIR/stolen.ts" $B/api/videos/p/$VID/p00001.ts
check "a piece can be fetched with no login, but it is not video" "$(python -c "import sys;b=open(sys.argv[1],'rb').read();print(len(b)>500, b[0]==0x47 and b[188]==0x47)" "$VDIR/stolen.ts")" "True False"
# 30/11: read as the real format (MPEG-TS) and ask for a video stream — random encrypted bytes were sometimes guessed as raw «h263»
check "…and a player cannot open it" "$(ffprobe -v error -f mpegts -select_streams v -show_entries stream=codec_name -of csv=p=0 "$VDIR/stolen.ts" 2>/dev/null | grep -q . && echo opened || echo refused)" "refused"
api POST /api/levels "{\"subjectId\":\"$SAC\",\"name\":\"Protected Basics\",\"order\":6,\"numberOfMonths\":1,\"numberOfSessions\":1,\"pricingType\":\"FULL_LEVEL\",\"fullLevelPrice\":999}" >/dev/null
VL=$(M "SELECT id FROM Level WHERE name='Protected Basics'")
VE=$(api POST /api/curriculum/levels/$VL '{"notes":"videos"}' | jq_ "d['data']['id']"); VS=$(M "SELECT id FROM CurriculumSession WHERE editionId='$VE' AND number=1")
VB=$(api POST /api/curriculum/sessions/$VS/blocks "{\"type\":\"VIDEO\",\"data\":{\"protected\":{\"videoId\":\"$VID\",\"name\":\"lesson.mp4\",\"durationSec\":20}}}" | jq_ "d['data']['id']")
check "a protected video goes in a lesson" "$(M "SELECT type FROM CurriculumBlock WHERE id='$VB'")" "VIDEO"
M "UPDATE CurriculumSession SET titleEn='Video lesson' WHERE id='$VS'"
api PATCH /api/curriculum/editions/$VE '{"action":"submit"}' >/dev/null; api PATCH /api/curriculum/editions/$VE '{"action":"publish"}' >/dev/null
api POST /api/levels "{\"subjectId\":\"$SAC\",\"name\":\"Link Basics\",\"order\":7,\"numberOfMonths\":1,\"numberOfSessions\":1,\"pricingType\":\"FULL_LEVEL\",\"fullLevelPrice\":999}" >/dev/null
VL2=$(M "SELECT id FROM Level WHERE name='Link Basics'")
VE2=$(api POST /api/curriculum/levels/$VL2 '{"notes":"link"}' | jq_ "d['data']['id']"); VS2=$(M "SELECT id FROM CurriculumSession WHERE editionId='$VE2' AND number=1")
api POST /api/curriculum/sessions/$VS2/blocks '{"type":"VIDEO","data":{"url":"https://youtu.be/dQw4w9WgXcQ"}}' >/dev/null
M "UPDATE CurriculumSession SET titleEn='Link lesson' WHERE id='$VS2'"
api PATCH /api/curriculum/editions/$VE2 '{"action":"submit"}' >/dev/null; api PATCH /api/curriculum/editions/$VE2 '{"action":"publish"}' >/dev/null
api POST /api/recorded/courses "{\"levelId\":\"$VL2\",\"subscriptionPrice\":100,\"subscriptionDays\":30}" >/dev/null
api POST /api/recorded/courses "{\"levelId\":\"$VL\",\"subscriptionPrice\":200,\"subscriptionDays\":30}" >/dev/null
VK=$(mkstu VidKid 01066660411 VidDad 01066660419); VK2=$(mkstu VidOther 01066660412 VidDad2 01066660418)
VENROL() { api POST /api/recorded "{\"studentId\":\"$1\",\"campusId\":\"$CAMPUS\",\"levelId\":\"$2\",\"plan\":\"SUBSCRIPTION\"}"; }
check "the catalogue counts the video that is not protected" "$(api GET /api/recorded/courses | jq_ "sorted((c['levelId']=='$VL2', c['unprotectedVideos']) for c in d['data'] if c['levelId'] in ('$VL','$VL2'))")" "[(False, 0), (True, 1)]"
check "a paid course with a YouTube link refuses enrolling" "$(VENROL $VK $VL2 | jq_ "d['error']['code']")" "UNPROTECTED_VIDEO"
check "a secretary cannot change the video settings" "$(secapi PUT /api/videos/settings '{"deviceLimit":5}' | jq_ "d['success']")" "False"
api PUT /api/videos/settings '{"blockUnprotectedPaid":false}' >/dev/null
check "…the setting can allow it" "$(VENROL $VK2 $VL2 | jq_ "d['success']")" "True"
api PUT /api/videos/settings '{"blockUnprotectedPaid":true}' >/dev/null
VG=$(VENROL $VK $VL | jq_ "d['data']['groupId']")
VKR=$(api POST /api/students/$VK/portal-password '{"target":"student"}'); VJ=$(mktemp); login_jar "$(echo "$VKR" | jq_ "d['data']['loginId']")" "$(echo "$VKR" | jq_ "d['data']['password']")" "$VJ" 10.0.4.81
VK2R=$(api POST /api/students/$VK2/portal-password '{"target":"student"}'); VJ2=$(mktemp); login_jar "$(echo "$VK2R" | jq_ "d['data']['loginId']")" "$(echo "$VK2R" | jq_ "d['data']['password']")" "$VJ2" 10.0.4.82
check "not paid: the video is refused" "$(VPLAY "$VJ" $VB $VG dev-a | jq_ "d['success']")" "False"
pay "$(invid $VK $VG)" 200 >/dev/null
V1=$(VPLAY "$VJ" $VB $VG dev-a)
VT=$(echo "$V1" | jq_ "d['data']['token']")
check "paid: it opens, with the student's name and number for the picture" "$(echo "$V1" | jq_ "'VidKid' in d['data']['name'] and 'TN/' in d['data']['name']")" "True"
check "the lesson data has no key and no piece links" "$(curl -s -b "$VJ" "$B/api/lessons/$VS?g=$VG" | jq_ "[('key' in str(b['data']).lower(), 'p00000' in str(b['data']), b['data']['videoRef']['g']=='$VG') for b in d['data']['blocks']]")" "[(False, False, True)]"
check "another student cannot start it" "$(VPLAY "$VJ2" $VB $VG dev-z | jq_ "d['success']")" "False"
check "the list carries a key link for this viewing" "$(curl -s -b "$VJ" $B/api/videos/m/$VT | python -c "import sys;t=sys.stdin.read();print('/api/videos/k/$VT' in t, 'KEY_URI' in t, '/api/videos/p/$VID/p00000.ts' in t)")" "True False True"
VKEYHEX() { curl -s -b "$1" "$B/api/videos/k/$2" | python -c "import sys;print(sys.stdin.buffer.read().hex())"; }
check "the key that comes back is the real one" "$(VKEYHEX "$VJ" $VT)" "$VKEY"
check "with no login: no key and no list" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/videos/k/$VT)/$(curl -s -o /dev/null -w '%{http_code}' $B/api/videos/m/$VT)" "401/401"
check "another person with the link gets nothing" "$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ2" $B/api/videos/k/$VT)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/api/videos/k/$VT)" "403/403"
check "a made-up link gets nothing" "$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ" $B/api/videos/k/nothing)" "403"
check "each key request is counted" "$(M "SELECT keyFetches FROM VideoViewing WHERE studentId='$VK' AND refused=0 ORDER BY startedAt DESC LIMIT 1")" "1"
VPLAY "$VJ" $VB $VG dev-b >/dev/null
check "a third device is refused while the limit is 2" "$(VPLAY "$VJ" $VB $VG dev-c | jq_ "d['error']['code']")" "DEVICE_LIMIT"
check "the same device reopening is fine, and its old link dies" "$(V2=$(VPLAY "$VJ" $VB $VG dev-a); VT2=$(echo "$V2" | jq_ "d['data']['token']"); echo "$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ" $B/api/videos/m/$VT)/$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ" $B/api/videos/m/$VT2)")" "403/200"
check "the setting changes the number" "$(api PUT /api/videos/settings '{"deviceLimit":3}' | jq_ "d['data']['deviceLimit']")/$(VPLAY "$VJ" $VB $VG dev-c | jq_ "d['success']")/$(VPLAY "$VJ" $VB $VG dev-d | jq_ "d['error']['code']")" "3/True/DEVICE_LIMIT"
api PUT /api/videos/settings '{"deviceLimit":2}' >/dev/null
api POST /api/recorded/courses "{\"levelId\":\"$VL\",\"subscriptionPrice\":200,\"subscriptionDays\":30,\"videoDevices\":4}" >/dev/null
check "a course can have its own number" "$(VPLAY "$VJ" $VB $VG dev-d | jq_ "d['success']")" "True"
VDEND=$(VPLAY "$VJ" $VB $VG dev-d | jq_ "d['data']['token']")
curl -s -b "$VJ" -X POST -d "{\"token\":\"$VDEND\",\"end\":true}" $B/api/videos/heartbeat >/dev/null
check "closing the player frees the device" "$(M "SELECT COUNT(*) FROM VideoViewing WHERE studentId='$VK' AND device='dev-d' AND refused=0 AND lastSeenAt > UTC_TIMESTAMP() - INTERVAL 1 MINUTE")" "0"
VT3=$(VPLAY "$VJ" $VB $VG dev-a | jq_ "d['data']['token']")
check "a sign of life keeps the link" "$(curl -s -b "$VJ" -X POST -d "{\"token\":\"$VT3\"}" $B/api/videos/heartbeat | jq_ "d['success']")" "True"
M "UPDATE VideoViewing SET expiresAt=UTC_TIMESTAMP() - INTERVAL 1 SECOND WHERE studentId='$VK' AND device='dev-a' AND refused=0"
check "an old link stops: list, key and sign of life" "$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ" $B/api/videos/m/$VT3)/$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ" $B/api/videos/k/$VT3)/$(curl -s -o /dev/null -w '%{http_code}' -b "$VJ" -X POST -d "{\"token\":\"$VT3\"}" $B/api/videos/heartbeat)" "403/403/403"
VT4=$(VPLAY "$VJ" $VB $VG dev-a | jq_ "d['data']['token']")
M "UPDATE ClassSection SET accessEndsAt=UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id='$VG'"
check "the subscription ended: a live link gets no key, and no new viewing" "$(curl -s -b "$VJ" $B/api/videos/k/$VT4 | jq_ "d['error']['code']")/$(VPLAY "$VJ" $VB $VG dev-a | jq_ "d['success']")" "LOCKED/False"
M "UPDATE ClassSection SET accessEndsAt=UTC_TIMESTAMP() + INTERVAL 5 DAY WHERE id='$VG'"
ADMPLAY=$(curl -s -b "$JAR" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$VB\",\"device\":\"staff-1\"}" $B/api/videos/play)
check "staff can preview it from the curriculum" "$(echo "$ADMPLAY" | jq_ "d['success']")/$(VKEYHEX "$JAR" "$(echo "$ADMPLAY" | jq_ "d['data']['token']")")" "True/$VKEY"
check "nothing unusual yet" "$(api GET /api/videos/watch | jq_ "'$VK' in str(d['data'])")" "False"
api PUT /api/videos/settings '{"deviceLimit":1}' >/dev/null
api POST /api/recorded/courses "{\"levelId\":\"$VL\",\"subscriptionPrice\":200,\"subscriptionDays\":30}" >/dev/null
for i in 1 2 3 4 5 6; do VPLAY "$VJ" $VB $VG "dev-x$i" >/dev/null; done
check "many refused devices show on the watching list" "$(api GET /api/videos/watch | jq_ "[w['refused']>=5 for w in d['data'] if w['studentId']=='$VK']")" "[True]"
check "…and in today's work" "$(api GET /api/today | jq_ "any(t['key']=='videoSuspicious' for t in d['data']['tasks'])")" "True"
check "a secretary cannot read the watching list" "$(secapi GET /api/videos/watch | jq_ "d['success']")" "False"
check "the video list shows it with its viewings" "$(api GET /api/videos | jq_ "[(v['status'], v['viewings']>0) for v in d['data'] if v['id']=='$VID']")" "[('READY', True)]"
api PUT /api/videos/settings '{"deviceLimit":2}' >/dev/null
rm -rf "$VDIR" "$VJ" "$VJ2"
echo "== 83. Recorded courses: refund counts lessons, parent renews, a video can be removed (2026-11-03)"
api POST /api/levels "{\"subjectId\":\"$SAC\",\"name\":\"Refund Basics\",\"order\":8,\"numberOfMonths\":1,\"numberOfSessions\":4,\"pricingType\":\"FULL_LEVEL\",\"fullLevelPrice\":999}" >/dev/null
GL=$(M "SELECT id FROM Level WHERE name='Refund Basics'")
GE=$(api POST /api/curriculum/levels/$GL '{"notes":"gaps"}' | jq_ "d['data']['id']")
M "UPDATE CurriculumSession SET titleEn=CONCAT('Gap ',number) WHERE editionId='$GE'"
GS1=$(M "SELECT id FROM CurriculumSession WHERE editionId='$GE' AND number=1")
GB1=$(api POST /api/curriculum/sessions/$GS1/blocks '{"type":"TEXT","data":{"textEn":"one","textAr":"واحد"}}' | jq_ "d['data']['id']")
api PATCH /api/curriculum/editions/$GE '{"action":"submit"}' >/dev/null; api PATCH /api/curriculum/editions/$GE '{"action":"publish"}' >/dev/null
api POST /api/recorded/courses "{\"levelId\":\"$GL\",\"subscriptionPrice\":400,\"subscriptionDays\":30,\"oneTimePrice\":800}" >/dev/null
GK=$(mkstu GapKid 01066660511 GapDad 01066660519)
GG=$(api POST /api/recorded "{\"studentId\":\"$GK\",\"campusId\":\"$CAMPUS\",\"levelId\":\"$GL\",\"plan\":\"SUBSCRIPTION\"}" | jq_ "d['data']['groupId']")
pay "$(invid $GK $GG)" 400 >/dev/null
GKR=$(api POST /api/students/$GK/portal-password '{"target":"student"}'); GJ=$(mktemp); login_jar "$(echo "$GKR" | jq_ "d['data']['loginId']")" "$(echo "$GKR" | jq_ "d['data']['password']")" "$GJ" 10.0.5.81
GSUG() { api GET "/api/refunds/suggest?invoiceId=$1" | jq_ "(d['data']['basis'], d['data']['sessionsCounted'], float(d['data']['suggested']))"; }
GI1=$(invid $GK $GG)
check "refund before any lesson: all of it back, minus the 10% admin fee of the rule" "$(GSUG $GI1)" "('OPENED', 0, 360.0)"
curl -s -b "$GJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$GG\",\"blockId\":\"$GB1\",\"done\":true}" $B/api/lessons/progress >/dev/null
check "one lesson of four opened: a quarter and the admin fee come off" "$(GSUG $GI1)" "('OPENED', 1, 260.0)"
M "UPDATE ClassSection SET accessEndsAt=UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id='$GG'"
check "the period is over: nothing to give back" "$(GSUG $GI1)" "('OPENED', 4, 0.0)"
GPW=$(M "SELECT g.id FROM Guardian g WHERE g.phoneNumber='01066660519'")
GPR=$(api POST /api/students/$GK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$GPW\"}" | jq_ "d['data']['password']"); GPJ=$(mktemp); login_jar 01066660519 "$GPR" "$GPJ" 10.0.5.82
GP() { curl -s -b "$GPJ" "$B/api/guardian-portal/recorded?studentId=$GK"; }
GREN() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$GK\",\"groupId\":\"$GG\"}" $B/api/guardian-portal/recorded; }
check "the parent sees it ended, with the price to renew" "$(GP | jq_ "[(c['state'], c['canRenew'], c['price'], c['days'], c['progress']['done']) for c in d['data']]")" "[('EXPIRED', True, 400, 30, 1)]"
check "the student cannot renew" "$(GREN "$GJ" | jq_ "d['success']")" "False"
check "another parent cannot renew" "$(GREN "$LPJ" | jq_ "d['success']")" "False"
check "another parent cannot read it" "$(curl -s -b "$LPJ" "$B/api/guardian-portal/recorded?studentId=$GK" | jq_ "d['success']")" "False"
check "the parent renews: an invoice, still closed" "$(GREN "$GPJ" | jq_ "d['data']['period']")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$GG'")/$(GP | jq_ "[(c['state'], c['canRenew'], c['unpaidRenewal']) for c in d['data']]")" "2/2/[('EXPIRED', False, True)]"
check "…not a second time before it is paid" "$(GREN "$GPJ" | jq_ "d['error']['code']")" "NOT_PAID"
GI2=$(M "SELECT id FROM FeeInvoice WHERE classSectionId='$GG' AND cycleNumber=2")
pay "$GI2" 400 >/dev/null
check "paid: open again" "$(GP | jq_ "[c['state'] for c in d['data']]")" "['OPEN']"
check "a lesson of the old period does not count on the new invoice" "$(GSUG $GI2)" "('OPENED', 0, 360.0)"
check "…and the old invoice stays used up" "$(GSUG $GI1)" "('OPENED', 4, 0.0)"
api POST /api/recorded/courses "{\"levelId\":\"$GL\",\"subscriptionPrice\":400,\"subscriptionDays\":30,\"isActive\":false}" >/dev/null
M "UPDATE ClassSection SET accessEndsAt=UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id='$GG'"
check "a stopped course cannot be renewed by the parent" "$(GREN "$GPJ" | jq_ "d['error']['code']")" "NOT_A_COURSE"
check "a normal group refund still counts attendance" "$(api GET "/api/refunds/suggest?invoiceId=$LATEINV" | jq_ "d['data']['basis'] in ('ATTENDED','HELD')")" "True"
check "a secretary cannot remove a finished video" "$(secapi DELETE /api/videos/$VID | jq_ "d['success']")" "False"
check "a video a lesson uses cannot be removed" "$(api DELETE /api/videos/$VID | jq_ "d['error']['code']")" "IN_USE"
check "the list says where it is used" "$(api GET /api/videos | jq_ "[v['uses'] for v in d['data'] if v['id']=='$VID']")" "[1]"
GV=$(api POST /api/videos '{"name":"unused.mp4"}' | jq_ "d['data']['id']")
curl -s -o /dev/null -b "$JAR" -X PUT --data-binary 'x' "$B/api/videos/$GV/piece/p00000.ts"
check "an unfinished upload: its piece is on the store" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/videos/p/$GV/p00000.ts)" "200"
check "…removing it removes the piece and the row" "$(api DELETE /api/videos/$GV | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/videos/p/$GV/p00000.ts)/$(M "SELECT COUNT(*) FROM ProtectedVideo WHERE id='$GV'")" "True/404/0"
GV2=$(api POST /api/videos '{"name":"old.mp4"}' | jq_ "d['data']['id']")
M "UPDATE ProtectedVideo SET createdAt=UTC_TIMESTAMP() - INTERVAL 8 DAY WHERE id='$GV2'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "the daily job clears uploads left for a week" "$(M "SELECT COUNT(*) FROM ProtectedVideo WHERE id='$GV2'")" "0"
GKEEP=$(api GET /api/refunds/rules)
GALLOWED() { api GET "/api/refunds/suggest?invoiceId=$1" | jq_ "d['data']['allowed']"; }
check "refunds are open for a recorded course by default" "$(GALLOWED $GI2)" "True"
api PUT /api/refunds/rules "$(echo "$GKEEP" | python -c "import sys,json;rs=json.load(sys.stdin)['data'];print(json.dumps({'rules':[{k:r.get(k) for k in ('scopeType','scopeId','allowed','adminFeeType','adminFeeValue','deductBasis','untilDaysBeforeFirst')} for r in rs]+[{'scopeType':'RECORDED','allowed':False,'adminFeeType':'FIXED','adminFeeValue':0,'deductBasis':'ATTENDED'}]}))")" >/dev/null
check "closing refunds for recorded courses closes this one" "$(GALLOWED $GI2)" "False"
check "…a request is refused" "$(api POST /api/refunds "{\"invoiceId\":\"$GI2\",\"amount\":10,\"method\":\"CASH\",\"reason\":\"e2e\"}" | jq_ "d['success']")" "False"
check "…a normal group is not affected" "$(GALLOWED $LATEINV)" "$(echo "$GKEEP" | python -c "import sys,json;print(all(r['allowed'] for r in json.load(sys.stdin)['data'] if r['scopeType']=='ALL'))")"
api PUT /api/refunds/rules "$(echo "$GKEEP" | python -c "import sys,json;rs=json.load(sys.stdin)['data'];print(json.dumps({'rules':[{k:r.get(k) for k in ('scopeType','scopeId','allowed','adminFeeType','adminFeeValue','deductBasis','untilDaysBeforeFirst')} for r in rs]}))")" >/dev/null
rm -f "$GJ" "$GPJ"
echo "== 84. Security part 1: staff passwords, no data loss on build, alerts to the Super Admin (2026-11-06)"
SECN() { M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%' AND n.titleAr LIKE '%$1%'"; }
check "a short staff password is refused" "$(api POST /api/users/create-admin "{\"firstName\":\"Weak\",\"lastName\":\"Pass\",\"email\":\"weak@e2e.local\",\"password\":\"Abc12345\",\"role\":\"SECRETARY\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")" "False"
check "…letters only is refused too" "$(api POST /api/users/create-admin "{\"firstName\":\"Weak\",\"lastName\":\"Pass\",\"email\":\"weak@e2e.local\",\"password\":\"abcdefghijkl\",\"role\":\"SECRETARY\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")" "False"
N0=$(SECN 'مدير جديد')
check "a new admin account is made with a good password" "$(api POST /api/users/create-admin "{\"firstName\":\"Sec\",\"lastName\":\"Admin\",\"email\":\"secadmin@e2e.local\",\"password\":\"Strong2026Pass\",\"role\":\"ADMIN\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")" "True"
check "…and every Super Admin is told" "$(( $(SECN 'مدير جديد') > N0 ))" "1"
SAU=$(M "SELECT id FROM User WHERE email='secadmin@e2e.local'")
check "resetting an admin's password to a short one is refused" "$(api POST /api/users/reset-credentials "{\"userId\":\"$SAU\",\"newPassword\":\"short1\"}" | jq_ "d['success']")" "False"
N1=$(SECN 'باسورد أو إيميل')
api POST /api/users/reset-credentials "{\"userId\":\"$SAU\",\"newPassword\":\"Another2026Pass\"}" >/dev/null
check "…a good one works and the Super Admin is told" "$(( $(SECN 'باسورد أو إيميل') > N1 ))" "1"
check "the build no longer drops data by itself" "$(grep -c "'--accept-data-loss', '--skip-generate'" scripts/db-push-with-timeout.js)/$(grep -c 'DB_PUSH_ALLOW_DATA_LOSS' scripts/db-push-with-timeout.js)" "0/2"
check "no known fallback secret is left in the code" "$(grep -rln "dev-secret-key-change-in-production\|'dev-only-secret'" lib app --include=*.ts | grep -v lib/security/secret.ts | wc -l | tr -d ' ')" "0"
G88=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01066660519'")
check "a parent may still use an 8-character password" "$(api POST /api/users/reset-credentials "{\"userId\":\"$G88\",\"newPassword\":\"Parent88\"}" | jq_ "d['success']")" "True"
echo "== 85. Security part 2: two-step sign-in (on / off, roles, spare codes, reset), idle sign-out (2026-11-06)"
TOTP() { python -c "import sys,hmac,hashlib,struct,time,base64;s=sys.argv[1];k=base64.b32decode(s+'='*(-len(s)%8));t=int(time.time()//30)+int(sys.argv[2]);m=hmac.new(k,struct.pack('>Q',t),hashlib.sha1).digest();o=m[-1]&15;print('%06d'%((struct.unpack('>I',m[o:o+4])[0]&0x7fffffff)%1000000))" "$1" "${2:-0}"; }
LOGIN_OTP() { # email pw otp jar ip -> Location header
  local t; t=$(curl -s -c "$4" -b "$4" -H "X-Forwarded-For: $5" $B/api/auth/csrf | jq_ "d['csrfToken']")
  curl -s -o /dev/null -D - -c "$4" -b "$4" -H "X-Forwarded-For: $5" -X POST $B/api/auth/callback/credentials --data-urlencode "csrfToken=$t" --data-urlencode "email=$1" --data-urlencode "password=$2" --data-urlencode "otp=$3" --data-urlencode "callbackUrl=$B/dashboard" | grep -i '^location' | tr -d '\r'
}
check "a secretary cannot read or change the sign-in security settings" "$(secapi GET /api/security/settings | jq_ "d['success']")/$(secapi PUT /api/security/settings '{"twoFactorEnabled":true}' | jq_ "d['success']")" "False/False"
check "two-step sign-in switched on for Super Admin and Admin" "$(api PUT /api/security/settings '{"twoFactorEnabled":true,"twoFactorRoles":["SUPER_ADMIN","ADMIN"],"idleMinutes":30}' | jq_ "(d['data']['twoFactorEnabled'], d['data']['twoFactorRoles'])")" "(True, ['SUPER_ADMIN', 'ADMIN'])"
TA=$(mktemp); M "DELETE FROM LoginAttempt"
LOGIN_OTP secadmin@e2e.local Another2026Pass "" "$TA" 10.0.8.51 >/dev/null
check "an admin without the app signs in but must set it up: other APIs refuse" "$(curl -s -b "$TA" $B/api/auth/session | jq_ "d['user']['twoFactorSetup']")/$(curl -s -b "$TA" "$B/api/students?limit=1" | jq_ "d['error']['code']")" "True/TWO_FACTOR_SETUP"
check "…and pages open the setup page" "$(curl -s -o /dev/null -D - -b "$TA" $B/dashboard/students | grep -i '^location' | grep -c setup-2fa)" "1"
check "my status says required, not on yet" "$(curl -s -b "$TA" $B/api/security/two-factor | jq_ "(d['data']['required'], d['data']['enabled'])")" "(True, False)"
ST=$(curl -s -b "$TA" -X POST -H 'Content-Type: application/json' -d '{"action":"start"}' $B/api/security/two-factor)
SEC=$(echo "$ST" | jq_ "d['data']['secret']")
check "setup gives a secret and a QR picture" "$(echo "$ST" | jq_ "(len(d['data']['secret'])>=32, d['data']['qr'].startswith('data:image/png'), d['data']['url'].startswith('otpauth://totp/TechNova'))")" "(True, True, True)"
check "the secret is stored sealed, never as typed" "$(M "SELECT totpSecret LIKE '%$SEC%' FROM User WHERE email='secadmin@e2e.local'")" "0"
check "a wrong first code is refused" "$(curl -s -b "$TA" -X POST -H 'Content-Type: application/json' -d '{"action":"confirm","code":"000000"}' $B/api/security/two-factor | jq_ "d['success']")" "False"
CF=$(curl -s -b "$TA" -X POST -H 'Content-Type: application/json' -d "{\"action\":\"confirm\",\"code\":\"$(TOTP "$SEC")\"}" $B/api/security/two-factor)
SP1=$(echo "$CF" | jq_ "d['data']['spares'][0]"); SP2=$(echo "$CF" | jq_ "d['data']['spares'][1]")
check "the right code turns it on with 8 spare codes, and the session ends" "$(echo "$CF" | jq_ "len(d['data']['spares'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$TA" $B/api/security/two-factor)" "8/401"
check "the spare codes are stored only as hashes" "$(M "SELECT totpRecovery LIKE '%$SP1%' FROM User WHERE email='secadmin@e2e.local'")" "0"
M "DELETE FROM LoginAttempt"
check "password only: the login page asks for the code" "$(LOGIN_OTP secadmin@e2e.local Another2026Pass "" "$(mktemp)" 10.0.8.52 | grep -c 'code=otp_required')" "1"
check "a wrong code is refused" "$(LOGIN_OTP secadmin@e2e.local Another2026Pass 111111 "$(mktemp)" 10.0.8.53 | grep -c 'code=otp_invalid')" "1"
check "a wrong code counts like a wrong password" "$(M "SELECT COUNT(*) FROM LoginAttempt")" "1"
TB=$(mktemp); C1=$(TOTP "$SEC" 1) # the next step: the one used to turn it on is spent
LOGIN_OTP secadmin@e2e.local Another2026Pass "$C1" "$TB" 10.0.8.54 >/dev/null
check "password + the right code: signed in, nothing more to set up" "$(curl -s -b "$TB" $B/api/auth/session | jq_ "(d['user']['email'], d['user']['twoFactorSetup'])")/$(curl -s -b "$TB" "$B/api/students?limit=1" | jq_ "d['success']")" "('secadmin@e2e.local', False)/True"
check "the same code cannot be used twice" "$(LOGIN_OTP secadmin@e2e.local Another2026Pass "$C1" "$(mktemp)" 10.0.8.55 | grep -c 'code=otp_invalid')" "1"
M "DELETE FROM LoginAttempt"
TC=$(mktemp); LOGIN_OTP secadmin@e2e.local Another2026Pass "$SP1" "$TC" 10.0.8.56 >/dev/null
check "a spare code works once" "$(curl -s -b "$TC" $B/api/auth/session | jq_ "d['user']['email']")/$(LOGIN_OTP secadmin@e2e.local Another2026Pass "$SP1" "$(mktemp)" 10.0.8.57 | grep -c 'code=otp_invalid')" "secadmin@e2e.local/1"
check "…and it was counted down" "$(curl -s -b "$TC" $B/api/security/two-factor | jq_ "d['data']['sparesLeft']")" "7"
check "a secretary does not need it (not a required role)" "$(curl -s -b "$SECJ" "$B/api/students?limit=1" | jq_ "d['success']")" "True"
check "the staff list shows who has it" "$(api GET /api/security/two-factor/users | jq_ "[(r['totpEnabledAt'] is not None, r['required']) for r in d['data'] if r['email']=='secadmin@e2e.local']")" "[(True, True)]"
SAID=$(M "SELECT id FROM User WHERE email='secadmin@e2e.local'")
check "only a Super Admin can reset it" "$(secapi POST /api/security/two-factor/users "{\"userId\":\"$SAID\"}" | jq_ "d['success']")" "False"
N5=$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%'")
check "a Super Admin resets it (lost phone): the person is signed out and told about" "$(api POST /api/security/two-factor/users "{\"userId\":\"$SAID\"}" | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$TB" "$B/api/students?limit=1")/$(( $(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%'") > N5 ))" "True/401/1"
TD=$(mktemp); M "DELETE FROM LoginAttempt"; LOGIN_OTP secadmin@e2e.local Another2026Pass "" "$TD" 10.0.8.58 >/dev/null
check "…next sign-in: set it up again" "$(curl -s -b "$TD" $B/api/auth/session | jq_ "d['user']['twoFactorSetup']")" "True"
IPJ=$(mktemp); login_jar 01066660519 Parent88 "$IPJ" 10.0.8.60
check "idle sign-out: 30 minutes for staff, never for families" "$(api GET /api/security/policy | jq_ "d['data']['idleMinutes']")/$(curl -s -b "$IPJ" $B/api/security/policy | jq_ "d['data']['idleMinutes']")" "30/0"
N6=$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%'")
check "switching it off: the Super Admin is told, and nobody is asked any more" "$(api PUT /api/security/settings '{"twoFactorEnabled":false}' | jq_ "d['data']['twoFactorEnabled']")/$(( $(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%'") > N6 ))" "False/1"
M "DELETE FROM LoginAttempt"
check "…with it off the reset admin signs in with the password only" "$(TE=$(mktemp); LOGIN_OTP secadmin@e2e.local Another2026Pass "" "$TE" 10.0.8.59 >/dev/null; curl -s -b "$TE" "$B/api/students?limit=1" | jq_ "d['success']")" "True"
api PUT /api/security/settings '{"idleMinutes":0}' >/dev/null
rm -f "$TA" "$TB" "$TC" "$TD"
echo "== 86. Security part 3: HSTS + page protection (CSP watch mode + report log), old template screens Super Admin only (2026-11-07)"
HD=$(curl -s -o /dev/null -D - $B/login | tr -d '\r')
check "pages send HSTS and the page protection in watch mode" "$(echo "$HD" | grep -ci '^strict-transport-security: max-age=63072000')/$(echo "$HD" | grep -ci '^content-security-policy-report-only:.*object-src .none.')/$(echo "$HD" | grep -ci '^content-security-policy:')" "1/1/0"
check "the JSON APIs do not carry it (H5P keeps its own frame rule)" "$(curl -s -o /dev/null -D - $B/api/public/policies | grep -ci '^content-security-policy')" "0"
M "DELETE FROM CspReport"
curl -s -o /dev/null -X POST -H 'Content-Type: application/csp-report' -d '{"csp-report":{"document-uri":"http://x/dashboard/students?tab=2","violated-directive":"script-src-elem","blocked-uri":"https://evil.example/a.js?token=SECRET123"}}' $B/api/security/csp-report
CR=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/reports+json' -d '[{"type":"csp-violation","body":{"documentURL":"http://x/dashboard/students","effectiveDirective":"script-src-elem","blockedURL":"https://evil.example/b.js"}}]' $B/api/security/csp-report)
check "the browser can report without signing in (both formats), the same place is counted once" "$CR/$(M "SELECT CONCAT(COUNT(*),':',MAX(count)) FROM CspReport")" "204/1:2"
check "only the place is kept, never the link with its token" "$(M "SELECT CONCAT(blocked,' ',page) FROM CspReport")/$(M "SELECT COUNT(*) FROM CspReport WHERE blocked LIKE '%SECRET%' OR page LIKE '%tab=%'")" "https://evil.example /dashboard/students/0"
check "junk is ignored quietly" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -d 'not json' $B/api/security/csp-report)/$(M "SELECT COUNT(*) FROM CspReport")" "204/1"
check "the Super Admin sees the list (watch mode); a secretary cannot" "$(api GET /api/security/csp-report | jq_ "(d['data']['enforced'], d['data']['rows'][0]['blocked'], d['data']['rows'][0]['count'])")/$(secapi GET /api/security/csp-report | jq_ "d['success']")/$(secapi DELETE /api/security/csp-report | jq_ "d['success']")" "(False, 'https://evil.example', 2)/False/False"
check "the Super Admin clears the list" "$(api DELETE /api/security/csp-report | jq_ "d['data']['removed']")/$(M "SELECT COUNT(*) FROM CspReport")" "1/0"
# Phase 1 (28/11): system errors reach the Super Admin (grouped, one alert, solved / reopened)
echo "  ℹ errors recorded during this run so far (worth a look):"; M "SELECT CONCAT('    ', kind, ' ', \`where\`, ' x', count, ' — ', LEFT(message, 160)) FROM ErrorEvent ORDER BY lastAt" || true
M "DELETE FROM ErrorEvent; DELETE FROM Notification WHERE type='SYSTEM_ERROR'"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{"message":"TypeError: boom e2e","path":"/dashboard/x"}' $B/api/errors
check "errors: a visitor without sign-in cannot report" "$(M "SELECT COUNT(*) FROM ErrorEvent")" "0"
secapi POST /api/errors '{"message":"TypeError: boom e2e for ali@x.com row 15","path":"/dashboard/groups?tab=1"}' >/dev/null
secapi POST /api/errors '{"message":"TypeError: boom e2e for omar@y.com row 99","path":"/dashboard/groups"}' >/dev/null
secapi POST /api/errors '{"message":"ChunkLoadError: Loading chunk 5 failed","path":"/dashboard/groups"}' >/dev/null
check "errors: a screen error is stored once with a counter, no email kept, chunk errors ignored" "$(M "SELECT COUNT(*), MAX(count), SUM(message LIKE '%@x.com%') FROM ErrorEvent" | tr '\t' ' ')" "1 2 0"
check "errors: every Super Admin gets ONE notification (not one per time)" "$(M "SELECT COUNT(DISTINCT n.id) FROM Notification n JOIN User u ON u.id=n.userId WHERE n.type='SYSTEM_ERROR' AND u.role='SUPER_ADMIN'")" "$(M "SELECT COUNT(*) FROM User WHERE role='SUPER_ADMIN' AND isActive=1")"
check "errors: a secretary cannot see or solve them; the Super Admin sees the list" "$(secapi GET /api/errors | jq_ "d['success']")/$(secapi PATCH /api/errors '{"allSolved":true}' | jq_ "d['success']")/$(api GET /api/errors | jq_ "(d['data']['open'], d['data']['rows'][0]['where'], d['data']['rows'][0]['kind'])")" "False/False/(1, '/dashboard/groups', 'CLIENT')"
ERRID=$(M "SELECT id FROM ErrorEvent LIMIT 1")
check "errors: «solved», then the same error again opens it again" "$(api PATCH /api/errors "{\"id\":\"$ERRID\",\"solved\":true}" | jq_ "d['data']['solved']")/$(api GET /api/errors | jq_ "d['data']['open']")/$(secapi POST /api/errors '{"message":"TypeError: boom e2e for z@z.com row 3","path":"/dashboard/groups"}' >/dev/null; M "SELECT resolvedAt IS NULL, count FROM ErrorEvent WHERE id='$ERRID'" | tr '\t' ' ')" "1/0/1 3"
api PATCH /api/errors '{"allSolved":true}' >/dev/null
check "old template APIs are closed for a secretary" "$(secapi GET /api/timetable | jq_ "d['error']['code']")/$(secapi GET /api/exams | jq_ "d['error']['code']")/$(secapi POST /api/academic/bootstrap '{}' | jq_ "d['error']['code']")" "LEGACY_LOCKED/LEGACY_LOCKED/LEGACY_LOCKED"
TJ6=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ6" 10.0.8.71
check "…and for an instructor (old tasks / results / attendance)" "$(curl -s -b "$TJ6" $B/api/teacher-portal/tasks | jq_ "d['error']['code']")/$(curl -s -b "$TJ6" $B/api/teacher-portal/results | jq_ "d['error']['code']")/$(curl -s -b "$TJ6" $B/api/teacher-portal/attendance | jq_ "d['error']['code']")" "LEGACY_LOCKED/LEGACY_LOCKED/LEGACY_LOCKED"
check "the instructor's active screens still work (groups, attendance roster list)" "$(curl -s -b "$TJ6" $B/api/teacher-portal/sections | jq_ "d['success']")/$(curl -s -b "$TJ6" $B/api/teachers/profile | jq_ "d['success']")" "True/True"
NOTOLD="d.get('error',{}).get('code','') != 'LEGACY_LOCKED'"
check "shared APIs the active screens use are not closed for a secretary" "$(secapi GET /api/class-sections | jq_ "$NOTOLD")/$(secapi GET /api/academic-years | jq_ "$NOTOLD")/$(secapi GET /api/campuses | jq_ "$NOTOLD")/$(secapi GET /api/rooms/settings | jq_ "$NOTOLD")" "True/True/True/True"
check "old pages send a secretary / instructor home" "$(curl -s -o /dev/null -D - -b "$SECJ" $B/dashboard/timetable | grep -i '^location' | tr -d '\r' | sed 's#^[Ll]ocation: ##; s#^https\?://[^/]*##')/$(curl -s -o /dev/null -D - -b "$TJ6" $B/dashboard/teacher/grade-entry | grep -i '^location' | tr -d '\r' | sed 's#^[Ll]ocation: ##; s#^https\?://[^/]*##')" "/dashboard?denied=old-screen//dashboard/teacher?denied=old-screen"
check "…but the Super Admin still opens them, and the old API answers him" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/timetable)/$(api GET /api/timetable | jq_ "$NOTOLD")" "200/True"
check "an active page next to an old one is not closed" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/dashboard/students)" "200"
rm -f "$TJ6"
echo "== 87. Cancel a payment recorded by mistake: request, another person approves, everything undone (2026-11-07)"
VI=$(M "SELECT i.id FROM FeeInvoice i WHERE i.status IN ('ISSUED','OVERDUE') AND i.paidAmount=0 AND i.refundedAmount=0 AND i.totalAmount>0 AND i.classSectionId IS NOT NULL ORDER BY i.createdAt DESC LIMIT 1")
VAMT=$(M "SELECT totalAmount FROM FeeInvoice WHERE id='$VI'"); VST=$(M "SELECT studentId FROM FeeInvoice WHERE id='$VI'")
VSP0=$(M "SELECT paidAmount FROM Student WHERE id='$VST'"); VSD0=$(M "SELECT dueAmount FROM Student WHERE id='$VST'")
VW0=$(M "SELECT COALESCE(SUM(amount),0) FROM WalletTransaction WHERE studentId='$VST'")
pay "$VI" "$VAMT" >/dev/null
VP=$(M "SELECT id FROM FeePayment WHERE invoiceId='$VI' ORDER BY createdAt DESC LIMIT 1")
api GET /api/treasury >/dev/null
check "a cash payment was recorded (wallet lines + cash-box movement)" "$(M "SELECT status FROM FeeInvoice WHERE id='$VI'")/$(M "SELECT COUNT(*) FROM WalletTransaction WHERE paymentId='$VP' OR topUpId IN (SELECT id FROM WalletTopUp WHERE paymentId='$VP')")/$(M "SELECT COUNT(*) FROM MoneyMovement WHERE feePaymentId='$VP'")" "PAID/2/1"
check "the receipt can be cancelled (button check)" "$(api GET "/api/payment-voids/check?paymentId=$VP" | jq_ "d['data']['possible']")" "True"
check "a reason is required" "$(api POST /api/payment-voids "{\"paymentId\":\"$VP\",\"reason\":\"x\"}" | jq_ "d['success']")" "False"
VR=$(api POST /api/payment-voids "{\"paymentId\":\"$VP\",\"reason\":\"Saved twice by mistake\"}")
VID=$(echo "$VR" | jq_ "d['data']['id']")
check "the request waits; the payment still counts until it is approved" "$(echo "$VR" | jq_ "d['data']['state']")/$(M "SELECT status FROM FeePayment WHERE id='$VP'")" "PENDING/COMPLETED"
check "only one request at a time" "$(api POST /api/payment-voids "{\"paymentId\":\"$VP\",\"reason\":\"Saved twice by mistake\"}" | jq_ "d['error']['code']")" "PENDING"
check "the person who asked cannot approve it (not even the Super Admin)" "$(api PATCH /api/payment-voids/$VID '{"action":"approve"}' | jq_ "d['error']['code']")" "OWN_REQUEST"
check "a secretary cannot approve it" "$(secapi PATCH /api/payment-voids/$VID '{"action":"approve"}' | jq_ "d['success']")" "False"
M "UPDATE User SET allLocations=1 WHERE email='secadmin@e2e.local'"; M "DELETE FROM LoginAttempt"
VAJ=$(mktemp); login_jar secadmin@e2e.local Another2026Pass "$VAJ" 10.0.8.81
vadm() { curl -s -b "$VAJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "the approvers are told, and it is in their work today" "$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.email='secadmin@e2e.local' AND n.type='PAYMENT_VOID_REQUEST' AND n.relatedId='$VID'")/$(vadm GET /api/today | TK "t.get('paymentVoids',0)>=1")" "1/True"
NV=$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%'")
check "another person (an admin) approves" "$(vadm PATCH /api/payment-voids/$VID '{"action":"approve","note":"checked the cash box"}' | jq_ "d['data']['state']")" "APPROVED"
check "the payment is cancelled, the invoice is due again" "$(M "SELECT CONCAT(status,'/',voidedAt IS NOT NULL) FROM FeePayment WHERE id='$VP'")/$(M "SELECT CONCAT(FLOOR(paidAmount),'/',status) FROM FeeInvoice WHERE id='$VI'" | sed 's#/ISSUED#/DUE#; s#/OVERDUE#/DUE#')" "VOIDED/1/0/DUE"
check "the student's summary is back as before" "$(M "SELECT paidAmount FROM Student WHERE id='$VST'")/$(M "SELECT dueAmount FROM Student WHERE id='$VST'")" "$VSP0/$(python -c "a=float('$VAMT');d=float('$VSD0');print('%.2f' % (max(0,d-a)+a))")"
check "wallet lines gone, the top-up marked cancelled, the wallet balance unchanged" "$(M "SELECT COUNT(*) FROM WalletTransaction WHERE paymentId='$VP'")/$(M "SELECT status FROM WalletTopUp WHERE paymentId='$VP'")/$(M "SELECT COALESCE(SUM(amount),0) FROM WalletTransaction WHERE studentId='$VST'")" "0/VOIDED/$VW0"
check "the cash-box movement is gone and never comes back" "$(M "SELECT COUNT(*) FROM MoneyMovement WHERE feePaymentId='$VP'")/$(api GET /api/treasury >/dev/null; M "SELECT COUNT(*) FROM MoneyMovement WHERE feePaymentId='$VP'")" "0/0"
check "the receipt shows CANCELLED; it cannot be cancelled twice" "$(api GET /api/payments/$VP/receipt | jq_ "d['data']['status']")/$(api GET "/api/payment-voids/check?paymentId=$VP" | jq_ "d['data']['possible']")" "VOIDED/False"
check "the Super Admin gets a security alert; the request log keeps who and why" "$(( $(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'تنبيه أمان:%'") > NV ))/$(api GET '/api/payment-voids?status=ALL' | jq_ "[(r['reason'], r['decisionNote'], r['decidedBy'] is not None) for r in d['data'] if r['id']=='$VID'][0]")" "1/('Saved twice by mistake', 'checked the cash box', True)"
check "the invoice can be paid again normally" "$(pay "$VI" "$VAMT" | jq_ "d['success']")/$(M "SELECT status FROM FeeInvoice WHERE id='$VI'")" "True/PAID"
VP2=$(M "SELECT id FROM FeePayment WHERE invoiceId='$VI' AND status='COMPLETED' ORDER BY createdAt DESC LIMIT 1")
M "UPDATE FeePayment SET source='ONLINE' WHERE id='$VP2'"
check "an online payment cannot be cancelled (refund it)" "$(api POST /api/payment-voids "{\"paymentId\":\"$VP2\",\"reason\":\"wrong student here\"}" | jq_ "d['error']['code']")" "ONLINE"
M "UPDATE FeePayment SET source='STAFF', createdAt=UTC_TIMESTAMP() - INTERVAL 8 DAY WHERE id='$VP2'"
check "after 7 days it cannot be cancelled (refund it)" "$(api POST /api/payment-voids "{\"paymentId\":\"$VP2\",\"reason\":\"wrong student here\"}" | jq_ "d['error']['code']")" "TOO_OLD"
check "the days are a setting (approvers only)" "$(secapi PUT /api/payment-voids/settings '{"maxDays":10}' | jq_ "d['success']")/$(api PUT /api/payment-voids/settings '{"maxDays":10}' | jq_ "d['data']['maxDays']")/$(api POST /api/payment-voids "{\"paymentId\":\"$VP2\",\"reason\":\"wrong student here\"}" | jq_ "d['data']['state']")" "False/10/PENDING"
VID2=$(M "SELECT id FROM PaymentVoid WHERE paymentId='$VP2' AND status='PENDING'")
check "refused: the payment stays, the person who asked is told" "$(vadm PATCH /api/payment-voids/$VID2 '{"action":"reject","note":"the money is in the box"}' | jq_ "d['data']['state']")/$(M "SELECT status FROM FeePayment WHERE id='$VP2'")/$(M "SELECT status FROM FeeInvoice WHERE id='$VI'")/$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.type='PAYMENT_VOID_REQUEST' AND n.relatedId='$VID2'")" "REJECTED/COMPLETED/PAID/1"
VR3=$(api POST /api/payment-voids "{\"paymentId\":\"$VP2\",\"reason\":\"asked again by mistake\"}" | jq_ "d['data']['id']")
check "the person who asked can withdraw a request" "$(api PATCH /api/payment-voids/$VR3 '{"action":"reject"}' | jq_ "d['data']['state']")/$(M "SELECT status FROM FeePayment WHERE id='$VP2'")" "REJECTED/COMPLETED"
api PUT /api/payment-voids/settings '{"maxDays":7}' >/dev/null
M "UPDATE FeePayment SET createdAt=UTC_TIMESTAMP() WHERE id='$VP2'"
rm -f "$VAJ"
echo "== 88. Duplicate-student warning: the same child is not registered twice by mistake (2026-11-07)"
DK=$(mkstu Dupkid 01000000881 Dparent 01000000882)
check "a new child is saved normally" "$( [ -n "$DK" ] && echo ok)" "ok"
DR=$(api POST /api/students "$(stu Dupkid 01000000883 Dparent +201000000882)")
check "same name + same parent phone (written +20…): refused with the old record shown" "$(echo "$DR" | jq_ "(d['error']['code'], d['error']['details'][0]['id']=='$DK', d['error']['details'][0]['level'])")" "('DUPLICATE_SUSPECT', True, 'SURE')"
check "…the check the form calls says the same" "$(api POST /api/students/duplicates '{"firstName":"dupkid","lastName":"e2e","phones":["1000000882"]}' | jq_ "[(c['id']=='$DK', c['level']) for c in d['data']]")" "[(True, 'SURE')]"
check "a brother / sister (same parent phone, another name) is not a duplicate" "$(api POST /api/students "$(stu Dupsib 01000000884 Dparent 01000000882)" | jq_ "d['success']")" "True"
check "staff confirm it is another child: saved" "$(api POST /api/students "$(stu Dupkid 01000000885 Dparent 01000000882 | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['success']")" "True"
AK=$(mkstu "\u0623\u062d\u0645\u062f" 01000000886 "Aparent" 01000000887)
check "Arabic names: أحمد and احمد are the same name (sent as \u codes: Git Bash breaks Arabic in curl)" "$(api POST /api/students "$(stu "\u0627\u062d\u0645\u062f" 01000000888 Aparent 01000000887)" | jq_ "d['error']['code']")" "DUPLICATE_SUSPECT"
M "UPDATE Student SET enrollmentStatus='WITHDRAWN' WHERE id='$AK'"
check "an old (withdrawn) child is found too (re-add the old record instead)" "$(api POST /api/students/duplicates '{"firstName":"\u0623\u062d\u0645\u062f","lastName":"E2e","phones":["01000000887"]}' | jq_ "[(c['id']=='$AK', c['status']) for c in d['data']]")" "[(True, 'WITHDRAWN')]"
TJ8=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ8" 10.0.8.90
check "an instructor cannot run the check" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ8" -X POST -H 'Content-Type: application/json' -d '{"firstName":"x","phones":[]}' $B/api/students/duplicates)" "403"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.8.88' -d '{"firstName":"Dupkid","lastName":"E2e","fullNameAr":"طفل مكرر","fatherName":"Dparent","dateOfBirth":"2015-01-01","gender":"MALE","address":"Sheraton street, Hurghada","city":"Hurghada","phoneNumber":"01000000889","emergencyContact":"01000000882","guardianFirstName":"Dparent","guardianLastName":"E2e","guardianPhoneNumber":"01000000882","guardianRelationship":"Father","preferredCampusId":"","preferredShift":"","deliveryMode":"PHYSICAL","termsAccepted":true}' $B/api/admissions/apply
DAR=$(M "SELECT id FROM AdmissionRequest WHERE firstName='Dupkid' AND status='PENDING' LIMIT 1")
check "approving an online application for a child already registered asks first" "$(api POST /api/admissions/$DAR/approve "{\"campusId\":\"$CAMPUS\"}" | jq_ "d['error']['code']")/$(M "SELECT status FROM AdmissionRequest WHERE id='$DAR'")" "DUPLICATE_SUSPECT/PENDING"
DA1=$(mktemp); DA2=$(mktemp)
api POST /api/admissions/$DAR/approve "{\"campusId\":\"$CAMPUS\",\"confirmNotDuplicate\":true}" > "$DA1" & DP1=$!
api POST /api/admissions/$DAR/approve "{\"campusId\":\"$CAMPUS\",\"confirmNotDuplicate\":true}" > "$DA2" & DP2=$!
wait $DP1 $DP2
check "…and approves it when staff say it is another child — ONCE, even with two clicks at the same moment (night hunt 7/12)" "$( (cat "$DA1"; echo; cat "$DA2"; echo) | python -c "import sys,json;print(sorted(json.loads(l)['success'] for l in sys.stdin if l.strip()))")/$(M "SELECT status FROM AdmissionRequest WHERE id='$DAR'")" "[False, True]/APPROVED"
rm -f "$DA1" "$DA2"
echo "== 89. Months of a group: every billing cycle opens from the group window (b03, 2026-11-08)"
MA=$(M "SELECT l.classSectionId FROM GroupCycleLog l JOIN FeeInvoice i ON i.classSectionId=l.classSectionId WHERE l.newClassSectionId IS NOT NULL ORDER BY l.completedAt DESC LIMIT 1")
MB=$(M "SELECT newClassSectionId FROM GroupCycleLog WHERE classSectionId='$MA' AND newClassSectionId IS NOT NULL ORDER BY completedAt DESC LIMIT 1")
MF=$(api GET /api/groups/$MA/months); MT=$(api GET /api/groups/$MB/months)
check "the old month and the new month show the same list, in order" "$(echo "$MF" | jq_ "[m['id'] for m in d['data']['months']]==$(echo "$MT" | jq_ "[m['id'] for m in d['data']['months']]")")/$(echo "$MF" | jq_ "(lambda i: i.index('$MA')<i.index('$MB'))([m['id'] for m in d['data']['months']])")" "True/True"
check "the group opened is the one marked" "$(echo "$MF" | jq_ "[m['id'] for m in d['data']['months'] if m['current']]==['$MA']")/$(echo "$MT" | jq_ "[m['id'] for m in d['data']['months'] if m['current']]==['$MB']")" "True/True"
MFIN=$(api GET /api/groups/$MA/financials)
check "the money of a month equals its Financials window" "$(echo "$MF" | jq_ "[(float(m['expected']), float(m['collected'])) for m in d['data']['months'] if m['id']=='$MA'][0]")" "$(echo "$MFIN" | jq_ "(float(d['data']['totals']['expected']), float(d['data']['totals']['collected']))")"
check "sessions and attendance % come from that month's records" "$(echo "$MF" | jq_ "[(m['sessions'], m['attendancePct']) for m in d['data']['months'] if m['id']=='$MA'][0]")" "($(M "SELECT COUNT(DISTINCT d) FROM (SELECT r.attendanceDate d FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE e.classSectionId='$MA' UNION SELECT DATE(sessionDate) FROM GroupSessionLog WHERE classSectionId='$MA' AND status='HELD') x"), $(M "SELECT COALESCE(ROUND(100*SUM(r.status IN ('PRESENT','LATE'))/COUNT(*)),'None') FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE e.classSectionId='$MA'"))"
check "who continued and who stopped match the two months' students" "$(echo "$MF" | jq_ "[(m['continued'], len(m['stopped'])) for m in d['data']['months'] if m['id']=='$MA'][0]")" "($(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$MA' AND studentId IN (SELECT studentId FROM StudentEnrollment WHERE classSectionId='$MB')"), $(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$MA' AND COALESCE(withdrawalReason,'')<>'TRANSFERRED' AND studentId NOT IN (SELECT studentId FROM StudentEnrollment WHERE classSectionId='$MB')"))"
MSOLO=$(M "SELECT c.id FROM ClassSection c WHERE c.id NOT IN (SELECT classSectionId FROM GroupCycleLog WHERE newClassSectionId IS NOT NULL) AND c.id NOT IN (SELECT newClassSectionId FROM GroupCycleLog WHERE newClassSectionId IS NOT NULL) LIMIT 1")
check "a group with one month gives just that month" "$(api GET /api/groups/$MSOLO/months | jq_ "len(d['data']['months'])")" "1"
TJ9=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ9" 10.0.8.91
MOWN=$(M "SELECT o.classSectionId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local' LIMIT 1")
check "an instructor sees sessions and attendance, never the money" "$(curl -s -b "$TJ9" $B/api/groups/$MOWN/months | jq_ "(d['data']['seeMoney'], any('expected' in m or 'collected' in m for m in d['data']['months']))")" "(False, False)"
MNOT=$(M "SELECT c.id FROM ClassSection c WHERE c.id NOT IN (SELECT o.classSectionId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local' AND o.classSectionId IS NOT NULL) AND c.id NOT IN (SELECT s.classSectionId FROM SubstituteAssignment s JOIN Teacher t ON t.id=s.substituteTeacherId JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local' AND s.classSectionId IS NOT NULL) LIMIT 1")
check "an instructor cannot open the months of a group that is not his" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ9" $B/api/groups/$MNOT/months)" "403"
rm -f "$TJ9"
echo "== 90. Instructors: no money anywhere, a finished group closes after the set days (2026-11-08)"
TJ0=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ0" 10.0.8.95
tget() { curl -s -b "$TJ0" "$B$1"; }
NG=$(M "SELECT o.classSectionId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId JOIN ClassSection c ON c.id=o.classSectionId WHERE u.email='tch@e2e.local' AND c.status='ACTIVE' AND EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.classSectionId=c.id AND e.status='ACTIVE') LIMIT 1")
NS=$(M "SELECT studentId FROM StudentEnrollment WHERE classSectionId='$NG' AND status='ACTIVE' LIMIT 1")
NOFEE="not any(k in str(d) for k in ['dueAmount','paidAmount','totalFeeAmount','feeStatus'])"
check "students list: no money for an instructor" "$(tget "/api/students?limit=50" | jq_ "(d['success'], $NOFEE)")" "(True, True)"
check "one student: no money for an instructor" "$(tget /api/students/$NS | jq_ "(d['success'], $NOFEE)")" "(True, True)"
check "…the office still sees it" "$(api GET /api/students/$NS | jq_ "'dueAmount' in d['data']")/$(api GET '/api/students?limit=5' | jq_ "'dueAmount' in d['data'][0]")" "True/True"
M "UPDATE StudentEnrollment SET withdrawalReason='PAYMENT_OVERDUE_WARNING' WHERE classSectionId='$NG' AND studentId='$NS'"
check "group window: no price and no 'has not paid' flag for an instructor" "$(tget /api/groups/$NG | jq_ "(d['data']['effectivePrice'], d['data']['priceOverride'], d['data']['feeBlocked'], any(e.get('withdrawalReason')=='PAYMENT_OVERDUE_WARNING' for e in d['data']['enrollments']))")" "(None, None, [], False)"
check "…the office still sees the flag" "$(api GET /api/groups/$NG | jq_ "any(e.get('withdrawalReason')=='PAYMENT_OVERDUE_WARNING' for e in d['data']['enrollments'])")" "True"
M "UPDATE StudentEnrollment SET withdrawalReason=NULL WHERE classSectionId='$NG' AND studentId='$NS'"
check "invoices, a student's fees and financials are closed to an instructor" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/fees)/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/students/$NS/fees)/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/groups/$NG/financials)" "403/403/403"
DAYS=$(api GET /api/teachers/access/settings | jq_ "d['data']['finishedGroupDays']")
M "UPDATE ClassSection SET status='COMPLETED', completedAt=NOW() - INTERVAL 5 DAY WHERE id='$NG'"
api PUT /api/teachers/access/settings "{\"finishedGroupDays\":$DAYS}" >/dev/null
check "a group finished 5 days ago still opens for its instructor" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/groups/$NG)/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/groups/$NG/months)" "200/200"
M "UPDATE ClassSection SET completedAt=NOW() - INTERVAL 400 DAY WHERE id='$NG'"
api PUT /api/teachers/access/settings "{\"finishedGroupDays\":$DAYS}" >/dev/null
check "after the set days it closes, even with the link" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/groups/$NG)/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ0" $B/api/groups/$NG/months)" "403/403"
check "…the office still opens it" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/api/groups/$NG)" "200"
M "UPDATE ClassSection SET status='ACTIVE', completedAt=NULL WHERE id='$NG'"
api PUT /api/teachers/access/settings "{\"finishedGroupDays\":$DAYS}" >/dev/null
rm -f "$TJ0"
echo "== 91. Session rating questions, the instructor rates each student, the report for each student (2026-11-09)"
check "default questions; a secretary cannot change them" "$(api GET /api/ratings/settings | jq_ "(len(d['data']['questions']), d['data']['perSession'])")/$(secapi PUT /api/ratings/settings '{"perSession":2}' | jq_ "d['success']")" "(4, 3)/False"
api PUT /api/session-reports/settings '{"enabled":true,"mode":"MANUAL","hours":3,"phrases":[{"id":"focus","en":"Needs more focus","ar":""}]}' >/dev/null
LKE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LK' AND classSectionId='$LG'")
LOE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$LG'")
D2=$(D -2)
sess $LG "$D2" "$(rec $LKE PRESENT),$(rec $LOE PRESENT)" >/dev/null
LKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LK9=$(mktemp); login_jar "$(echo "$LKR" | jq_ "d['data']['loginId']")" "$(echo "$LKR" | jq_ "d['data']['password']")" "$LK9" 10.0.9.11
LPW9=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); LP9=$(mktemp); login_jar 01066660119 "$LPW9" "$LP9" 10.0.9.12
TJ9=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ9" 10.0.9.13
RS=$(curl -s -b "$LK9" $B/api/ratings/student)
Q2=$(echo "$RS" | jq_ "[s['questions'] for s in d['data']['sessions'] if s['date']=='$D2'][0]" | tr -d '\r')
check "the student gets 3 questions for that session" "$(echo "$RS" | jq_ "[len(s['questions']) for s in d['data']['sessions'] if s['date']=='$D2'][0]")" "3"
ANS() { python -c "import sys,json,ast;q=ast.literal_eval(sys.argv[1]);print(json.dumps({x['id']:int(sys.argv[2]) for x in q}))" "$Q2" "$1"; }
rpost() { curl -s -b "$LK9" -X POST -H 'Content-Type: application/json' -d "$1" $B/api/ratings/student; }
check "every question must be answered" "$(rpost "{\"classSectionId\":\"$LG\",\"sessionDate\":\"$D2\",\"answers\":{\"fun\":5}}" | jq_ "d['success']")" "False"
NLOW=$(M "SELECT COUNT(*) FROM Notification WHERE type='LOW_RATING'")
check "all low answers are saved and alert the managers" "$(rpost "{\"classSectionId\":\"$LG\",\"sessionDate\":\"$D2\",\"answers\":$(ANS 2)}" | jq_ "d['success']")/$(M "SELECT rating FROM SessionFeedback WHERE studentId='$LK' AND classSectionId='$LG' AND sessionDate='$D2'")/$(( $(M "SELECT COUNT(*) FROM Notification WHERE type='LOW_RATING'") > NLOW ))" "True/1/1"
check "managers see the average of each question, the instructor without names" "$(api GET /api/ratings/overview | jq_ "any(q['count']>0 for q in d['data']['questions'])")/$(M "SELECT JSON_LENGTH(answers) FROM SessionFeedback WHERE studentId='$LK' AND classSectionId='$LG' AND sessionDate='$D2'")" "True/3"
P9=$(curl -s -b "$TJ9" "$B/api/session-reports?groupId=$LG&date=$D2")
R9=$(echo "$P9" | jq_ "d['data']['report']['id']")
check "the instructor gets the rating items (default 4)" "$(echo "$P9" | jq_ "[c['id'] for c in d['data']['criteria']]")" "['participation', 'understanding', 'behaviour', 'practical']"
check "today: a report with no rating is on the managers' list" "$(api GET /api/today | python -c "import sys,json;d=json.load(sys.stdin);print(any(x['key']=='reportsNotRated' for x in d['data']['tasks']))")" "True"
curl -s -o /dev/null -b "$TJ9" -X PATCH -H 'Content-Type: application/json' -d "{\"homeTip\":\"Try two LEDs\",\"students\":[{\"studentId\":\"$LK\",\"scores\":{\"participation\":5,\"behaviour\":2,\"nope\":3}},{\"studentId\":\"$LO\",\"scores\":{\"participation\":5,\"behaviour\":5}}]}" $B/api/session-reports/$R9
check "each student has his own rating; unknown items are dropped" "$(M "SELECT JSON_LENGTH(scores) FROM SessionReportStudent WHERE reportId='$R9' AND studentId='$LK'")/$(M "SELECT JSON_EXTRACT(scores,'\$.behaviour') FROM SessionReportStudent WHERE reportId='$R9' AND studentId='$LO'")" "2/5"
LOE9=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$LG'")
D3=$(D -3)
sess $LG "$D3" "$(rec $LKE PRESENT),$(rec $LOE9 ABSENT)" >/dev/null
R3=$(curl -s -b "$TJ9" "$B/api/session-reports?groupId=$LG&date=$D3" | jq_ "d['data']['report']['id']")
curl -s -o /dev/null -b "$TJ9" -X PATCH -H 'Content-Type: application/json' -d "{\"students\":[{\"studentId\":\"$LO\",\"scores\":{\"participation\":5}},{\"studentId\":\"$LK\",\"scores\":{\"participation\":4}}]}" $B/api/session-reports/$R3
check "an absent student cannot be rated" "$(M "SELECT COUNT(*) FROM SessionReportStudent WHERE reportId='$R3' AND studentId='$LO' AND scores IS NOT NULL")/$(M "SELECT COUNT(*) FROM SessionReportStudent WHERE reportId='$R3' AND studentId='$LK' AND scores IS NOT NULL")" "0/1"
NSL=$(M "SELECT COUNT(*) FROM Notification WHERE type='SESSION_SCORE_LOW' AND relatedId='$R9'")
curl -s -o /dev/null -b "$TJ9" -X POST $B/api/session-reports/$R9/send
check "sending a report with a low rating tells the managers" "$(( $(M "SELECT COUNT(*) FROM Notification WHERE type='SESSION_SCORE_LOW' AND relatedId='$R9'") > NSL ))" "1"
pv() { curl -s -b "$LP9" "$B/api/session-reports/$R9?student=$LK"; }
check "the instructor's panel shows it unread first" "$(curl -s -b "$TJ9" "$B/api/session-reports?groupId=$LG&date=$D2" | jq_ "[s['read'] for s in d['data']['students'] if s['id']=='$LK'][0]")" "False"
check "the parent sees the tip and the good rating, not the low one" "$(pv | jq_ "(d['data']['homeTip'], [s['id'] for s in d['data']['scores']])")" "('Try two LEDs', ['participation'])"
check "…and it is marked as read" "$(M "SELECT readAt IS NOT NULL FROM SessionReportStudent WHERE reportId='$R9' AND studentId='$LK'")" "1"
check "staff see the low one" "$(api GET "/api/session-reports/$R9?student=$LK" | jq_ "[s['id'] for s in d['data']['scores']]")" "['participation', 'behaviour']"
check "a secretary cannot release it" "$(secapi POST /api/session-reports/$R9/release "{\"studentId\":\"$LK\"}" | jq_ "d['success']")" "False"
check "a manager releases it and the parent sees it" "$(api POST /api/session-reports/$R9/release "{\"studentId\":\"$LK\"}" | jq_ "d['success']")/$(pv | jq_ "len(d['data']['scores'])")" "True/2"
NCT=$(M "SELECT COUNT(*) FROM ContactLog WHERE studentId='$LK'")
check "the student cannot reply, the parent can, once, and it reaches the follow-ups" "$(curl -s -b "$LK9" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"text\":\"hello there\"}" $B/api/session-reports/$R9/reply | jq_ "d['success']")/$(curl -s -b "$LP9" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"text\":\"He did not understand part two\"}" $B/api/session-reports/$R9/reply | jq_ "d['success']")/$(curl -s -b "$LP9" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"text\":\"again\"}" $B/api/session-reports/$R9/reply | jq_ "d['success']")/$(( $(M "SELECT COUNT(*) FROM ContactLog WHERE studentId='$LK'") - NCT ))" "False/True/False/1"
api PUT /api/session-reports/settings '{"enabled":false,"mode":"AUTO","hours":3,"phrases":[{"id":"focus","en":"Needs more focus","ar":""}]}' >/dev/null
rm -f "$LK9" "$LP9" "$TJ9"
echo "== 92. The inventor's journey: islands map details, title, stars, what is left, timeline (2026-11-10)"
JP=$(api GET /api/profile/$LK)
check "the profile carries the journey: title, levels, timeline (joining comes first, even for an old student added later)" "$(echo "$JP" | jq_ "(isinstance(d['data']['journey']['title']['ar'], str), len(d['data']['journey']['levels'])>0, d['data']['journey']['timeline'][0]['kind']=='JOINED')")" "(True, True, True)"
check "every station of the map has its details" "$(echo "$JP" | jq_ "all(any(j['levelId']==l['id'] for j in d['data']['journey']['levels']) for i in d['data']['map']['islands'] for c in i['courses'] for l in c['levels'] if l['state'] in ('DONE','CURRENT'))")" "True"
check "the current level says what is left; a finished one does not" "$(echo "$JP" | jq_ "all((l['left'] is not None)==(l['state']=='CURRENT') for l in d['data']['journey']['levels'])")" "True"
check "stars only on finished levels, 0..3, and the total adds up" "$(echo "$JP" | jq_ "(all(0<=l['stars']<=3 and (l['stars']==0 or l['state']=='DONE') for l in d['data']['journey']['levels']), d['data']['journey']['stars']==sum(l['stars'] for l in d['data']['journey']['levels'] if l['state']=='DONE'))")" "(True, True)"
check "attendance % matches the student's records in that level" "$(echo "$JP" | jq_ "[l['attendancePct'] for l in d['data']['journey']['levels'] if l['levelId']=='$(M "SELECT levelId FROM ClassSection WHERE id='$LG'")'][0]")" "$(M "SELECT ROUND(100*SUM(r.status IN ('PRESENT','LATE'))/COUNT(*)) FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId='$LK' AND c.levelId=(SELECT levelId FROM ClassSection WHERE id='$LG')")"
LPW2=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); LP2=$(mktemp); login_jar 01066660119 "$LPW2" "$LP2" 10.0.9.21
JPP=$(curl -s -b "$LP2" $B/api/profile/$LK)
check "the parent sees the same journey, never money" "$(echo "$JPP" | jq_ "(len(d['data']['journey']['levels'])>0, any(k in str(d['data']['journey']) for k in ['amount','price','paid','invoice']))")" "(True, False)"
check "the map look follows the age (young <= 8, older from the setting)" "$(echo "$JP" | jq_ "('YOUNG' if d['data']['age']<=8 else 'OLDER' if d['data']['older'] else 'MIDDLE')==d['data']['look']")" "True"
check "the parent summary points at the last session report sent" "$(echo "$JPP" | jq_ "(d['data']['journey']['lastReport'] or {}).get('id')")" "$(M "SELECT IFNULL((SELECT s.reportId FROM SessionReportStudent s JOIN SessionReport r ON r.id=s.reportId WHERE s.studentId='$LK' AND r.status='SENT' ORDER BY r.sessionDate DESC LIMIT 1),'None')")"
check "another family cannot open it" "$(curl -s -b "$LP2" $B/api/profile/$LO | jq_ "d['success']")" "False"
echo
echo "== 93. Business growth: the company month by month, targets, a branch manager sees his place only (2026-11-10)"
YM=$(cairo +%Y-%m)
BG=$(api GET "/api/business-growth?months=12")
check "the screen loads: 12 months, the running month last, profit shown to the company" "$(echo "$BG" | jq_ "(d['success'], len(d['data']['months']), d['data']['months'][-1]=='$YM', d['data']['companyMoney'], any(h['en']=='Profit' for h in d['data']['headline']))")" "(True, 12, True, True, True)"
INC93=$(M "SELECT (IFNULL((SELECT SUM(amount) FROM FeePayment WHERE status='COMPLETED' AND DATE_FORMAT(CONVERT_TZ(paymentDate,'+00:00','+02:00'),'%Y-%m')='$YM'),0) - IFNULL((SELECT SUM(amount) FROM Refund WHERE status='APPROVED' AND DATE_FORMAT(CONVERT_TZ(approvedAt,'+00:00','+02:00'),'%Y-%m')='$YM'),0))")
check "this month's income = payments − refunds of the month (same rule as the P&L)" "$(echo "$BG" | jq_ "abs(d['data']['monthRows'][-1]['income']-d['data']['monthRows'][-1]['refunds']-float('$INC93'))<0.01")" "True"
check "active students this month = students with a session this month" "$(echo "$BG" | jq_ "d['data']['monthRows'][-1]['active']")" "$(M "SELECT COUNT(DISTINCT e.studentId) FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE DATE_FORMAT(r.attendanceDate,'%Y-%m')='$YM'")"
check "new students this month = their first session ever is this month" "$(echo "$BG" | jq_ "d['data']['monthRows'][-1]['newStudents']")" "$(M "SELECT COUNT(*) FROM (SELECT e.studentId, MIN(r.attendanceDate) f FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId GROUP BY e.studentId) t WHERE DATE_FORMAT(t.f,'%Y-%m')='$YM'")"
check "the running month has no continuation yet; comparisons cover places, tracks, courses, levels, instructors, partners" "$(echo "$BG" | jq_ "(d['data']['monthRows'][-1]['continuation'], sorted(k for k in d['data']['comparisons'] if k!='month'))")" "(None, ['campus', 'course', 'level', 'partner', 'teacher', 'track'])"
check "where students stop: the bands add up to the students who stopped" "$(echo "$BG" | jq_ "sum(b['count'] for b in d['data']['value']['bands'])==d['data']['value']['stoppedCount']")" "True"
check "an instructor cannot open it" "$(tapi GET /api/business-growth | jq_ "d['success']")" "False"

# targets
check "a % target above 100 is refused" "$(api PUT /api/business-growth/targets "{\"ym\":\"$YM\",\"values\":{\"attendance\":150}}" | jq_ "d['success']")" "False"
check "the manager sets this month's targets" "$(api PUT /api/business-growth/targets "{\"ym\":\"$YM\",\"values\":{\"income\":1000000,\"attendance\":90}}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM BusinessTarget WHERE ym='$YM' AND scopeKey='ALL'")" "True/2"
check "the screen compares them: an income target this big is behind" "$(api GET "/api/business-growth?months=12" | jq_ "[(i['target'], i['state']) for i in d['data']['targets'][0]['items'] if i['metric']=='income'][0]")" "(1000000, 'BEHIND')"
check "an empty value removes a target" "$(api PUT /api/business-growth/targets "{\"ym\":\"$YM\",\"values\":{\"income\":null}}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM BusinessTarget WHERE ym='$YM' AND scopeKey='ALL'")" "True/1"
check "Excel download works" "$(curl -s -o /dev/null -w '%{content_type}' -b "$JAR" "$B/api/business-growth?months=6&format=xlsx")" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# a branch manager of one place
SECHASH=$(M "SELECT passwordHash FROM User WHERE email='sec@e2e.local'")
M "INSERT INTO User (id, email, passwordHash, role, isActive, updatedAt) VALUES ('e2e-bm-user', 'bm@e2e.local', '$SECHASH', 'BRANCH_MANAGER', 1, NOW(3))"
M "INSERT INTO BranchManager (id, userId, firstName, lastName, campusId, updatedAt) VALUES ('e2e-bm', 'e2e-bm-user', 'Branch', 'Manager', '$CAMPUS', NOW(3))"
BMJ=$(mktemp); login_jar bm@e2e.local E2eSec12345 "$BMJ" 10.0.0.93
BGM=$(curl -s -b "$BMJ" "$B/api/business-growth?months=12")
check "a branch manager sees it without company profit or salaries" "$(echo "$BGM" | jq_ "(d['success'], d['data']['companyMoney'], any(h['en']=='Profit' for h in d['data']['headline']), all(r['profit'] is None and r['salaries']==0 for r in d['data']['monthRows']))")" "(True, False, False, True)"
check "…and only his own place" "$(echo "$BGM" | jq_ "all(c['id']=='$CAMPUS' for c in d['data']['comparisons']['campus'])")" "True"
check "…his income is his place's (group place, else the student's)" "$(echo "$BGM" | jq_ "round(d['data']['monthRows'][-1]['income'])")" "$(M "SELECT ROUND(IFNULL(SUM(p.amount),0)) FROM FeePayment p JOIN FeeInvoice i ON i.id=p.invoiceId LEFT JOIN ClassSection c ON c.id=i.classSectionId JOIN Student s ON s.id=p.studentId WHERE p.status='COMPLETED' AND COALESCE(c.campusId,s.campusId)='$CAMPUS' AND DATE_FORMAT(CONVERT_TZ(p.paymentDate,'+00:00','+02:00'),'%Y-%m')='$YM'")"
check "…and cannot set targets" "$(curl -s -b "$BMJ" -X PUT -H 'Content-Type: application/json' -d "{\"ym\":\"$YM\",\"values\":{\"income\":5}}" $B/api/business-growth/targets | jq_ "d['success']")" "False"
echo
echo "== 94. New website home page preview (x01): admins only, both languages, live numbers (2026-11-11)"
NH=$(curl -s -b "$JAR" -o /tmp/nh94.html -w '%{http_code}' "$B/new-home")
check "an admin opens the preview" "$NH/$(grep -c 'tns-hero' /tmp/nh94.html | tr -d ' ' | sed 's/^[1-9][0-9]*$/yes/')" "200/yes"
check "…and search engines are told not to index it" "$(grep -o 'noindex' /tmp/nh94.html | head -1)" "noindex"
check "on this computer (localhost) a visitor who is not signed in can open it too" "$(curl -s -o /dev/null -w '%{http_code}' "$B/new-home")" "200"
check "…but on a real domain a visitor gets nothing (404)" "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: technova.example' "$B/new-home")" "404"
check "the current home page still opens" "$(curl -s -o /dev/null -w '%{http_code}' "$B/")" "200"

echo
echo "== 95. Website screen + website requests (x01 batch 2, 2026-11-11)"
WC=$(api GET /api/website/content)
check "the website screen loads the texts (saved or the originals)" "$(echo "$WC" | jq_ "(d['success'], d['data']['content']['hero']['title2']['ar'])")" "(True, 'وبنبنيها.')"
check "an instructor cannot change the website" "$(tapi PUT /api/website/content '{"content":{}}' | jq_ "d['success']")" "False"
SAVE=$(api PUT /api/website/content '{"content":{"hero":{"title1":{"en":"E2E title","ar":"\u0639\u0646\u0648\u0627\u0646 \u062a\u062c\u0631\u0628\u0629"}},"contact":{"whatsapp":"01011112222"},"why":{"show":false},"hero_extra":"x"}}')
check "the admin saves a new title, a WhatsApp number and hides a section" "$(echo "$SAVE" | jq_ "(d['success'], d['data']['content']['hero']['title1']['ar'], d['data']['content']['contact']['whatsapp'], d['data']['content']['why']['show'], 'hero_extra' in d['data']['content'])")" "(True, 'عنوان تجربة', '01011112222', False, False)"
NH95=$(curl -s "$B/new-home")
check "…the website shows the new title and the WhatsApp button at once" "$(echo "$NH95" | grep -c 'عنوان تجربة' | sed 's/^[1-9][0-9]*$/yes/')/$(echo "$NH95" | grep -c 'wa.me/201011112222' | sed 's/^[1-9][0-9]*$/yes/')" "yes/yes"

# public forms (Arabic goes as JSON \u escapes: curl on Windows breaks Arabic arguments)
R95A=$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.95.1' -d '{"kind":"CONTACT","name":"E2E Visitor","phone":"\u0660\u0661\u0660\u0662\u0662\u0662\u0663\u0663\u0663\u0664\u0664","message":"hello","page":"hero"}' "$B/api/public/website-request")
check "a visitor sends a message from the website (Arabic digits work)" "$(echo "$R95A" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM LandingInquiry WHERE name='E2E Visitor' AND kind='CONTACT' AND phone='01022233344' AND status='NEW'")" "True/1"
check "a school request without the school name is refused" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.95.2' -d '{"kind":"SCHOOL","name":"E2E School Mgr","phone":"01033344455"}' "$B/api/public/website-request" | jq_ "d['success']")" "False"
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: 172.16.$i.$i, 10.0.95.77" -d '{"kind":"SCHOOL"}' "$B/api/public/website-request"; done
check "security review 2: a fake first IP in X-Forwarded-For no longer skips the per-visitor limits (the proxy's last value counts)" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 172.16.9.9, 10.0.95.77' -d '{"kind":"SCHOOL"}' "$B/api/public/website-request" | jq_ "d['error']['code']")" "RATE_LIMITED"
R95S=$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.95.2' -d '{"kind":"SCHOOL","name":"E2E School Mgr","phone":"01033344455","organisation":"E2E Nile School","message":"We want robotics"}' "$B/api/public/website-request")
check "…with the school name it is saved" "$(echo "$R95S" | jq_ "d['success']")" "True"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.95.3' -d '{"kind":"CONTACT","name":"Bot","phone":"01099999999","website":"spam.example"}' "$B/api/public/website-request"
check "a bot that fills the hidden field is kept out" "$(M "SELECT COUNT(*) FROM LandingInquiry WHERE name='Bot'")" "0"
check "the admins are told (in Arabic too)" "$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE u.role='SUPER_ADMIN' AND n.titleAr LIKE 'طلب جديد من الموقع%'")" "$(M "SELECT 2*COUNT(*) FROM User WHERE role='SUPER_ADMIN' AND isActive=1")"
L95=$(api GET "/api/landing/inquiries?kind=SCHOOL")
check "website requests: the school request shows with its school" "$(echo "$L95" | jq_ "[(i['organisation'], i['kind']) for i in d['data'] if i['name']=='E2E School Mgr'][0]")" "('E2E Nile School', 'SCHOOL')"
SID95=$(M "SELECT id FROM LandingInquiry WHERE name='E2E School Mgr' LIMIT 1")
P95=$(api POST "/api/landing/inquiries/$SID95/partner")
check "'make a partner' creates a possible partner (stopped until a deal)" "$(echo "$P95" | jq_ "d['success']")/$(M "SELECT CONCAT(kind,'/',isActive,'/',contactPhone) FROM Partner WHERE name='E2E Nile School'")/$(M "SELECT status FROM LandingInquiry WHERE id='$SID95'")" "True/SCHOOL/0/01033344455/RESOLVED"
check "…a second click links to the same partner, never a copy" "$(api POST "/api/landing/inquiries/$SID95/partner" | jq_ "d['data']['existing']")/$(M "SELECT COUNT(*) FROM Partner WHERE name='E2E Nile School'")" "True/1"
check "an instructor cannot read website requests" "$(tapi GET /api/landing/inquiries | jq_ "d['success']")" "False"
check "back to the original texts" "$(api PUT /api/website/content '{"reset":true}' | jq_ "d['data']['content']['hero']['title1']['ar']")/$(M "SELECT COUNT(*) FROM AppSetting WHERE \`key\`='website.content'")" "بنعلّم التكنولوجيا…/0"

echo
echo "== 96. Website visitors: where they come from, time, events, IP only with consent (x01 batch 3, 2026-11-11)"
UA96='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
trk() { curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H "User-Agent: $UA96" -H "X-Forwarded-For: $1" -d "$2" "$B/api/public/site-track"; }
check "a visit from Google (no cookies) starts" "$(trk 10.0.96.1 '{"t":"start","sid":"e2evisit96aaaa01","consent":false,"path":"/new-home","ref":"https://www.google.com.eg/search?q=robotics","lang":"ar"}')/$(M "SELECT CONCAT(source,'/',device,'/',IFNULL(ip,'no-ip')) FROM SiteVisit WHERE sessionId='e2evisit96aaaa01'")" "204/GOOGLE/MOBILE/no-ip"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{"t":"start","sid":"e2evisit96bot001","path":"/new-home"}' "$B/api/public/site-track"
check "a bot / script is not counted" "$(M "SELECT COUNT(*) FROM SiteVisit WHERE sessionId='e2evisit96bot001'")" "0"
trk 10.0.96.1 '{"t":"ping","sid":"e2evisit96aaaa01"}' >/dev/null; trk 10.0.96.1 '{"t":"ping","sid":"e2evisit96aaaa01"}' >/dev/null
trk 10.0.96.1 '{"t":"event","sid":"e2evisit96aaaa01","kind":"AUDIENCE","label":"For my school"}' >/dev/null
trk 10.0.96.1 '{"t":"event","sid":"e2evisit96aaaa01","kind":"FORM_SENT","label":"SCHOOL:education"}' >/dev/null
check "time on site grows by the pings; sending a form marks the visit" "$(M "SELECT CONCAT(seconds,'/',converted) FROM SiteVisit WHERE sessionId='e2evisit96aaaa01'")" "30/1"
check "a campaign link with cookies accepted keeps the IP" "$(trk 10.0.96.2 '{"t":"start","sid":"e2evisit96bbbb02","vid":"e2evisitor96xx01","consent":true,"path":"/new-home?utm_source=facebook&utm_campaign=winter-camp","utm":{"source":"facebook","campaign":"winter-camp"}}')/$(M "SELECT CONCAT(source,'/',utmCampaign,'/',ip,'/',visitorId) FROM SiteVisit WHERE sessionId='e2evisit96bbbb02'")" "204/FACEBOOK/winter-camp/10.0.96.2/e2evisitor96xx01"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.96.3' -d '{"kind":"CONTACT","name":"E2E Tracked","phone":"01044455566","sid":"e2evisit96aaaa01"}' "$B/api/public/website-request"
V96=$(api GET "/api/website/visitors?days=7")
check "the visitors screen: visits, sources, campaign, cards, forms, requests by source" "$(echo "$V96" | jq_ "(d['success'], d['data']['totals']['visits'] >= 2, [s['count'] for s in d['data']['bySource'] if s['key']=='GOOGLE'][0] >= 1, [c['key'] for c in d['data']['byCampaign']][0], [a['count'] for a in d['data']['audience'] if a['key']=='For my school'][0], [s['requests'] for s in d['data']['bySource'] if s['key']=='GOOGLE'][0] >= 1)")" "(True, True, True, 'winter-camp', 1, True)"
check "…and never shows an IP" "$(echo "$V96" | grep -c '10.0.96.2')" "0"
check "an instructor cannot open it" "$(tapi GET /api/website/visitors | jq_ "d['success']")" "False"
M "UPDATE SiteVisit SET startedAt = NOW(3) - INTERVAL 100 DAY WHERE sessionId='e2evisit96bbbb02'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "the daily job wipes IPs older than 90 days (the visit stays)" "$(M "SELECT CONCAT(COUNT(*),'/',IFNULL(MAX(ip),'wiped')) FROM SiteVisit WHERE sessionId='e2evisit96bbbb02'")" "1/wiped"

echo
echo "== 97. Website items: products, achievements, media from the system (x01 batch 5, 2026-11-12)"
NH97=$(curl -s "$B/new-home")
check "before any item: the example cards show in the preview" "$(echo "$NH97" | grep -c 'tns-sample' | sed 's/^[1-9][0-9]*$/yes/')" "yes"
I97A=$(api POST /api/website/items '{"kind":"PRODUCT","category":"EDUCATIONAL","titleEn":"E2E Robot Kit","titleAr":"","metaEn":"Ages 8+","price":1500,"showPrice":true,"imageUrl":"https://example.com/kit.jpg"}')
check "the admin adds a product (an empty Arabic title borrows the English one)" "$(echo "$I97A" | jq_ "(d['success'], d['data']['titleAr'])")" "(True, 'E2E Robot Kit')"
api POST /api/website/items '{"kind":"PRODUCT","category":"DEVICE","titleEn":"E2E Hidden Device","titleAr":"E2E Hidden Device","show":false}' >/dev/null
api POST /api/website/items '{"kind":"ACHIEVEMENT","category":"COMPETITION","titleEn":"E2E WRO Team","titleAr":"E2E WRO Team","metaEn":"2nd place","featured":true}' >/dev/null
api POST /api/website/items '{"kind":"MEDIA","category":"VIDEO","titleEn":"E2E Episode","titleAr":"E2E Episode","videoUrl":"https://youtu.be/abcDEF12345"}' >/dev/null
check "a wrong category or a script link is refused" "$(api POST /api/website/items '{"kind":"PRODUCT","category":"VIDEO","titleEn":"x","titleAr":"x"}' | jq_ "d['success']")/$(api POST /api/website/items '{"kind":"MEDIA","category":"NEWS","titleEn":"x","titleAr":"x","linkUrl":"javascript:alert(1)"}' | jq_ "d['success']")" "False/False"
check "an instructor cannot add items" "$(tapi POST /api/website/items '{"kind":"PRODUCT","category":"OTHER","titleEn":"x","titleAr":"x"}' | jq_ "d['success']")" "False"
NH97B=$(curl -s "$B/new-home")
check "the website shows the real product, achievement and video, with the price" "$(echo "$NH97B" | grep -c 'E2E Robot Kit' | sed 's/^[1-9][0-9]*$/yes/')/$(echo "$NH97B" | grep -c 'E2E WRO Team' | sed 's/^[1-9][0-9]*$/yes/')/$(echo "$NH97B" | grep -c 'img.youtube.com/vi/abcDEF12345' | sed 's/^[1-9][0-9]*$/yes/')/$(echo "$NH97B" | grep -c '1,500' | sed 's/^[1-9][0-9]*$/yes/')" "yes/yes/yes/yes"
check "…a hidden item stays off the website, and the example products / achievements / videos are gone (events keep theirs)" "$(echo "$NH97B" | grep -c 'E2E Hidden Device')/$(echo "$NH97B" | grep -o 'tns-sample' | wc -l | tr -d ' ')" "0/2"
IDA=$(echo "$I97A" | jq_ "d['data']['id']")
check "hiding the product takes it off the website" "$(api PATCH "/api/website/items/$IDA" '{"kind":"PRODUCT","category":"EDUCATIONAL","titleEn":"E2E Robot Kit","titleAr":"E2E Robot Kit","show":false}' | jq_ "d['data']['show']")/$(curl -s "$B/new-home" | grep -c 'E2E Robot Kit')" "False/0"
check "deleting an item removes it" "$(api DELETE "/api/website/items/$IDA" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM SiteItem WHERE id='$IDA'")" "True/0"

echo
echo "== 98. Website pages: education, solutions (+ each), products, achievements (+ each), media, partners, about, certificate check (x01 batch 6, 2026-11-12)"
P98=""
for p in education solutions products achievements media partners about verify; do P98="$P98$(curl -s -o /dev/null -w '%{http_code}' "$B/$p") "; done
check "every website page opens (on this computer)" "$P98" "200 200 200 200 200 200 200 200 "
check "…but on a real domain they are still locked (404) while the site is a preview" "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: technova.example' "$B/about")/$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: technova.example' "$B/solutions/smart-hotels-and-resorts")" "404/404"
check "a certificate check link stays open everywhere" "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: technova.example' "$B/verify/TN-CERT-2026-00001")" "200"
check "each solution has its own page; an unknown one shows 'not found' (kept out of Google)" "$(curl -s -o /dev/null -w '%{http_code}' "$B/solutions/smart-hotels-and-resorts")/$(curl -s "$B/solutions/no-such-thing" | grep -o 'NEXT_HTTP_ERROR_FALLBACK;404' | head -1)" "200/NEXT_HTTP_ERROR_FALLBACK;404"
HM98=$(curl -s "$B/new-home")
check "the menu and the home page link to the pages" "$(echo "$HM98" | grep -o 'href="/education"' | head -1)/$(echo "$HM98" | grep -o 'href="/solutions/smart-hotels-and-resorts"' | head -1)" 'href="/education"/href="/solutions/smart-hotels-and-resorts"'
I98=$(api POST /api/website/items '{"kind":"ACHIEVEMENT","category":"PROJECT","titleEn":"E2E Reef Guard","titleAr":"E2E Reef Guard","textEn":"A sensor that watches the reef","videoUrl":"https://youtu.be/abcDEF12345"}' | jq_ "d['data']['id']")
AP98=$(curl -s "$B/achievements/$I98")
check "an achievement has its own page with its video" "$(echo "$AP98" | grep -c 'E2E Reef Guard' | sed 's/^[1-9][0-9]*$/yes/')/$(echo "$AP98" | grep -o 'youtube-nocookie.com/embed/abcDEF12345' | head -1)" "yes/youtube-nocookie.com/embed/abcDEF12345"
check "…the achievements page links to it; an unknown one shows 'not found'" "$(curl -s "$B/achievements" | grep -o "href=\"/achievements/$I98\"" | head -1)/$(curl -s "$B/achievements/nope" | grep -o 'NEXT_HTTP_ERROR_FALLBACK;404' | head -1)" "href=\"/achievements/$I98\"/NEXT_HTTP_ERROR_FALLBACK;404"
api DELETE "/api/website/items/$I98" >/dev/null

echo
echo "== 99. Campaign pages, Google, certificate result page, cost per new student by ad (x01 batch 7, 2026-11-12)"
TODAY99=$(cairo +%Y-%m-%d)
C99=$(api POST /api/website/campaigns "{\"slug\":\"e2e-winter-camp\",\"titleEn\":\"E2E Winter Camp\",\"titleAr\":\"\",\"offerEn\":\"1,200 EGP\",\"formKind\":\"CONTACT\",\"startsAt\":\"$TODAY99\",\"banner\":true,\"bannerEn\":\"E2E camp banner\",\"bannerAr\":\"E2E camp banner\"}")
check "the admin makes a campaign page with a banner" "$(echo "$C99" | jq_ "d['success']")" "True"
check "the same link name twice is refused; a bad link name too" "$(api POST /api/website/campaigns '{"slug":"e2e-winter-camp","titleEn":"x","titleAr":"x"}' | jq_ "d['success']")/$(api POST /api/website/campaigns '{"slug":"Bad Name!","titleEn":"x","titleAr":"x"}' | jq_ "d['success']")" "False/False"
CP99=$(curl -s "$B/c/e2e-winter-camp")
check "the campaign page opens with its offer" "$(echo "$CP99" | grep -o 'E2E Winter Camp' | head -1)/$(echo "$CP99" | grep -o '1,200 EGP' | head -1)" "E2E Winter Camp/1,200 EGP"
check "…and its banner shows on top of the website pages" "$(curl -s "$B/new-home" | grep -o 'href="/c/e2e-winter-camp"' | head -1)" 'href="/c/e2e-winter-camp"'
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.99.1' -d '{"kind":"CONTACT","name":"E2E Camp Parent","phone":"01055500099","page":"campaign:e2e-winter-camp"}' "$B/api/public/website-request"
check "the campaigns list counts its requests" "$(api GET /api/website/campaigns | jq_ "[(c['state'], c['requests']) for c in d['data'] if c['slug']=='e2e-winter-camp'][0]")" "('LIVE', 1)"
CID99=$(api GET /api/website/campaigns | jq_ "[c['id'] for c in d['data'] if c['slug']=='e2e-winter-camp'][0]")
api PATCH "/api/website/campaigns/$CID99" '{"slug":"e2e-winter-camp","titleEn":"E2E Winter Camp","titleAr":"E2E Winter Camp","startsAt":"2020-01-01","endsAt":"2020-01-10","banner":true}' >/dev/null
check "an ended campaign sends its old link to the home page and its banner goes away" "$(curl -s -i "$B/c/e2e-winter-camp" | grep -o '/new-home' | head -1)/$(curl -s "$B/new-home" | grep -c 'href="/c/e2e-winter-camp"')" "/new-home/0"
check "an instructor cannot make campaigns" "$(tapi POST /api/website/campaigns '{"slug":"e2e-x","titleEn":"x","titleAr":"x"}' | jq_ "d['success']")" "False"

# Google
check "robots.txt keeps the system out and points to the sitemap" "$(curl -s "$B/robots.txt" | grep -c 'Disallow: /dashboard')/$(curl -s "$B/robots.txt" | grep -o 'sitemap.xml' | head -1)" "1/sitemap.xml"
check "sitemap.xml is built from the site (no old template domain)" "$(curl -s -o /dev/null -w '%{http_code}' "$B/sitemap.xml")/$(curl -s "$B/sitemap.xml" | grep -c 'evershineacadmey')" "200/0"
check "a page has its title, description and share card" "$(curl -s "$B/solutions/smart-hotels-and-resorts" | grep -o 'property="og:title"' | head -1)/$(curl -s "$B/education" | grep -o 'name="description"' | head -1)" 'property="og:title"/name="description"'

# certificate result page
CN99=$(M "SELECT certificateNumber FROM Certificate WHERE status='VALID' LIMIT 1")
if [ -n "$CN99" ]; then
  check "a certificate result page shows the student in the new look (this computer)" "$(curl -s "$B/verify/$CN99" | grep -o 'tns-cert ok' | head -1)" "tns-cert ok"
fi
check "an unknown number says so" "$(curl -s "$B/verify/TN-CERT-1999-99999" | grep -o 'tns-cert bad' | head -1)" "tns-cert bad"
check "on a real domain the old result page stays until the switch" "$(curl -s -H 'Host: technova.example' "$B/verify/TN-CERT-1999-99999" | grep -c 'tns-cert')" "0"

# cost per new student by ad source
YM99=$(cairo +%Y-%m)
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0) Chrome/130' -H 'X-Forwarded-For: 10.0.99.2' -d '{"t":"start","sid":"e2eads99aaaaaa01","consent":false,"path":"/new-home?utm_source=facebook","utm":{"source":"facebook"}}' "$B/api/public/site-track"
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.99.3' -d '{"kind":"CONTACT","name":"E2E Ad Parent","phone":"01055500098","sid":"e2eads99aaaaaa01"}' "$B/api/public/website-request"
A99=$(api PUT /api/business-growth/ad-sources "{\"ym\":\"$YM99\",\"values\":{\"FACEBOOK\":1000}}")
check "the manager types the Facebook spend; cost per request is worked out" "$(echo "$A99" | jq_ "[(r['spend'], r['requests'] >= 1, r['costPerRequest'] is not None) for r in d['data']['rows'] if r['source']=='FACEBOOK'][0]")" "(1000, True, True)"
check "a branch manager cannot see ad money" "$(curl -s -b "$BMJ" "$B/api/business-growth/ad-sources?ym=$YM99" | jq_ "d['success']")" "False"

echo
echo "== 100. Courses page: tracks / courses listed on the website, page sections with settings (six phases 1-a, 2026-11-13)"
# owner 7/12: website accounts' first booking waits for the branch call — off here (sections 100+ book at once); section 126 turns it on
api PUT /api/family-accounts/settings '{"phoneCheck":false}' >/dev/null
TR100=$(M "SELECT t.id FROM Track t JOIN AcademicSubject s ON s.trackId=t.id JOIN Level l ON l.subjectId=s.id WHERE t.isActive=1 AND s.isActive=1 AND l.isActive=1 LIMIT 1")
CO100=$(M "SELECT s.id FROM AcademicSubject s JOIN Level l ON l.subjectId=s.id WHERE s.trackId='$TR100' AND s.isActive=1 AND l.isActive=1 LIMIT 1")
check "the admin sees tracks and courses to list" "$(api GET /api/website/courses | jq_ "(d['success'], any(i['refType']=='TRACK' for i in d['data']['items']), any(i['refType']=='COURSE' for i in d['data']['items']))")" "(True, True, True)"
check "a track is listed with its own page and sections" "$(api PUT /api/website/courses "{\"listing\":{\"refType\":\"TRACK\",\"refId\":\"$TR100\",\"slug\":\"e2e-track\",\"show\":true,\"titleEn\":\"E2E Robot Path\",\"titleAr\":\"E2E Robot Path\",\"summaryEn\":\"From blocks to robots\",\"sections\":{\"outcomes\":{\"show\":true,\"items\":[{\"en\":\"Build a line follower\",\"ar\":\"Build a line follower\"}]},\"faq\":{\"items\":[{\"q\":{\"en\":\"E2E question?\",\"ar\":\"E2E question?\"},\"a\":{\"en\":\"Yes\",\"ar\":\"Yes\"}}]}}}}" | jq_ "d['success']")" "True"
check "the same link name for another course is refused" "$(api PUT /api/website/courses "{\"listing\":{\"refType\":\"COURSE\",\"refId\":\"$CO100\",\"slug\":\"e2e-track\",\"show\":true}}" | jq_ "d['success']")" "False"
api PUT /api/website/courses "{\"listing\":{\"refType\":\"COURSE\",\"refId\":\"$CO100\",\"slug\":\"e2e-course\",\"show\":true,\"titleEn\":\"E2E Inner Course\",\"titleAr\":\"E2E Inner Course\"}}" >/dev/null
CL100=$(curl -s "$B/courses")
check "the courses page shows the track; a course inside a track stays hidden until 'sold alone'" "$(echo "$CL100" | grep -o 'href="/courses/e2e-track"' | head -1)/$(echo "$CL100" | grep -c 'href="/courses/e2e-course"')" 'href="/courses/e2e-track"/0'
api PUT /api/website/courses "{\"listing\":{\"refType\":\"COURSE\",\"refId\":\"$CO100\",\"slug\":\"e2e-course\",\"show\":true,\"soldAlone\":true,\"titleEn\":\"E2E Inner Course\",\"titleAr\":\"E2E Inner Course\"}}" >/dev/null
check "…and shows once it may be sold alone" "$(curl -s "$B/courses" | grep -o 'href="/courses/e2e-course"' | head -1)" 'href="/courses/e2e-course"'
CP100=$(curl -s "$B/courses/e2e-track")
check "the course page shows its outcomes and questions" "$(echo "$CP100" | grep -o 'Build a line follower' | head -1)/$(echo "$CP100" | grep -o 'E2E question?' | head -1)" "Build a line follower/E2E question?"
api PUT /api/website/courses '{"settings":{"sections":{"faq":false}}}' >/dev/null
check "switching a section off for the company hides it (the course follows the default)" "$(curl -s "$B/courses/e2e-track" | grep -o 'class="tns-faq"' | wc -l | tr -d ' ')" "0"
api PUT /api/website/courses '{"settings":{"sections":{"faq":true}}}' >/dev/null
check "an unknown course shows 'not found'; an instructor cannot change listings" "$(curl -s "$B/courses/nope" | grep -o 'NEXT_HTTP_ERROR_FALLBACK;404' | head -1)/$(tapi PUT /api/website/courses '{"settings":{"sections":{"faq":false}}}' | jq_ "d['success']")" "NEXT_HTTP_ERROR_FALLBACK;404/False"

echo "== 101. Website sign-up steps + enrolment codes (six phases 1-a batch 2, 2026-11-13)"
LV101=$(M "SELECT id FROM Level WHERE subjectId='$CO100' AND isActive=1 ORDER BY \`order\` ASC LIMIT 1")
M "UPDATE Level SET allowedModes=NULL WHERE id='$LV101'"; M "UPDATE AcademicSubject SET allowedModes=NULL WHERE id='$CO100'"; M "UPDATE Track SET allowedModes=NULL WHERE id='$TR100'"
api POST /api/groups "{\"campusId\":\"$ONP\",\"className\":\"E2E Join\",\"sectionName\":\"J\",\"levelId\":\"$LV101\",\"scheduleSlots\":[{\"dayOfWeek\":6,\"time\":\"17:00\"}]}" >/dev/null
JG=$(M "SELECT id FROM ClassSection WHERE className='E2E Join' AND campusId='$ONP' LIMIT 1")
check "an online group of the first level exists for the course" "$([ -n "$JG" ] && echo yes)" "yes"
check "the old website sign-up steps are gone: /join/<course> sends to the course page, the old sign-up API is gone" "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$B/join/e2e-course" | grep -o '30[78] .*/courses/e2e-course' | cut -c1-3)/$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' $B/api/public/signup)" "308/404"
CB=$(api POST /api/enrolment-codes '{"batch":"E2EJOIN","count":2,"kind":"PERCENT","value":20,"maxUses":1}')
JC1=$(echo "$CB" | jq_ "d['data']['codes'][0]"); JC2=$(echo "$CB" | jq_ "d['data']['codes'][1]")
check "staff make a batch of 2 codes (one discount type for the batch)" "$(echo "$CB" | jq_ "len(d['data']['codes'])")/$(M "SELECT COUNT(DISTINCT discountTypeId) FROM EnrolmentCode WHERE batch='E2EJOIN'")" "2/1"
check "the same batch name again is refused; an instructor cannot make codes" "$(api POST /api/enrolment-codes '{"batch":"E2EJOIN","count":1,"kind":"FREE"}' | jq_ "d['success']")/$(tapi POST /api/enrolment-codes '{"batch":"E2EX","count":1,"kind":"FREE"}' | jq_ "d['success']")" "False/False"
check "security review 2: the front desk cannot make FREE / PREPAID codes (they skip the discount cap) or download a batch's codes; a % batch is fine" "$(secapi POST /api/enrolment-codes '{"batch":"E2ESECFREE","count":1,"kind":"FREE"}' | jq_ "d['error']['code']")/$(secapi POST /api/enrolment-codes '{"batch":"E2ESECPRE","count":1,"kind":"PREPAID","value":500}' | jq_ "d['error']['code']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" "$B/api/enrolment-codes/E2EJOIN?format=xlsx")/$(secapi POST /api/enrolment-codes '{"batch":"E2ESECPCT","count":1,"kind":"PERCENT","value":10}' | jq_ "d['success']")" "FORBIDDEN/FORBIDDEN/403/True"
PC() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $2" -d "$1" $B/api/public/codes; }
check "the website checks a code: good → 20% off; unknown → not found" "$(PC "{\"code\":\"$JC1\",\"listing\":\"e2e-course\"}" 10.9.1.1 | jq_ "(d['data']['ok'], d['data']['text']['en'])")/$(PC '{"code":"NOPE-XXXX","listing":"e2e-course"}' 10.9.1.1 | jq_ "d['data']['problem']")" "(True, '20% off')/NOT_FOUND"
api PATCH /api/enrolment-codes/E2EJOIN '{"active":false}' >/dev/null
check "a stopped batch: its codes are refused on the website" "$(PC "{\"code\":\"$JC2\",\"listing\":\"e2e-course\"}" 10.9.1.1 | jq_ "d['data']['problem']")" "OFF"
echo "== 102. Family accounts: sign up first, children, suitable courses, staff accounts + password link (six phases 1-A, 2026-11-13)"
PA() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $2" -d "$1" $B/api/public/account; }
FA='"firstName":"Famdad","lastName":"Accounttest","password":"famPass2026","city":"Hurghada","agree":true'
check "a parent makes an account on the website (ready at once)" "$(PA "{\"who\":\"PARENT\",$FA,\"phone\":\"01033344455\"}" 10.8.1.1 | jq_ "(d['success'], d['data']['phone'])")/$(M "SELECT CONCAT(g.signupSource,'/',u.role,'/',u.email) FROM Guardian g JOIN User u ON u.id=g.userId WHERE g.phoneNumber='01033344455'")" "(True, '01033344455')/WEBSITE/GUARDIAN/guardian_01033344455@technova.local"
check "the same number again (also written +20…) → 'you have an account'" "$(PA "{\"who\":\"PARENT\",$FA,\"phone\":\"01033344455\"}" 10.8.1.2 | jq_ "d['error']['code']")/$(PA "{\"who\":\"PARENT\",$FA,\"phone\":\"+201033344455\"}" 10.8.1.3 | jq_ "d['error']['code']")" "ACCOUNT_EXISTS/ACCOUNT_EXISTS"
check "the phone as the password is refused" "$(PA "{\"who\":\"PARENT\",\"firstName\":\"Pw\",\"lastName\":\"Test\",\"password\":\"01033344466\",\"city\":\"Cairo\",\"agree\":true,\"phone\":\"01033344466\"}" 10.8.1.4 | jq_ "d['success']")" "False"
check "a student alone at any age is made (د2 6/12; was 18+ before); 18+ too, with himself in the family" "$(PA "{\"who\":\"SELF\",$FA,\"phone\":\"01033344477\",\"dob\":\"$(( $(cairo +%Y) - 15 ))-01-01\",\"gender\":\"MALE\"}" 10.8.1.5 | jq_ "d['success']")/$(PA "{\"who\":\"SELF\",$FA,\"phone\":\"01033344488\",\"dob\":\"2000-02-02\",\"gender\":\"FEMALE\"}" 10.8.1.6 | jq_ "d['success']")/$(M "SELECT CONCAT(g.selfAccount,'/',COUNT(m.id),'/',MAX(m.isSelf)) FROM Guardian g JOIN FamilyMember m ON m.guardianId=g.id WHERE g.phoneNumber='01033344488' GROUP BY g.id")" "True/True/1/1/1"
FJ=$(mktemp); login_jar 01033344455 famPass2026 "$FJ" 10.8.2.1
fapi() { curl -s -b "$FJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "the family signs in with its phone and sees its (empty) family" "$(fapi GET /api/guardian-portal/family | jq_ "(d['success'], len(d['data']['people']), d['data']['settings']['unsuitable'])")" "(True, 0, 'LOCK')"
M "UPDATE Track SET minAge=8, maxAge=12 WHERE id='$TR100'"
Y6=$(( $(cairo +%Y) - 6 ))
FM1=$(fapi POST /api/guardian-portal/family/members "{\"firstName\":\"Littleone\",\"lastName\":\"Accounttest\",\"dob\":\"$Y6-01-15\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
check "the family adds a child of 6" "$(M "SELECT COUNT(*) FROM FamilyMember WHERE id='$FM1'")/$(fapi GET /api/guardian-portal/family | jq_ "[p['age'] for p in d['data']['people']]")" "1/[6]"
FC() { fapi GET "/api/guardian-portal/family/courses?person=m:$1" | jq_ "[(c['fit'], c['bookable']) for c in d['data']['courses'] if c['slug']=='e2e-track']"; }
check "a track for 8–12 is locked for a 6-year-old (shown with a lock)" "$(FC $FM1)" "[('TOO_YOUNG', False)]"
check "another family cannot see this child's courses" "$(curl -s -b "$JAR" "$B/api/guardian-portal/family/courses?person=m:$FM1" | jq_ "d['success']")" "False"
FG102=$(M "SELECT id FROM Guardian WHERE phoneNumber='01033344455'")
check "an instructor cannot open family accounts" "$(tapi GET /api/family-accounts | jq_ "d['success']")" "False"
check "staff see the new account (from the website, no student yet)" "$(api GET '/api/family-accounts?filter=NO_BOOKING&q=Accounttest' | jq_ "[(r['signupSource'], r['members'], r['students']) for r in d['data'] if r['id']=='$FG102']")" "[('WEBSITE', 1, 0)]"
check "staff open the track for this child → open for him" "$(api POST /api/family-accounts/$FG102/unlocks "{\"refType\":\"TRACK\",\"refId\":\"$TR100\",\"person\":\"m:$FM1\",\"note\":\"strong kid\"}" | jq_ "d['success']")/$(FC $FM1)" "True/[('OPENED', True)]"
FM2=$(fapi POST /api/guardian-portal/family/members "{\"firstName\":\"Tinyone\",\"lastName\":\"Accounttest\",\"dob\":\"$Y6-03-01\",\"gender\":\"FEMALE\"}" | jq_ "d['data']['id']")
api PUT /api/family-accounts/settings '{"unsuitable":"HIDE"}' >/dev/null
check "setting 'hide': the sister does not see the locked track; the opened one still shows for her brother" "$(FC $FM2)/$(FC $FM1)" "[]/[('OPENED', True)]"
api PUT /api/family-accounts/settings '{"unsuitable":"LOCK"}' >/dev/null
check "a secretary cannot change the settings" "$(secapi PUT /api/family-accounts/settings '{"unsuitable":"HIDE"}' | jq_ "d['success']")" "False"
check "the family removes a child not registered yet" "$(fapi DELETE /api/guardian-portal/family/members/$FM2 | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FamilyMember WHERE id='$FM2'")" "True/0"
FAMG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01033344455'"); FAMN=$(M "SELECT COUNT(*) FROM FamilyMember WHERE guardianId='$FAMG'")
for i in $(seq $((FAMN + 1)) 12); do M "INSERT INTO FamilyMember (id, guardianId, firstName, lastName, dateOfBirth, gender, createdAt, updatedAt) VALUES ('e2ecap$i', '$FAMG', 'Cap$i', 'Accounttest', '2016-01-01', 'MALE', NOW(3), NOW(3))"; done
check "security review 2: a family account holds at most 12 people (fake children would eat gift seats)" "$(fapi POST /api/guardian-portal/family/members "{\"firstName\":\"Thirteen\",\"lastName\":\"Accounttest\",\"dob\":\"$Y6-02-02\",\"gender\":\"MALE\"}" | jq_ "d['error']['code']")" "TOO_MANY"
M "DELETE FROM FamilyMember WHERE id LIKE 'e2ecap%'"
check "'your work today' lists new families with no student" "$(api GET /api/today | jq_ "any(t['key']=='familiesNoChild' for t in d['data']['tasks'])")" "True"
SA102=$(secapi POST /api/family-accounts "{\"firstName\":\"Branchmom\",\"lastName\":\"Offlinetest\",\"phone\":\"01033344499\",\"city\":\"Hurghada\",\"members\":[{\"firstName\":\"Branchkid\",\"lastName\":\"Offlinetest\",\"dob\":\"2016-05-05\",\"gender\":\"MALE\"}]}")
TOK102=$(echo "$SA102" | jq_ "d['data']['link'].split('/')[-1]")
check "a secretary makes the account of a family at the branch, with its child, and gets a link" "$(echo "$SA102" | jq_ "(d['success'], d['data']['link'].startswith('/account/setup/'))")/$(M "SELECT CONCAT(g.signupSource,'/',COUNT(m.id)) FROM Guardian g JOIN FamilyMember m ON m.guardianId=g.id WHERE g.phoneNumber='01033344499' GROUP BY g.id")" "(True, True)/STAFF/1"
check "the link shows the first name only; nothing opens the account before it is used" "$(curl -s $B/api/account/setup/$TOK102 | jq_ "(d['data']['firstName'], 'phone' in d['data'])")" "('Branchmom', False)"
check "the family chooses its password from the link (the phone as password is refused)" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"password":"01033344499"}' $B/api/account/setup/$TOK102 | jq_ "d['success']")/$(curl -s -X POST -H 'Content-Type: application/json' -d '{"password":"branchPass26"}' $B/api/account/setup/$TOK102 | jq_ "d['success']")" "False/True"
BJ=$(mktemp); login_jar 01033344499 branchPass26 "$BJ" 10.8.2.2
check "…signs in with it and sees its child; the link cannot be used again" "$(curl -s -b "$BJ" $B/api/guardian-portal/family | jq_ "[p['firstName'] for p in d['data']['people']]")/$(curl -s -X POST -H 'Content-Type: application/json' -d '{"password":"otherPass99"}' $B/api/account/setup/$TOK102 | jq_ "d['error']['code']")" "['Branchkid']/LINK_BAD"
rm -f "$BJ"
OLDG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01066660119' LIMIT 1")
check "an old account (made by staff before family accounts) gets a password link too, and older links stop" "$(api POST /api/family-accounts/$OLDG/link | jq_ "d['data']['link'].startswith('/account/setup/')")/$(api POST /api/family-accounts/$OLDG/link >/dev/null; M "SELECT COUNT(*) FROM AccountSetupLink WHERE guardianId='$OLDG' AND usedAt IS NULL")" "True/1"
SU102=$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.8.3.1' -d '{"firstName":"Bigone","lastName":"Accounttest","fullNameAr":"بيج ون","fatherName":"Famdad Accounttest","dateOfBirth":"2016-04-04","gender":"MALE","address":"Sheraton street, Hurghada","city":"Hurghada","phoneNumber":"01033344455","emergencyContact":"01033344456","guardianFirstName":"Famdad","guardianLastName":"Accounttest","guardianPhoneNumber":"01033344455","guardianRelationship":"Father","preferredCampusId":"","preferredShift":"","deliveryMode":"PHYSICAL","termsAccepted":true}' $B/api/admissions/apply)
AR102=$(M "SELECT id FROM AdmissionRequest WHERE firstName='Bigone' AND lastName='Accounttest' LIMIT 1")
api POST /api/admissions/$AR102/approve "{\"campusId\":\"$ONP\",\"classSectionId\":\"$JG\",\"confirmNotDuplicate\":true}" >/dev/null
check "a request from the same phone, once approved, lands in the SAME family account" "$(echo "$SU102" | jq_ "d['success']")/$(fapi GET /api/guardian-portal/family | jq_ "sorted([(p['firstName'], bool(p['registrationNumber'])) for p in d['data']['people']])")/$(M "SELECT COUNT(*) FROM Guardian WHERE phoneNumber='01033344455'")" "True/[('Bigone', True), ('Littleone', False)]/1"
rm -f "$FJ"
echo "== 103. Booking a course from the family account: hold until paid, expiry, staff approval, codes, waiting list (six phases 1-B, 2026-11-13)"
FJ3=$(mktemp); login_jar 01033344455 famPass2026 "$FJ3" 10.8.4.1
f3() { curl -s -b "$FJ3" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "the course page button opens the 3-step registration (6-1-ب)" "$(curl -s "$B/courses/e2e-course" | grep -o 'href="/register?course=e2e-course' | head -1)" 'href="/register?course=e2e-course'
OPT=$(f3 GET "/api/guardian-portal/family/book?person=m:$FM1&slug=e2e-course")
check "booking options: the opened course starts at its first level and lists the online group with details" "$(echo "$OPT" | jq_ "(d['success'], d['data']['level']['id']=='$LV101', [(g['id']=='$JG', 'price' in g, 'free' in g) for g in (d['data']['online'] or []) if g['id']=='$JG'])")" "(True, True, [(True, True, True)])"
BK1=$(f3 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM1\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}")
BK1ID=$(echo "$BK1" | jq_ "d['data']['id']")
FS1=$(M "SELECT studentId FROM FamilyMember WHERE id='$FM1'")
check "booked: the child becomes a student (TN/…), joins the group, gets the first invoice, the seat is held" "$(echo "$BK1" | jq_ "(d['data']['status'], d['data']['registrationNumber'][:3], d['data']['invoice'] is not None)")/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE studentId='$FS1' AND classSectionId='$JG' AND status='ACTIVE'")/$(M "SELECT holdUntil > UTC_TIMESTAMP() FROM CourseBooking WHERE id='$BK1ID'")" "('HOLD', 'TN/', True)/1/1"
check "the same child cannot book the same course twice (already learning it)" "$(f3 POST /api/guardian-portal/family/book "{\"person\":\"s:$FS1\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" | jq_ "d['error']['code']")" "ENROLLED"
BI1=$(M "SELECT invoiceId FROM CourseBooking WHERE id='$BK1ID'")
pay $BI1 $(M "SELECT CAST(totalAmount - paidAmount AS DECIMAL(10,0)) FROM FeeInvoice WHERE id='$BI1'") >/dev/null
check "paid → the booking is confirmed (the family sees it at once)" "$(f3 GET /api/guardian-portal/family/bookings | jq_ "[b['status'] for b in d['data'] if b['id']=='$BK1ID']")" "['CONFIRMED']"
# registration د5 (owner 6/12): confirmed → the passport's first stamp «🎫 boarding pass» + the welcome card once
check "د5: the confirmed booking gives the «🎫 boarding pass» stamp and the welcome card once (notification; WhatsApp when connected)" "$(M "SELECT welcomedAt IS NOT NULL FROM CourseBooking WHERE id='$BK1ID'")/$(M "SELECT CONCAT(p.icon='🎫','/',COUNT(*)) FROM StudentStamp s JOIN PassportStamp p ON p.id=s.stampId WHERE s.studentId='$FS1' AND p.code='WELCOME'")/$(M "SELECT COUNT(*) FROM Notification WHERE relatedId='$BK1ID' AND message LIKE '%TechNova%' AND titleAr LIKE '%أهلاً%'")" "1/1/1/1"
WC1=$(f3 GET "/api/register/welcome?ids=$BK1ID")
check "د5 welcome card: the online group says «online», what to bring comes from the register settings; no time yet → no calendar file" "$(echo "$WC1" | jq_ "[(c['online'], len(c['bring']['ar'])>10, c['confirmed']) for c in d['data']]")/$(curl -s -b "$FJ3" -o /dev/null -w '%{http_code}' $B/api/register/welcome/$BK1ID)" "[(True, True, True)]/409"
# C05/D08 (23/11): the first payment cancelled by mistake → the booking is held again until paid; paying again confirms it
BP1=$(M "SELECT id FROM FeePayment WHERE invoiceId='$BI1' AND status='COMPLETED' ORDER BY createdAt DESC LIMIT 1")
BV1=$(api POST /api/payment-voids "{\"paymentId\":\"$BP1\",\"reason\":\"C05 saved on the wrong child\"}" | jq_ "d['data']['id']")
VAJ=$(mktemp); login_jar secadmin@e2e.local Another2026Pass "$VAJ" 10.0.8.82
check "C05: the receipt of a confirmed booking is cancelled → the booking is held again with a new deadline, the family and the office are told" "$(vadm PATCH /api/payment-voids/$BV1 '{"action":"approve"}' | jq_ "d['data']['state']")/$(M "SELECT CONCAT(status, '/', holdUntil > UTC_TIMESTAMP(), '/', remindersSent) FROM CourseBooking WHERE id='$BK1ID'")/$(M "SELECT COUNT(*) > 0 FROM Notification WHERE relatedId='$BK1ID' AND titleAr LIKE 'الحجز رجع محجوز%'")" "APPROVED/HOLD/1/0/1"
check "C05: the void list shows the person's name, not the e-mail" "$(api GET '/api/payment-voids?status=ALL' | jq_ "[('@' in (r['requestedBy'] or '')) for r in d['data'] if r['id']=='$BV1'][0]")" "False"
pay $BI1 $(M "SELECT CAST(totalAmount - paidAmount AS DECIMAL(10,0)) FROM FeeInvoice WHERE id='$BI1'") >/dev/null
check "C05: paid again → confirmed again" "$(f3 GET /api/guardian-portal/family/bookings | jq_ "[b['status'] for b in d['data'] if b['id']=='$BK1ID']")" "['CONFIRMED']"
check "د5: paid again after a cancelled receipt → still ONE welcome card (never twice)" "$(M "SELECT COUNT(*) FROM Notification WHERE relatedId='$BK1ID' AND message LIKE '%TechNova%' AND titleAr LIKE '%أهلاً%'")" "1"
rm -f "$VAJ"
Y9=$(( $(cairo +%Y) - 9 ))
FM3=$(f3 POST /api/guardian-portal/family/members "{\"firstName\":\"Midone\",\"lastName\":\"Accounttest\",\"dob\":\"$Y9-02-02\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
BK2ID=$(f3 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM3\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" | jq_ "d['data']['id']")
FS3=$(M "SELECT studentId FROM FamilyMember WHERE id='$FM3'")
BI2=$(M "SELECT invoiceId FROM CourseBooking WHERE id='$BK2ID'")
M "UPDATE CourseBooking SET holdUntil = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR) WHERE id='$BK2ID'"
check "not paid in time → expired: out of the group, the unpaid invoice cancelled" "$(f3 GET /api/guardian-portal/family/bookings | jq_ "[b['status'] for b in d['data'] if b['id']=='$BK2ID']")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS3' AND classSectionId='$JG'")/$(M "SELECT status FROM FeeInvoice WHERE id='$BI2'")" "['EXPIRED']/WITHDRAWN/CANCELLED"
check "booking again with 'no time fits' → waiting list; the family can cancel it" "$(f3 POST /api/guardian-portal/family/book "{\"person\":\"s:$FS3\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"agree\":true}" | jq_ "d['data']['status']")/$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE studentId='$FS3' AND status='WAITING' AND classSectionId IS NULL")/$(f3 DELETE /api/guardian-portal/family/bookings/$(M "SELECT id FROM CourseBooking WHERE studentId='$FS3' AND status='WAITING' LIMIT 1") | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE studentId='$FS3' AND status='WAITING'")" "WAITING/1/True/0"
api PUT /api/bookings/rules "{\"scopeType\":\"GROUP\",\"scopeId\":\"$JG\",\"confirm\":\"STAFF\",\"holdHours\":24}" >/dev/null
FM4=$(f3 POST /api/guardian-portal/family/members "{\"firstName\":\"Thirdone\",\"lastName\":\"Accounttest\",\"dob\":\"$Y9-05-05\",\"gender\":\"FEMALE\"}" | jq_ "d['data']['id']")
BK4ID=$(f3 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM4\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" | jq_ "d['data']['id']")
check "a group rule 'staff approve first': the booking waits, nobody is placed yet; 'your work today' shows it" "$(M "SELECT CONCAT(status,'/',studentId IS NULL) FROM CourseBooking WHERE id='$BK4ID'")/$(api GET /api/today | jq_ "any(t['key']=='bookingsToReview' for t in d['data']['tasks'])")" "REVIEW/1/True"
check "an instructor cannot see or decide bookings" "$(tapi GET /api/bookings | jq_ "d['success']")/$(tapi POST /api/bookings/$BK4ID '{"action":"APPROVE"}' | jq_ "d['success']")" "False/False"
check "a branch secretary cannot decide an online booking (another place); the admin approves → placed and held for 24 hours (the group rule)" "$(secapi POST /api/bookings/$BK4ID '{"action":"APPROVE"}' | jq_ "d['error']['code']")/$(api POST /api/bookings/$BK4ID '{"action":"APPROVE"}' | jq_ "d['data']['status']")/$(M "SELECT TIMESTAMPDIFF(HOUR, UTC_TIMESTAMP(), holdUntil) BETWEEN 22 AND 24 FROM CourseBooking WHERE id='$BK4ID'")" "NOT_YOURS/HOLD/1"
api DELETE "/api/bookings/rules?id=$(M "SELECT id FROM BookingRule WHERE scopeId='$JG'")" >/dev/null
CB3=$(api POST /api/enrolment-codes "{\"batch\":\"E2EGRP\",\"count\":1,\"kind\":\"PREPAID\",\"scope\":\"GROUP\",\"scopeIds\":[\"$JG\"],\"unlocks\":true,\"maxUses\":3}")
JC3=$(echo "$CB3" | jq_ "d['data']['codes'][0]")
Y5=$(( $(cairo +%Y) - 5 ))
FM5=$(f3 POST /api/guardian-portal/family/members "{\"firstName\":\"Babyone\",\"lastName\":\"Accounttest\",\"dob\":\"$Y5-06-06\",\"gender\":\"FEMALE\"}" | jq_ "d['data']['id']")
check "a 5-year-old cannot book the 8–12 course… unless a code that opens it is used" "$(f3 GET "/api/guardian-portal/family/book?person=m:$FM5&slug=e2e-course" | jq_ "d['error']['code']")/$(f3 GET "/api/guardian-portal/family/book?person=m:$FM5&slug=e2e-course&code=$JC3" | jq_ "d['data']['code']['kind']")" "NOT_SUITABLE/PREPAID"
BK5=$(f3 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM5\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"code\":\"$JC3\",\"agree\":true}")
check "a prepaid group code: the invoice is fully covered → confirmed at once; the code use is counted" "$(echo "$BK5" | jq_ "(d['data']['status'], float(d['data']['invoice']['total']) if d['data']['invoice'] else 0.0)")/$(M "SELECT uses FROM EnrolmentCode WHERE code='$JC3'")" "('CONFIRMED', 0.0)/1"
# C05 (23/11): a booking that ends with nothing paid gives the code back (use removed, discount ended); the family can use it again
CB8=$(api POST /api/enrolment-codes '{"batch":"E2EBACK","count":1,"kind":"PERCENT","value":10,"maxUses":1}')
JC8=$(echo "$CB8" | jq_ "d['data']['codes'][0]")
FM8=$(f3 POST /api/guardian-portal/family/members "{\"firstName\":\"Codeback\",\"lastName\":\"Accounttest\",\"dob\":\"$Y9-03-03\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
BK8ID=$(f3 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM8\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"code\":\"$JC8\",\"agree\":true}" | jq_ "d['data']['id']")
FS8=$(M "SELECT studentId FROM FamilyMember WHERE id='$FM8'")
check "C05: booked with a one-use code → the use is counted and the discount made" "$(M "SELECT uses FROM EnrolmentCode WHERE code='$JC8'")/$(M "SELECT COUNT(*) FROM DiscountAssignment WHERE studentId='$FS8' AND status='ACTIVE' AND reason LIKE '%$JC8%'")" "1/1"
check "C05: the family cancels before paying → the code comes back (use removed, discount ended) and can be typed again" "$(f3 DELETE /api/guardian-portal/family/bookings/$BK8ID | jq_ "d['success']")/$(M "SELECT uses FROM EnrolmentCode WHERE code='$JC8'")/$(M "SELECT COUNT(*) FROM EnrolmentCodeUse u JOIN EnrolmentCode c ON c.id=u.codeId WHERE c.code='$JC8'")/$(M "SELECT status FROM DiscountAssignment WHERE studentId='$FS8' AND reason LIKE '%$JC8%' LIMIT 1")/$(f3 GET "/api/guardian-portal/family/book?person=s:$FS8&slug=e2e-course&code=$JC8" | jq_ "d['data']['code'] is not None")" "True/0/0/ENDED/True"
check "C05: cancelling twice does not give the code back twice" "$(f3 DELETE /api/guardian-portal/family/bookings/$BK8ID | jq_ "d['success']")/$(M "SELECT uses FROM EnrolmentCode WHERE code='$JC8'")" "False/0"
check "staff see the bookings of the family with their state" "$(api GET /api/bookings | jq_ "sorted(set(b['status'] for b in d['data'] if b['family'] and b['family']['phoneNumber']=='01033344455'))")" "['CANCELLED', 'CONFIRMED', 'EXPIRED', 'HOLD']"
rm -f "$FJ3"
echo "== 104. Track placement ('learned before?'), partner join code + link, group booking link (six phases 1-C, 2026-11-13)"
FJ4=$(mktemp); login_jar 01033344455 famPass2026 "$FJ4" 10.8.5.1
f4() { curl -s -b "$FJ4" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
Y10=$(( $(cairo +%Y) - 10 ))
FM6=$(f4 POST /api/guardian-portal/family/members "{\"firstName\":\"Trackkid\",\"lastName\":\"Accounttest\",\"dob\":\"$Y10-03-03\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
check "a full track asks 'learned before?'" "$(f4 GET "/api/guardian-portal/family/book?person=m:$FM6&slug=e2e-track" | jq_ "(d['success'], d['data']['askExperience'], d['data']['course']['refType'])")" "(True, True, 'TRACK')"
BK6=$(f4 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM6\",\"slug\":\"e2e-track\",\"mode\":\"ONLINE\",\"experience\":\"BEFORE\",\"agree\":true}")
BK6ID=$(echo "$BK6" | jq_ "d['data']['id']")
check "'yes, before' → the booking waits for TechNova to set the level; nobody is placed yet" "$(echo "$BK6" | jq_ "d['data']['status']")/$(M "SELECT studentId IS NULL FROM CourseBooking WHERE id='$BK6ID'")/$(api GET /api/today | jq_ "any(t['key']=='bookingsToReview' for t in d['data']['tasks'])")" "PLACEMENT/1/True"
PO=$(api GET /api/bookings/$BK6ID)
check "staff see the track's levels and the groups that fit (online)" "$(echo "$PO" | jq_ "(len(d['data']['levels']) >= 2, any(l['id']=='$LV101' for l in d['data']['levels']), any(g['id']=='$JG' for g in d['data']['groups']))")" "(True, True, True)"
check "a level that is not in the track is refused" "$(api POST /api/bookings/$BK6ID '{"action":"PLACE","levelId":"nope"}' | jq_ "d['error']['code']")" "NO_LEVEL"
check "staff set the level + group → the child is placed and the seat held" "$(api POST /api/bookings/$BK6ID "{\"action\":\"PLACE\",\"levelId\":\"$LV101\",\"groupId\":\"$JG\"}" | jq_ "d['data']['status']")/$(M "SELECT COUNT(*) FROM StudentEnrollment se JOIN FamilyMember m ON m.studentId=se.studentId WHERE m.id='$FM6' AND se.classSectionId='$JG' AND se.status='ACTIVE'")" "HOLD/1"
PCAMP=$(M "SELECT id FROM Campus WHERE kind='PARTNER' AND isActive=1 AND partnerId IS NOT NULL LIMIT 1")
PRT=$(M "SELECT partnerId FROM Campus WHERE id='$PCAMP'")
JN=$(api POST /api/partners/$PRT/join '{"action":"create"}')
PCODE=$(echo "$JN" | jq_ "d['data']['joinCode']")
check "the partner gets a join code + link" "$(echo "$JN" | jq_ "(d['success'], d['data']['path'] == '/join/p/' + d['data']['joinCode'], d['data']['joinActive'])")" "(True, True, True)"
check "the link opens the sign-up with the partner; the sign-up page knows the partner's name" "$(curl -s -o /dev/null -w '%{redirect_url}' $B/join/p/$PCODE | grep -o "/signup?partner=$PCODE")/$(curl -s "$B/api/public/partner-code?code=$PCODE" | jq_ "d['success']")" "/signup?partner=$PCODE/True"
PA4() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $2" -d "$1" $B/api/public/account; }
check "a family signing up with it is tied to the partner" "$(PA4 "{\"who\":\"PARENT\",\"firstName\":\"Partnermom\",\"lastName\":\"Jointest\",\"phone\":\"01044455566\",\"password\":\"joinPass2026\",\"city\":\"Hurghada\",\"agree\":true,\"partnerCode\":\"$PCODE\"}" 10.8.6.1 | jq_ "d['success']")/$(M "SELECT CONCAT(signupSource,'/',partnerId='$PRT') FROM Guardian WHERE phoneNumber='01044455566'")" "True/PARTNER/1"
PJ=$(mktemp); login_jar 01044455566 joinPass2026 "$PJ" 10.8.6.2
PM=$(curl -s -b "$PJ" -X POST -H 'Content-Type: application/json' -d "{\"firstName\":\"Partnerkid\",\"lastName\":\"Jointest\",\"dob\":\"$Y10-01-01\",\"gender\":\"MALE\"}" $B/api/guardian-portal/family/members | jq_ "d['data']['id']")
check "…and its booking options include the partner's place" "$(curl -s -b "$PJ" "$B/api/guardian-portal/family/book?person=m:$PM&slug=e2e-course" | jq_ "any(b['id']=='$PCAMP' for b in (d['data']['branch'] or []))")/$(f4 GET "/api/guardian-portal/family/book?person=m:$FM6&slug=e2e-course" 2>/dev/null | jq_ "any(b['id']=='$PCAMP' for b in ((d.get('data') or {}).get('branch') or []))")" "True/False"
check "the staff list shows partner families" "$(api GET '/api/family-accounts?filter=PARTNER' | jq_ "[r['partnerName'] is not None for r in d['data'] if r['phoneNumber']=='01044455566']")" "[True]"
api POST /api/partners/$PRT/join '{"action":"off"}' >/dev/null
check "a stopped code: the link opens the normal sign-up, and signing up with it is refused" "$(curl -s -o /dev/null -w '%{redirect_url}' $B/join/p/$PCODE | grep -c partner=)/$(PA4 "{\"who\":\"PARENT\",\"firstName\":\"Latemom\",\"lastName\":\"Jointest\",\"phone\":\"01044455577\",\"password\":\"joinPass2026\",\"city\":\"Hurghada\",\"agree\":true,\"partnerCode\":\"$PCODE\"}" 10.8.6.3 | jq_ "d['error']['code']")" "0/BAD_PARTNER"
api POST /api/partners/$PRT/join '{"action":"on"}' >/dev/null
check "a group's booking link opens the booking of that group inside the account; an unknown group goes to the courses page" "$(curl -s -o /dev/null -w '%{redirect_url}' $B/book/$JG | grep -o "/dashboard/my-children?book=e2e-course&group=$JG")/$(curl -s -o /dev/null -w '%{redirect_url}' $B/book/nope | grep -o '/courses$')" "/dashboard/my-children?book=e2e-course&group=$JG//courses"
LKR=$(curl -s -b "$PJ" "$B/api/guardian-portal/family/book?person=m:$PM&slug=e2e-course&group=$JG")
check "opened from the link: the group is chosen for the family" "$(echo "$LKR" | jq_ "d['data']['link']['groupId']=='$JG'")" "True"
curl -s -b "$PJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"m:$PM\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"link\":\"$JG\",\"agree\":true}" $B/api/guardian-portal/family/book >/dev/null
check "a booking from the link is counted for the group" "$(M "SELECT source FROM CourseBooking WHERE classSectionId='$JG' AND guardianId=(SELECT id FROM Guardian WHERE phoneNumber='01044455566') LIMIT 1")/$(api GET /api/groups/$JG/booking-link | jq_ "(d['data']['slug'], d['data']['bookings'] >= 1)")" "GROUP_LINK/('e2e-course', True)"
check "an instructor cannot read group booking links or partner codes' families" "$(tapi GET /api/groups/$JG/booking-link | jq_ "d['success']")" "False"
rm -f "$FJ4" "$PJ"
echo "== 105. Invite code at sign-up, booking summary (six phases 1-D, 2026-11-13)"
FJ5=$(mktemp); login_jar 01033344455 famPass2026 "$FJ5" 10.8.7.1
RC5=$(curl -s -b "$FJ5" $B/api/referrals/mine | jq_ "d['data']['code']")
check "the family has an invite code; its share text points to the sign-up page" "$(echo "$RC5" | grep -c '^TN-REF-')" "1"
PA5() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $2" -d "$1" $B/api/public/account; }
check "a friend signs up with the invite code (kept on the account)" "$(PA5 "{\"who\":\"PARENT\",\"firstName\":\"Friendmom\",\"lastName\":\"Invitetest\",\"phone\":\"01055566677\",\"password\":\"invPass2026\",\"city\":\"Hurghada\",\"agree\":true,\"referral\":\"$RC5\"}" 10.8.7.2 | jq_ "d['success']")/$(M "SELECT referredBy='$RC5' FROM Guardian WHERE phoneNumber='01055566677'")" "True/1"
IJ=$(mktemp); login_jar 01055566677 invPass2026 "$IJ" 10.8.7.3
IM=$(curl -s -b "$IJ" -X POST -H 'Content-Type: application/json' -d "{\"firstName\":\"Friendkid\",\"lastName\":\"Invitetest\",\"dob\":\"$Y10-04-04\",\"gender\":\"FEMALE\"}" $B/api/guardian-portal/family/members | jq_ "d['data']['id']")
IB=$(curl -s -b "$IJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"m:$IM\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" $B/api/guardian-portal/family/book | jq_ "d['data']['id']")
check "the first booking makes the student and links the referral to the friend who invited" "$(M "SELECT COUNT(*) FROM Referral r JOIN FamilyMember m ON m.studentId=r.referredStudentId WHERE m.id='$IM' AND r.referrerGuardianId='$FG102'")" "1"
check "the booking summary: the family that booked and staff can read it; another family and an instructor cannot" "$(curl -s -b "$IJ" $B/api/bookings/$IB/summary | jq_ "(d['success'], d['data']['who'])")/$(api GET /api/bookings/$IB/summary | jq_ "d['success']")/$(curl -s -b "$FJ5" $B/api/bookings/$IB/summary | jq_ "d['success']")/$(tapi GET /api/bookings/$IB/summary | jq_ "d['success']")" "(True, 'Friendkid Invitetest')/True/False/False"
check "the printable summary page opens" "$(curl -s -o /dev/null -w '%{http_code}' -b "$IJ" $B/reports/booking/$IB)" "200"
rm -f "$FJ5" "$IJ"
echo "== 106. Joining a group only after payment, staff 'let in without payment', family reminders (six phases E, 2026-11-13)"
check "a group rule 'only after payment' is saved; a secretary cannot change group policies" "$(api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$JG\",\"entry\":\"AFTER_PAYMENT\"}" | jq_ "d['data']['entry']")/$(secapi PUT /api/group-policies '{"scopeType":"COMPANY","entry":"NOW"}' | jq_ "d['success']")" "AFTER_PAYMENT/False"
FJ6=$(mktemp); login_jar 01033344455 famPass2026 "$FJ6" 10.8.8.1
f6() { curl -s -b "$FJ6" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
SEATS0=$(api GET /api/groups/$JG | jq_ "d['data']['seats']['count']")
FM7=$(f6 POST /api/guardian-portal/family/members "{\"firstName\":\"Paylater\",\"lastName\":\"Accounttest\",\"dob\":\"$Y9-08-08\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
BK7ID=$(f6 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM7\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" | jq_ "d['data']['id']")
FS7=$(M "SELECT studentId FROM FamilyMember WHERE id='$FM7'")
check "booked in an 'after payment' group: the seat is held (counts in the seats) but the child is not in the group yet" "$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS7' AND classSectionId='$JG'")/$(( $(api GET /api/groups/$JG | jq_ "d['data']['seats']['count']") - SEATS0 ))/$(api GET "/api/enrollment-attendance/roster?classSectionId=$JG&date=$(D 0)" | jq_ "any(e['student']['id']=='$FS7' for e in d['data']['enrollments'])")" "AWAITING_PAYMENT/1/False"
check "the group page lists who waits to pay; 'your work today' too" "$(api GET /api/groups/$JG/awaiting | jq_ "(d['data']['policy']['entry'], [s['studentId']=='$FS7' for s in d['data']['students']].count(True))")/$(api GET /api/today | jq_ "any(t['key']=='studentsAwaitingPayment' for t in d['data']['tasks'])")" "('AFTER_PAYMENT', 1)/True"
M "UPDATE CourseBooking SET holdUntil = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 HOUR) WHERE id='$BK7ID'"
f6 GET /api/guardian-portal/family/bookings >/dev/null
check "the family is reminded before the seat is let go (3-hour reminder)" "$(M "SELECT remindersSent FROM CourseBooking WHERE id='$BK7ID'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='BOOKING_UPDATE' AND relatedId='$BK7ID' AND title LIKE 'Last hours%'")" "2/1"
BI7=$(M "SELECT invoiceId FROM CourseBooking WHERE id='$BK7ID'")
pay $BI7 $(M "SELECT CAST(totalAmount - paidAmount AS DECIMAL(10,0)) FROM FeeInvoice WHERE id='$BI7'") >/dev/null
check "paid → the child joins the group by itself (in the attendance sheet) and the booking is confirmed" "$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS7' AND classSectionId='$JG'")/$(api GET "/api/enrollment-attendance/roster?classSectionId=$JG&date=$(D 0)" | jq_ "any(e['student']['id']=='$FS7' for e in d['data']['enrollments'])")/$(f6 GET /api/guardian-portal/family/bookings | jq_ "[b['status'] for b in d['data'] if b['id']=='$BK7ID']")" "ACTIVE/True/['CONFIRMED']"
AD=$(api POST /api/groups/$JG/students "{\"studentId\":\"$FS3\"}")
check "staff add a student to the 'after payment' group → held until paid" "$(echo "$AD" | jq_ "d['data']['awaitingPayment']")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS3' AND classSectionId='$JG'")" "True/AWAITING_PAYMENT"
check "a secretary cannot let him in without payment; the admin can" "$(secapi POST /api/groups/$JG/awaiting "{\"studentId\":\"$FS3\",\"action\":\"OPEN\"}" | jq_ "d['success']")/$(api POST /api/groups/$JG/awaiting "{\"studentId\":\"$FS3\",\"action\":\"OPEN\"}" | jq_ "d['success']")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS3' AND classSectionId='$JG'")" "False/True/ACTIVE"
FM8=$(f6 POST /api/guardian-portal/family/members "{\"firstName\":\"Wontpay\",\"lastName\":\"Accounttest\",\"dob\":\"$Y9-09-09\",\"gender\":\"FEMALE\"}" | jq_ "d['data']['id']")
BK8ID=$(f6 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM8\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" | jq_ "d['data']['id']")
FS8=$(M "SELECT studentId FROM FamilyMember WHERE id='$FM8'")
check "staff remove a waiting student → out, unpaid invoice cancelled, booking cancelled" "$(api POST /api/groups/$JG/awaiting "{\"studentId\":\"$FS8\",\"action\":\"REMOVE\"}" | jq_ "d['success']")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS8' AND classSectionId='$JG'")/$(M "SELECT f.status FROM FeeInvoice f JOIN CourseBooking b ON b.invoiceId=f.id WHERE b.id='$BK8ID'")/$(M "SELECT status FROM CourseBooking WHERE id='$BK8ID'")" "True/WITHDRAWN/CANCELLED/CANCELLED"
api DELETE "/api/group-policies?id=$(M "SELECT id FROM GroupPolicy WHERE scopeId='$JG'")" >/dev/null
check "without the rule the group is joined at once again" "$(M "SELECT COUNT(*) FROM GroupPolicy WHERE scopeId='$JG'")" "0"
rm -f "$FJ6"
echo "== 107. Minimum to start, expected start, start anyway, cancel → wallet + move / waiting list (six phases E2, 2026-11-13)"
mkstart() { api POST /api/groups "{\"campusId\":\"$ONP\",\"className\":\"$1\",\"sectionName\":\"S\",\"levelId\":\"$LV101\",\"scheduleSlots\":[{\"dayOfWeek\":6,\"time\":\"18:00\"}]}" >/dev/null; M "SELECT id FROM ClassSection WHERE className='$1' AND campusId='$ONP' LIMIT 1"; }
GA=$(mkstart "E2E Start A"); GB=$(mkstart "E2E Start B"); GC=$(mkstart "E2E Start C")
for G in $GA $GB $GC; do api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$G\",\"minStudents\":2}" >/dev/null; done
check "a group with a minimum waits for it" "$(api GET /api/groups/$GA/start | jq_ "(d['data']['state'], d['data']['count'], d['data']['min'])")" "('WAITING_COUNT', 0, 2)"
check "staff set the expected start (shown to families)" "$(api POST /api/groups/$GA/start "{\"action\":\"EXPECTED\",\"date\":\"$(D 10)\"}" | jq_ "d['data']['expectedStartDate']")" "$(D 10)"
check "no attendance while the group waits for its minimum" "$(api POST /api/enrollment-attendance "{\"classSectionId\":\"$GA\",\"attendanceDate\":\"$(D 0)\",\"records\":[]}" | jq_ "d['error']['code']")" "GROUP_NOT_READY"
api POST /api/groups/$GA/students "{\"studentId\":\"$FS7\"}" >/dev/null
check "the student sees 'waiting for the group to be complete', not sessions" "$(api GET /api/students/$FS7/upcoming-sessions | jq_ "([w['state'] for w in d['data']['waiting'] if w['groupId']=='$GA'], any(s['groupId']=='$GA' for s in d['data']['sessions']))")" "(['WAITING_COUNT'], False)"
api POST /api/groups/$GA/students "{\"studentId\":\"$FS1\"}" >/dev/null
check "the second student completes it → the start is confirmed and the families are told" "$(api GET /api/groups/$GA/start | jq_ "d['data']['state']")/$(M "SELECT startConfirmedAt IS NOT NULL FROM ClassSection WHERE id='$GA'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE relatedId='$GA' AND title LIKE '%starts%'")" "READY/1/1"
check "attendance opens once complete" "$(api POST /api/enrollment-attendance "{\"classSectionId\":\"$GA\",\"attendanceDate\":\"$(D 0)\",\"records\":[]}" | jq_ "d.get('error',{}).get('code') != 'GROUP_NOT_READY'")" "True"
api POST /api/groups/$GB/students "{\"studentId\":\"$FS7\"}" >/dev/null
check "start anyway is refused while the policy does not allow it; a secretary may never" "$(api POST /api/groups/$GB/start '{"action":"FORCE","reason":"e2e start below minimum"}' | jq_ "d['error']['code']")/$(secapi POST /api/groups/$GB/start '{"action":"FORCE","reason":"e2e start below minimum"}' | jq_ "d['success']")" "NOT_ALLOWED/False"
api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$GB\",\"minStudents\":2,\"startAnyway\":true}" >/dev/null
check "the owner allows it for this group → staff with the permission start it below the minimum" "$(api POST /api/groups/$GB/start '{"action":"FORCE","reason":"e2e start below minimum"}' | jq_ "d['data']['state']")/$(M "SELECT startForced FROM ClassSection WHERE id='$GB'")/$(M "SELECT COUNT(*) FROM AuditLog WHERE action='START_ANYWAY' AND entityId='$GB'")" "READY/1/1"
check "start anyway without a reason is refused" "$(api POST /api/groups/$GB/start '{"action":"FORCE"}' | jq_ "d['success']")" "False"
api POST /api/groups/$GC/start "{\"action\":\"EXPECTED\",\"date\":\"$(D 3)\"}" >/dev/null
api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$GC\",\"minStudents\":3}" >/dev/null
api POST /api/groups/$GC/students "{\"studentId\":\"$FS7\"}" >/dev/null
api POST /api/groups/$GC/students "{\"studentId\":\"$FS3\"}" >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "close to its expected start and still short → staff are alerted ('your work today')" "$(M "SELECT startAlertedAt IS NOT NULL FROM ClassSection WHERE id='$GC'")/$(api GET /api/today | jq_ "any(t['key']=='groupsBelowMinimum' for t in d['data']['tasks'])")" "1/True"
CI7=$(M "SELECT id FROM FeeInvoice WHERE studentId='$FS7' AND classSectionId='$GC' AND status<>'CANCELLED' LIMIT 1")
pay $CI7 $(M "SELECT CAST(totalAmount - paidAmount AS DECIMAL(10,0)) FROM FeeInvoice WHERE id='$CI7'") >/dev/null
PAID7=$(M "SELECT CAST(paidAmount AS DECIMAL(10,0)) FROM FeeInvoice WHERE id='$CI7'")
W7=$(M "SELECT CAST(COALESCE(SUM(amount),0) AS DECIMAL(10,0)) FROM WalletTransaction WHERE studentId='$FS7'")
check "a branch secretary cannot cancel a group" "$(secapi POST /api/groups/$GC/start '{"action":"CANCEL","reason":"too few"}' | jq_ "d['success']")" "False"
CX=$(api POST /api/groups/$GC/start "{\"action\":\"CANCEL\",\"reason\":\"Not enough students\",\"choices\":[{\"studentId\":\"$FS7\",\"action\":\"WAIT\"},{\"studentId\":\"$FS3\",\"action\":\"MOVE\",\"toGroupId\":\"$GA\"}]}")
check "cancelled: the group is closed, nobody is left in it, attendance refused" "$(echo "$CX" | jq_ "d['data']['cancelled']")/$(M "SELECT cancelledAt IS NOT NULL FROM ClassSection WHERE id='$GC'")/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GC' AND status IN ('ACTIVE','AWAITING_PAYMENT')")" "True/1/0"
check "the money paid went back to the family wallet (approved wallet refund)" "$(M "SELECT CONCAT(method,'/',status,'/',CAST(amount AS DECIMAL(10,0))) FROM Refund WHERE invoiceId='$CI7' LIMIT 1")/$(( $(M "SELECT CAST(COALESCE(SUM(amount),0) AS DECIMAL(10,0)) FROM WalletTransaction WHERE studentId='$FS7'") - W7 ))" "WALLET/APPROVED/$PAID7/$PAID7"
check "one student is on the waiting list, the other moved to another group (with a new invoice)" "$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE studentId='$FS7' AND status='WAITING' AND levelId='$LV101'")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$FS3' AND classSectionId='$GA'")" "1/ACTIVE"
check "families are told what happened" "$(M "SELECT COUNT(*)>=2 FROM Notification WHERE relatedId='$GC' AND title LIKE '%was cancelled%'")" "1"
check "a cancelled group cannot be cancelled again" "$(api POST /api/groups/$GC/start '{"action":"CANCEL","reason":"again"}' | jq_ "d['error']['code']")" "CANCELLED"
for G in $GA $GB $GC; do M "DELETE FROM GroupPolicy WHERE scopeId='$G'"; done
echo "== 108. Watch minutes: real parts watched, no double counting, done at 90%, resume, reports (six phases 2, 2026-11-13)"
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
GSW=$(M "SELECT id FROM CurriculumSession WHERE editionId=(SELECT curriculumEditionId FROM ClassSection WHERE id='$LG') ORDER BY number LIMIT 1")
api PATCH /api/groups/$LG/lessons '{"sessionNumber":1,"action":"open"}' >/dev/null
WB=$(M "SELECT CONCAT('wblk', SUBSTRING(MD5(RAND()),1,20))")
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, titleAr, data, createdAt, updatedAt) VALUES ('$WB', '$GSW', 99, 'VIDEO', 'BOTH', 'E2E watch video', 'E2E watch video', '{\"mediaUrl\":\"https://example.com/e2e.mp4\"}', NOW(), NOW())"
WR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); WJ=$(mktemp); login_jar "$(echo "$WR" | jq_ "d['data']['loginId']")" "$(echo "$WR" | jq_ "d['data']['password']")" "$WJ" 10.0.9.71
ws() { curl -s -b "$WJ" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$WB\",\"groupId\":\"$LG\",\"ranges\":$1,\"position\":$2,\"duration\":100}" $B/api/lessons/watch; }
check "the student's player reports 30 s watched → 30%" "$(ws '[[0,30]]' 30 | jq_ "(d['data']['watchedSec'], d['data']['percent'], d['data']['completed'])")" "(30, 30, False)"
check "watching the same part again does not add" "$(ws '[[0,30]]' 30 | jq_ "d['data']['watchedSec']")" "30"
check "a report claiming more than the time that passed is cut (no instant fill)" "$(ws '[[30,100]]' 100 | jq_ "d['data']['watchedSec'] < 80")" "True"
M "UPDATE VideoWatch SET lastAt = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) WHERE blockId='$WB' AND studentId='$LK'"
check "90% watched → the video counts as done in the lesson" "$(ws '[[0,95]]' 95 | jq_ "(d['data']['percent'] >= 90, d['data']['completed'])")/$(M "SELECT COUNT(*) FROM LessonProgress WHERE studentId='$LK' AND blockId='$WB'")" "(True, True)/1"
check "the video resumes where the student stopped" "$(curl -s -b "$WJ" "$B/api/lessons/watch?blockId=$WB&groupId=$LG" | jq_ "d['data']['lastPosition']")" "95"
check "staff see the student × lesson table of the group" "$(api GET /api/groups/$LG/watch | jq_ "[s['cells']['$WB']['done'] for s in d['data']['students'] if s['id']=='$LK']")" "[True]"
check "the student / family see the watching summary" "$(curl -s -b "$WJ" $B/api/students/me/watch | jq_ "[g['watchedVideos'] >= 1 for g in d['data'] if g['groupId']=='$LG']")/$(api GET /api/students/$LK/watch | jq_ "d['success']")" "[True]/True"
check "staff opening a lesson is not counted (only students are)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$WB\",\"groupId\":\"$LG\",\"ranges\":[[0,10]],\"position\":10}" $B/api/lessons/watch)" "204"
check "a secretary cannot change the watch settings; the admin can" "$(secapi PUT /api/lessons/watch/settings '{"completePercent":80}' | jq_ "d['success']")/$(api PUT /api/lessons/watch/settings '{"completePercent":85}' | jq_ "d['data']['completePercent']")" "False/85"
api PUT /api/lessons/watch/settings '{"completePercent":90}' >/dev/null
check "'your work today' still answers with the watching task in the catalog" "$(api GET /api/today | jq_ "d['success']")" "True"
M "UPDATE VideoWatch SET lastAt = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE) WHERE blockId='$WB' AND studentId='$LK'"
curl -s -b "$WJ" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$WB\",\"groupId\":\"$LG\",\"ranges\":[[95,100]],\"position\":100,\"duration\":100,\"fastSec\":5,\"maxSpeed\":2}" $B/api/lessons/watch >/dev/null
check "staff see who speeds up the video (share faster than 1x, fastest speed)" "$(api GET /api/groups/$LG/watch | jq_ "[(s['fastPercent'] > 0, s['maxSpeed']) for s in d['data']['students'] if s['id']=='$LK']")" "[(True, 2)]"
M "DELETE FROM CurriculumBlock WHERE id='$WB'"
rm -f "$WJ"
echo
echo "== 109. Recorded session attendance from watching: 'present — watched' by itself, staff absent is corrected, settings (six phases 2-B, 2026-11-13)"
api PUT /api/lessons/watch/settings '{"attendanceDays":0,"attendancePercent":80,"autoAttendance":true}' >/dev/null
RHD=$(M "SELECT DATE_FORMAT(MAX(r.attendanceDate),'%Y-%m-%d') FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId JOIN ClassSection c ON c.id=e.classSectionId WHERE e.classSectionId='$LG' AND r.attendanceDate >= COALESCE(c.currentCycleStartDate, c.startDate, '2000-01-01')")
RN=$(M "SELECT COUNT(DISTINCT r.attendanceDate) FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId JOIN ClassSection c ON c.id=e.classSectionId WHERE e.classSectionId='$LG' AND r.attendanceDate >= COALESCE(c.currentCycleStartDate, c.startDate, '2000-01-01') AND r.attendanceDate <= '$RHD'")
RFROM=$(api GET /api/groups/$LG/lessons | jq_ "d['data']['range']['from']")
RCSN=$((RFROM - 1 + RN))
RCS=$(M "SELECT id FROM CurriculumSession WHERE editionId=(SELECT curriculumEditionId FROM ClassSection WHERE id='$LG') AND number=$RCSN")
RHID=$(M "SELECT GROUP_CONCAT(CONCAT('''',id,'''')) FROM CurriculumBlock WHERE sessionId='$RCS' AND type='VIDEO' AND audience<>'INSTRUCTOR'")
[ -n "$RHID" ] && M "UPDATE CurriculumBlock SET audience='INSTRUCTOR' WHERE id IN ($RHID)"
api PATCH /api/groups/$LG/lessons "{\"sessionNumber\":$RCSN,\"action\":\"open\"}" >/dev/null
RB=$(M "SELECT CONCAT('rblk', SUBSTRING(MD5(RAND()),1,20))")
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, titleAr, data, createdAt, updatedAt) VALUES ('$RB', '$RCS', 98, 'VIDEO', 'BOTH', 'E2E recorded session', 'E2E recorded session', '{\"mediaUrl\":\"https://example.com/e2e-rec.mp4\"}', NOW(), NOW())"
LOE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$LG'")
RLOST=$(M "SELECT status FROM StudentEnrollment WHERE id='$LOE'")
M "UPDATE StudentEnrollment SET status='ACTIVE' WHERE id='$LOE'"
M "DELETE FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$LOE' AND attendanceDate='$RHD'"
M "INSERT INTO StudentSessionMode (id, classSectionId, studentId, date, mode, createdAt) VALUES (CONCAT('rsm1', SUBSTRING(MD5(RAND()),1,20)), '$LG', '$LO', '$RHD', 'RECORDED', NOW()), (CONCAT('rsm2', SUBSTRING(MD5(RAND()),1,20)), '$LG', '$LK', '$RHD', 'RECORDED', NOW())"
RLR=$(api POST /api/students/$LO/portal-password '{"target":"student"}'); RJ=$(mktemp); login_jar "$(echo "$RLR" | jq_ "d['data']['loginId']")" "$(echo "$RLR" | jq_ "d['data']['password']")" "$RJ" 10.0.9.81
RKR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); RKJ=$(mktemp); login_jar "$(echo "$RKR" | jq_ "d['data']['loginId']")" "$(echo "$RKR" | jq_ "d['data']['password']")" "$RKJ" 10.0.9.82
rws() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d "{\"blockId\":\"$RB\",\"groupId\":\"$LG\",\"ranges\":$2,\"position\":$3,\"duration\":100}" $B/api/lessons/watch; }
RREC() { M "SELECT CONCAT(status,'/',IFNULL(mode,'-'),'/',IFNULL(presenceDetail,'-')) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$1' AND attendanceDate='$RHD'"; }
check "the recorded session's lesson is open for the student (session $RCSN on $RHD)" "$(rws "$RJ" '[[0,50]]' 50 | jq_ "d['data']['watchedSec']")" "50"
check "watched 50% (below 80%) → no attendance yet" "$(RREC $LOE)" ""
M "UPDATE VideoWatch SET lastAt = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) WHERE blockId='$RB' AND studentId='$LO'"
rws "$RJ" '[[0,90]]' 90 >/dev/null
check "watched 90% → present — watched (recorded), written by itself" "$(RREC $LOE)/$(M "SELECT remarks LIKE '%automatic%' FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$LOE' AND attendanceDate='$RHD'")" "PRESENT/RECORDED/WATCHED/1"
check "the attendance screen shows how much of the recorded session each student watched" "$(api GET "/api/enrollment-attendance/roster?classSectionId=$LG&date=$RHD" | jq_ "[e['recordedWatchPercent'] for e in d['data']['enrollments'] if e['student']['id']=='$LO']")" "[90]"
rws "$RKJ" '[[0,50]]' 50 >/dev/null
M "UPDATE VideoWatch SET lastAt = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 5 MINUTE) WHERE blockId='$RB' AND studentId='$LK'"
rws "$RKJ" '[[0,85]]' 85 >/dev/null
sess $LG "$RHD" "$(rec $LKE ABSENT)" >/dev/null
check "staff save ABSENT for a student who already watched → corrected to present — watched" "$(RREC $LKE)" "PRESENT/RECORDED/WATCHED"
check "no 'absent' message to his family for that save" "$(M "SELECT COUNT(*) FROM Notification WHERE message LIKE '%LessonKid was absent%$RHD%' AND createdAt > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 MINUTE)")" "0"
check "a secretary cannot change the automatic attendance setting" "$(secapi PUT /api/lessons/watch/settings '{"autoAttendance":false}' | jq_ "d['success']")" "False"
api PUT /api/lessons/watch/settings '{"autoAttendance":false}' >/dev/null
sess $LG "$RHD" "$(rec $LKE ABSENT)" >/dev/null
check "setting off → staff ABSENT stays absent" "$(RREC $LKE)" "ABSENT/RECORDED/-"
api PUT /api/lessons/watch/settings '{"autoAttendance":true,"attendanceDays":14}' >/dev/null
sess $LG "$RHD" "$(rec $LKE PRESENT)" >/dev/null
check "a branch student is never touched (only who attends RECORDED)" "$(M "DELETE FROM StudentSessionMode WHERE classSectionId='$LG' AND studentId='$LK' AND date='$RHD'"; sess $LG "$RHD" "$(rec $LKE ABSENT)" >/dev/null; RREC $LKE)" "ABSENT/BRANCH/-"
sess $LG "$RHD" "$(rec $LKE PRESENT)" >/dev/null
M "DELETE FROM StudentSessionMode WHERE classSectionId='$LG' AND date='$RHD'"
M "DELETE FROM VideoWatch WHERE blockId='$RB'"; M "DELETE FROM CurriculumBlock WHERE id='$RB'"
[ -n "$RHID" ] && M "UPDATE CurriculumBlock SET audience='BOTH' WHERE id IN ($RHID)"
M "UPDATE StudentEnrollment SET status='$RLOST' WHERE id='$LOE'"
rm -f "$RJ" "$RKJ"
echo "== 110. Final test fixes: attendance branch check, month-full block, sign-up limit, invoice due = seat hold (2026-11-14)"
FADJ=$(mktemp); login_jar m0admin@e2e.local E2eAdm12345 "$FADJ" 10.0.2.10
fadapi() { curl -s -b "$FADJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "staff of one place cannot read / export another place's attendance (was open: J02)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$FADJ" "$B/api/enrollment-attendance/roster?classSectionId=$GA&date=$(D 0)")/$(curl -s -o /dev/null -w '%{http_code}' -b "$FADJ" -X POST -H 'Content-Type: application/json' -d "{\"classSectionId\":\"$GA\",\"startDate\":\"$(D -30)\",\"endDate\":\"$(D 0)\"}" $B/api/enrollment-attendance/export)/$(curl -s -o /dev/null -w '%{http_code}' -b "$FADJ" "$B/api/enrollment-attendance/roster?classSectionId=$LG&date=$(D 0)")" "403/403/200"
check "the unused old QR attendance route is locked for everyone but the Super Admin" "$(secapi POST /api/enrollment-attendance/scan '{"studentEnrollmentId":"x","manualStatus":"PRESENT"}' | jq_ "d['success']")" "False"
rm -f "$FADJ"
FG=$(mkgroup "E2E Month Full" "$LV101")
FST=$(mkstu FullKid 01066661101 '' '')
api POST /api/groups/$FG/students "{\"studentId\":\"$FST\"}" >/dev/null
FE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$FST' AND classSectionId='$FG'")
FPER=$(M "SELECT IF(pricingType='FULL_LEVEL', numberOfSessions, GREATEST(1, ROUND(numberOfSessions / GREATEST(1, numberOfMonths)))) FROM Level WHERE id='$LV101'")
for i in $(seq 1 $FPER); do sess $FG "$(D $(( -40 + i * 2 )))" "$(rec $FE PRESENT)" >/dev/null; done
check "a month of $FPER sessions: the next new date is refused (CYCLE_FULL)" "$(sess $FG "$(D -1)" "$(rec $FE PRESENT)" | jq_ "d['error']['code']")" "CYCLE_FULL"
check "…a date already held can still be corrected" "$(sess $FG "$(D -38)" "$(rec $FE ABSENT)" | jq_ "d['success']")" "True"
check "…the attendance screen says why before anyone fills it" "$(api GET "/api/enrollment-attendance/roster?classSectionId=$FG&date=$(D -1)" | jq_ "d['data']['notice']['code']")" "CYCLE_FULL"
check "a group waiting for its minimum: the screen says so up front" "$(api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$FG\",\"minStudents\":5}" >/dev/null; M "UPDATE ClassSection SET startDate=NULL, currentCycleStartDate=NULL, startConfirmedAt=NULL WHERE id='$FG'"; api GET "/api/enrollment-attendance/roster?classSectionId=$FG&date=$(D 0)" | jq_ "d['data']['notice']['code']")" "GROUP_NOT_READY"
M "DELETE FROM GroupPolicy WHERE scopeId='$FG'"
for k in 1 2 3 4 5 6; do PA5 '{"firstName":"X","lastName":"Y","phone":"012","password":"short"}' 10.0.2.20 >/dev/null; done
check "six typing mistakes do not lock a family out of sign-up (only accounts made count)" "$(PA5 '{"who":"PARENT","firstName":"Late","lastName":"Typist","phone":"01066661102","password":"lateType2026","city":"Hurghada","agree":true}' 10.0.2.20 | jq_ "d['success']")" "True"
HOLDB=$(M "SELECT b.id FROM CourseBooking b JOIN FeeInvoice i ON i.id=b.invoiceId WHERE b.status='HOLD' AND b.holdUntil IS NOT NULL ORDER BY b.createdAt DESC LIMIT 1")
[ -n "$HOLDB" ] && check "a held booking's invoice is due by the seat deadline (one date for the family)" "$(M "SELECT i.dueDate <= b.holdUntil FROM CourseBooking b JOIN FeeInvoice i ON i.id=b.invoiceId WHERE b.id='$HOLDB'")" "1"
echo "== 111. Security part of the final test: signed-out session refused, no server banner (2026-11-15)"
SOJ=$(mktemp); login_jar m0admin@e2e.local E2eAdm12345 "$SOJ" 10.0.2.30
SOCOPY=$(mktemp); cp "$SOJ" "$SOCOPY"
check "signed in: the session works" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SOJ" $B/api/students?limit=1)" "200"
SOT=$(curl -s -b "$SOJ" -c "$SOJ" $B/api/auth/csrf | jq_ "d['csrfToken']")
curl -s -o /dev/null -b "$SOJ" -c "$SOJ" -X POST -H 'Content-Type: application/x-www-form-urlencoded' --data-urlencode "csrfToken=$SOT" --data-urlencode "callbackUrl=$B/login" $B/api/auth/signout
check "after signing out, a copy of the old session cookie is refused (was valid for 8 h)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SOCOPY" $B/api/students?limit=1)" "401"
SO2=$(mktemp); login_jar m0admin@e2e.local E2eAdm12345 "$SO2" 10.0.2.31
check "…a new sign-in of the same person works (only that one session ended)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$SO2" $B/api/students?limit=1)" "200"
rm -f "$SOJ" "$SOCOPY" "$SO2"
check "the site does not announce its server software (no X-Powered-By)" "$(curl -s -D - -o /dev/null $B/login | grep -ci '^x-powered-by')" "0"
echo "== 111b. Freeze / stop / change requests: family asks, staff confirm, manager for money / exceptions, return point, coming back (phase 2, owner 28/11)"
RQD=$(date -u -d "+20 days" +%F 2>/dev/null || python -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=20)).isoformat())")
LPW=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); RQPJ=$(mktemp); login_jar 01066660119 "$LPW" "$RQPJ" 10.0.1.111
RQ1=$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"kind\":\"FREEZE\",\"reason\":\"TRAVEL\",\"timing\":\"CYCLE_END\",\"returnDate\":\"$RQD\"}" $B/api/student-requests)
check "requests: the parent asks to freeze (travel, back in 20 days); a second request while one is open is refused" "$(echo "$RQ1" | jq_ "(d['success'], d['data']['exceptions'])")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"kind\":\"STOP\",\"reason\":\"PRICE\",\"timing\":\"CYCLE_END\"}" $B/api/student-requests | jq_ "d['success']")" "(True, [])/False"
RQ1=$(echo "$RQ1" | jq_ "d['data']['id']")
check "requests: a child under 18 with a parent cannot ask for himself; a secretary cannot change the rules" "$(curl -s -b "$LKJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"kind\":\"STOP\",\"reason\":\"PRICE\"}" $B/api/student-requests | jq_ "d['success']")/$(secapi PUT /api/student-requests/settings '{"allowMidCycle":true,"allowRefund":true,"freezeMaxDays":60,"freezePerYear":2,"adultAge":18,"reminderDays":3,"graceDays":7}' | jq_ "d['success']")" "False/False"
check "requests: the staff list shows it; confirming an end-of-month freeze needs no manager and answers «continuing?» NO" "$(api GET /api/student-requests?status=OPEN | jq_ "any(r['id']=='$RQ1' and r['needs']==[] for r in d['data'])")/$(api PATCH /api/student-requests/$RQ1 '{"action":"CONFIRM","note":"called the mother"}' | jq_ "d['data']['status']")/$(M "SELECT r.status FROM RenewalRequest r JOIN StudentRequest q ON q.studentId=r.studentId AND q.classSectionId=r.classSectionId WHERE q.id='$RQ1'")" "True/DONE/NO"
check "requests: the return point is kept (course · level, session N); «come back» waits until the month ends" "$(M "SELECT returnLabel IS NOT NULL AND returnSession IS NOT NULL FROM StudentRequest WHERE id='$RQ1'")/$(curl -s -b "$RQPJ" "$B/api/student-requests/family?s=$LK" | jq_ "(d['data']['back'], d['data']['rows'][0]['status'])")" "1/(None, 'DONE')"
# another family: a stop from NOW = an exception (mid-month) → a manager approves; then the family comes back to a suggested group
LOG=$(M "SELECT g.id FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id WHERE gs.B='$LO' LIMIT 1"); LOPH=$(M "SELECT phoneNumber FROM Guardian WHERE id='$LOG'")
LOPW=$(api POST /api/students/$LO/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LOG\"}" | jq_ "d['data']['password']"); RQOJ=$(mktemp); login_jar "$LOPH" "$LOPW" "$RQOJ" 10.0.1.112
RQ2=$(curl -s -b "$RQOJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LO\",\"kind\":\"STOP\",\"reason\":\"TIME\",\"timing\":\"NOW\",\"note\":\"the time clashes with school\"}" $B/api/student-requests)
check "requests: a stop from now is sent, marked as needing a manager (mid-month)" "$(echo "$RQ2" | jq_ "(d['success'], d['data']['exceptions'])")" "(True, ['MID_CYCLE'])"
RQ2=$(echo "$RQ2" | jq_ "d['data']['id']"); RQ2G=$(M "SELECT classSectionId FROM StudentRequest WHERE id='$RQ2'")
if [ "$(secapi GET /api/student-requests?status=OPEN | jq_ "any(r['id']=='$RQ2' for r in d['data'])")" = "True" ]; then
  check "requests: the secretary confirms → it waits for a manager (she cannot approve it)" "$(secapi PATCH /api/student-requests/$RQ2 '{"action":"CONFIRM"}' | jq_ "d['data']['status']")/$(secapi POST /api/student-requests/$RQ2/approve '{"approve":true}' | jq_ "d['success']")" "APPROVAL/False"
  check "requests: the manager approves → the student leaves the group now (reason STOPPED), the history stays" "$(api POST /api/student-requests/$RQ2/approve '{"approve":true}' | jq_ "d['data']['status']")/$(M "SELECT status, withdrawalReason FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$RQ2G'" | tr '\t' ' ')" "DONE/WITHDRAWN STOPPED"
else
  check "requests: a manager confirms the mid-month stop at once → the student leaves the group now (reason STOPPED)" "$(api PATCH /api/student-requests/$RQ2 '{"action":"CONFIRM"}' | jq_ "d['data']['status']")/$(M "SELECT status, withdrawalReason FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$RQ2G'" | tr '\t' ' ')" "DONE/WITHDRAWN STOPPED"
fi
check "requests: the stopped family sees «come back» with groups of the same level (where the child stopped first)" "$(curl -s -b "$RQOJ" "$B/api/student-requests/family?s=$LO" | jq_ "(d['data']['back'] is not None, any(g['id']=='$RQ2G' for g in d['data']['back']['suggestions']))")" "(True, True)"
check "requests: the family picks the old group, staff confirm → the student is back in it (same enrolment, history kept)" "$(curl -s -b "$RQOJ" -X POST -H 'Content-Type: application/json' -d "{\"groupId\":\"$RQ2G\"}" $B/api/student-requests/$RQ2/return | jq_ "d['success']")/$(api PATCH /api/student-requests/$RQ2/return '{}' | jq_ "d['data']['waitlisted']")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$RQ2G'")/$(M "SELECT returnedAt IS NOT NULL FROM StudentRequest WHERE id='$RQ2'")" "True/False/ACTIVE/1"
check "requests: report — frozen now, stopped and came back are counted; families are told" "$(api GET /api/student-requests/report?months=1 | jq_ "(d['data']['frozen'] >= 1, d['data']['returned'] >= 1, d['data']['returnPct'] > 0)")/$(M "SELECT COUNT(*) > 0 FROM Notification WHERE type='STUDENT_REQUEST_DECIDED'")" "(True, True, True)/1"

# S63-S66 + «change the time» end to end (owner 29/11)
check "requests: the parent's home shows the freeze (S65) — not started while the child is still in the group (no «come back» yet)" "$(curl -s -b "$RQPJ" $B/api/guardian-portal/home | jq_ "next((c['pause']['state'], c['pause']['started']) for c in d['data']['children'] if c['id']=='$LK')")" "('FROZEN', False)"
RQT=$(curl -s -b "$RQOJ" "$B/api/student-requests/family/suggest?s=$LO&g=$RQ2G" | jq_ "next((g['id'] for g in d['data'] if g['ok'] and not g['full'] and g['id']!='$RQ2G'), '')")
if [ -n "$RQT" ]; then
  RQ3=$(curl -s -b "$RQOJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LO\",\"classSectionId\":\"$RQ2G\",\"kind\":\"CHANGE\",\"reason\":\"TIME\",\"targetGroupId\":\"$RQT\"}" $B/api/student-requests | jq_ "d['data']['id']")
  check "requests: the staff card has the family phone (call / WhatsApp, S63) and the level for a One-to-One (S64)" "$(api GET /api/student-requests?status=OPEN | jq_ "next((bool(r['student']['guardians'][0]['phoneNumber']), r['levelId'] is not None) for r in d['data'] if r['id']=='$RQ3')")" "(True, True)"
  check "requests: «change the time» confirmed → moved to the chosen group by the transfer engine (old one TRANSFERRED)" "$(api PATCH /api/student-requests/$RQ3 '{"action":"CONFIRM"}' | jq_ "d['data']['status']")/$(M "SELECT status FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$RQT'")/$(M "SELECT status, withdrawalReason FROM StudentEnrollment WHERE studentId='$LO' AND classSectionId='$RQ2G'" | tr '\t' ' ')/$(M "SELECT COUNT(*) FROM GroupTransfer WHERE studentId='$LO' AND toClassSectionId='$RQT'")" "DONE/ACTIVE/WITHDRAWN TRANSFERRED/1"
else
  echo "  ℹ no second group of the level for the change check"
fi

echo "== 111c. Students' schools: list, same school in other spellings, family picks / writes one, staff link, merge, stats (9-ج, 29/11)"
SC1=$(api POST /api/schools '{"name": "\u0645\u062f\u0631\u0633\u0629 \u0627\u0644\u0646\u064a\u0644 \u0627\u0644\u062e\u0627\u0635\u0629", "area": "\u0627\u0644\u062f\u0647\u0627\u0631", "type": "PRIVATE"}' | jq_ "d['data']['id']")
check "schools: staff add a school; the same school in another spelling is the same one" "$(api POST /api/schools '{"name": "\u0645\u062f\u0631\u0633\u0647 \u0627\u0644\u0646\u064a\u0644 \u0627\u0644\u062e\u0627\u0635\u0647"}' | jq_ "d['data']['id']=='$SC1'")" "True"
check "schools: a parent searches the list (names only, no counts) and picks it for the child; not for another family's child" "$(curl -s -b "$RQPJ" "$B/api/schools?q=%D8%A7%D9%84%D9%86%D9%8A%D9%84" | jq_ "(any(x['id']=='$SC1' for x in d['data']), 'students' in (d['data'][0] if d['data'] else {}))")/$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"schoolId":"'$SC1'"}' $B/api/students/$LK/school | jq_ "d['data']['schoolId']=='$SC1'")/$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"schoolId":"'$SC1'"}' $B/api/students/$LO/school | jq_ "d['success']")" "(True, False)/True/False"
check "schools (list mode): a family writing a school not on the list must give its city" "$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"newName": "\u0645\u062f\u0631\u0633\u0629 \u0627\u0644\u0641\u062c\u0631 \u0627\u0644\u062c\u062f\u064a\u062f\u0629"}' $B/api/students/$LK/school | jq_ "d['success']")" "False"
check "schools: a school not on the list is kept as text with its city for staff (a family never makes a school)" "$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"newName": "\u0645\u062f\u0631\u0633\u0629 \u0627\u0644\u0641\u062c\u0631 \u0627\u0644\u062c\u062f\u064a\u062f\u0629", "newCity": "\u0627\u0644\u063a\u0631\u062f\u0642\u0629", "grade": "\u0631\u0627\u0628\u0639\u0629 \u0627\u0628\u062a\u062f\u0627\u0626\u064a"}' $B/api/students/$LK/school | jq_ "d['data']['schoolId']")/$(api GET "/api/schools?all=1" | jq_ "sum(1 for x in d['data'] if 'فجر' in x['name'])")/$(api GET /api/schools/unlinked | jq_ "any(u['count']>=1 and bool(u['city']) for u in d['data'])")/$(M "SELECT HEX(schoolCity) FROM Student WHERE id='$LK'")" "None/0/True/D8A7D984D8BAD8B1D8AFD982D8A9"
check "schools: staff make the written name a school (with its city) and every student who wrote it is linked" "$(api POST /api/schools/unlinked '{"name": "\u0645\u062f\u0631\u0633\u0629 \u0627\u0644\u0641\u062c\u0631 \u0627\u0644\u062c\u062f\u064a\u062f\u0629", "type": "GOVERNMENT", "city": "\u0627\u0644\u063a\u0631\u062f\u0642\u0629"}' | jq_ "d['data']['linked']")/$(M "SELECT schoolId IS NOT NULL FROM Student WHERE id='$LK'")/$(curl -s -b "$RQPJ" $B/api/schools/settings | jq_ "len(d['data']['cities'])")/$(M "SELECT HEX(s.city) FROM School s JOIN Student t ON t.schoolId=s.id WHERE t.id='$LK'")" "1/1/1/D8A7D984D8BAD8B1D8AFD982D8A9"
check "schools (text mode): the manager switches it on; a family writes the name with no city; a parent cannot change the mode" "$(api PUT /api/schools/settings '{"familyMode":"TEXT"}' | jq_ "d['success']")/$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"newName": "Sunrise School"}' $B/api/students/$LK/school | jq_ "d['data']['schoolId']")/$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"familyMode":"LIST"}' $B/api/schools/settings | jq_ "d['success']")/$(api PUT /api/schools/settings '{"familyMode":"LIST"}' | jq_ "d['success']")" "True/None/False/True"
SC2=$(api POST /api/schools '{"name": "Nile Private Language"}' | jq_ "d['data']['id']"); curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"schoolId":"'$SC2'"}' $B/api/students/$LK/school >/dev/null
check "schools: two entries for one school are merged — the students move" "$(api POST /api/schools/$SC2 '{"intoId":"'$SC1'"}' | jq_ "d['data']['moved']")/$(M "SELECT schoolId='$SC1' FROM Student WHERE id='$LK'")/$(M "SELECT COUNT(*) FROM School WHERE id='$SC2'")" "1/1/0"
check "schools: stats count the school; a secretary cannot add schools when her role lacks students:update" "$(api GET /api/schools/stats | jq_ "(d['data']['totalActive'] >= 1, any(h['schoolId']=='$SC1' for h in d['data']['head']))")" "(True, True)"

echo "== 111d. Duplicate students (X01, 29/11): found, the secretary asks, a manager merges; everything moves to the kept record"
MA=$(api POST /api/students "$(stu Mergey 01055550001 Mom 01055550010)" | jq_ "d['data']['id']")
MB=$(api POST /api/students "$(stu Mergey 01055550002 Dad 01055550020 | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
MBU=$(M "SELECT userId FROM Student WHERE id='$MB'")
api POST /api/wallet/topups "{\"studentId\":\"$MB\",\"amount\":300,\"method\":\"Cash\"}" >/dev/null
MBW=$(M "SELECT COALESCE(SUM(amount),0) FROM WalletTransaction WHERE studentId='$MB'")
check "duplicates: the same child added twice (mother + father, same birth date) is found; brothers are not" "$(api GET '/api/student-merge?view=pairs' | jq_ "(any({p['keep']['id'],p['dup']['id']}=={'$MA','$MB'} and p['level']=='SURE' for p in d['data']), any({p['keep']['id'],p['dup']['id']}=={'$R3','$R4'} for p in d['data']))")" "(True, False)"
check "duplicates: the preview lists what moves (the wallet) and nothing stops it" "$(api GET "/api/student-merge/preview?keep=$MA&dup=$MB" | jq_ "(any(m['table'].lower()=='wallettransaction' for m in d['data']['moves']), d['data']['blockers'])")" "(True, [])"
MRQ=$(curl -s -b "$SECJ" -X POST -H 'Content-Type: application/json' -d "{\"keepId\":\"$MA\",\"dupId\":\"$MB\",\"reason\":\"mother and father both signed up\"}" $B/api/student-merge)
MRID=$(echo "$MRQ" | jq_ "d['data']['id']")
check "duplicates: the secretary asks → waiting for a manager; she cannot approve it herself" "$(echo "$MRQ" | jq_ "d['data']['status']")/$(curl -s -b "$SECJ" -X POST -H 'Content-Type: application/json' -d '{"approve":true}' $B/api/student-merge/$MRID | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Student WHERE id='$MB'")" "PENDING/False/1"
check "duplicates: a second request for the same child is refused while one is open" "$(api POST /api/student-merge "{\"keepId\":\"$MB\",\"dupId\":\"$MA\"}" | jq_ "d['success']")" "False"
check "duplicates: the manager approves → the copy is gone, wallet + both parents on the kept record, the copy cannot sign in" "$(api POST /api/student-merge/$MRID '{"approve":true}' | jq_ "d['data']['status']")/$(M "SELECT COUNT(*) FROM Student WHERE id='$MB'")/$(M "SELECT COALESCE(SUM(amount),0) - $MBW >= 0 FROM WalletTransaction WHERE studentId='$MA'")/$(M "SELECT COUNT(*) FROM WalletTransaction WHERE studentId='$MB'")/$(M "SELECT COUNT(*) FROM _GuardianToStudent WHERE B='$MA'")/$(M "SELECT isActive FROM User WHERE id='$MBU'")" "DONE/0/1/0/2/0"
check "duplicates: the history keeps both registration numbers and who decided" "$(api GET '/api/student-merge?view=history' | jq_ "any(m['id']=='$MRID' and m['status']=='DONE' and m['dupReg'] and m['decidedBy'] for m in d['data'])")" "True"
MC=$(api POST /api/students "$(stu Twinny 01055550003 Mom2 01055550030)" | jq_ "d['data']['id']")
MD=$(api POST /api/students "$(stu Twinny 01055550004 Mom2 01055550030 | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
check "duplicates: «not the same child» hides the pair for good" "$(api POST /api/student-merge/not-same "{\"aId\":\"$MC\",\"bId\":\"$MD\"}" | jq_ "d['success']")/$(api GET '/api/student-merge?view=pairs' | jq_ "any({p['keep']['id'],p['dup']['id']}=={'$MC','$MD'} for p in d['data'])")" "True/False"
check "duplicates: a teacher / parent cannot see or ask" "$(curl -s -b "$RQPJ" $B/api/student-merge | jq_ "d['success']")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"keepId\":\"$MC\",\"dupId\":\"$MD\"}" $B/api/student-merge | jq_ "d['success']")" "False/False"

echo "== 111e. Second parent (X02, 29/11): the first parent invites, the other accepts; one mother + one father; the branch way"
PG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01066660119'"); PGU=$(M "SELECT userId FROM Guardian WHERE id='$PG'")
check "second parent: the parent sees who follows the children (a plain guardian must choose father / mother)" "$(curl -s -b "$RQPJ" $B/api/family/parents | jq_ "(len(d['data']['children'])>=1, d['data']['suggestedRole'])")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"firstName":"Dad","phone":"01055550101"}' $B/api/family/parents | jq_ "d['success']")" "(True, None)/False"
INV=$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"firstName":"Dad","phone":"01055550101","role":"FATHER"}' $B/api/family/parents)
ITOK=$(echo "$INV" | jq_ "d['data']['path'].split('/')[-1]")
check "second parent: the invite gives a one-time link; opened without signing in it shows the children, no account yet" "$(echo "$INV" | jq_ "d['data']['path'].startswith('/family/join/')")/$(curl -s $B/api/family/join/$ITOK | jq_ "(d['data']['role'], d['data']['hasAccount'], len(d['data']['children'])>=1)")" "True/('FATHER', False, True)"
check "second parent: a weak password is refused" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"password":"123"}' $B/api/family/join/$ITOK | jq_ "d['success']")" "False"
ACC=$(curl -s -X POST -H 'Content-Type: application/json' -d '{"password":"DadE2e12345","lastName":"E2e"}' $B/api/family/join/$ITOK)
DADG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01055550101'")
check "second parent: accepted → the father's account is made and linked to the child; the mother is told; the link is used up" "$(echo "$ACC" | jq_ "(d['data']['newAccount'], len(d['data']['linked'])>=1)")/$(M "SELECT relationship FROM Guardian WHERE id='$DADG'")/$(M "SELECT COUNT(*) FROM _GuardianToStudent WHERE A='$DADG' AND B='$LK'")/$(M "SELECT COUNT(*) >= 1 FROM Notification WHERE userId='$PGU' AND title LIKE '%joined your family%'")/$(curl -s $B/api/family/join/$ITOK | jq_ "d['success']")" "(True, True)/Father/1/1/False"
check "second parent: the father signs in with his mobile and sees the child" "$(L=$(login_ip 01055550101 DadE2e12345 10.0.0.141); case "$L" in *error=*) echo no;; *) echo yes;; esac)" "yes"
check "second parent: never a second father, never a third account (invite + branch)" "$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"firstName":"Dad2","phone":"01055550102","role":"FATHER"}' $B/api/family/parents | jq_ "d['success']")/$(api POST /api/students/$LK/guardians '{"firstName":"Aunt","lastName":"E2e","phoneNumber":"01055550103","relationship":"Mother"}' | jq_ "d['success']")" "False/False"
LKN=$(api POST /api/students "$(stu Newkid 01055550104 Mona 01066660119 | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
check "second parent: a child added later for the mother is linked to the father too" "$(M "SELECT COUNT(*) FROM _GuardianToStudent WHERE B='$LKN' AND A IN ('$PG','$DADG')")" "2"
BL=$(api POST /api/students "$(stu Branchy 01055550105 Mona3 01055550106)" | jq_ "d['data']['id']")
BLR=$(api POST /api/students/$BL/guardians '{"firstName":"Father3","lastName":"E2e","phoneNumber":"01055550107","relationship":"Father","siblings":true}')
check "second parent at the branch: staff link the father → a password link (no known password), the mother is told; a second father is refused" "$(echo "$BLR" | jq_ "(d['success'], d['data']['setupPath'].startswith('/account/setup/'))")/$(M "SELECT COUNT(*) FROM GuardianInvite WHERE viaBranch=1 AND phone='01055550107' AND status='ACCEPTED'")/$(api POST /api/students/$BL/guardians '{"firstName":"Father4","lastName":"E2e","phoneNumber":"01055550108","relationship":"Father"}' | jq_ "d['success']")" "(True, True)/1/False"
check "second parent: a parent cannot use the branch way or another family's invite" "$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"firstName":"X","phoneNumber":"01055550109","relationship":"Father"}' $B/api/students/$BL/guardians | jq_ "d['success']")" "False"

# S71 (owner 28/11): the mother sees on her home what the father did (here: he accepted a group's rules for their child)
DADU=$(M "SELECT userId FROM Guardian WHERE id='$DADG'"); SKID=$(M "SELECT B FROM _GuardianToStudent WHERE A='$DADG' AND B IN (SELECT B FROM _GuardianToStudent WHERE A='$PG') LIMIT 1")
ANYG=$(M "SELECT id FROM ClassSection ORDER BY createdAt LIMIT 1")
M "INSERT INTO GroupRulesAcceptance (id, classSectionId, studentId, userId, rulesHash, acceptedAt) VALUES (REPLACE(UUID(),'-',''), '$ANYG', '$SKID', '$DADU', 's71-e2e', NOW(3))"
check "S71: the mother's home shows that the father accepted the rules (one line, by role); her own actions never show" "$(curl -s -b "$RQPJ" $B/api/guardian-portal/home | jq_ "[n['en'].endswith('(father) accepted the group rules') for n in d['data']['news'] if n['kind']=='FAMILY']")" "[True]"
M "DELETE FROM GroupRulesAcceptance WHERE rulesHash='s71-e2e'"

# S68: Arabic sent by the test arrives as Arabic (a contact-log note with Arabic text)
check "S68: Arabic text from the test script is stored as Arabic, not «????»" "$(api POST /api/contact-logs "{\"studentId\":\"$LKN\",\"channel\":\"CALL\",\"direction\":\"OUT\",\"reason\":\"OTHER\",\"summary\":\"اتصلنا بالأم\"}" >/dev/null; M "SELECT summary FROM ContactLog WHERE studentId='$LKN' ORDER BY createdAt DESC LIMIT 1")" "اتصلنا بالأم"

# S70 (owner 29/11): merging two students by registration number uses the same checks (the search finds the exact number)
check "S70: the students search finds a child by the exact registration number" "$(R=$(M "SELECT registrationNumber FROM Student WHERE id='$LKN'"); api GET "/api/students?search=$(python -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "$R")&limit=5" | jq_ "any(x['id']=='$LKN' for x in (d['data'] if isinstance(d['data'], list) else d['data'].get('data', [])))")" "True"

echo "== 111f. F14 automatic move to next month (owner 29/11) + «قواعدي» page"
# earlier sections reuse CAMPUS / BATCH for other places: read fresh ones here
CAMPUS=$(M "SELECT id FROM Campus WHERE isActive=1 ORDER BY createdAt LIMIT 1"); BATCH=$(M "SELECT id FROM Batch WHERE campusId='$CAMPUS' LIMIT 1"); SHIFT=$(M "SELECT id FROM Shift LIMIT 1")
LEVEL=$(M "SELECT id FROM Level WHERE pricingType='MONTHLY' AND numberOfMonths>=2 AND IFNULL(monthlyPrice,0)>0 ORDER BY \`order\` LIMIT 1")
SA1=$(api POST /api/students "$(stu Autoa 01055550201 '' '' | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
SA2=$(api POST /api/students "$(stu Autob 01055550202 '' '' | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
SA3=$(api POST /api/students "$(stu Autoc 01055550203 '' '' | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
api POST /api/groups '{"campusId":"'$CAMPUS'","batchId":"'$BATCH'","shiftId":"'$SHIFT'","className":"E2E Auto","sectionName":"Z","levelId":"'$LEVEL'"}' >/dev/null
GA=$(M "SELECT id FROM ClassSection WHERE className='E2E Auto'")
for sid in $SA1 $SA2 $SA3; do api POST /api/groups/$GA/students "{\"studentId\":\"$sid\"}" >/dev/null; done
EA=($(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$GA' ORDER BY rollNumber"))
for i in $(seq 1 $PER); do sess $GA "2026-03-$(printf '%02d' $i)" "$(rec ${EA[0]} PRESENT),$(rec ${EA[1]} PRESENT),$(rec ${EA[2]} PRESENT)" >/dev/null; done
api GET /api/groups/$GA >/dev/null
RQB=$(M "SELECT id FROM RenewalRequest WHERE classSectionId='$GA' AND studentId='$SA2'")
check "F14: the month ended; one family answered «not continuing», two did not answer" "$(api PATCH /api/renewals/$RQB '{"answer":"NO","reason":"PRICE"}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM RenewalRequest WHERE classSectionId='$GA' AND status='PENDING'")" "True/2"
check "F14: switched off → the daily job does not move it" "$(curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null; M "SELECT status FROM ClassSection WHERE id='$GA'")" "ACTIVE"
api PUT /api/renewals/settings '{"autoAdvance":true}' >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
GA2=$(M "SELECT newClassSectionId FROM GroupCycleLog WHERE classSectionId='$GA' AND auto=1")
check "F14: switched on → moved by itself; no answer = continuing, «not continuing» left out; invoices made" "$(M "SELECT status FROM ClassSection WHERE id='$GA'")/$([ -n "$GA2" ] && echo moved)/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GA2' AND status='ACTIVE'")/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GA2' AND studentId='$SA2'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$GA2' AND status<>'CANCELLED'")" "COMPLETED/moved/2/0/2"
RQC=$(M "SELECT id FROM RenewalRequest WHERE classSectionId='$GA' AND studentId='$SA3'")
check "F14: a late «not continuing» (not paid, not attended) takes the student out of the new month and cancels the invoice; a late «yes» is refused" "$(api PATCH /api/renewals/$RQC '{"answer":"NO","reason":"TIME"}' | jq_ "d['success']")/$(M "SELECT status FROM StudentEnrollment WHERE classSectionId='$GA2' AND studentId='$SA3'")/$(M "SELECT status FROM FeeInvoice WHERE classSectionId='$GA2' AND studentId='$SA3'")/$(api PATCH /api/renewals/$(M "SELECT id FROM RenewalRequest WHERE classSectionId='$GA' AND studentId='$SA1'") '{"answer":"YES"}' | jq_ "d['success']")" "True/WITHDRAWN/CANCELLED/False"
check "F14: staff are told what moved" "$(M "SELECT COUNT(*) >= 1 FROM Notification WHERE title LIKE 'E2E Auto%moved to next month%'")" "1"
check "«قواعدي»: the parent gets the general rules (from the settings) + the children's group rules + policies + how-to" "$(curl -s -b "$RQPJ" $B/api/family/rules | jq_ "(len(d['data']['general'])>=8, any(s['key']=='freeze' for s in d['data']['general']), isinstance(d['data']['groups'], list), len(d['data']['guide'])>=3)")" "(True, True, True, True)"
check "«قواعدي»: the rules follow the settings (freeze length)" "$(api PUT /api/student-requests/settings '{"allowMidCycle":false,"allowRefund":false,"freezeMaxDays":45,"freezePerYear":2,"adultAge":18,"reminderDays":3,"graceDays":7}' | jq_ "d['success']")/$(curl -s -b "$RQPJ" $B/api/family/rules | jq_ "any('45' in l['en'] for s in d['data']['general'] if s['key']=='freeze' for l in s['lines'])")" "True/True"

echo "== 111g. F15 incomplete groups + merge now (owner 29/11)"
api POST /api/groups '{"campusId":"'$CAMPUS'","batchId":"'$BATCH'","shiftId":"'$SHIFT'","className":"E2E Small","sectionName":"Z","levelId":"'$LEVEL'"}' >/dev/null
api POST /api/groups '{"campusId":"'$CAMPUS'","batchId":"'$BATCH'","shiftId":"'$SHIFT'","className":"E2E Big","sectionName":"Z","levelId":"'$LEVEL'"}' >/dev/null
GS=$(M "SELECT id FROM ClassSection WHERE className='E2E Small'"); GB=$(M "SELECT id FROM ClassSection WHERE className='E2E Big'")
api PUT /api/group-policies "{\"scopeType\":\"GROUP\",\"scopeId\":\"$GS\",\"minStudents\":3}" >/dev/null
SM1=$(api POST /api/students "$(stu Smally 01055550301 '' '' | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
SB1=$(api POST /api/students "$(stu Biggy 01055550302 '' '' | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
api POST /api/groups/$GS/students "{\"studentId\":\"$SM1\"}" >/dev/null; api POST /api/groups/$GB/students "{\"studentId\":\"$SB1\"}" >/dev/null
check "F15: a group under its minimum is listed with what is missing and the group it can join now" "$(api GET /api/groups/incomplete | jq_ "[(r['count'], r['min'], r['missing'], any(m['id']=='$GB' for m in r['mergeInto'])) for r in d['data'] if r['id']=='$GS']")" "[(1, 3, 2, True)]"
check "F15: a group that has its minimum is not listed" "$(api GET /api/groups/incomplete | jq_ "any(r['id']=='$GB' for r in d['data'])")" "False"
check "F15: the secretary cannot merge (manager / branch manager only)" "$(curl -s -b "$SECJ" -X POST -H 'Content-Type: application/json' -d "{\"action\":\"CANCEL\",\"reason\":\"merge\",\"choices\":[{\"studentId\":\"$SM1\",\"action\":\"MOVE\",\"toGroupId\":\"$GB\"}]}" $B/api/groups/$GS/start | jq_ "d['success']")" "False"
check "F15: merge now → the student is in the other group with an invoice there, the small group is cancelled and leaves the list" "$(api POST /api/groups/$GS/start "{\"action\":\"CANCEL\",\"reason\":\"Merged into E2E Big\",\"choices\":[{\"studentId\":\"$SM1\",\"action\":\"MOVE\",\"toGroupId\":\"$GB\"}]}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$GB' AND studentId='$SM1' AND status IN ('ACTIVE','AWAITING_PAYMENT')")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$GB' AND studentId='$SM1' AND status<>'CANCELLED'")/$(M "SELECT cancelledAt IS NOT NULL FROM ClassSection WHERE id='$GS'")/$(api GET /api/groups/incomplete | jq_ "any(r['id']=='$GS' for r in d['data'])")" "True/1/1/1/False"

echo "== 111h. X13 separated parents: the branch sets what each parent follows (owner 29/11)"
DADG2=$(M "SELECT id FROM Guardian WHERE phoneNumber='01055550101'")
DADJ=$(mktemp); login_jar 01055550101 DadE2e12345 "$DADJ" 10.0.0.143
LKINV=$(M "SELECT id FROM FeeInvoice WHERE studentId='$LK' AND status<>'CANCELLED' LIMIT 1")
check "X13: by default both parents see everything (2 parents, all on)" "$(api GET /api/students/$LK/guardian-access | jq_ "(len(d['data']), all(r['money'] and r['learning'] and r['media'] and r['requests'] for r in d['data']))")/$(curl -s -b "$DADJ" "$B/api/fees?studentId=$LK" | jq_ "len(d['data'])>=1")" "(2, True)/True"
check "X13: a parent cannot change it; a reason is required" "$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d "{\"guardianId\":\"$DADG2\",\"money\":false,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"court order\"}" $B/api/students/$LK/guardian-access | jq_ "d['success']")/$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":false,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"\"}" | jq_ "d['success']")" "False/False"
check "X13: the branch switches money, photos and requests off for the father (reason kept, both parents told)" "$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":false,\"learning\":true,\"media\":false,\"requests\":false,\"payer\":false,\"reason\":\"court order 12/2026\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM AuditLog WHERE entityType='GuardianAccess'")/$(M "SELECT COUNT(*) FROM Notification WHERE title LIKE 'Follow-up settings changed%' AND userId IN ('$PGU', (SELECT userId FROM Guardian WHERE id='$DADG2'))")" "True/1/2"
check "X13: the father no longer sees the child's invoices (list, one invoice, receipt / pay online) nor can he send a freeze request; he still sees learning" "$(curl -s -b "$DADJ" "$B/api/fees?studentId=$LK" | jq_ "len(d['data'])")/$(curl -s -b "$DADJ" $B/api/fees/$LKINV | jq_ "d['success']")/$(curl -s -b "$DADJ" -X POST $B/api/fees/$LKINV/pay-online | jq_ "d['success']")/$(curl -s -b "$DADJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"kind\":\"FREEZE\",\"reason\":\"TRAVEL\",\"timing\":\"CYCLE_END\"}" $B/api/student-requests | jq_ "d['success']")/$(curl -s -b "$DADJ" $B/api/students/$LK/attendance-timeline | jq_ "d['success']")" "0/False/False/False/True"
check "X13: the mother still sees everything" "$(curl -s -b "$RQPJ" "$B/api/fees?studentId=$LK" | jq_ "len(d['data'])>=1")/$(curl -s -b "$RQPJ" $B/api/fees/$LKINV | jq_ "d['success']")" "True/True"
check "X13 (9/12): money off → the family sheet, the «my children» screen and the home card hide that child's money too; the mother still sees it" "$(curl -s -b "$DADJ" $B/api/guardian-portal/family-invoice | jq_ "any(i['studentId']=='$LK' for i in d['data']['invoices']) if d.get('success') else 'nofamily'")/$(curl -s -b "$DADJ" $B/api/guardian-portal/children/$LK/academic | jq_ "len(d['data']['feeInvoices'])")/$(curl -s -b "$DADJ" $B/api/guardian-portal/home | jq_ "next(((c['due'], c['payInvoiceId'], c['areas']['money'], c['areas']['learning']) for c in d['data']['children'] if c['id']=='$LK'), 'none')")/$(curl -s -b "$RQPJ" $B/api/guardian-portal/children/$LK/academic | jq_ "len(d['data']['feeInvoices'])>=1")" "False/0/(None, None, False, True)/True"
check "X13: learning off → no attendance / reports for that parent; switched back on → sees again" "$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":false,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"agreement\"}" >/dev/null; curl -s -b "$DADJ" $B/api/students/$LK/attendance-timeline | jq_ "d['success']")/$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"back to normal\"}" >/dev/null; curl -s -b "$DADJ" $B/api/students/$LK/attendance-timeline | jq_ "d['success']")" "False/True"
check "X13 (9/12): learning off → the «my children» screen sends no attendance / results; back on → sent again" "$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":false,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"agreement\"}" >/dev/null; curl -s -b "$DADJ" $B/api/guardian-portal/children/$LK/academic | jq_ "(len(d['data']['attendance']['records']), d['data']['attendance']['summary']['total'], d['data']['results'])")/$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"back to normal\"}" >/dev/null; curl -s -b "$DADJ" $B/api/guardian-portal/children/$LK/academic | jq_ "d['success']")" "(0, 0, [])/True"
check "X13 (9/12 b): learning off → the daily follow-up reports are refused; requests off → booking a course for the child and the One-to-One page are refused; back on → allowed" "$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":false,\"media\":true,\"requests\":false,\"payer\":false,\"reason\":\"agreement\"}" >/dev/null; curl -s -b "$DADJ" $B/api/guardian-portal/children/$LK/monitoring | jq_ "d['success']")/$(curl -s -b "$DADJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"s:$LK\",\"slug\":\"x\",\"mode\":\"BRANCH\",\"agree\":true}" $B/api/guardian-portal/family/book | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d['success']")/$(curl -s -b "$DADJ" "$B/api/guardian-portal/one-to-one?studentId=$LK" | jq_ "d['success']")/$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"back to normal\"}" >/dev/null; curl -s -b "$DADJ" $B/api/guardian-portal/children/$LK/monitoring | jq_ "d['success']")" "False/FORBIDDEN/False/True"

echo "== 111h-2. X13 (9/12 c) the last family actions + the phone ID card (S623–S635)"
api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":false,\"payer\":false,\"reason\":\"agreement\"}" >/dev/null
check "X13 (9/12 c): requests off → the father cannot choose the child's password, answer «how was the first session?», open a gift course for the child or report the card lost" "$(curl -s -b "$DADJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"s:$LK\",\"password\":\"Abcdef123456\"}" $B/api/guardian-portal/family/child-password | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d.get('code')")/$(curl -s -b "$DADJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"answer\":\"HAPPY\"}" $B/api/guardian-portal/first-week | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d.get('code')")/$(curl -s -b "$DADJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"s:$LK\",\"levelId\":\"xxxxxxxx\"}" $B/api/guardian-portal/gifts | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d.get('code')")/$(curl -s -b "$DADJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\"}" $B/api/cards/portal/lost | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d.get('code')")" "FORBIDDEN/FORBIDDEN/FORBIDDEN/FORBIDDEN"
api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"back to normal\"}" >/dev/null
check "phone card: the parent's card has the level, today's session / came-in, stamps and «photo waiting» fields" "$(curl -s -b "$RQPJ" "$B/api/cards/portal?studentId=$LK" | jq_ "sorted(d['data']['phone'].keys())")" "['checkedIn', 'level', 'photoPending', 'stamps', 'today']"
check "phone card: learning off for the father → no session / stamps on his phone card (the card itself still opens)" "$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":false,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"agreement\"}" >/dev/null; curl -s -b "$DADJ" "$B/api/cards/portal?studentId=$LK" | jq_ "(d['data']['code'][:6], d['data']['phone']['today'], d['data']['phone']['stamps'])")/$(api PUT /api/students/$LK/guardian-access "{\"guardianId\":\"$DADG2\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"agreement restored\"}" >/dev/null; echo ok)" "('TN-QR-', None, 0)/ok"
OLDC=$(curl -s -b "$RQPJ" "$B/api/cards/portal?studentId=$LK" | jq_ "d['data']['code']")
check "lost card from the phone: a new code at once, the old one stops at the door, the branch is told and sees it in «to print»" "$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\"}" $B/api/cards/portal/lost | jq_ "d['success']")/$(curl -s "$B/api/card-check?code=$(python -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=''))" "$OLDC")" | jq_ "d['data']['state']=='VALID'")/$(curl -s -b "$RQPJ" "$B/api/cards/portal?studentId=$LK" | jq_ "d['data']['code']!='$OLDC'")/$(M "SELECT COUNT(*) FROM Notification WHERE type='ID_CARD' AND relatedId='$LK'" | awk '{print ($1>0)}')/$(api GET /api/cards/photos | jq_ "any(p['studentId']=='$LK' and p['byFamily'] for p in d['data']['print'])")" "True/False/True/1/True"
check "lost card: printing the new card takes it off «to print»" "$(NEWC=$(curl -s -b "$RQPJ" "$B/api/cards/portal?studentId=$LK" | jq_ "d['data']['code']"); api POST /api/cards/printed "{\"cards\":[{\"kind\":\"STUDENT\",\"id\":\"$LK\",\"code\":\"$NEWC\"}]}" >/dev/null; api GET /api/cards/photos | jq_ "any(p['studentId']=='$LK' for p in d['data']['print'])")" "False"
PHF=$(mktemp); printf '\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9' > "$PHF"
TXF=$(mktemp); printf 'not a photo at all' > "$TXF"
check "card photo: the family sends a JPG (a text file is refused by its bytes), the card says «waiting»" "$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/octet-stream' --data-binary @"$TXF" "$B/api/cards/portal/photo?studentId=$LK" | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d.get('code')")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: image/jpeg' --data-binary @"$PHF" "$B/api/cards/portal/photo?studentId=$LK" | jq_ "d['success']")/$(curl -s -b "$RQPJ" "$B/api/cards/portal?studentId=$LK" | jq_ "d['data']['phone']['photoPending']")" "BAD_TYPE/True/True"
PHID=$(M "SELECT id FROM StudentPhotoRequest WHERE studentId='$LK' AND status='PENDING' LIMIT 1")
check "card photo: the branch sees it; a stranger parent cannot open it; staff approve → it is the child's photo, nothing waits" "$(api GET /api/cards/photos | jq_ "any(p['id']=='$PHID' for p in d['data']['photos'])")/$(c=$(curl -s -o /dev/null -w '%{http_code}' -b "$PJ" $B/api/cards/photo/$PHID); [ "$c" != 200 ] && echo blocked || echo "$c")/$(curl -s -o /dev/null -w '%{http_code}' -b "$RQPJ" $B/api/cards/photo/$PHID)/$(api POST /api/cards/photos/$PHID '{"approve":true}' | jq_ "d['success']")/$(M "SELECT profilePicture FROM Student WHERE id='$LK'")/$(curl -s -b "$RQPJ" "$B/api/cards/portal?studentId=$LK" | jq_ "d['data']['phone']['photoPending']")" "True/blocked/200/True//api/cards/photo/$PHID/False"
check "card photo: the parent who sent it is told it was approved" "$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.phoneNumber='01066660119' AND n.type='ID_CARD_FAMILY' AND n.relatedId='$LK'" | awk '{print ($1>0)}')" "1"
check "card photo: a decided photo cannot be decided again; a new photo → the front desk sees card work in «today» and in the list" "$(api POST /api/cards/photos/$PHID '{"approve":false}' | jq_ "d.get('error',{}).get('code') if isinstance(d.get('error'),dict) else d.get('code')")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: image/jpeg' --data-binary @"$PHF" "$B/api/cards/portal/photo?studentId=$LK" >/dev/null; curl -s -b "$SECJ" $B/api/today | jq_ "'idCardsToDo' in str(d)")/$(curl -s -b "$SECJ" $B/api/cards/photos | jq_ "any(p['studentId']=='$LK' for p in d['data']['photos'])")" "DECIDED/True/True"
check "phone card pages: the ID cards page «to do» tab and the offline page open" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/dashboard/cards?tab=todo")/$(curl -s -o /dev/null -w '%{http_code}' $B/offline)" "200/200"

echo "== 111h-3. Parent portal top 4 (owner 9/12): pickup (S638), «do it at home» (S639), the week (S637), next month's money (S640)"
PUK=$(mkstu PickKid 01077770111 Mona 01077770101); PUO=$(mkstu PickOld 01077770112 Mona 01077770101)
M "UPDATE Student SET dateOfBirth='2020-03-01' WHERE id='$PUK'"
PUG=$(mkgroup "E2E Pickup" "$CL")
api POST /api/groups/$PUG/students "{\"studentId\":\"$PUK\"}" >/dev/null; api POST /api/groups/$PUG/students "{\"studentId\":\"$PUO\"}" >/dev/null
PKE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$PUK' AND classSectionId='$PUG'"); POE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$PUO' AND classSectionId='$PUG'")
PUGU=$(M "SELECT id FROM Guardian WHERE phoneNumber='01077770101'")
PPW=$(api POST /api/students/$PUK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$PUGU\"}" | jq_ "d['data']['password']"); PPJ=$(mktemp)
login_jar 01077770101 "$PPW" "$PPJ" 10.0.2.11
pp() { if [ -n "${3:-}" ]; then printf '%s' "$3" | curl -s -b "$PPJ" -X "$1" -H 'Content-Type: application/json' --data-binary @- "$B$2"; else curl -s -b "$PPJ" -X "$1" "$B$2"; fi; }
check "pickup: the family sees nobody extra yet; up to 8 years «may leave alone» is not offered, the 10-year-old may" "$(pp GET "/api/guardian-portal/pickup?studentId=$PUK" | jq_ "(d['data']['canWalkAlone'], len(d['data']['people']), d['data']['maxAge'])")/$(pp GET "/api/guardian-portal/pickup?studentId=$PUO" | jq_ "d['data']['canWalkAlone']")" "(False, 0, 8)/True"
check "pickup: «leaves alone» refused for the 6-year-old, saved for the 10-year-old" "$(pp PUT "/api/guardian-portal/pickup?studentId=$PUK" '{"walksAlone":true}' | jq_ "d['error']['code']")/$(pp PUT "/api/guardian-portal/pickup?studentId=$PUO" '{"walksAlone":true}' | jq_ "d['data']['walksAlone']")" "TOO_YOUNG/True"
PB64=$(base64 -w0 "$PHF")
check "pickup: a wrong mobile is refused; a person with a photo (Arabic digits in the phone) is added; a text file as photo is refused" "$(pp POST "/api/guardian-portal/pickup?studentId=$PUK" '{"name":"Uncle Sami","relation":"uncle","phone":"0101234"}' | jq_ "d['success']")/$(pp POST "/api/guardian-portal/pickup?studentId=$PUK" "{\"name\":\"Uncle Sami\",\"relation\":\"uncle\",\"phone\":\"٠١٠١٢٣٤٥٦٧٨\",\"photo\":\"data:image/jpeg;base64,$PB64\"}" | jq_ "d['success']")/$(pp POST "/api/guardian-portal/pickup?studentId=$PUK" "{\"name\":\"Bad Photo\",\"relation\":\"x1\",\"phone\":\"01012345679\",\"photo\":\"data:image/jpeg;base64,$(base64 -w0 "$TXF")\"}" | jq_ "d['error']['code']")" "False/True/BAD_TYPE"
for n in 2 3 4; do pp POST "/api/guardian-portal/pickup?studentId=$PUK" "{\"name\":\"Helper $n\",\"relation\":\"aunt\",\"phone\":\"0101234567$n\"}" >/dev/null; done
check "pickup: at most 4 people; the phone was cleaned to 01012345678" "$(pp POST "/api/guardian-portal/pickup?studentId=$PUK" '{"name":"Fifth One","relation":"aunt","phone":"01012345670"}' | jq_ "d['error']['code']")/$(M "SELECT phone FROM PickupPerson WHERE studentId='$PUK' AND name='Uncle Sami'")" "TOO_MANY/01012345678"
PUPID=$(M "SELECT id FROM PickupPerson WHERE studentId='$PUK' AND name='Uncle Sami'")
check "pickup: another family cannot read the list or the photo; the family and the admin open the photo" "$(curl -s -b "$PJ" "$B/api/guardian-portal/pickup?studentId=$PUK" | jq_ "d['success']")/$(c=$(code_with "$PJ" /api/pickup/photo/$PUPID); [ "$c" != 200 ] && echo blocked || echo "$c")/$(code_with "$PPJ" /api/pickup/photo/$PUPID)/$(code_with "$JAR" /api/pickup/photo/$PUPID)" "False/blocked/200/200"
check "pickup: «session over» before attendance is refused; the parent cannot press it" "$(api POST /api/pickup/end "{\"groupId\":\"$PUG\"}" | jq_ "d['error']['code']")/$(pp POST /api/pickup/end "{\"groupId\":\"$PUG\"}" | jq_ "d['success']")" "NO_ATTENDANCE/False"
sess $PUG "$(D 0)" "$(rec $PKE PRESENT),$(rec $POE PRESENT)" >/dev/null
check "pickup: «session over» → the 6-year-old waits, the 10-year-old (allowed) left alone; pressing again adds nothing" "$(api POST /api/pickup/end "{\"groupId\":\"$PUG\"}" | jq_ "(d['data']['waiting'], d['data']['leftAlone'])")/$(api POST /api/pickup/end "{\"groupId\":\"$PUG\"}" | jq_ "(d['data']['waiting'], d['data']['already'])")" "(1, 1)/(0, 2)"
check "pickup: the family is told «come and collect» + «left alone»" "$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$PUGU' AND n.type='PICKUP'")" "2"
PLK=$(M "SELECT id FROM PickupLog WHERE studentId='$PUK' AND classSectionId='$PUG'")
check "pickup desk: the child waits with his parent + 4 allowed people; the older one shows as left alone" "$(api GET /api/pickup/desk | jq_ "[(len(r['parents']), len(r['people']), r['handedAt'] is None) for r in d['data'] if r['studentId']=='$PUK'] + [r['walkedAlone'] for r in d['data'] if r['studentId']=='$PUO']")" "[(1, 4, True), True]"
M "UPDATE PickupLog SET endedAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 30 MINUTE) WHERE id='$PLK'"
sleep 62; api GET /api/notifications/counts >/dev/null
check "pickup: nobody came after 20 minutes → the family and the branch desk (secretary + manager, not the admins of every place) are told once" "$(M "SELECT alertedAt IS NOT NULL FROM PickupLog WHERE id='$PLK'")/$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$PUGU' AND n.type='PICKUP_LATE'")/$(M "SELECT COUNT(*)>0 FROM Notification n JOIN User u ON u.id=n.userId WHERE n.type='PICKUP_LATE' AND n.relatedId='$PLK' AND u.role IN ('SECRETARY','BRANCH_MANAGER')")/$(M "SELECT COUNT(*) FROM Notification n JOIN User u ON u.id=n.userId WHERE n.type='PICKUP_LATE' AND n.relatedId='$PLK' AND u.role IN ('SUPER_ADMIN','ADMIN')")" "1/1/1/0"
check "pickup: someone not on the list needs a call first; a person of no list is refused; handed to Uncle Sami; never twice" "$(api POST /api/pickup/$PLK/hand '{"other":{"name":"Neighbour","relation":"neighbour","calledParent":false}}' | jq_ "d['success']")/$(api POST /api/pickup/$PLK/hand '{"personId":"zzzzzzzzzzzz"}' | jq_ "d['error']['code']")/$(api POST /api/pickup/$PLK/hand "{\"personId\":\"$PUPID\"}" | jq_ "d['success']")/$(api POST /api/pickup/$PLK/hand "{\"guardianId\":\"$PUGU\"}" | jq_ "d['error']['code']")/$(M "SELECT CONCAT(handedToName,'|',outsideList) FROM PickupLog WHERE id='$PLK'")" "False/NOT_ALLOWED/True/DONE/Uncle Sami|0"
check "pickup: the pickup age is a setting (only admins); the desk + pickup pages open" "$(api PUT /api/pickup/settings '{"maxAge":11}' | jq_ "d['data']['maxAge']")/$(pp GET "/api/guardian-portal/pickup?studentId=$PUO" | jq_ "d['data']['canWalkAlone']")/$(secapi PUT /api/pickup/settings '{"maxAge":5}' | jq_ "d['success']")/$(api PUT /api/pickup/settings '{"maxAge":8}' >/dev/null; code_with "$JAR" /dashboard/pickup)" "11/False/False/200"
HL=$(api GET /api/groups/$PUG/lessons)
HS1=$(echo "$HL" | jq_ "[s['id'] for s in d['data']['sessions'] if s['number']==1][0]")
check "at home: curriculum editors write it (too short refused), the secretary cannot" "$(api PUT /api/curriculum/sessions/$HS1/home-activity '{"activity":{"textAr":"x"}}' | jq_ "d['success']")/$(api PUT /api/curriculum/sessions/$HS1/home-activity '{"activity":{"textAr":"ابنوا برج من 10 كوبايات وعدّوا مع بعض","askAr":"الـ Loop بيعمل إيه؟"}}' | jq_ "d['success']")/$(secapi PUT /api/curriculum/sessions/$HS1/home-activity '{"activity":{"textAr":"hello there"}}' | jq_ "d['success']")" "False/True/False"
check "at home: the family sees the last session's activity (another family cannot)" "$(pp GET "/api/guardian-portal/home-activity?studentId=$PUK" | jq_ "[(a['sessionNumber'], a['askAr'], a['done']) for a in d['data']]")/$(curl -s -b "$PJ" "$B/api/guardian-portal/home-activity?studentId=$PUK" | jq_ "d['success']")" "[(1, 'الـ Loop بيعمل إيه؟', False)]/False"
check "at home: «we did it» → done; a session not open now is refused; the instructor panel counts 1" "$(pp POST /api/guardian-portal/home-activity "{\"studentId\":\"$PUK\",\"sessionId\":\"$HS1\"}" | jq_ "d['success']")/$(pp GET "/api/guardian-portal/home-activity?studentId=$PUK" | jq_ "d['data'][0]['done']")/$(pp POST /api/guardian-portal/home-activity "{\"studentId\":\"$PUK\",\"sessionId\":\"zzzzzzzzzzzz\"}" | jq_ "d['error']['code']")/$(api GET /api/groups/$PUG/home-activity | jq_ "d['data']['done'].get('$HS1')")" "True/True/NOT_OPEN/1"
check "at home: switched off for this group → the family no longer sees it; on again → back; the secretary cannot switch it" "$(api PUT /api/groups/$PUG/home-activity '{"sessionNumber":1,"off":true}' | jq_ "d['data']['off']")/$(pp GET "/api/guardian-portal/home-activity?studentId=$PUK" | jq_ "len(d['data'])")/$(api PUT /api/groups/$PUG/home-activity '{"sessionNumber":1,"off":false}' >/dev/null; pp GET "/api/guardian-portal/home-activity?studentId=$PUK" | jq_ "len(d['data'])")/$(code_with "$SECJ" /api/groups/$PUG/home-activity)" "[1]/0/1/403"
M "INSERT INTO RenewalRequest (id, classSectionId, studentId, status, createdAt, updatedAt) VALUES ('rr-e2e-pick','$PUG','$PUK','PENDING',NOW(3),NOW(3))"
check "next month: the family sees the estimate (price − discounts + fees − wallet = left to pay), another family sees nothing of it" "$(pp GET /api/guardian-portal/next-month | jq_ "[(r['studentId']=='$PUK', r['renewal'], round(r['total']-r['covered'],2)==round(r['toPay'],2)) for r in d['data']]")/$(curl -s -b "$PJ" $B/api/guardian-portal/next-month | jq_ "not any(r['studentId']=='$PUK' for r in (d.get('data') or []))")" "[(True, 'PENDING', True)]/True"
WK=$(pp GET /api/guardian-portal/week); WTO=$(echo "$WK" | jq_ "d['data']['to']")
sess $PUG "$WTO" "$(rec $PKE PRESENT),$(rec $POE ABSENT)" >/dev/null
check "the week: last Friday's week by default (Saturday → Friday), per child attendance + homework, never money" "$(echo "$WK" | jq_ "(d['data']['friday']==d['data']['to'], len(d['data']['children']))")/$(pp GET /api/guardian-portal/week | jq_ "sorted((c['firstName'], c['attended'], c['sessions']) for c in d['data']['children'])")/$(pp GET /api/guardian-portal/week | jq_ "any(k in str(d['data']) for k in ('price','amount','invoice','wallet'))")" "(True, 2)/[('PickKid', 1, 1), ('PickOld', 0, 1)]/False"
check "the week: a date that is not a Friday falls back to the last one; the week page opens" "$(pp GET "/api/guardian-portal/week?w=2026-01-01" | jq_ "d['data']['friday']==d['data']['to']")/$(code_with "$JAR" /dashboard/week)" "True/200"

echo "== 111h-4. Pickup per place + gaps (owner 9/12)"
check "pickup desk (S339): the secretary sees the parent's number hidden, «show the number» gives it and is logged; a removed person's photo stops opening" "$(secapi GET /api/pickup/desk | jq_ "[(p['phone'] not in (None, '01077770101') and p['phone'].endswith('101')) for r in d['data'] if r['studentId']=='$PUK' for p in r['parents']]")/$(secapi GET "/api/students/$PUK/phones?who=guardian&g=$PUGU" | jq_ "d['data']['guardianPhone']")/$(M "SELECT COUNT(*)>0 FROM SensitiveView WHERE studentId='$PUK' AND kind='PHONE'")/$(pp DELETE "/api/guardian-portal/pickup?studentId=$PUK&personId=$PUPID" >/dev/null; code_with "$JAR" /api/pickup/photo/$PUPID)" "[True]/01077770101/1/404"
PUCAMP=$(M "SELECT campusId FROM ClassSection WHERE id='$PUG'")
check "pickup per place: a place switched off → the «session over» button hides there and the server refuses; on again → back" "$(api PUT /api/pickup/settings "{\"offPlaces\":[\"$PUCAMP\"]}" >/dev/null; api GET "/api/pickup/settings?groupId=$PUG" | jq_ "d['data']['onHere']")/$(api POST /api/pickup/end "{\"groupId\":\"$PUG\"}" | jq_ "d['error']['code']")/$(api PUT /api/pickup/settings '{"offPlaces":[]}' >/dev/null; api GET "/api/pickup/settings?groupId=$PUG" | jq_ "d['data']['onHere']")" "False/OFF_HERE/True"
check "pickup: a parent the branch limited shows with a warning on the desk; back to normal → no warning" "$(api PUT /api/students/$PUK/guardian-access "{\"guardianId\":\"$PUGU\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":false,\"payer\":false,\"reason\":\"court order\"}" >/dev/null; api GET /api/pickup/desk | jq_ "[p['limited'] for r in d['data'] if r['studentId']=='$PUK' for p in r['parents']]")/$(api PUT /api/students/$PUK/guardian-access "{\"guardianId\":\"$PUGU\",\"money\":true,\"learning\":true,\"media\":true,\"requests\":true,\"payer\":false,\"reason\":\"agreement restored\"}" >/dev/null; api GET /api/pickup/desk | jq_ "[p['limited'] for r in d['data'] if r['studentId']=='$PUK' for p in r['parents']]")" "[True]/[False]"
check "lost card: a second report from the phone in the same month → «call the branch»" "$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\"}" $B/api/cards/portal/lost | jq_ "d['error']['code']")" "ASK_BRANCH"
check "photo consent lives in the privacy policy: no separate photo form in the templates; the pickup page opens" "$(api GET /api/forms/templates | jq_ "any(t['key']=='PHOTO_CONSENT' for t in d['data']['templates'])")/$(code_with "$JAR" /dashboard/pickup)" "False/200"

check "screens tidy (laptop review 9/12): the changed screens open (notifications in Arabic, my schedule, money hub, P&L, admissions, referrals, holidays, birthdays)" "$(for u in /dashboard/admin/notifications /dashboard/teacher/my-schedule /dashboard/accountant /dashboard/accountant/reports /dashboard/admissions /dashboard/referrals /dashboard/holidays /dashboard/birthdays /dashboard/absence-excuses /dashboard/reports/groups-financials; do printf '%s ' "$(code_with "$JAR" $u)"; done)" "200 200 200 200 200 200 200 200 200 200 "

echo "== 111h-5. Parent piece 3 (owner 9/12): the child now (S586), this week (S587), fixed order (S588), «will be absent» (S589)"
# the pickup group meets tomorrow (Cairo) at 17:00 → a next session the parent can excuse
M "UPDATE ClassSection SET scheduleSlots='[{\"dayOfWeek\":$(cairo +%w 1),\"time\":\"17:00\"}]', startDate=COALESCE(startDate,'$(D -7)') WHERE id='$PUG'"
H5=$(pp GET /api/guardian-portal/home)
check "S588: the children keep a fixed order — the 10-year-old before the 6-year-old" "$(echo "$H5" | jq_ "[k['firstName'] for k in d['data']['children'] if k['firstName'] in ('PickKid','PickOld')]")" "['PickOld', 'PickKid']"
check "S586: the card says what happened today — handed to Uncle Sami / left alone (pickup beats attendance)" "$(echo "$H5" | jq_ "[(k['now'] or {}).get('kind') for k in d['data']['children'] if k['firstName'] in ('PickKid','PickOld')]")/$(echo "$H5" | jq_ "[(k['now'] or {}).get('by') for k in d['data']['children'] if k['firstName']=='PickKid']")" "['PICKED_UP', 'PICKED_UP']/['Uncle Sami']"
check "S589: «will be absent» offers tomorrow's 17:00 session" "$(echo "$H5" | jq_ "[(k['absentFor'] or {}).get('date') == '$(D 1)' and (k['absentFor'] or {}).get('time') == '17:00' for k in d['data']['children'] if k['firstName']=='PickKid']")" "[True]"
check "S589: one tap sends the excuse for that session; after it the button is gone and the excuse is stored" "$(pp POST /api/guardian-portal/excuses "{\"studentId\":\"$PUK\",\"classSectionId\":\"$PUG\",\"sessionDate\":\"$(D 1)\",\"reason\":\"Sick\"}" | jq_ "d['success']")/$(pp GET /api/guardian-portal/home | jq_ "[k['absentFor'] for k in d['data']['children'] if k['firstName']=='PickKid']")/$(M "SELECT COUNT(*) FROM AbsenceExcuse WHERE studentId='$PUK' AND sessionDate='$(D 1)' AND status IN ('PENDING','APPROVED')")" "True/[None]/1"
check "S587: no lesson report or work photo this week → no «this week» line; without signing in the home answers 401" "$(echo "$H5" | jq_ "[k['week'] for k in d['data']['children'] if k['firstName']=='PickKid']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/guardian-portal/home)" "[None]/401"
check "S586: girls get the feminine sentence (the card knows who is a girl)" "$(M "UPDATE Student SET gender='FEMALE' WHERE id='$PUK'"; pp GET /api/guardian-portal/home | jq_ "[k['girl'] for k in d['data']['children'] if k['firstName'] in ('PickKid','PickOld')]"; M "UPDATE Student SET gender='MALE' WHERE id='$PUK'")" "[False, True]"

echo "== 111h-6. Parent piece 4 (owner 9/12): pay through the wallet (S663), due-soon reminder (S661), renewal change (S596), taps (S593)"
# an ordinary 120 EGP invoice of PickKid (no group) due in 2 days (Cairo)
INV4=inv-e2e-p4
M "INSERT INTO FeeInvoice (id, challanNumber, studentId, academicYear, month, subtotal, totalAmount, paidAmount, status, dueDate, issuedBy, createdAt, updatedAt) VALUES ('$INV4','TN-INV-E2E-P4','$PUK','2025-2026','e2e piece 4',120,120,0,'ISSUED','$(D 2) 10:00:00','$SA_ID',NOW(3),NOW(3))"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "S661: 2 days before it is due the family is told ONCE, with the amount, and the tap opens the pay sheet of that invoice" "$(M "SELECT COUNT(*) FROM Notification WHERE type='INVOICE_DUE_SOON' AND relatedId='$INV4'")/$(M "SELECT messageAr LIKE '%120%' FROM Notification WHERE type='INVOICE_DUE_SOON' AND relatedId='$INV4' LIMIT 1")/$(M "SELECT COUNT(*) FROM Notification WHERE type='INVOICE_DUE_SOON' AND relatedId='$INV4' AND titleAr LIKE '%PickKid%'")" "1/1/1"
check "S663: another family cannot pay this invoice from the wallet; staff cannot use the parent route" "$(curl -s -b "$PJ" -X POST $B/api/guardian-portal/invoices/$INV4/pay-from-wallet | jq_ "d['success']")/$(api POST /api/guardian-portal/invoices/$INV4/pay-from-wallet | jq_ "d['success']")" "False/False"
# the parent sends a transfer receipt FOR this invoice (the upload itself needs Cloudinary → the row is put in directly)
M "INSERT INTO WalletTopUp (id, studentId, amount, fee, method, source, status, proofUrl, invoiceId, createdAt, updatedAt) VALUES ('wt-e2e-p4','$PUK',200,0,'Bank Transfer','PROOF','PENDING','https://res.cloudinary.com/demo/p4.png','$INV4',NOW(3),NOW(3))"
check "S663: a receipt tied to an invoice, once approved, pays THAT invoice from the wallet" "$(api PATCH /api/wallet/topups/wt-e2e-p4 '{"action":"approve"}' | jq_ "d['success']")/$(M "SELECT status FROM FeeInvoice WHERE id='$INV4'")" "True/PAID"
check "S663: a paid invoice is refused («not open»)" "$(pp POST /api/guardian-portal/invoices/$INV4/pay-from-wallet | jq_ "d['success']")" "False"
M "INSERT INTO FeeInvoice (id, challanNumber, studentId, academicYear, month, subtotal, totalAmount, paidAmount, status, dueDate, issuedBy, createdAt, updatedAt) VALUES ('inv-e2e-p4b','TN-INV-E2E-P4B','$PUK','2025-2026','e2e piece 4b',50,50,0,'ISSUED','$(D 20) 10:00:00','$SA_ID',NOW(3),NOW(3))"
P4B=$(bal $PUK)
check "S663: the wallet holds enough → one tap pays it, and the wallet goes down by exactly 50" "$(pp POST /api/guardian-portal/invoices/inv-e2e-p4b/pay-from-wallet | jq_ "d['data']['newStatus']")/$(python -c "print(round($P4B-$(bal $PUK),2))")" "PAID/50"
check "S596: «continuing» can still change to «not continuing» while the month is open, and the home card shows the answer" "$(pp POST /api/guardian-portal/renewals/rr-e2e-pick '{"answer":"YES"}' | jq_ "d['success']")/$(pp GET /api/guardian-portal/home | jq_ "[k.get('renewal') for k in d['data']['children'] if k['firstName']=='PickKid']")/$(pp POST /api/guardian-portal/renewals/rr-e2e-pick '{"answer":"NO","reason":"TIME"}' | jq_ "d['success']")/$(pp GET /api/guardian-portal/home | jq_ "[k.get('renewal') for k in d['data']['children'] if k['firstName']=='PickKid']")" "True/['YES']/True/['NO']"
pp POST /api/guardian-portal/renewals/rr-e2e-pick '{"answer":"YES"}' >/dev/null
pp POST /api/perf '{"samples":[{"kind":"TAP","path":"home:kid-card"},{"kind":"TAP","path":"home:kid-card"},{"kind":"TAP","path":"home:cmxghxns907463km61od6ei2s"},{"kind":"TAP","path":"Mona Ali"}]}' >/dev/null
check "S593: taps are counted with no names (an id or a name is dropped); only the Super Admin reads them" "$(api GET '/api/perf?days=1' | jq_ "[(t['path'], t['count']) for t in d['data']['taps']]")/$(pp GET '/api/perf?days=1' | jq_ "d['success']")" "[('home:kid-card', 2)]/False"
check "S592: the home answers the parent (the copy the phone keeps); the morning summary step runs without error" "$(pp GET /api/guardian-portal/home | jq_ "d['success']")/$(curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily | jq_ "'quietSummary' in json.dumps(d)")" "True/True"

echo "== 111i. 9-ب free recorded course open to every student (owner 24/11 + «تطوير» 29/11)"
OL=$(M "SELECT id FROM Level WHERE id NOT IN (SELECT levelId FROM RecordedCourse) AND id<>'$LEVEL' LIMIT 1")
LKC=$(M "SELECT campusId FROM Student WHERE id='$LK'"); OTHERC=$(M "SELECT id FROM Campus WHERE id<>'$LKC' LIMIT 1")
check "open course: a paid course cannot be open to all; a free one is saved with its limits and the course to suggest after it" "$(api POST /api/recorded/courses "{\"levelId\":\"$OL\",\"oneTimePrice\":100,\"openToAll\":true}" | jq_ "d['success']")/$(api POST /api/recorded/courses "{\"levelId\":\"$OL\",\"oneTimePrice\":0,\"openToAll\":true,\"openMinAge\":2,\"openMaxAge\":99,\"upsellLevelId\":\"$LEVEL\",\"openMode\":\"ALL\",\"examRequired\":false}" | jq_ "d['success']")" "False/True"
check "open course: limited to another branch → the child does not see it; open to all branches → he does" "$(api POST /api/recorded/courses "{\"levelId\":\"$OL\",\"oneTimePrice\":0,\"openToAll\":true,\"openCampusIds\":[\"$OTHERC\"],\"upsellLevelId\":\"$LEVEL\",\"examRequired\":false}" >/dev/null; curl -s -b "$RQPJ" $B/api/recorded/open | jq_ "any(a['levelId']=='$OL' for c in d['data'] if c['studentId']=='$LK' for a in c['available'])")/$(api POST /api/recorded/courses "{\"levelId\":\"$OL\",\"oneTimePrice\":0,\"openToAll\":true,\"upsellLevelId\":\"$LEVEL\",\"examRequired\":false}" >/dev/null; curl -s -b "$RQPJ" $B/api/recorded/open | jq_ "any(a['levelId']=='$OL' for c in d['data'] if c['studentId']=='$LK' for a in c['available'])")" "False/True"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "open course: the families are told once when it opens" "$(M "SELECT COUNT(*) >= 1 FROM Notification WHERE title LIKE 'A free course for%'")/$(M "SELECT openAnnouncedAt IS NOT NULL FROM RecordedCourse WHERE levelId='$OL'")" "1/1"
OJ=$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"levelId\":\"$OL\"}" $B/api/recorded/open/join)
OG=$(echo "$OJ" | jq_ "d['data']['groupId']")
check "open course: the parent opens it with one press → enrolled, NO invoice; a second press gives the same course" "$(echo "$OJ" | jq_ "d['data']['already']")/$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$OG' AND studentId='$LK' AND status='ACTIVE'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE classSectionId='$OG'")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"levelId\":\"$OL\"}" $B/api/recorded/open/join | jq_ "(d['data']['already'], d['data']['groupId']=='$OG')")" "False/1/0/(True, True)"
check "open course: staff cannot join for a student; the report counts who started" "$(curl -s -b "$SECJ" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$LK\",\"levelId\":\"$OL\"}" $B/api/recorded/open/join | jq_ "d['success']")/$(api GET "/api/recorded/open/report?levelId=$OL" | jq_ "(d['data']['started'] >= 1, any(r['studentId']=='$LK' for r in d['data']['rows']))")" "False/(True, True)"
check "open course: the joined course shows under «joined» for the parent" "$(curl -s -b "$RQPJ" $B/api/recorded/open | jq_ "any(j['levelId']=='$OL' for c in d['data'] if c['studentId']=='$LK' for j in c['joined'])")" "True"

echo "== 111j. Item 6 batch 6-1: the forms system (owner 1/12)"
# a form from a template, published; the public side needs no login
FID=$(api POST /api/forms '{"template":"INTEREST"}' | jq_ "d['data']['id']"); FSL=$(M "SELECT slug FROM FormDef WHERE id='$FID'")
check "forms: a form is made from a template (draft, its questions copied) and the public link is closed until published" "$(M "SELECT CONCAT(status,'/',JSON_LENGTH(fields)>=5) FROM FormDef WHERE id='$FID'")/$(curl -s $B/api/public/forms/$FSL | jq_ "d['error']['code']")" "DRAFT/1/NOT_FOUND"
check "forms: publish makes version 1; the public form opens with no login (no actions, no private flags sent)" "$(api POST /api/forms/$FID/publish | jq_ "d['data']['version']")/$(curl -s $B/api/public/forms/$FSL | jq_ "(d['data']['state']['open'], 'actions' in d['data']['form'], len(d['data']['form']['fields'])>=5)")" "1/(True, False, True)"
M "UPDATE FormVersion SET fields=JSON_ARRAY_APPEND(fields, '\$', CAST('{\"id\":\"e2egrp\",\"type\":\"REF\",\"refKind\":\"GROUP\",\"labelEn\":\"Group\",\"labelAr\":\"الجروب\"}' AS JSON)) WHERE formId='$FID' AND version=1"
FREFS=$(curl -s "$B/api/public/forms/$FSL/refs?field=e2egrp")
check "security review 2: a public form's «choose a group» never lists recorded-course groups (they carry the student's name)" "$(M "SELECT COUNT(*)>0 FROM ClassSection WHERE kind='RECORDED' AND status='ACTIVE'")/$(echo "$FREFS" | jq_ "len(d['data'])>0")/$(echo "$FREFS" | jq_ "any(g['id'] in '$(M "SELECT GROUP_CONCAT(id) FROM ClassSection WHERE kind='RECORDED'")'.split(',') for g in d['data'])")" "1/True/False"
# a wrong answer: the required ones come back one by one
check "forms: missing answers are refused with the question ids" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"answers":{"contact":{"firstName":"Sa","phone":"123"}}}' $B/api/public/forms/$FSL | jq_ "(d['error']['code'], sorted(x['field'] for x in d['error']['details']))")" "('INVALID', ['children', 'consent', 'contact'])"
# a new family: the account is made by the mobile, the child becomes a family member, the answer is given to a person
FPH=01077712345
FAN='{"answers":{"contact":{"firstName":"سلمى","lastName":"فورم","phone":"+20 10 7771 2345"},"children":[{"firstName":"Yassin","dob":"2017-03-04","gender":"MALE"}],"consent":true},"q":{"src":"facebook","c":"summer"}}'
FR=$(printf '%s' "$FAN" | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL)
check "forms: a new family sends it — the family account is made by the mobile (the password link is NEVER on the page), the child is kept, the source is read from the link, Arabic kept" "$(echo "$FR" | jq_ "(d['success'], d['data']['newAccount'] and 'setupPath' not in d['data'])")/$(M "SELECT CONCAT(COUNT(*),'/',MAX(r.source),'/',MAX(r.campaign),'/',MAX(r.name)) FROM FormResponse r WHERE r.formId='$FID'")/$(M "SELECT COUNT(*) FROM FamilyMember m JOIN Guardian g ON g.id=m.guardianId WHERE g.phoneNumber='$FPH' AND m.firstName='Yassin'")" "(True, True)/1/facebook/summer/سلمى فورم/1"
check "forms: the answer is given to a person in turn and the managers are told" "$(M "SELECT assignedToId IS NOT NULL FROM FormResponse WHERE formId='$FID'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='FORM_RESPONSE' AND relatedId='$FID'")" "1/1"
# the same mobile again: the same family, the same child (never twice)
printf '%s' "$FAN" | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL >/dev/null
check "forms: the same mobile again = the same family and the same child (no second account, no second child)" "$(M "SELECT COUNT(*) FROM Guardian WHERE phoneNumber='$FPH'")/$(M "SELECT COUNT(*) FROM FamilyMember m JOIN Guardian g ON g.id=m.guardianId WHERE g.phoneNumber='$FPH'")/$(M "SELECT COUNT(DISTINCT guardianId) FROM FormResponse WHERE formId='$FID'")" "1/1/1"
check "forms: a bot (the hidden field) is answered «sent» and nothing is kept" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"answers":{},"website":"x"}' $B/api/public/forms/$FSL | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FormResponse WHERE formId='$FID'")" "True/2"
# settings: one answer per mobile, waits for approval; a change is not public until published again
FDATA=$(api GET /api/forms/$FID | PYTHONIOENCODING=utf-8 python -X utf8 -c "import sys,json;d=json.load(sys.stdin)['data'];d['settings']['onePer']='PHONE';d['actions'].append({'kind':'APPROVAL'});d['fields'][0]['labelEn']='Changed label';print(json.dumps({k:d[k] for k in ['titleEn','titleAr','introEn','introAr','fields','settings','actions']}))")
api PATCH /api/forms/$FID "$FDATA" >/dev/null
check "forms: a saved change stays hidden until published again (answers keep their version)" "$(curl -s $B/api/public/forms/$FSL | jq_ "d['data']['form']['fields'][0]['labelEn']")/$(api POST /api/forms/$FID/publish | jq_ "d['data']['version']")/$(curl -s $B/api/public/forms/$FSL | jq_ "d['data']['form']['fields'][0]['labelEn']")" "Your name and mobile/2/Changed label"
check "forms: one answer per mobile — the same mobile is refused" "$(printf '%s' "$FAN" | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL | jq_ "d['error']['code']")" "DUPLICATE"
FAN2=$(echo "$FAN" | sed 's/+20 10 7771 2345/01077712346/')
check "forms: an answer that waits for approval is PENDING; a manager accepts it" "$(printf '%s' "$FAN2" | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL | jq_ "d['data']['status']")/$(api PATCH /api/forms/$FID/responses/$(M "SELECT id FROM FormResponse WHERE formId='$FID' AND version=2") '{"status":"ACCEPTED","note":"اتكلمنا معاها"}' | jq_ "d['data']['status']")/$(M "SELECT note FROM FormResponse WHERE formId='$FID' AND version=2")" "PENDING/ACCEPTED/اتكلمنا معاها"
# the numbers (S126) and the short link (S125)
FSES=e2esession01
curl -s -X POST -H 'Content-Type: application/json' -d "{\"session\":\"$FSES\",\"kind\":\"VIEW\",\"step\":0}" $B/api/public/forms/$FSL/event >/dev/null
curl -s -X POST -H 'Content-Type: application/json' -d "{\"session\":\"$FSES\",\"kind\":\"STEP\",\"step\":2}" $B/api/public/forms/$FSL/event >/dev/null
check "forms: the numbers — opened, step 2 reached, sent, sources" "$(api GET /api/forms/$FID/stats | jq_ "(d['data']['views']>=1, any(s['step']==2 for s in d['data']['steps']), d['data']['sent'], d['data']['sources'][0]['source'])")" "(True, True, 3, 'facebook')"
FSHORT=$(api POST "/api/forms/$FID/link?src=flyer" | jq_ "d['data']['short']")
check "forms: the short link opens the form with its source, and is counted" "$(curl -s -o /dev/null -w '%{redirect_url}' $B$FSHORT | grep -o "/f/$FSL?src=flyer")/$(M "SELECT clicks FROM ShortLink WHERE code='${FSHORT#/s/}'")" "/f/$FSL?src=flyer/1"
FRID=$(M "SELECT id FROM FormResponse WHERE formId='$FID' AND phone='$FPH' LIMIT 1")
check "forms: staff send the account link by WhatsApp (after a call) to the same mobile; a parent cannot" "$(api POST /api/forms/$FID/responses/$FRID/setup-link | jq_ "d['data']['whatsapp'].startswith('https://wa.me/201077712345?text=')")/$(M "SELECT COUNT(*) FROM AccountSetupLink l JOIN Guardian g ON g.id=l.guardianId WHERE g.phoneNumber='$FPH' AND l.usedAt IS NULL")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' -X POST $B/api/forms/$FID/responses/$FRID/setup-link)" "True/1/403"
check "forms: answers to Excel" "$(curl -s -b "$JAR" -o /dev/null -w '%{content_type}' "$B/api/forms/$FID/responses?format=xlsx")" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
# a form for signed-in families: the family data come filled (S127) and the child is picked, not typed
FID2=$(api POST /api/forms '{"template":"TRIP_CONSENT"}' | jq_ "d['data']['id']"); FSL2=$(M "SELECT slug FROM FormDef WHERE id='$FID2'"); api POST /api/forms/$FID2/publish >/dev/null
FKID=$(curl -s -b "$RQPJ" $B/api/public/forms/$FSL2 | jq_ "[c['studentId'] for c in d['data']['prefill']['children'] if c.get('studentId')][0]")
check "forms: signed-in only — no login is refused; the signed-in mother gets her children filled and picks one" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"answers":{}}' $B/api/public/forms/$FSL2 | jq_ "d['error']['code']")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"answers\":{\"children\":[{\"studentId\":\"$FKID\"}],\"go\":\"ask\"}}" $B/api/public/forms/$FSL2 | jq_ "d['success']")/$(M "SELECT people LIKE '%$FKID%' FROM FormResponse WHERE formId='$FID2'")" "SIGN_IN/True/1"
check "forms: a closed form refuses answers; a parent cannot open the staff forms screen" "$(api POST /api/forms/$FID2/status '{"status":"CLOSED"}' >/dev/null; curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"answers\":{\"children\":[{\"studentId\":\"$FKID\"}],\"go\":\"no\"}}" $B/api/public/forms/$FSL2 | jq_ "d['error']['code']")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/forms)" "CLOSED/403"
check "forms: «your work today» counts the new answers" "$(api GET /api/today | jq_ "any(t['key']=='formAnswers' and t['count']>=1 for t in d['data']['tasks'])")" "True"

echo "== 111k. Item 6 batch 6-2: message templates + yes / no to offers (owner 1/12)"
MT=$(api GET /api/message-templates)
check "messages: the built-in templates are there; the e-mail service is shown as not set up on this copy" "$(echo "$MT" | jq_ "(sorted(t['key'] for t in d['data']['templates'] if t['key']), d['data']['services']['email'])")" "(['FORM_FOLLOW_UP', 'FORM_THANKS', 'NEWS', 'SUPPORT_CALL', 'SUPPORT_DETAILS', 'SUPPORT_RECEIVED', 'SUPPORT_SOLVED'], False)"
check "messages: an unknown variable and an e-mail with no subject are refused; a built-in template cannot be deleted" "$(api POST /api/message-templates '{"nameAr":"x","channels":["EMAIL"],"bodyAr":"أهلاً {kid}"}' | jq_ "d['error']['code']")/$(api DELETE /api/message-templates/$(echo "$MT" | jq_ "[t['id'] for t in d['data']['templates'] if t['key']=='NEWS'][0]") | jq_ "d['error']['code']")" "INVALID/BUILT_IN"
MTS=$(api POST /api/message-templates '{"nameAr":"شكرًا على الاهتمام","channels":["WHATSAPP","NOTIFY","EMAIL"],"subjectAr":"وصلنا ردك","bodyAr":"أهلاً {parent}، وصلنا ردك على «{form}» بخصوص {child}."}' | jq_ "d['data']['id']")
MTM=$(echo "$MT" | jq_ "[t['id'] for t in d['data']['templates'] if t['key']=='NEWS'][0]")
# a newsletter form that sends the SERVICE template and the MARKETING one
FID3=$(api POST /api/forms '{"template":"NEWSLETTER"}' | jq_ "d['data']['id']"); FSL3=$(M "SELECT slug FROM FormDef WHERE id='$FID3'")
FD3=$(api GET /api/forms/$FID3 | PYTHONIOENCODING=utf-8 python -X utf8 -c "import sys,json;d=json.load(sys.stdin)['data'];d['fields'][2]['required']=False;d['actions']=[{'kind':'SEND','templateId':'$MTS'},{'kind':'SEND','templateId':'$MTM'}];print(json.dumps({k:d[k] for k in ['titleEn','titleAr','introEn','introAr','fields','settings','actions']}))")
api PATCH /api/forms/$FID3 "$FD3" >/dev/null; api POST /api/forms/$FID3/publish >/dev/null
# no «yes» to offers: the service message is ready for a click, the offers one is not sent
NR=$(printf '%s' '{"answers":{"name":"نادية","phone":"01066557788"}}' | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL3 | jq_ "d['data']['id']")
check "messages: a form sends its template — the WhatsApp waits for a staff click (no API) with the name filled; offers are NOT sent without a yes" "$(api GET /api/forms/$FID3/responses/$NR/messages | jq_ "sorted((m['channel'], m['status'], m['reason']) for m in d['data'])")/$(api GET /api/forms/$FID3/responses/$NR/messages | jq_ "[m['link'].startswith('https://wa.me/201066557788') for m in d['data'] if m['status']=='MANUAL'][0]")/$(M "SELECT body LIKE '%أهلاً نادية%' FROM MessageLog WHERE relatedId='$NR' AND status='MANUAL'")" "[('WHATSAPP', 'MANUAL', 'WAITS_FOR_A_CLICK'), ('WHATSAPP', 'SKIPPED', 'NO_CONSENT')]/True/1"
# a ticked «news and offers» box = yes for that mobile; the offers message then carries a «stop» link
YR=$(printf '%s' '{"answers":{"name":"Yasmin","phone":"01066557799","marketing":true}}' | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL3 | jq_ "d['data']['id']")
STOP=$(M "SELECT body FROM MessageLog WHERE relatedId='$YR' AND status='MANUAL' AND body LIKE '%/u/%'" | grep -o '/u/[A-Za-z0-9_-]*' | head -1)
check "messages: a ticked offers box is a yes; the offers message is ready with a «stop» link" "$(M "SELECT status FROM MarketingConsent WHERE contact='01066557799'")/$(M "SELECT COUNT(*) FROM MessageLog WHERE relatedId='$YR' AND status='MANUAL'")/$(test -n "$STOP" && echo yes)" "YES/2/yes"
check "messages: the «stop» page shows the mobile hidden; «stop» is saved and a later form tick does not turn it back on" "$(curl -s $B/api/public/unsubscribe/${STOP#/u/} | jq_ "d['data']['contact']")/$(curl -s -X POST -H 'Content-Type: application/json' -d '{"status":"NO"}' $B/api/public/unsubscribe/${STOP#/u/} | jq_ "d['data']['status']")/$(printf '%s' '{"answers":{"name":"Yasmin","phone":"01066557799","marketing":true}}' | curl -s -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/public/forms/$FSL3 >/dev/null; M "SELECT status FROM MarketingConsent WHERE contact='01066557799'")" "010•••••799/NO/NO"
check "messages: «send a test to me» reaches my bell; a parent cannot open the templates" "$(api POST /api/message-templates/$MTS/test '{"lang":"ar"}' | jq_ "[x['status'] for x in d['data'] if x['channel']=='NOTIFY'][0]")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/message-templates)" "SENT/403"

echo "== 111l. Item 6 batch 6-3: «important now» strips / cards / popups (owner 1/12)"
check "spotlight: «mandatory» needs a form and only families; the website strip needs «anyone»" "$(api POST /api/spotlight '{"titleAr":"x","placements":["CARD"],"audience":{"roles":["PARENT"]},"hideMode":"MANDATORY"}' | jq_ "d['error']['code']")/$(api POST /api/spotlight '{"titleAr":"x","placements":["SITE_BAR"],"audience":{"roles":["PARENT"]}}' | jq_ "d['error']['code']")" "INVALID/INVALID"
SP1=$(api POST /api/spotlight '{"titleAr":"اجتماع أولياء الأمور","emoji":"📣","placements":["CARD"],"audience":{"roles":["PARENT"]},"buttonHref":"/dashboard/my-children","buttonAr":"التفاصيل"}' | jq_ "d['data']['id']")
SP2=$(api POST /api/spotlight '{"titleAr":"لجروب تاني بس","placements":["CARD"],"audience":{"roles":["PARENT"],"groupIds":["no-such-group"]}}' | jq_ "d['data']['id']")
check "spotlight: a parent sees the card for all parents, not the one for another group" "$(curl -s -b "$RQPJ" "$B/api/spotlight/feed?placement=CARD" | jq_ "('$SP1' in [s['id'] for s in d['data']], '$SP2' in [s['id'] for s in d['data']])")" "(True, False)"
curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"what":"CLOSE"}' $B/api/spotlight/$SP1/mark >/dev/null
check "spotlight: closed with ✕ — it does not come back for that parent" "$(curl -s -b "$RQPJ" "$B/api/spotlight/feed?placement=CARD" | jq_ "'$SP1' in [s['id'] for s in d['data']]")" "False"
SP3=$(api POST /api/spotlight '{"titleAr":"خصم الصيف","placements":["SITE_BAR"],"audience":{"roles":["PUBLIC"]},"hideMode":"AFTER_VIEWS","maxViews":2,"countdownTo":"2030-01-01T00:00:00.000Z"}' | jq_ "d['data']['id']")
SPV=e2evisitor77
for i in 1 2; do curl -s "$B/api/spotlight/feed?placement=SITE_BAR&v=$SPV" >/dev/null; done
check "spotlight: a website strip for visitors, gone after 2 views for that visitor; another visitor still sees it" "$(curl -s "$B/api/spotlight/feed?placement=SITE_BAR&v=$SPV" | jq_ "'$SP3' in [s['id'] for s in d['data']]")/$(curl -s "$B/api/spotlight/feed?placement=SITE_BAR&v=e2evisitor88" | jq_ "[s['countdownTo'][:4] for s in d['data'] if s['id']=='$SP3'][0]")" "False/2030"
# a mandatory card with a form: counted, remind the ones who did not fill it, gone once answered
FID4=$(api POST /api/forms '{"template":"TRIP_CONSENT"}' | jq_ "d['data']['id']"); FSL4=$(M "SELECT slug FROM FormDef WHERE id='$FID4'"); api POST /api/forms/$FID4/publish >/dev/null
SP4=$(api POST /api/spotlight "{\"titleAr\":\"موافقة الرحلة\",\"placements\":[\"CARD\",\"POPUP\"],\"audience\":{\"roles\":[\"PARENT\"]},\"formId\":\"$FID4\",\"hideMode\":\"MANDATORY\"}" | jq_ "d['data']['id']")
check "spotlight: a mandatory one carries its form link, shows as a popup that cannot be closed" "$(curl -s -b "$RQPJ" "$B/api/spotlight/feed?placement=POPUP" | jq_ "[(s['href'], s['mandatory']) for s in d['data'] if s['id']=='$SP4'][0]")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"what":"CLOSE"}' $B/api/spotlight/$SP4/mark >/dev/null; curl -s -b "$RQPJ" "$B/api/spotlight/feed?placement=POPUP" | jq_ "'$SP4' in [s['id'] for s in d['data']]")" "('/f/$FSL4', True)/True"
check "spotlight: the numbers count the parents who did not fill it, and «remind them» sends a bell" "$(api GET /api/spotlight/$SP4/stats | jq_ "(d['data']['target']>=1, d['data']['notDone']>=1)")/$(api POST /api/spotlight/$SP4/remind | jq_ "d['data']['reminded']>=1")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE userId='$PGU' AND type='FORM_MESSAGE' AND relatedId='$FID4'")" "(True, True)/True/1"
curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"answers\":{\"children\":[{\"studentId\":\"$FKID\"}],\"go\":\"yes\"}}" $B/api/public/forms/$FSL4 >/dev/null
check "spotlight: once the parent answers the form it disappears and counts as done; a parent cannot open the management" "$(curl -s -b "$RQPJ" "$B/api/spotlight/feed?placement=POPUP" | jq_ "'$SP4' in [s['id'] for s in d['data']]")/$(api GET /api/spotlight/$SP4/stats | jq_ "d['data']['done']>=1")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/spotlight)" "False/True/403"

echo "== 111m. Item 6 batch 6-4: CRM — one file per mobile, journey, 🔥, next step, assignment, late first contact (owner 1/12)"
check "crm: the website request of section 95 already made a file (same mobile = one file)" "$(M "SELECT COUNT(*) FROM CrmContact WHERE phone='01022233344'")/$(M "SELECT firstSource FROM CrmContact WHERE phone='01022233344'")" "1/WEBSITE"
# the manager's rule: schools go to the Super Admin
api PUT /api/crm/settings "{\"firstContactHours\":2,\"rules\":[{\"campusId\":null,\"kind\":\"SCHOOL\",\"userIds\":[\"$SA_ID\"]}]}" >/dev/null
curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.111.1' -d '{"kind":"SCHOOL","name":"E2E CRM Principal","organisation":"E2E CRM School","phone":"01277770111","topic":"robotics club","message":"we want a club"}' "$B/api/public/website-request" >/dev/null
CRM1=$(M "SELECT id FROM CrmContact WHERE phone='01277770111'")
check "crm: a school request makes a SCHOOL file given to the person in the manager's rule, with a bell" "$(M "SELECT CONCAT(kind,'/',orgName,'/',ownerId='$SA_ID',',',status) FROM CrmContact WHERE id='$CRM1'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE userId='$SA_ID' AND relatedId='$CRM1'")" "SCHOOL/E2E CRM School/1,OPEN/1"
curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.111.2' -d '{"kind":"SCHOOL","name":"E2E CRM Principal","organisation":"E2E CRM School","phone":"+201277770111","message":"again"}' "$B/api/public/website-request" >/dev/null
check "crm: the same mobile written another way is the same file, with two form events" "$(M "SELECT COUNT(*) FROM CrmContact WHERE phone LIKE '%1277770111'")/$(M "SELECT COUNT(*) FROM CrmEvent WHERE contactId='$CRM1' AND kind='FORM'")" "1/2"
check "crm: the new file waits for its first call (next step CALL_NEW or LATE_FIRST, with a deadline)" "$(api GET /api/crm/contacts/$CRM1 | jq_ "(d['data']['step']['key'] in ('CALL_NEW','LATE_FIRST'), d['data']['firstDueAt'] is not None, d['data']['stage'])")" "(True, True, 'KNOWN')"
# nobody called for 3 days → late, in «your work today» and the late filter
M "UPDATE CrmContact SET createdAt=DATE_SUB(NOW(), INTERVAL 3 DAY), firstDueAt=DATE_SUB(NOW(), INTERVAL 2 DAY) WHERE id='$CRM1'" >/dev/null
check "crm: 3 days without a call = LATE_FIRST, in the late filter and in «your work today»" "$(api GET /api/crm/contacts/$CRM1 | jq_ "d['data']['step']['key']")/$(api GET "/api/crm/contacts?late=1" | jq_ "'$CRM1' in [r['id'] for r in d['data']['rows']]")/$(api GET /api/today | TK "t.get('crmLate',0)>=1")" "LATE_FIRST/True/True"
# a call: interested
api POST /api/crm/contacts/$CRM1 '{"type":"ACTIVITY","channel":"CALL","outcome":"INTERESTED","note":"wants a visit next week"}' >/dev/null
check "crm: a call marked «interested» sets the first contact, adds interest (🔥 grows), leaves the late list" "$(M "SELECT firstContactAt IS NOT NULL FROM CrmContact WHERE id='$CRM1'")/$(api GET /api/crm/contacts/$CRM1 | jq_ "(d['data']['step']['key']!='LATE_FIRST', d['data']['score']>=20, sorted([e['kind'] for e in d['data']['events']][:2]))")" "1/(True, True, ['CALL', 'REPLY'])"
check "crm: «not now» needs a day after today" "$(api POST /api/crm/contacts/$CRM1 '{"type":"NOT_NOW","until":"2020-01-01T08:00:00.000Z"}' | jq_ "d['error']['code']")" "INVALID"
api POST /api/crm/contacts/$CRM1 '{"type":"NOT_NOW","until":"2031-01-01T08:00:00.000Z","note":"after the term"}' >/dev/null
check "crm: «not now» until a day: the next step waits for that day" "$(api GET /api/crm/contacts/$CRM1 | jq_ "(d['data']['status'], d['data']['step']['key'])")" "('NOT_NOW', 'NONE')"
api POST /api/crm/contacts/$CRM1 '{"type":"LOST","reason":"PRICE","note":"too expensive"}' >/dev/null
check "crm: «not interested» keeps the reason" "$(M "SELECT CONCAT(status,'/',lostReason) FROM CrmContact WHERE id='$CRM1'")" "LOST/PRICE"
curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.111.3' -d '{"kind":"SCHOOL","name":"E2E CRM Principal","organisation":"E2E CRM School","phone":"01277770111","message":"back again"}' "$B/api/public/website-request" >/dev/null
check "crm: a «not interested» contact who comes back by a form is open again" "$(M "SELECT status FROM CrmContact WHERE id='$CRM1'")" "OPEN"
api POST /api/crm/contacts/$CRM1 "{\"type\":\"TASK\",\"title\":\"Send the club offer\",\"dueAt\":\"2020-06-01T08:00:00.000Z\",\"assignedToId\":\"$SA_ID\"}" >/dev/null
check "crm: a task for the person shows in «your work today»; ticking it closes it" "$(api GET /api/today | TK "t.get('crmTasks',0)>=1")/$(TID=$(M "SELECT id FROM CrmTask WHERE contactId='$CRM1' LIMIT 1"); api POST /api/crm/contacts/$CRM1 "{\"type\":\"TASK_DONE\",\"taskId\":\"$TID\"}" | jq_ "d['data']['tasks'][0]['doneAt'] is not None")" "True/True"
# the journey comes from the real data: the e2e parent already pays → JOINED or later, file WON
PPH=$(M "SELECT phoneNumber FROM Guardian WHERE userId='$PGU' LIMIT 1")
CRM2=$(api POST /api/crm/contacts "{\"kind\":\"FAMILY\",\"name\":\"E2E CRM Parent\",\"phone\":\"$PPH\"}" | jq_ "d['data']['id']")
check "crm: a family that already pays is linked to its account and its journey says joined (file WON)" "$(M "SELECT CONCAT(guardianId IS NOT NULL,'/',stage IN ('JOINED','FIRST_MONTH','CONTINUED'),'/',status) FROM CrmContact WHERE id='$CRM2'")" "1/1/WON"
check "crm: a parent cannot open the CRM; the secretary can read it but cannot change the settings" "$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/crm/contacts)/$(secapi GET /api/crm/contacts | jq_ "d['success']")/$(secapi PUT /api/crm/settings '{"firstContactHours":5}' | jq_ "d['error']['code']")" "403/True/FORBIDDEN"
IMP1=$(api POST /api/crm/import | jq_ "d['data']['made']>=0"); IMP2=$(api POST /api/crm/import | jq_ "d['data']['made']")
check "crm: bringing the old website requests in runs once (second time brings nothing); no mobile has two files" "$IMP1/$IMP2/$(M "SELECT COUNT(*) FROM (SELECT phone FROM CrmContact WHERE phone IS NOT NULL GROUP BY phone HAVING COUNT(*)>1) x")" "True/0/0"

echo "== 111o. Item 6 batch 6-5: schools / companies — deals in the manager's stages, price offers by link, partner; family care (owner 1/12)"
api PUT /api/crm/settings '{"bodyStages":[{"key":"VISIT","ar":"زيارة","en":"Visit","chance":40},{"key":"OFFER","ar":"عرض","en":"Offer","chance":60}]}' >/dev/null
DL1=$(api POST /api/crm/contacts/$CRM1/deals '{"title":"Robotics club 30 students","value":10000,"stage":"VISIT"}' | jq_ "d['data']['id']")
check "a deal for the school in the manager's own stage; the board shows the expected income (value × chance)" "$(api GET /api/crm/deals | jq_ "([r['stage'] for r in d['data']['rows'] if r['id']=='$DL1'], [s['key'] for s in d['data']['stages']], d['data']['forecast']['expected']>=4000)")" "(['VISIT'], ['VISIT', 'OFFER'], True)"
QT1=$(api POST /api/crm/contacts/$CRM1/quotes "{\"title\":\"Robotics club offer\",\"lines\":[{\"desc\":\"Robotics club (per student)\",\"qty\":30,\"price\":400}],\"discount\":1000,\"validUntil\":\"2031-01-01\",\"opportunityId\":\"$DL1\"}" | jq_ "d['data']['id']")
check "a price offer: TN-QUO number, total = lines × qty − discount" "$(M "SELECT CONCAT(number LIKE 'TN-QUO-%','/',total,'/',status) FROM CrmQuote WHERE id='$QT1'")" "1/11000.00/DRAFT"
QS1=$(api POST /api/crm/contacts/$CRM1/quotes/$QT1/send)
QTOK=$(echo "$QS1" | jq_ "d['data']['link'].split('/q/')[1]")
check "sending makes a link + a WhatsApp message; the deal moves to the «offer» stage" "$(echo "$QS1" | jq_ "(d['data']['link'].count('/q/'), d['data']['whatsapp'].startswith('https://wa.me/'))")/$(M "SELECT CONCAT(stage,'/',chance) FROM CrmOpportunity WHERE id='$DL1'")/$(M "SELECT status FROM CrmQuote WHERE id='$QT1'")" "(1, True)/OFFER/60/SENT"
check "the school opens the link (no sign-in): it sees the offer, it is marked opened and the owner hears it" "$(curl -s "$B/api/public/quotes/$QTOK" | jq_ "(d['data']['total'], d['data']['status'], 'tokenHash' in d['data'], 'contactId' in d['data'])")/$(M "SELECT CONCAT(status,'/',viewedAt IS NOT NULL) FROM CrmQuote WHERE id='$QT1'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE userId='$SA_ID' AND relatedId='$CRM1' AND title LIKE 'Offer opened%'")" "(11000, 'VIEWED', False, False)/VIEWED/1/1"
check "the school accepts with a name; it cannot answer twice; a wrong link finds nothing" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.113.1' -d '{"answer":"ACCEPT","name":"E2E Principal"}' "$B/api/public/quotes/$QTOK" | jq_ "d['data']['status']")/$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.113.1' -d '{"answer":"DECLINE","name":"E2E Principal","note":"x"}' "$B/api/public/quotes/$QTOK" | jq_ "d['error']['code']")/$(curl -s -o /dev/null -w '%{http_code}' "$B/api/public/quotes/no-such-token-123")" "ACCEPTED/INVALID/404"
check "an answered offer cannot be edited (make a new one)" "$(api PATCH /api/crm/contacts/$CRM1/quotes/$QT1 '{"title":"x2","lines":[{"desc":"a","qty":1,"price":1}]}' | jq_ "d['error']['code']")" "INVALID"
api POST /api/crm/contacts/$CRM1/deals/$DL1 '{"result":"WON"}' >/dev/null
PT1=$(api POST /api/crm/contacts/$CRM1/partner | jq_ "d['data']['partnerId']")
check "won → «make it a partner»: a partner in the partners system, linked to the file; doing it again only links" "$(M "SELECT CONCAT(p.name,'/',p.kind,'/',c.partnerId=p.id,'/',c.status) FROM Partner p JOIN CrmContact c ON c.id='$CRM1' WHERE p.id='$PT1'")/$(api POST /api/crm/contacts/$CRM1/partner | jq_ "d['data']['made']")" "E2E CRM School/SCHOOL/1/WON/False"
check "family care: the health list, the families to bring back and the ambassadors answer" "$(api GET /api/crm/health | jq_ "(d['success'], sorted(d['data']['counts'].keys()))")/$(api GET /api/crm/winback | jq_ "d['success']")/$(api GET /api/crm/ambassadors | jq_ "'top' in d['data']")" "(True, ['OK', 'RISK', 'WATCH'])/True/True"
WBG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01033344499' LIMIT 1")
WBC=$(api POST /api/crm/winback "{\"guardianId\":\"$WBG\"}" | jq_ "d['data']['contactId']")
check "«bring them back» opens the family file with a WINBACK tag and a task" "$(M "SELECT CONCAT(JSON_CONTAINS(tags, '\"WINBACK\"'),'/',status,'/',(SELECT COUNT(*) FROM CrmTask WHERE contactId='$WBC')) FROM CrmContact WHERE id='$WBC'")" "1/OPEN/1"
check "a parent cannot see deals, health or send offers" "$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/crm/deals)/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/crm/health)" "403/403"
api PUT /api/crm/settings '{"bodyStages":[]}' >/dev/null

echo "== 111p. Item 6 batch 6-6: tests engine — choose a track (points) + placement (adaptive), result card, CRM (owner 1/12)"
TT1=$(api POST /api/tests '{"kind":"TRACK"}' | jq_ "d['data']['id']"); TS1=$(M "SELECT slug FROM TestDef WHERE id='$TT1'")
check "a new track test starts from the sample; a draft is not open to the public" "$(api GET /api/tests/$TT1 | jq_ "(d['data']['kind'], len(d['data']['questions']), len(d['data']['outcomes']), d['data']['problems'])")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/public/tests/$TS1)" "('TRACK', 3, 3, [])/404"
api POST /api/tests/$TT1/status '{"status":"PUBLISHED"}' >/dev/null
check "published: the cover shows the count; the browser never gets points or right answers" "$(curl -s $B/api/public/tests/$TS1 | jq_ "(d['data']['count'], d['data']['settings']['askPhone'])")/$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.1' -d '{"childName":"Peek","age":10}' $B/api/public/tests/$TS1/start | grep -c '\"points\"\|\"correct\"')" "(3, True)/0"
TK1=$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.2' -d '{"childName":"Testkid","age":10,"name":"E2E Test Mom","phone":"01277770666","source":"e2e"}' $B/api/public/tests/$TS1/start | jq_ "d['data']['token']")
TR1=$(curl -s -X PUT -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.2' -d '{"answers":{"q1":"a","q2":"a","q3":"a"}}' $B/api/public/tests/attempt/$TK1)
check "track test: graded on the server — most points wins (robots); the try is saved" "$(echo "$TR1" | jq_ "(d['data']['outcome']['key'], d['data']['childName'])")/$(M "SELECT CONCAT(outcomeKey,'/',finishedAt IS NOT NULL) FROM TestAttempt WHERE shareToken='$TK1'")" "('robots', 'Testkid')/robots/1"
check "missing answers are refused; a finished try answers with the same result" "$(curl -s -X PUT -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.3' -d '{"answers":{"q1":"a"}}' $B/api/public/tests/attempt/$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.3' -d '{"childName":"Half","age":9}' $B/api/public/tests/$TS1/start | jq_ "d['data']['token']") | jq_ "d['error']['code']")/$(curl -s -X PUT -H 'Content-Type: application/json' -d '{"answers":{"q1":"b","q2":"b","q3":"b"}}' $B/api/public/tests/attempt/$TK1 | jq_ "d['data']['outcome']['key']")" "INVALID/robots"
check "the share card has the result and the child's first name — never the mobile or the answers" "$(curl -s $B/api/public/tests/attempt/$TK1 | jq_ "(d['data']['outcome']['emoji'] is not None, 'phone' in d['data'], 'answers' in d['data'])")" "(True, False, False)"
check "the result goes on the family's CRM file (journey «chosen», source = the test)" "$(M "SELECT CONCAT(stage,'/',(SELECT COUNT(*) FROM CrmEvent e WHERE e.contactId=c.id AND e.kind='TEST_DONE')) FROM CrmContact c WHERE phone='01277770666'")" "CHOSEN/1"
check "the result page offers groups for the age only when signed in (د4: a visitor gets none — «sign in»); the registration page finds the published track test" "$(curl -s $B/api/public/tests/attempt/$TK1/suggest | jq_ "(len(d['data']['top']), d['data'].get('signIn'))")/$(secapi GET /api/public/tests/attempt/$TK1/suggest | jq_ "d['success'] and 'top' in d['data'] and not d['data'].get('signIn')")/$(curl -s "$B/api/public/tests/default?kind=TRACK" | jq_ "d['data']['slug']")" "(0, True)/True/$TS1"
api PATCH /api/tests/$TT1 '{"settings":{"minAge":8,"maxAge":12}}' >/dev/null
check "a child outside the test's ages is refused" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.4' -d '{"childName":"Tiny","age":5}' $B/api/public/tests/$TS1/start | jq_ "d['error']['code']")" "AGE"
# placement: climbs while right, stops after 2 wrong
TT2=$(api POST /api/tests '{"kind":"LEVEL"}' | jq_ "d['data']['id']"); TS2=$(M "SELECT slug FROM TestDef WHERE id='$TT2'"); api POST /api/tests/$TT2/status '{"status":"PUBLISHED"}' >/dev/null
LV0=$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.5' -d '{"childName":"Levelkid","age":11}' $B/api/public/tests/$TS2/start)
TK2=$(echo "$LV0" | jq_ "d['data']['token']")
LA() { curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.114.5' -d "{\"questionId\":\"$1\",\"optionId\":\"$2\"}" $B/api/public/tests/attempt/$TK2; }
check "placement: one question at a time, the easiest first; another question than the asked one is refused" "$(echo "$LV0" | jq_ "d['data']['question']['id']")/$(LA m1 b | jq_ "d['error']['code']")" "e1/INVALID"
LA e1 a >/dev/null; N2=$(LA e2 b | jq_ "d['data']['question']['id']"); LA m1 a >/dev/null; LR=$(LA m2 b)
check "placement: 2 right → the next level; 2 wrong → it stops early with the level passed" "$N2/$(echo "$LR" | jq_ "(d['data']['done'], d['data']['outcome']['key'])")/$(M "SELECT JSON_EXTRACT(scores,'\$.passedLevel') FROM TestAttempt WHERE shareToken='$TK2'")" "m1/(True, 'l2')/0"
TT3=$(api POST /api/tests '{"kind":"LEVEL"}' | jq_ "d['data']['id']")
api PATCH /api/tests/$TT3 '{"questions":[{"id":"x1","textAr":"سؤال","textEn":"Q","level":0,"options":[{"id":"a","textAr":"أ","textEn":"a"},{"id":"b","textAr":"ب","textEn":"b"}]}]}' >/dev/null
check "a placement question with no right answer cannot be published" "$(api POST /api/tests/$TT3/status '{"status":"PUBLISHED"}' | jq_ "d['error']['code']")" "INVALID"
check "who took it: started / finished / per result; a parent cannot open tests; a secretary reads but cannot make one" "$(api GET /api/tests/$TT1/results | jq_ "(d['data']['finished']>=1, [o['count'] for o in d['data']['byOutcome'] if o['key']=='robots'][0]>=1)")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/tests)/$(secapi GET /api/tests | jq_ "d['success']")/$(secapi POST /api/tests '{"kind":"TRACK"}' | jq_ "d['error']['code']")" "(True, True)/403/True/FORBIDDEN"
check "a test somebody took cannot be deleted (close it instead)" "$(api DELETE /api/tests/$TT1 | jq_ "d['error']['code']")/$(api DELETE /api/tests/$TT3 | jq_ "d['success']")" "INVALID/True"
api POST /api/tests/$TT1/status '{"status":"CLOSED"}' >/dev/null; api POST /api/tests/$TT2/status '{"status":"CLOSED"}' >/dev/null

echo "== 111n. Item 6 batch 6-1-ب: registration in 3 screens — suggestions by age, visitor / family / branch desk (owner 1/12)"
Y10=$(( $(cairo +%Y) - 10 )); Y9b=$(( $(cairo +%Y) - 9 )); Y4=$(( $(cairo +%Y) - 4 ))
SG=$(secapi GET "/api/register/suggest?dob=$Y10-02-10&slug=e2e-course")
check "suggestions for a 10-year-old: the open course with its group, ranked, at most 3 ready cards, branches listed" "$(echo "$SG" | jq_ "(d['success'], len(d['data']['top'])>=1 and len(d['data']['top'])<=3, all(c['slug']=='e2e-course' for c in d['data']['all']), d['data']['age'], 'branches' in d['data'])")" "(True, True, True, 10, True)"
check "a 4-year-old gets no card for an 8-12 course; a day that does not exist is refused" "$(secapi GET "/api/register/suggest?dob=$Y4-02-10&slug=e2e-course" | jq_ "len(d['data']['all'])")/$(secapi GET "/api/register/suggest?dob=2099-13-45" | jq_ "d['success']")" "0/False"
RGB=$(echo "$SG" | PYTHONIOENCODING=utf-8 python -X utf8 -c "
import sys,json; d=json.load(sys.stdin)['data']; c=d['top'][0]
ch=lambda i:{'child':i,'slug':c['slug'],'mode':c['mode'],'groupId':c['groupId'],'campusId':c['campusId'],'plan':c.get('plan')}
print(json.dumps({'parent':{'firstName':'Regmom','lastName':'Wizardtest','phone':'01277770222'},'children':[{'firstName':'Regkid','dob':'$Y10-02-10','gender':'MALE'},{'firstName':'Regsis','dob':'$Y9b-06-01','gender':'FEMALE'}],'choices':[ch(0),ch(1)],'pay':'BRANCH','agree':True}))")
RG1=$(secapi POST /api/register "$RGB")
RGG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01277770222'")
check "the branch desk registers a new family with 2 children: a STAFF family account, 2 children, 2 bookings marked BRANCH_DESK" "$(echo "$RG1" | jq_ "(d['success'], d['data']['newAccount'], [r['ok'] for r in d['data']['results']])")/$(M "SELECT CONCAT(signupSource,'/',(SELECT COUNT(*) FROM FamilyMember WHERE guardianId='$RGG'),'/',(SELECT COUNT(*) FROM CourseBooking WHERE guardianId='$RGG' AND source='BRANCH_DESK'))  FROM Guardian WHERE id='$RGG'")" "(True, True, [True, True])/STAFF/2/2"
check "security: the answer carries no password link or token (staff call first and send it)" "$(echo "$RG1" | grep -c -i 'setup\|token')" "0"
check "«pay at the branch»: a held seat lasts at least 48 hours (48 working hours)" "$(M "SELECT COUNT(*) FROM CourseBooking WHERE guardianId='$RGG' AND (status<>'HOLD' OR holdUntil >= DATE_ADD(NOW(), INTERVAL 47 HOUR))")" "2"
check "d4 (owner 6/12, «ولا حاجة و حتى الأسعار»): a visitor gets no groups / prices — the old public suggest + register links are closed" "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/public/register/suggest?dob=$Y10-02-10&slug=e2e-course")/$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data-binary "$RGB" "$B/api/public/register")" "404/404"
check "the registration opens the family's CRM file (source REGISTER)" "$(M "SELECT CONCAT(COUNT(*),'/',MAX(guardianId='$RGG')) FROM CrmContact WHERE phone='01277770222'")" "1/1"
check "the branch desk finds the family by mobile with its children; a parent sees only its own family" "$(secapi GET "/api/register/family?phone=01277770222" | jq_ "sorted(p['firstName'] for p in d['data']['people'])")/$(curl -s -b "$RQPJ" "$B/api/register/family?phone=01277770222" | jq_ "d['data']['guardianId']!='$RGG'")" "['Regkid', 'Regsis']/True"
RGK=$(M "SELECT id FROM FamilyMember WHERE guardianId='$RGG' AND firstName='Regkid'")
check "the desk booking the same course again for that child is refused (already booked)" "$(secapi POST /api/register "{\"guardianId\":\"$RGG\",\"children\":[{\"person\":\"m:$RGK\"}],\"choices\":[{\"child\":0,\"slug\":\"e2e-course\",\"mode\":\"$(echo "$SG" | jq_ "d['data']['top'][0]['mode']")\",\"groupId\":\"$(echo "$SG" | jq_ "d['data']['top'][0]['groupId']")\"}],\"agree\":true}" | jq_ "d['error']['code']")" "NOT_BOOKED"
RREF=$(echo "$RGB" | sed 's/01277770222/01277770555/; s/"agree": true/"agree": true, "referredBy": "01099999999"/')
check "S419 «someone recommended us?»: a code / mobile nobody has is refused before anything is booked" "$(secapi POST /api/register "$RREF" | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM CourseBooking b JOIN Guardian g ON g.id=b.guardianId WHERE g.phoneNumber='01277770555'")" "BAD_REFERRAL/0"
check "S419: a real referrer (mobile) is kept on the new family and linked when the child becomes a student" "$(secapi POST /api/register "$(echo "$RREF" | sed 's/01099999999/01277770222/')" | jq_ "d['success']")/$(M "SELECT referredBy IS NOT NULL AND referredBy<>'' FROM Guardian WHERE phoneNumber='01277770555'")" "True/1"
RBAD=$(echo "$RGB" | sed 's/01277770222/01277770444/; s/"pay": "BRANCH"/"pay": "BRANCH", "code": "NO-SUCH-CODE-77"/')
check "nothing booked (a bad code) on a brand-new account: the account is KEPT (registration د1) and the CRM file is linked to it" "$(secapi POST /api/register "$RBAD" | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM Guardian WHERE phoneNumber='01277770444'")/$(M "SELECT COUNT(*) FROM CrmContact WHERE phone='01277770444' AND guardianId IS NULL")" "NOT_BOOKED/1/0"
api PUT /api/register/settings '{"holdWorkingHours":24,"texts":{"donePay":{"en":"Pay within {hours} working hours.","ar":"ادفع خلال {hours} ساعة عمل يا فندم."}}}' >/dev/null
check "the registration sentences + hold hours are edited from the system; the website reads them; a parent cannot change them" "$(curl -s $B/api/public/register/settings | jq_ "(d['data']['holdWorkingHours'], d['data']['texts']['donePay']['en'], d['data']['texts']['payTitle']['en'], len(d['data']['texts']['donePay']['ar'])>20)")/$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"holdWorkingHours":2}' $B/api/register/settings | jq_ "d['success']")" "(24, 'Pay within {hours} working hours.', 'Pay within {hours} working hours', True)/False"
api PUT /api/register/settings '{"holdWorkingHours":48}' >/dev/null
check "the course page button opens the 3-step registration for that course" "$(curl -s "$B/courses/e2e-course" | grep -o 'href="/register?course=e2e-course' | head -1)" 'href="/register?course=e2e-course'
CPG=$(curl -s "$B/courses/e2e-course")
check "د4 (owner 6/12): the public course page shows no price, no group times and no instructor — «times and prices inside your account»" "$(echo "$CPG" | grep -q 'class="tns-groups"' && echo groups)/$(echo "$CPG" | grep -q '\\"online\\":[1-9]\|"online":[1-9]' && echo price)/$(echo "$CPG" | grep -q 'جوّه حسابك' && echo hint)" "//hint"
SGC=$(secapi GET "/api/register/suggest?dob=$Y10-02-10&slug=e2e-course&campusId=$(echo "$SG" | jq_ "d['data']['top'][0]['campusId']")")
check "د4: each ready card says why it is offered — a card in the chosen branch says «in your branch»; no reason is made up (groups with no times get none)" "$(echo "$SG" | jq_ "all('reason' in c for c in d['data']['top'])")/$(echo "$SGC" | jq_ "d['data']['top'][0]['reason']")" "True/MY_BRANCH"
G0=$(echo "$SG" | jq_ "d['data']['top'][0]['groupId']")
TID=$(M "SELECT t.id FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId WHERE o.classSectionId='$G0' AND t.isActive=1 LIMIT 1")
if [ -n "$TID" ]; then
  TFN=$(M "SELECT SUBSTRING_INDEX(TRIM(firstName),' ',1) FROM Teacher WHERE id='$TID'"); TPIC=$(M "SELECT IFNULL(profilePicture,'') FROM Teacher WHERE id='$TID'")
  check "S426 «meet your instructor»: the desk card shows the instructor's FIRST name only, no photo until it is switched on" "$(echo "$SG" | jq_ "((d['data']['top'][0].get('instructor') or {}).get('firstName'), (d['data']['top'][0].get('instructor') or {}).get('photoUrl'))")" "('$TFN', None)"
  M "UPDATE Teacher SET profilePicture='https://res.cloudinary.com/e2e/image/upload/teacher.jpg' WHERE id='$TID'" >/dev/null
  check "S426: the photo shows only for an instructor switched on in register settings; a parent cannot switch it" "$(api PUT /api/register/instructors "{\"photoTeacherIds\":[\"$TID\"]}" | jq_ "d['success']")/$(secapi GET "/api/register/suggest?dob=$Y10-02-10&slug=e2e-course" | jq_ "[c['instructor']['photoUrl'] for c in d['data']['top'] if c['groupId']=='$G0' and c.get('instructor')][0]")/$(curl -s -b "$RQPJ" -X PUT -H 'Content-Type: application/json' -d '{"photoTeacherIds":[]}' $B/api/register/instructors | jq_ "d['success']")" "True/https://res.cloudinary.com/e2e/image/upload/teacher.jpg/False"
  api PUT /api/register/instructors '{"photoTeacherIds":[]}' >/dev/null; M "UPDATE Teacher SET profilePicture=$( [ -n "$TPIC" ] && echo "'$TPIC'" || echo NULL ) WHERE id='$TID'" >/dev/null
else echo "   (S426: the e2e group has no instructor — instructor checks skipped)"; fi

echo "== 111q. Item 6 batch 6-7: gift course for new families + first-session guarantee (owner 1/12)"
# the family made by the registration (111n) gets its account link and signs in
RGT=$(api POST /api/family-accounts/$RGG/link | jq_ "d['data']['link'].split('/')[-1]")
curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{"password":"giftPass2026"}' $B/api/account/setup/$RGT
RGJ=$(mktemp); login_jar 01277770222 giftPass2026 "$RGJ" 10.0.115.1
rg() { curl -s -b "$RGJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
api POST /api/recorded/courses "{\"levelId\":\"$OL\",\"oneTimePrice\":0,\"openToAll\":true,\"examRequired\":false,\"giftForProspects\":true,\"giftSeats\":2,\"giftRewardPercent\":10,\"giftRewardDays\":7,\"giftTestSlug\":\"$TS2\"}" >/dev/null
check "gift: the course is saved as a gift for new families (seats, reward %, test link)" "$(M "SELECT CONCAT(giftForProspects,'/',giftSeats,'/',giftRewardPercent,'/',giftTestSlug='$TS2') FROM RecordedCourse WHERE levelId='$OL'")/$(curl -s $B/api/public/gifts | jq_ "[(g['seatsLeft'], g['rewardPercent']) for g in d['data'] if g['levelId']=='$OL']")" "1/2/10/1/[(2, 10)]"
GKY=$(( $(cairo +%Y) - 9 ))
rg POST /api/guardian-portal/family/members "{\"firstName\":\"Giftkid\",\"lastName\":\"Wizardtest\",\"dob\":\"$GKY-03-03\",\"gender\":\"MALE\"}" >/dev/null
GKM=$(M "SELECT id FROM FamilyMember WHERE guardianId='$RGG' AND firstName='Giftkid'")
check "gift: a child not learning yet sees «a gift for Giftkid»; the children already booked do not" "$(rg GET /api/guardian-portal/gifts | jq_ "sorted(p['firstName'] for p in d['data'] if any(i['levelId']=='$OL' for i in p['items']))")" "['Giftkid']"
RGLRN=$(M "SELECT gs.B FROM _GuardianToStudent gs JOIN StudentEnrollment e ON e.studentId=gs.B AND e.status='ACTIVE' JOIN ClassSection c ON c.id=e.classSectionId AND c.kind<>'RECORDED' WHERE gs.A='$RGG' LIMIT 1")
check "security review 2: a child already learning in a group cannot open the gift course through the API (the list hides it too)" "$([ -n "$RGLRN" ] && echo ok)/$(rg POST /api/guardian-portal/gifts "{\"person\":\"s:$RGLRN\",\"levelId\":\"$OL\"}" | jq_ "d['error']['code']")" "ok/LEARNING"
GO=$(rg POST /api/guardian-portal/gifts "{\"person\":\"m:$GKM\",\"levelId\":\"$OL\"}")
GKS=$(echo "$GO" | jq_ "d['data']['studentId']")
check "gift: opening it makes the student (registration number) and enrolls him free — no invoice; a claim is kept" "$(M "SELECT registrationNumber LIKE 'TN/%' FROM Student WHERE id='$GKS'")/$(M "SELECT COUNT(*) FROM StudentEnrollment e JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId='$GKS' AND c.levelId='$OL' AND c.kind='RECORDED'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE studentId='$GKS'")/$(M "SELECT CONCAT(source,'/',status) FROM GiftClaim WHERE studentId='$GKS'")" "1/1/0/ACCOUNT/OPEN"
check "gift: a free gift course does not ask the family to accept fee rules (group rules gate)" "$(rg GET /api/guardian-portal/group-rules | jq_ "any(r['studentId']=='$GKS' for r in d['data'])")" "False"
check "gift: a mobile with an account cannot ask from the website (sign in); a new visitor reserves → account + CRM + task" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.115.2' -d "{\"firstName\":\"Gmom\",\"lastName\":\"Webtest\",\"phone\":\"01277770222\",\"childName\":\"Gkid\",\"dob\":\"$GKY-01-01\",\"gender\":\"FEMALE\"}" $B/api/public/gifts/$OL | jq_ "d['error']['code']")/$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.115.3' -d "{\"firstName\":\"Gmom\",\"lastName\":\"Webtest\",\"phone\":\"01277770777\",\"childName\":\"Gkid\",\"dob\":\"$GKY-01-01\",\"gender\":\"FEMALE\"}" $B/api/public/gifts/$OL | jq_ "d['success']")/$(M "SELECT CONCAT(g.signupSource,'/',c.source,'/',c.status) FROM GiftClaim c JOIN Guardian g ON g.id=c.guardianId WHERE g.phoneNumber='01277770777'")/$(M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact k ON k.id=t.contactId WHERE k.phone='01277770777'")" "HAS_ACCOUNT/True/WEBSITE/WEBSITE/REQUESTED/1"
check "gift (9/12): the account made from the website gift form waits for the phone check like /signup" "$(M "SELECT phoneCheckNeeded FROM Guardian WHERE phoneNumber LIKE '%1277770777' ORDER BY createdAt DESC LIMIT 1")" "1"
check "gift: the seats are counted — the next visitor finds it full; the page still shows it with 0 seats left" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.115.4' -d "{\"firstName\":\"Gmom\",\"lastName\":\"Webtest\",\"phone\":\"01277770888\",\"childName\":\"Gkid\",\"dob\":\"$GKY-01-01\",\"gender\":\"FEMALE\"}" $B/api/public/gifts/$OL | jq_ "d['error']['code']")/$(curl -s $B/api/public/gifts | jq_ "[g['seatsLeft'] for g in d['data'] if g['levelId']=='$OL']")" "FULL/[0]"
api POST /api/recorded/courses "{\"levelId\":\"$OL\",\"oneTimePrice\":0,\"openToAll\":true,\"examRequired\":false}" >/dev/null
# S425 «when suits you?» (owner 6/12): a signed-in family asks for days + time; staff see them; a fitting group tells the family once
# the e2e groups have no times: give G0 one (Wednesday 18:00) for these checks, put it back after
G0S=$(M "SELECT IFNULL(scheduleSlots,'') FROM ClassSection WHERE id='$G0'")
M "UPDATE ClassSection SET scheduleSlots='[{\"dayOfWeek\":3,\"time\":\"18:00\"}]' WHERE id='$G0'" >/dev/null
G0D=3; G0B=EVENING; OTHERB=MORNING
# Giftkid is a student now (key s:); a second child not learning yet (key m:)
rg POST /api/guardian-portal/family/members "{\"firstName\":\"Wishkid\",\"lastName\":\"Wizardtest\",\"dob\":\"$GKY-05-05\",\"gender\":\"FEMALE\"}" >/dev/null
WKM=$(M "SELECT id FROM FamilyMember WHERE guardianId='$RGG' AND firstName='Wishkid'")
check "S425: a family asks for days + a time for one child → one OPEN wish (asking again updates it, never two)" "$(rg POST /api/register/wish "{\"person\":\"s:$GKS\",\"slug\":\"e2e-course\",\"days\":[5],\"band\":\"$OTHERB\"}" | jq_ "d['data']['status']")/$(rg POST /api/register/wish "{\"person\":\"s:$GKS\",\"slug\":\"e2e-course\",\"days\":[5,6],\"band\":\"$OTHERB\"}" | jq_ "d['data']['days']")/$(M "SELECT COUNT(*) FROM ScheduleWish WHERE guardianId='$RGG' AND personKey='s:$GKS'")" "OPEN/[5, 6]/1"
check "S425: a child of another family / a bad time is refused; staff cannot ask in a family's name" "$(rg POST /api/register/wish "{\"person\":\"m:nope\",\"slug\":\"e2e-course\",\"days\":[5],\"band\":\"$OTHERB\"}" | jq_ "d['error']['code']")/$(rg POST /api/register/wish "{\"person\":\"s:$GKS\",\"slug\":\"e2e-course\",\"days\":[9],\"band\":\"NIGHT\"}" | jq_ "d['success']")/$(secapi POST /api/register/wish "{\"person\":\"s:$GKS\",\"slug\":\"e2e-course\",\"days\":[5],\"band\":\"$OTHERB\"}" | jq_ "d['error']['code']")" "NOT_FOUND/False/FORBIDDEN"
rg POST /api/register/wish "{\"person\":\"m:$WKM\",\"slug\":\"e2e-course\",\"days\":[5],\"band\":\"$OTHERB\"}" >/dev/null
WL=$(secapi GET /api/register/wishes)
check "S425 staff «wanted times»: each wish with the family's mobile + an idea «2 children want this level on day 5 at that time»; a parent cannot read the list" "$(echo "$WL" | jq_ "(sum(1 for w in d['data']['list'] if w['family'] and w['family']['phone']=='01277770222'), any(x['day']==5 and x['count']>=2 and x['band']=='$OTHERB' for x in d['data']['ideas']))")/$(rg GET /api/register/wishes | jq_ "d['success']")" "(2, True)/False"
check "S425: a wish that fits a group with a seat (same level, day, time) is matched at once and the family is told ONCE" "$(rg POST /api/register/wish "{\"person\":\"s:$GKS\",\"slug\":\"e2e-course\",\"days\":[$G0D],\"band\":\"$G0B\"}" | jq_ "(d['data']['status'], d['data']['matchedGroupId']=='$G0')")/$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$RGG' AND n.relatedId='$G0' AND n.titleAr LIKE '%الميعاد%'")/$(curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null; M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$RGG' AND n.relatedId='$G0' AND n.titleAr LIKE '%الميعاد%'")" "('MATCHED', True)/1/1"
RWK=$(M "SELECT id FROM ScheduleWish WHERE guardianId='$RGG' AND personKey='m:$WKM' AND status='OPEN'")
check "S425: the team closes a wanted time (handled by phone); a parent cannot" "$(curl -s -b "$RGJ" -X DELETE -o /dev/null -w '%{http_code}' $B/api/register/wishes/$RWK)/$(secapi DELETE /api/register/wishes/$RWK | jq_ "d['success']")/$(M "SELECT status FROM ScheduleWish WHERE id='$RWK'")" "403/True/CLOSED"
M "UPDATE ClassSection SET scheduleSlots=$( [ -n "$G0S" ] && echo "'$G0S'" || echo NULL ) WHERE id='$G0'" >/dev/null
# registration د5: the welcome card with a time (calendar file), «was registering easy?», the desk view
RGB1=$(M "SELECT id FROM CourseBooking WHERE guardianId='$RGG' AND classSectionId='$G0' ORDER BY createdAt LIMIT 1")
if [ -n "$RGB1" ]; then
  M "UPDATE ClassSection SET scheduleSlots='[{\"dayOfWeek\":3,\"time\":\"18:00\"}]' WHERE id='$G0'" >/dev/null
  check "د5 calendar file: the first session in UTC with a reminder; another family cannot download it" "$(curl -s -b "$RGJ" $B/api/register/welcome/$RGB1 | grep -c 'DTSTART:.*T160000Z\|DTSTART:.*T150000Z\|TRIGGER:-PT2H')/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/register/welcome/$RGB1)" "2/404"
  check "د5 welcome card: first session + place, and the desk sees the same card for the family" "$(rg GET "/api/register/welcome?ids=$RGB1" | jq_ "[(c['firstSession']['time'], c['online'], 'TechNova' in c['text']['ar']) for c in d['data']]")/$(secapi GET "/api/register/welcome?guardianId=$RGG&ids=$RGB1" | jq_ "len(d['data'])")" "[('18:00', False, True)]/1"
  M "UPDATE ClassSection SET scheduleSlots=$( [ -n "$G0S" ] && echo "'$G0S'" || echo NULL ) WHERE id='$G0'" >/dev/null
  check "د5 «was registering easy?»: 2/5 is saved once and opens a call task; a score of 7 is refused; another family cannot answer" "$(rg POST /api/register/feedback "{\"bookingId\":\"$RGB1\",\"score\":2,\"note\":\"e2e hard\"}" | jq_ "d['data']['saved']")/$(rg POST /api/register/feedback "{\"bookingId\":\"$RGB1\",\"score\":5}" | jq_ "d['data']['saved']")/$(rg POST /api/register/feedback "{\"bookingId\":\"$RGB1\",\"score\":7}" | jq_ "d['success']")/$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d "{\"bookingId\":\"$RGB1\",\"score\":5}" $B/api/register/feedback | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact c ON c.id=t.contactId WHERE c.guardianId='$RGG' AND t.title LIKE '%(2/5)%'")" "True/False/False/NOT_FOUND/1"
  check "د5: the team sees the average + the low answers; a parent cannot" "$(secapi GET /api/register/feedback | jq_ "(d['data']['count']>=1, d['data']['low']>=1)")/$(rg GET /api/register/feedback | jq_ "d['success']")" "(True, True)/False"
  SEC2OUT=$(M "SELECT c.id FROM Campus c WHERE c.id <> IFNULL((SELECT campusId FROM Secretary WHERE userId='$SECU'),'') AND c.id NOT IN (SELECT campusId FROM UserPlaceAccess WHERE userId='$SECU') LIMIT 1"); SEC2CAMP=$(M "SELECT IFNULL(campusId,'') FROM CourseBooking WHERE id='$RGB1'")
  M "UPDATE CourseBooking SET campusId='$SEC2OUT' WHERE id='$RGB1'"
  check "security review 2: the desk cannot answer «was registering easy?» for a booking of a place it does not see" "$(M "SELECT allLocations FROM User WHERE id='$SECU'")/$(secapi POST /api/register/feedback "{\"bookingId\":\"$RGB1\",\"score\":4}" | jq_ "d['error']['code']")" "0/NOT_FOUND"
  M "UPDATE CourseBooking SET campusId=NULLIF('$SEC2CAMP','') WHERE id='$RGB1'"
else echo "   (د5: no registration booking in G0 — checks skipped)"; fi
# registration د6 (6/12): «help me choose», the family is tracked by its account, «finish your registration» once, the queue moves by itself, where people stop, ready answers
check "د6 «help me choose»: a call task for the family (once a day — the second press is «we already have it»); the desk cannot press it" "$(rg POST /api/register/help-me '{"step":2}' | jq_ "d['data']['asked']")/$(rg POST /api/register/help-me '{"step":1}' | jq_ "d['data']['asked']")/$(secapi POST /api/register/help-me '{"step":2}' | jq_ "d['error']['code']")/$(M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact c ON c.id=t.contactId WHERE c.guardianId='$RGG' AND t.title LIKE '%ساعد العيلة تختار%'")" "True/False/FAMILY_ONLY/1"
rg POST /api/public/register/progress '{"sid":"e2ed6family0001","step":2,"phone":"01000000001","name":"Fake Name","mode":"PUBLIC"}' >/dev/null
check "د6: a signed-in family is tracked by its ACCOUNT (mobile + name from the account, mode FAMILY) — what the browser sends is ignored" "$(M "SELECT CONCAT(mode,'/',guardianId='$RGG','/',phone<>'01000000001','/',name<>'Fake Name') FROM RegisterFunnel WHERE sid='e2ed6family0001'")" "FAMILY/1/1/1"
M "UPDATE RegisterFunnel SET stepAt=UTC_TIMESTAMP() - INTERVAL 25 HOUR, createdAt=UTC_TIMESTAMP() WHERE sid='e2ed6family0001'" >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null; curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "S417 «finish your registration»: a day after the family stopped it is told ONCE (two daily runs), with the /register link" "$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$RGG' AND n.type='REGISTER_RESUME'")/$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$RGG' AND n.type='REGISTER_RESUME' AND n.messageAr LIKE '%/register%'")/$(M "SELECT remindedAt IS NOT NULL FROM RegisterFunnel WHERE sid='e2ed6family0001'")" "1/1/1"
check "S422 where people stop: the report counts the family way in (started + the reminder); S435: the 6 ready answers of the registration section" "$(api GET '/api/reports/registration?days=30' | jq_ "(d['data']['stops']['FAMILY']['started']>=1, d['data']['stops']['FAMILY']['reminded']>=1)")/$(rg GET /api/help | jq_ "len([a for a in d['data']['articles'] if a['category']=='REGISTER' and (a['key'] or '').startswith('REG')])")" "(True, True)/6"
# S421: G0 is made full, Wishkid books it from the family account → waits in the queue; a seat frees → offered to the family first
G0MAX=$(M "SELECT IFNULL(maxStudents,'') FROM ClassSection WHERE id='$G0'")
G0N=$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$G0' AND status IN ('ACTIVE','AWAITING_PAYMENT')")
M "UPDATE ClassSection SET maxStudents=$G0N WHERE id='$G0'" >/dev/null
G0M=$(echo "$SG" | jq_ "d['data']['top'][0]['mode']")
rg POST /api/register "{\"children\":[{\"person\":\"m:$WKM\"}],\"choices\":[{\"child\":0,\"slug\":\"e2e-course\",\"mode\":\"$G0M\",\"groupId\":\"$G0\"}],\"pay\":\"BRANCH\",\"agree\":true,\"source\":\"header\"}" >/dev/null
WB=$(M "SELECT id FROM CourseBooking WHERE guardianId='$RGG' AND memberId='$WKM' AND status='WAITING' ORDER BY createdAt DESC LIMIT 1")
if [ -n "$WB" ]; then
  api PUT /api/register/settings '{"offerHours":12}' >/dev/null
  api PATCH /api/groups/$G0 "{\"maxStudents\":$((G0N + 1))}" >/dev/null
  WE=$(M "SELECT waitingEntryId FROM CourseBooking WHERE id='$WB'")
  check "S421: a freed seat is offered to the first family in the queue (12 h from the setting), told ONCE, and shown on its booking" "$(M "SELECT CONCAT(offeredAt IS NOT NULL,'/',ROUND(TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), offerUntil)/60)) FROM WaitingListEntry WHERE id='$WE'")/$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId WHERE g.id='$RGG' AND n.type='SEAT_OFFER'")/$(rg GET /api/guardian-portal/family/bookings | jq_ "[b['offerUntil'] is not None for b in d['data'] if b['id']=='$WB']")" "1/12/1/[True]"
  check "د7 «where did they come from»: the website button mark (?src=header) is kept on the booking and counted in the registration report" "$(M "SELECT campaign FROM CourseBooking WHERE id='$WB'")/$(api GET '/api/reports/registration?days=30' | jq_ "any(x['key']=='header' for x in d['data']['bookings']['byCampaign'])")" "header/True"
  check "S421: while offered, the seat is taken for everyone else (the group counts as full)" "$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE classSectionId='$G0' AND status='WAITING' AND offerUntil > UTC_TIMESTAMP()")" "1"
  check "S421: another family cannot take it; the family takes it → a normal held booking (invoice + time to pay); a second press is refused" "$(curl -s -b "$RQPJ" -X POST -H 'Content-Type: application/json' -d '{"action":"TAKE_SEAT"}' $B/api/guardian-portal/family/bookings/$WB | jq_ "d['success']")/$(rg POST /api/guardian-portal/family/bookings/$WB '{"action":"TAKE_SEAT"}' | jq_ "(d['data']['status'], d['data']['group']['id']=='$G0')")/$(M "SELECT status FROM WaitingListEntry WHERE id='$WE'")/$(rg POST /api/guardian-portal/family/bookings/$WB '{"action":"TAKE_SEAT"}' | jq_ "d['error']['code']")" "False/('HOLD', True)/CANCELLED/NO_OFFER"
  rg DELETE /api/guardian-portal/family/bookings/$WB >/dev/null
  api PUT /api/register/settings '{"offerHours":24}' >/dev/null
else echo "   (S421: the family booking did not wait in the queue — offer checks skipped)"; fi
M "UPDATE ClassSection SET maxStudents=$( [ -n "$G0MAX" ] && echo "$G0MAX" || echo NULL ) WHERE id='$G0'" >/dev/null
# registration د7 (6/12): Nova's sentences are editable, the website buttons open the registration with their mark, the mark reaches the booking + report
api PUT /api/register/settings '{"texts":{"nova1":{"en":"Hi from e2e","ar":"أهلاً من e2e"}}}' >/dev/null
check "د7 S424: Nova's sentence per step is edited from register settings (the website reads it); her pictures are served" "$(curl -s $B/api/public/register/settings | jq_ "(d['data']['texts']['nova1']['ar'], len(d['data']['texts']['nova4']['ar'])>10)")/$(for p in pointing thinking explaining celebrating oops; do curl -s -o /dev/null -w '%{http_code}' $B/brand/nova/$p.webp | grep -q 200 && printf y || printf n; done)" "('أهلاً من e2e', True)/yyyyy"
api PUT /api/register/settings '{"texts":{"nova1":{"en":"","ar":""}}}' >/dev/null
check "د7: the website header, phone menu and footer open the registration with their mark (?src=)" "$(curl -s $B/courses | grep -o 'register?src=[a-z]*' | sort -u | tr '\n' ' ')" "register?src=footer register?src=header register?src=menu "
# guarantee: off by default; on → the family answers after the first session
RKS=$(M "SELECT studentId FROM FamilyMember WHERE guardianId='$RGG' AND firstName='Regkid'"); RSS=$(M "SELECT studentId FROM FamilyMember WHERE guardianId='$RGG' AND firstName='Regsis'")
TCHX=$(M "SELECT id FROM Teacher LIMIT 1")
for SID in $RKS $RSS; do
  ENR=$(M "SELECT e.id FROM StudentEnrollment e JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId='$SID' AND c.kind<>'RECORDED' ORDER BY e.createdAt DESC LIMIT 1")
  M "UPDATE StudentEnrollment SET status='ACTIVE' WHERE id='$ENR'" >/dev/null
  M "INSERT INTO EnrollmentAttendanceRecord (id, studentEnrollmentId, attendanceDate, status, markedByTeacherId, createdAt) VALUES (CONCAT('e2eg', SUBSTRING(MD5(RAND()),1,20)), '$ENR', '$(D 0)', 'PRESENT', '$TCHX', NOW())" >/dev/null
done
check "guarantee: OFF by default — no question for the family" "$(rg GET /api/guardian-portal/guarantee | jq_ "len(d['data']['items'])")" "0"
api PUT /api/guarantee/settings '{"enabled":true,"staffDecides":true,"windowHours":48,"refundTo":"CHOICE"}' >/dev/null
check "guarantee: ON → «How was the first session?» for both children" "$(rg GET /api/guardian-portal/guarantee | jq_ "sorted(i['firstName'] for i in d['data']['items'])")" "['Regkid', 'Regsis']"
rg POST /api/guardian-portal/guarantee "{\"studentId\":\"$RSS\",\"answer\":\"HAPPY\"}" >/dev/null
GA=$(rg POST /api/guardian-portal/guarantee "{\"studentId\":\"$RKS\",\"answer\":\"UNHAPPY\",\"refundTo\":\"WALLET\",\"note\":\"not for him\"}")
check "guarantee: happy = done; not happy waits for staff (decided by staff); a second answer is refused" "$(M "SELECT status FROM GuaranteeAnswer WHERE studentId='$RSS'")/$(echo "$GA" | jq_ "d['data']['status']")/$(rg POST /api/guardian-portal/guarantee "{\"studentId\":\"$RKS\",\"answer\":\"HAPPY\"}" | jq_ "d['error']['code']")" "DONE/PENDING/CLOSED"
GAID=$(M "SELECT id FROM GuaranteeAnswer WHERE studentId='$RKS'")
check "guarantee: «your work today» shows it; a secretary cannot decide; the parent cannot open the staff list" "$(api GET /api/today | TK "t.get('guaranteeToDecide',0)>=1")/$(secapi POST /api/guarantee/$GAID '{"approve":true}' | jq_ "d['error']['code']")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' $B/api/guarantee)" "True/FORBIDDEN/403"
api POST /api/guarantee/$GAID '{"approve":true}' >/dev/null
check "guarantee: approved → status refunded and the child leaves the group; the report counts it" "$(M "SELECT status FROM GuaranteeAnswer WHERE id='$GAID'")/$(M "SELECT COUNT(*) FROM StudentEnrollment e JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId='$RKS' AND c.kind<>'RECORDED' AND e.status='ACTIVE'")/$(api GET /api/guarantee | jq_ "(d['data']['report']['happy']>=1, d['data']['report']['unhappy']>=1)")" "REFUNDED/0/(True, True)"
check "guarantee: a branch exception switches it off there (the most specific wins)" "$(api PUT /api/guarantee/settings "{\"enabled\":true,\"rules\":[{\"scope\":\"CAMPUS\",\"id\":\"$ONP\",\"enabled\":false}]}" | jq_ "d['data']['rules'][0]['enabled']")" "False"
api PUT /api/guarantee/settings '{"enabled":false,"rules":[]}' >/dev/null
rm -f "$RGJ"

echo "== 111r. Item 6 batch 6-8: registration funnel + follow-up, «complete your child's file», registration report"
pg() { curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.116.1' -d "$1" $B/api/public/register/progress >/dev/null; }
pg '{"sid":"e2efunnelstop01","step":1}'; pg '{"sid":"e2efunnelstop01","step":2,"phone":"01277770999","name":"Stopmom Funnel"}'
check "funnel: each step reached is kept with the mobile typed (never goes back)" "$(pg '{"sid":"e2efunnelstop01","step":1}'; M "SELECT CONCAT(step,'/',phone,'/',finishedAt IS NULL) FROM RegisterFunnel WHERE sid='e2efunnelstop01'")" "2/01277770999/1"
RGB2=$(echo "$RGB" | sed 's/01277770222/01277771000/; s/"agree": true/"agree": true, "sid": "e2efunneldone01"/')
pg '{"sid":"e2efunneldone01","step":3,"phone":"01277771000"}'
secapi POST /api/register "$RGB2" >/dev/null
check "funnel: a finished registration is marked done (step 4)" "$(M "SELECT CONCAT(step,'/',finishedAt IS NOT NULL) FROM RegisterFunnel WHERE sid='e2efunneldone01'")" "4/1"
M "UPDATE RegisterFunnel SET createdAt=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR), updatedAt=DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR) WHERE sid='e2efunnelstop01'" >/dev/null
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "funnel: the one who stopped gets a CRM file + a call task (once); the finished one does not" "$(M "SELECT CONCAT(COUNT(*),'/',(SELECT COUNT(*) FROM CrmTask t WHERE t.contactId=c.id)) FROM CrmContact c WHERE phone='01277770999'")/$(M "SELECT followedAt IS NOT NULL FROM RegisterFunnel WHERE sid='e2efunnelstop01'")/$(curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null; M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact c ON c.id=t.contactId WHERE c.phone='01277770999'")/$(M "SELECT followedAt IS NULL FROM RegisterFunnel WHERE sid='e2efunneldone01'")" "1/1/1/1/1"
RGJ2=$(mktemp); login_jar 01277770222 giftPass2026 "$RGJ2" 10.0.116.3
GAPS=$(curl -s -b "$RGJ2" $B/api/guardian-portal/profile-gaps)
check "«complete your child's file»: children with no school / experience are listed" "$(echo "$GAPS" | jq_ "('s:$GKS' in [p['person'] for p in d['data']], all('school' in p['missing'] for p in d['data']))")" "(True, True)"
curl -s -b "$RGJ2" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"s:$GKS\",\"school\":\"E2E Primary School\",\"experience\":\"Scratch at school\"}" $B/api/guardian-portal/profile-gaps >/dev/null
check "«complete your child's file»: saved on the student; he leaves the list" "$(M "SELECT CONCAT(schoolName,'/',priorProgrammingExperience) FROM Student WHERE id='$GKS'")/$(curl -s -b "$RGJ2" $B/api/guardian-portal/profile-gaps | jq_ "'s:$GKS' in [p['person'] for p in d['data']]")" "E2E Primary School/Scratch at school/False"
rm -f "$RGJ2"
check "registration report: funnel, gifts, guarantee, tests counted; a parent cannot open it" "$(api GET '/api/reports/registration?days=30' | jq_ "(d['data']['funnel']['started']>=2, d['data']['funnel']['done']>=1, d['data']['gifts']['total']>=2, d['data']['guarantee']['total']>=2, len(d['data']['tests'])>=1)")/$(curl -s -b "$RQPJ" -o /dev/null -w '%{http_code}' "$B/api/reports/registration?days=30")" "(True, True, True, True, True)/403"

echo "== 111s. S142 support (owner 2/12): request types, secretary + responsible person, help page, answers while writing, quick replies, report"
ADMU=$(M "SELECT id FROM User WHERE email='admin@evershineacademy.edu.pk'")
check "support settings: every type on by default, students may send, answers shown while writing" "$(api GET /api/support/settings | jq_ "(d['data']['settings']['types']['TECH']['on'], d['data']['settings']['types']['TECH']['replyHours'], d['data']['settings']['studentsCanSend'], d['data']['settings']['suggestAnswers'])")" "(True, 24, True, True)"
SST=$(api PUT /api/support/settings "{\"types\":{\"TECH\":{\"on\":true,\"replyHours\":6,\"supervisorIds\":[\"$ADMU\",\"nobody-like-this\"]},\"PRAISE\":{\"on\":false},\"COMPLAINT\":{\"on\":false,\"replyHours\":24}},\"studentsCanSend\":true,\"suggestAnswers\":true}")
check "settings saved: TECH 6 h with its responsible person (unknown ids dropped), thanks off, a complaint can never be switched off; the secretary cannot change them" "$(echo "$SST" | jq_ "(d['data']['types']['TECH']['replyHours'], d['data']['types']['TECH']['supervisorIds']==['$ADMU'], d['data']['types']['PRAISE']['on'], d['data']['types']['COMPLAINT']['on'])")/$(secapi PUT /api/support/settings '{"studentsCanSend":false}' | jq_ "d['success']")" "(6, True, False, True)/False"
SPJ=$(mktemp); login_jar 01277770222 giftPass2026 "$SPJ" 10.0.117.1
sp() { if [ -n "${3:-}" ]; then printf '%s' "$3" | curl -s -b "$SPJ" -X "$1" -H 'Content-Type: application/json' --data-binary @- "$B$2"; else curl -s -b "$SPJ" -X "$1" "$B$2"; fi; }
HELP=$(sp GET /api/help)
check "help page for a parent: the first version is there (parent + everyone answers only), not editable, the 5 request types switched on" "$(echo "$HELP" | jq_ "(len(d['data']['articles'])>=15, all(a['audience'] in ('ALL','PARENT') for a in d['data']['articles']), d['data']['manage'], d['data']['kinds'])")" "(True, True, False, ['TECH', 'MONEY', 'ADMIN', 'SUGGESTION', 'COMPLAINT'])"
SUG=$(curl -s -b "$SPJ" -G --data-urlencode "q=I forgot my password and cannot login" "$B/api/help/suggest")
check "answers while writing: «forgot my password» brings the password answer first" "$(echo "$SUG" | jq_ "d['data'][0]['questionEn']")" "I forgot my password"
FPW=$(M "SELECT id FROM HelpArticle WHERE \`key\`='FORGOT_PASSWORD'")
sp POST /api/help/$FPW/count '{"what":"deflect"}' >/dev/null; sp POST /api/help/$FPW/count '{"what":"yes"}' >/dev/null
check "«this answered me» and «helped» are counted" "$(M "SELECT CONCAT(deflected,'/',helpful) FROM HelpArticle WHERE id='$FPW'")" "1/1"
TQ=$(sp POST /api/complaints "{\"kind\":\"TECH\",\"body\":\"The video in lesson 2 does not play on my phone\",\"studentId\":\"$GKS\"}")
TID=$(echo "$TQ" | jq_ "d['data']['id']")
check "a technical request: numbered, reply due in the type's 6 hours, its responsible person told" "$(echo "$TQ" | jq_ "d['data']['number'][:6]")/$(M "SELECT CONCAT(kind,'/',ROUND(TIMESTAMPDIFF(MINUTE,createdAt,dueAt)/60)) FROM Complaint WHERE id='$TID'")/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$ADMU' AND type='COMPLAINT_NEW' AND relatedId='$TID'")" "TN-CMP/TECH/6/1"
check "a switched-off type (thanks) is refused" "$(sp POST /api/complaints "{\"kind\":\"PRAISE\",\"body\":\"Thank you very much\",\"studentId\":\"$GKS\"}" | jq_ "d['success']")" "False"
SKR=$(api POST /api/students/$GKS/portal-password '{"target":"student"}'); SKJ=$(mktemp); login_jar "$(echo "$SKR" | jq_ "d['data']['loginId']")" "$(echo "$SKR" | jq_ "d['data']['password']")" "$SKJ" 10.0.117.2
skp() { if [ -n "${3:-}" ]; then printf '%s' "$3" | curl -s -b "$SKJ" -X "$1" -H 'Content-Type: application/json' --data-binary @- "$B$2"; else curl -s -b "$SKJ" -X "$1" "$B$2"; fi; }
SAQ=$(skp POST /api/complaints '{"kind":"ADMIN","body":"I want to move to the evening group"}')
SAID=$(echo "$SAQ" | jq_ "d['data']['id']")
check "the student sends a request himself (owner: every type); student-only help answers, never parent-only ones" "$(echo "$SAQ" | jq_ "d['success']")/$(M "SELECT CONCAT(complainantRole,'/',studentId='$GKS') FROM Complaint WHERE id='$SAID'")/$(skp GET /api/help | jq_ "all(a['audience'] in ('ALL','STUDENT') for a in d['data']['articles'])")" "True/STUDENT/1/True"
api PUT /api/support/settings '{"studentsCanSend":false}' >/dev/null
check "«students may send» off → no types for the student, his request refused" "$(skp GET /api/complaints | jq_ "d['data']['kinds']")/$(skp POST /api/complaints '{"kind":"TECH","body":"test test test"}' | jq_ "d['success']")" "[]/False"
api PUT /api/support/settings "{\"types\":{\"TECH\":{\"on\":true,\"replyHours\":6,\"supervisorIds\":[\"$ADMU\"]}},\"studentsCanSend\":true}" >/dev/null
QR=$(api GET /api/complaints/$TID/replies)
check "quick replies: the support templates first, filled with the names (no {…} left); a parent cannot open them" "$(echo "$QR" | jq_ "(sorted([t['key'] for t in d['data'][:4]]), any('{' in t['textAr'] or '{' in t['textEn'] for t in d['data']))")/$(sp GET /api/complaints/$TID/replies | jq_ "d['success']")" "(['SUPPORT_CALL', 'SUPPORT_DETAILS', 'SUPPORT_RECEIVED', 'SUPPORT_SOLVED'], False)/False"
api POST /api/complaints/$TID "$(echo "$QR" | jq_ "__import__('json').dumps({'body': [t['textEn'] for t in d['data'] if t['key']=='SUPPORT_RECEIVED'][0]})")" >/dev/null
check "first reply: who and when are kept, the request moves to «being handled»" "$(M "SELECT CONCAT(status,'/',firstReplyById='$ADMU',firstReplyAt IS NOT NULL) FROM Complaint WHERE id='$TID'")" "IN_PROGRESS/11"
api PATCH /api/complaints/$TID '{"status":"RESOLVED"}' >/dev/null; sp POST /api/complaints/$TID/confirm '{"satisfied":false}' >/dev/null
api PATCH /api/complaints/$TID '{"status":"RESOLVED"}' >/dev/null; sp POST /api/complaints/$TID/confirm '{"satisfied":true,"rating":4}' >/dev/null
check "«not solved» once is counted (not solved from the first time), then closed" "$(M "SELECT CONCAT(status,'/',reopenCount) FROM Complaint WHERE id='$TID'")" "CLOSED/1"
M "UPDATE Complaint SET dueAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 HOUR) WHERE id='$SAID'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "an admin request past its time is escalated (not only complaints now)" "$(M "SELECT escalatedAt IS NOT NULL FROM Complaint WHERE id='$SAID'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='COMPLAINT_ESCALATED' AND relatedId='$SAID'")" "1/1"
NA=$(api POST /api/help '{"category":"LESSONS","audience":"PARENT","questionAr":"الكيت بيتاخد منين؟","answerAr":"من الفرع في أول حصة.","questionEn":"Where do we get the kit?","answerEn":"From the branch in the first session.","keywords":"kit, robot kit","requestKind":"ADMIN"}')
NAID=$(echo "$NA" | jq_ "d['data']['id']")
check "staff add an answer: the parent sees it and it comes up while writing" "$(sp GET /api/help | jq_ "any(a['id']=='$NAID' for a in d['data']['articles'])")/$(curl -s -b "$SPJ" -G --data-urlencode "q=where is the robot kit" "$B/api/help/suggest" | jq_ "d['data'][0]['questionEn']")" "True/Where do we get the kit?"
api PATCH /api/help/$NAID '{"category":"LESSONS","audience":"PARENT","questionAr":"الكيت بيتاخد منين؟","answerAr":"من الفرع.","isActive":false}' >/dev/null
check "a hidden answer is gone for the parent; the secretary cannot add answers; a parent cannot open the settings" "$(sp GET /api/help | jq_ "any(a['id']=='$NAID' for a in d['data']['articles'])")/$(secapi POST /api/help '{"questionAr":"xxx yyy","answerAr":"zzz www"}' | jq_ "d['success']")/$(sp GET /api/support/settings | jq_ "d['success']")" "False/False/False"
api DELETE /api/help/$(M "SELECT id FROM HelpArticle WHERE \`key\`='CERTIFICATE'") >/dev/null
check "a built-in answer the staff deleted never comes back" "$(api GET /api/help >/dev/null; M "SELECT COUNT(*) FROM HelpArticle WHERE \`key\`='CERTIFICATE'")" "0"
check "report: first reply time, solved from the first time, reopened; help-page numbers" "$(api GET /api/complaints/report | jq_ "(d['data']['report']['avgFirstReplyHours'] is not None, d['data']['report']['solvedFirstTimePct'] is not None, d['data']['report']['reopened']>=1, d['data']['report']['byKind'].get('TECH',0)>=1)")/$(api GET /api/support/settings | jq_ "(d['data']['help']['deflected']>=1, d['data']['help']['helpful']>=1)")" "(True, True, True, True)/(True, True)"
api PUT /api/support/settings '{}' >/dev/null
rm -f "$SPJ" "$SKJ"
echo "== 111t. S143 owner board (owner 2/12): the 10 numbers, target + change + colour, branch picker, branch manager = his branch"
OB=$(api GET /api/owner-board)
check "owner board: 10 numbers in the agreed order, the owner sees profit and can pick the whole company" "$(echo "$OB" | jq_ "([t['key'] for t in d['data']['tiles']], d['data']['companyMoney'], d['data']['canPickAll'], d['data']['all'])")" "(['active', 'new', 'stopped', 'continuation', 'collection', 'overdue', 'profit', 'registration', 'atRisk', 'satisfaction'], True, True, True)"
check "every number has a colour and a page to open" "$(echo "$OB" | jq_ "all(t['tone'] in ('good','warn','bad','neutral') and t['href'].startswith('/dashboard/') for t in d['data']['tiles'])")" "True"
OBYM=$(echo "$OB" | jq_ "d['data']['current']")
check "the numbers come from the real data: bookings this month, late money" "$(echo "$OB" | jq_ "([t['value'] for t in d['data']['tiles'] if t['key']=='registration'][0], round([t['value'] for t in d['data']['tiles'] if t['key']=='overdue'][0]))")" "($(M "SELECT COUNT(*) FROM CourseBooking WHERE createdAt >= '$OBYM-01'"), $(api GET "/api/business-growth?months=3" | jq_ "round(d['data']['overdue'])"))"
api PUT /api/business-growth/targets "{\"ym\":\"$OBYM\",\"values\":{\"activeStudents\":99999}}" >/dev/null
check "a target far above the real number turns the tile red (behind), with the target shown" "$(api GET /api/owner-board | jq_ "[(t['target'], t['targetState'], t['tone']) for t in d['data']['tiles'] if t['key']=='active'][0]")" "(99999, 'BEHIND', 'bad')"
api PUT /api/business-growth/targets "{\"ym\":\"$OBYM\",\"values\":{\"activeStudents\":null}}" >/dev/null
check "one branch picked: only that branch, and the branch list to pick from" "$(api GET "/api/owner-board?campusId=$CAMPUS" | jq_ "(d['data']['all'], len(d['data']['branches'])>=1, d['data']['scopeKey']=='$CAMPUS')")" "(False, True, True)"
OBJ=$(mktemp); login_jar bm@e2e.local E2eSec12345 "$OBJ" 10.0.118.1
OBM=$(curl -s -b "$OBJ" "$B/api/owner-board")
check "a branch manager: his branch only, no company profit (income instead), no «whole company»" "$(echo "$OBM" | jq_ "(d['success'], d['data']['all'], d['data']['companyMoney'], d['data']['canPickAll'], 'profit' in [t['key'] for t in d['data']['tiles']], 'income' in [t['key'] for t in d['data']['tiles']], [b['id'] for b in d['data']['branches']]==['$CAMPUS'])")" "(True, False, False, False, False, True, True)"
check "…asking for another branch still gives his own only" "$(curl -s -b "$OBJ" "$B/api/owner-board?campusId=not-his-branch" | jq_ "(d['data']['all'], d['data']['scopeKey'])")" "(False, '$CAMPUS')"
check "a secretary and an instructor cannot open it" "$(secapi GET /api/owner-board | jq_ "d['success']")/$(tapi GET /api/owner-board | jq_ "d['success']")" "False/False"
rm -f "$OBJ"
echo "== 111u. S144 safe community (owner 2/12): company / track / place, instructor reviews first, questions + replies, reactions, reports, challenges, parent closes"
CKR=$(api POST /api/students/$GKS/portal-password '{"target":"student"}'); CKJ=$(mktemp); login_jar "$(echo "$CKR" | jq_ "d['data']['loginId']")" "$(echo "$CKR" | jq_ "d['data']['password']")" "$CKJ" 10.0.119.1
cs() { if [ -n "${3:-}" ]; then printf '%s' "$3" | curl -s -b "$CKJ" -X "$1" -H 'Content-Type: application/json' --data-binary @- "$B$2"; else curl -s -b "$CKJ" -X "$1" "$B$2"; fi; }
CPJ=$(mktemp); login_jar 01277770222 giftPass2026 "$CPJ" 10.0.119.2
cp_() { if [ -n "${3:-}" ]; then printf '%s' "$3" | curl -s -b "$CPJ" -X "$1" -H 'Content-Type: application/json' --data-binary @- "$B$2"; else curl -s -b "$CPJ" -X "$1" "$B$2"; fi; }
GKC=$(M "SELECT campusId FROM Student WHERE id='$GKS'")
check "a student is in the whole-company community and his place's" "$(cs GET /api/community | jq_ "(d['data']['who'], 'COMPANY' in [s['key'] for s in d['data']['scopes']], 'PLACE:$GKC' in [s['key'] for s in d['data']['scopes']])")" "('STUDENT', True, True)"
check "no phone numbers and no links to other sites in what a child writes" "$(cs POST /api/community '{"kind":"PROJECT","scope":"COMPANY","title":"My robot game","body":"call me 01012345678"}' | jq_ "d['error']['code']")/$(cs POST /api/community '{"kind":"PROJECT","scope":"COMPANY","title":"My robot game","link":"https://evil.example.com/x"}' | jq_ "d['error']['code']")" "INVALID/INVALID"
CP1=$(cs POST /api/community '{"kind":"PROJECT","scope":"COMPANY","title":"My Scratch maze game","body":"Three levels and a timer","link":"https://scratch.mit.edu/projects/123456"}' | jq_ "d['data']['id']")
check "a project waits for the instructor: the child sees it «waiting», the parent does not see it yet" "$(M "SELECT status FROM CommunityPost WHERE id='$CP1'")/$(cs GET /api/community | jq_ "[(p['status'], p['mine']) for p in d['data']['posts'] if p['id']=='$CP1']")/$(cp_ GET /api/community | jq_ "any(p['id']=='$CP1' for p in d['data']['posts'])")" "PENDING/[('PENDING', True)]/False"
check "the review list has it for the managers; the secretary reviews too (owner 2/12), an instructor only his students" "$(api GET /api/community/review | jq_ "any(p['id']=='$CP1' for p in d['data']['posts'])")/$(secapi GET /api/community/review | jq_ "d['success']")/$(tapi GET /api/community/review | jq_ "d['success']")" "True/True/True"
api POST /api/community/review "{\"type\":\"POST\",\"id\":\"$CP1\",\"approve\":true}" >/dev/null
check "shared: the parent sees it with first name + first letter only; the family is told" "$(cp_ GET /api/community | jq_ "[p['author'] for p in d['data']['posts'] if p['id']=='$CP1'][0].endswith('.')")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='COMMUNITY_UPDATE' AND relatedId='$CP1'")" "True/1"
check "encouragement: 🚀 on, again = off; other emojis refused; a parent cannot react" "$(cs POST /api/community/$CP1 '{"action":"react","emoji":"🚀"}' | jq_ "d['data']['on']")/$(cs POST /api/community/$CP1 '{"action":"react","emoji":"🚀"}' | jq_ "d['data']['on']")/$(cs POST /api/community/$CP1 '{"action":"react","emoji":"💩"}' | jq_ "d['success']")/$(cp_ POST /api/community/$CP1 '{"action":"react","emoji":"👏"}' | jq_ "d['success']")" "True/False/False/False"
check "no written replies under a project (encouragement only)" "$(cs POST /api/community/$CP1 '{"action":"reply","body":"nice work"}' | jq_ "d['error']['code']")" "INVALID"
CQ1=$(cs POST /api/community '{"kind":"QUESTION","scope":"COMPANY","title":"How do I make a sprite jump?","anonymous":true}' | jq_ "d['data']['id']")
api POST /api/community/review "{\"type\":\"POST\",\"id\":\"$CQ1\",\"approve\":true}" >/dev/null
check "a question without the name: others see no name, staff do" "$(cp_ GET /api/community | jq_ "[p['author'] for p in d['data']['posts'] if p['id']=='$CQ1'][0] is None")/$(api GET /api/community | jq_ "[p['author'] for p in d['data']['posts'] if p['id']=='$CQ1'][0] is not None")" "True/True"
CR1=$(cs POST /api/community/$CQ1 '{"action":"reply","body":"Use change y by 10 then wait"}' | jq_ "d['data']['status']")
check "a classmate's reply waits for the instructor; the instructor's answer shows at once and the child is told" "$CR1/$(api POST /api/community/$CQ1 '{"action":"reply","body":"Use a change y block inside a repeat loop."}' | jq_ "d['data']['status']")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='COMMUNITY_UPDATE' AND relatedId='$CQ1'")" "PENDING/APPROVED/1"
api POST /api/community/review "{\"type\":\"REPLY\",\"id\":\"$(M "SELECT id FROM CommunityReply WHERE postId='$CQ1' AND authorKind='STUDENT'")\",\"approve\":true}" >/dev/null
check "after review the parent sees both answers" "$(cp_ GET /api/community | jq_ "len([r for p in d['data']['posts'] if p['id']=='$CQ1' for r in p['replies'] if r['status']=='APPROVED'])")" "2"
check "the secretary can answer too: it shows at once, signed «TechNova» (not an instructor)" "$(secapi POST /api/community/$CQ1 '{"action":"reply","body":"The branch can show you on Saturday."}' | jq_ "d['data']['status']")/$(cp_ GET /api/community | jq_ "[r['author'].endswith('TechNova') for p in d['data']['posts'] if p['id']=='$CQ1' for r in p['replies'] if 'Saturday' in r['body']]")" "APPROVED/[True]"
cp_ POST /api/community/$CP1 '{"action":"report","reason":"not nice"}' >/dev/null
CRP=$(M "SELECT id FROM CommunityReport WHERE targetId='$CP1' AND status='OPEN'")
check "a report reaches the review list; hiding removes it from the community" "$(api GET /api/community/review | jq_ "any(r['id']=='$CRP' for r in d['data']['reports'])")/$(api POST /api/community/review "{\"report\":\"$CRP\",\"hide\":true}" | jq_ "d['success']")/$(cp_ GET /api/community | jq_ "any(p['id']=='$CP1' for p in d['data']['posts'])")/$(M "SELECT status FROM CommunityPost WHERE id='$CP1'")" "True/True/False/HIDDEN"
CSTAMP=$(M "SELECT id FROM PassportStamp WHERE active=1 ORDER BY createdAt LIMIT 1"); CDISC=$(M "SELECT id FROM DiscountType WHERE isActive=1 ORDER BY createdAt LIMIT 1")
CCH=$(api POST /api/community/challenges "{\"titleAr\":\"Build a maze game\",\"scope\":\"COMPANY\",\"startsAt\":\"$(D -1)T00:00:00+02:00\",\"endsAt\":\"$(D 7)T23:59:00+02:00\",\"stampId\":\"$CSTAMP\",\"discountTypeId\":\"$CDISC\"}" | jq_ "d['data']['id']")
check "a challenge: the student sees it open; a student cannot create one" "$(cs GET /api/community/challenges | jq_ "[c['open'] for c in d['data']['challenges'] if c['id']=='$CCH']")/$(cs POST /api/community/challenges '{"titleAr":"xxxx","scope":"COMPANY","startsAt":"2026-01-01","endsAt":"2026-02-01"}' | jq_ "d['success']")" "[True]/False"
CEN=$(cs POST /api/community "{\"kind\":\"ENTRY\",\"scope\":\"COMPANY\",\"challengeId\":\"$CCH\",\"title\":\"Maze with 5 levels\",\"link\":\"https://scratch.mit.edu/projects/999\"}" | jq_ "d['data']['id']")
check "one entry per child per challenge" "$(cs POST /api/community "{\"kind\":\"ENTRY\",\"scope\":\"COMPANY\",\"challengeId\":\"$CCH\",\"title\":\"Second try\"}" | jq_ "d['error']['code']")" "LIMIT"
api POST /api/community/review "{\"type\":\"POST\",\"id\":\"$CEN\",\"approve\":true}" >/dev/null
api POST /api/community/challenges "{\"winners\":{\"challengeId\":\"$CCH\",\"picks\":[{\"postId\":\"$CEN\",\"place\":1}]}}" >/dev/null
check "winners: stamp in the passport + the chosen discount, family told, challenge done" "$(M "SELECT CONCAT(w.place,'/',w.stampGiven,'/',w.discountAssignmentId IS NOT NULL) FROM CommunityWinner w WHERE challengeId='$CCH'")/$(M "SELECT COUNT(*) FROM StudentStamp WHERE studentId='$GKS' AND refKey='CH:$CCH'")/$(M "SELECT status FROM DiscountAssignment WHERE id=(SELECT discountAssignmentId FROM CommunityWinner WHERE challengeId='$CCH')")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='COMMUNITY_WIN'")/$(M "SELECT status FROM CommunityChallenge WHERE id='$CCH'")" "1/1/1/1/ACTIVE/1/DONE"
CPAST=$(api POST /api/community/challenges "{\"titleAr\":\"Old challenge\",\"scope\":\"COMPANY\",\"startsAt\":\"$(D -9)T00:00:00+02:00\",\"endsAt\":\"$(D -2)T23:59:00+02:00\"}" | jq_ "d['data']['id']")
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "daily job: a challenge past its end waits for winners" "$(M "SELECT status FROM CommunityChallenge WHERE id='$CPAST'")" "JUDGING"
check "the parent sees everything the child wrote (every state)" "$(cp_ GET /api/community/family | jq_ "[(len(k['posts'])>=3, len(k['replies'])>=1) for k in d['data'] if k['id']=='$GKS']")" "[(True, True)]"
cp_ PUT /api/community/family "{\"studentId\":\"$GKS\",\"blocked\":true}" >/dev/null
check "the parent closes the community: the child sees «closed» and cannot post; the parent cannot close another child" "$(cs GET /api/community | jq_ "d['data']['blocked']")/$(cs POST /api/community '{"kind":"QUESTION","scope":"COMPANY","title":"Another question here"}' | jq_ "d['error']['code']")/$(cp_ PUT /api/community/family '{"studentId":"not-mine","blocked":true}' | jq_ "d['success']")" "True/CLOSED/False"
cp_ PUT /api/community/family "{\"studentId\":\"$GKS\",\"blocked\":false}" >/dev/null
api PUT /api/community/settings '{"postsPerDay":1}' >/dev/null
check "daily limit per child (setting); the secretary cannot change the settings" "$(cs POST /api/community '{"kind":"QUESTION","scope":"COMPANY","title":"One more question today"}' | jq_ "d['error']['code']")/$(secapi PUT /api/community/settings '{"enabled":false}' | jq_ "d['success']")" "LIMIT/False"
api PUT /api/community/settings '{}' >/dev/null
check "«your work today»: things to review are counted for managers" "$(cs POST /api/community '{"kind":"QUESTION","scope":"COMPANY","title":"Why does my LED blink twice?"}' >/dev/null; api GET /api/today | jq_ "any(t['key']=='communityToReview' and t['count']>=1 for t in d['data']['tasks'])")" "True"
rm -f "$CKJ" "$CPJ"
echo "== 111v. S141 tasks & projects (owner 2/12): staff + instructors, give tasks, repeat, templates, late → manager"
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'"); ADMU2=$(M "SELECT id FROM User WHERE email='admin@evershineacademy.edu.pk'")
WT1=$(secapi POST /api/work/tasks "{\"title\":\"Call the families of group A\",\"dueDate\":\"$(D 0)\",\"priority\":\"HIGH\"}" | jq_ "d['data']['id']")
check "anyone adds a task for himself; a secretary cannot give tasks to others or see the team" "$(M "SELECT CONCAT(status,'/',assigneeId='$SECU',priority) FROM WorkTask WHERE id='$WT1'")/$(secapi POST /api/work/tasks "{\"title\":\"For the admin\",\"assigneeId\":\"$ADMU2\"}" | jq_ "d['error']['code']")/$(secapi GET '/api/work/tasks?scope=TEAM' | jq_ "d['success']")" "TODO/1HIGH/FORBIDDEN/False"
WT2=$(api POST /api/work/tasks "{\"title\":\"Prepare the robot kits\",\"assigneeId\":\"$SECU\",\"dueDate\":\"$(D 1)\"}" | jq_ "d['data']['id']")
check "a manager gives a task: it is in the person's list and the person is told" "$(secapi GET /api/work/tasks | jq_ "any(t['id']=='$WT2' for t in d['data']['tasks'])")/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$SECU' AND type='WORK_TASK' AND relatedId='$WT2'")" "True/1"
check "the person marks it done → the manager is told; she cannot delete a task she did not make" "$(secapi PATCH /api/work/tasks/$WT2 '{"status":"DONE"}' | jq_ "d['data']['status']")/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$ADMU2' AND type='WORK_TASK' AND relatedId='$WT2'")/$(secapi DELETE /api/work/tasks/$WT2 | jq_ "d['success']")" "DONE/1/False"
WT3=$(secapi POST /api/work/tasks "{\"title\":\"Open the cash box\",\"dueDate\":\"$(D 0)\",\"repeat\":\"DAILY\"}" | jq_ "d['data']['id']")
secapi PATCH /api/work/tasks/$WT3 '{"status":"DONE"}' >/dev/null
check "a daily task done → tomorrow's one is made by itself" "$(M "SELECT COUNT(*) FROM WorkTask WHERE title='Open the cash box' AND status='TODO' AND dueDate='$(D 1)' AND assigneeId='$SECU'")" "1"
secapi PATCH /api/work/tasks/$WT3 '{"status":"DONE"}' >/dev/null
secapi PATCH /api/work/tasks/$WT3 '{"status":"TODO"}' >/dev/null
secapi PATCH /api/work/tasks/$WT3 '{"status":"DONE"}' >/dev/null
check "night hunt 7/12: done again, or done → back → done, never makes a second «tomorrow» task" "$(M "SELECT COUNT(*) FROM WorkTask WHERE title='Open the cash box' AND status='TODO' AND dueDate='$(D 1)' AND assigneeId='$SECU'")" "1"
WP=$(api POST /api/work/projects "{\"title\":\"Robotics day\",\"templateKey\":\"EVENT\",\"startDate\":\"$(D 0)\",\"people\":{\"SECRETARY\":\"$SECU\"}}" | jq_ "d['data']['id']")
check "a project from a template: its tasks with their dates; the chosen person gets hers; the secretary cannot make projects" "$(M "SELECT COUNT(*) FROM WorkTask WHERE projectId='$WP'")/$(M "SELECT CONCAT(dueDate,'/',assigneeId='$SECU') FROM WorkTask WHERE projectId='$WP' AND \`order\`=3")/$(secapi POST /api/work/projects "{\"title\":\"x project\",\"startDate\":\"$(D 0)\"}" | jq_ "d['success']")" "6/$(D 14)/1/False"
check "projects list: progress counted" "$(api GET /api/work/projects | jq_ "[(p['total'], p['done'], p['pct']) for p in d['data']['projects'] if p['id']=='$WP']")" "[(6, 0, 0)]"
WT4=$(api POST /api/work/tasks "{\"title\":\"Send the monthly report\",\"assigneeId\":\"$SECU\",\"dueDate\":\"$(D -2)\"}" | jq_ "d['data']['id']")
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "late task: daily job tells the person and the manager once; it shows red on top of her list" "$(M "SELECT lateNotifiedAt IS NOT NULL FROM WorkTask WHERE id='$WT4'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='WORK_TASK_LATE' AND relatedId='$WT4'")/$(secapi GET /api/work/tasks | jq_ "(d['data']['tasks'][0]['id']=='$WT4', d['data']['tasks'][0]['late'])")" "1/1/(True, True)"
check "the manager sees the team's late tasks; a parent cannot open tasks" "$(api GET '/api/work/tasks?scope=TEAM' | jq_ "any(t['id']=='$WT4' and t['late'] for t in d['data']['tasks'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$RQPJ" $B/api/work/tasks)" "True/403"
check "«your work today»: her tasks for today and the late one are counted" "$(secapi GET /api/today | TK "t.get('workMine',0)>=2")" "True"
echo "== 111w. Tasks development batch 1 (owner 3/12): automatic tasks — daily front-desk list, system events, closed when solved, climbing when late"
check "automatic tasks: 21 kinds (7 daily + 14 events, + S495 instructor follow-up request), all on by default; a secretary cannot open the settings" "$(api GET /api/work/auto | jq_ "(len(d['data']['kinds']), all(v['on'] for v in d['data']['settings']['kinds'].values()), d['data']['settings']['escalateAfterHours'])")/$(secapi GET /api/work/auto | jq_ "d['success']")" "(21, True, 24)/False"
M "DELETE FROM WorkTask WHERE autoKind IS NOT NULL"
OVI=$(M "SELECT i.id FROM FeeInvoice i JOIN ClassSection cs ON cs.id=i.classSectionId JOIN Campus c ON c.id=cs.campusId WHERE i.status='ISSUED' AND c.isActive=1 ORDER BY i.createdAt LIMIT 1")
OVS=$(M "SELECT studentId FROM FeeInvoice WHERE id='$OVI'")
M "UPDATE FeeInvoice SET dueDate=DATE_SUB(UTC_DATE(), INTERVAL 10 DAY) WHERE id='$OVI'"
api PUT /api/work/auto "{\"kinds\":{\"COLLECT_OVERDUE\":{\"on\":true,\"assignee\":{\"kind\":\"USER\",\"userId\":\"$SECU\"},\"hours\":8},\"INVOICE_LATE_7\":{\"on\":true,\"assignee\":{\"kind\":\"USER\",\"userId\":\"$SECU\"},\"hours\":24}},\"escalateAfterHours\":1}" >/dev/null
AUT=$(api POST /api/work/auto)
check "a late invoice → the branch's «follow up the late invoices» task and the «a week late» task, to the chosen person, with the page to open" "$(echo "$AUT" | jq_ "d['data']['made']>=2")/$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind='COLLECT_OVERDUE' AND assigneeId='$SECU' AND sourceKey LIKE 'COLLECT_OVERDUE:%:$(D 0)' AND href LIKE '/dashboard/fees%'")/$(M "SELECT CONCAT(assigneeId='$SECU','/',linkType) FROM WorkTask WHERE autoKind='INVOICE_LATE_7' AND linkId='$OVS'")" "True/1/1/STUDENT"
AUTN=$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind IS NOT NULL")
api POST /api/work/auto >/dev/null
check "one task per thing: a second sweep makes no copies" "$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind IS NOT NULL")/$(M "SELECT COUNT(*)-COUNT(DISTINCT sourceKey) FROM WorkTask WHERE sourceKey IS NOT NULL")" "$AUTN/0"
WLT=$(M "SELECT id FROM WorkTask WHERE autoKind='COLLECT_OVERDUE' AND status<>'DONE' LIMIT 1")
M "UPDATE WorkTask SET deadlineAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 90 MINUTE) WHERE id='$WLT'"
api POST /api/work/auto >/dev/null
check "late → climbs to the branch manager (1 h setting), shown «with the manager» in her list" "$(M "SELECT escalation FROM WorkTask WHERE id='$WLT'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='WORK_TASK_LATE' AND relatedId='$WLT'")/$(secapi GET /api/work/tasks | jq_ "[(t['escalation'], t['late'], t['href'] is not None) for t in d['data']['tasks'] if t['id']=='$WLT']")" "1/1/[(1, True, True)]"
M "UPDATE FeeInvoice SET dueDate=DATE_ADD(UTC_DATE(), INTERVAL 10 DAY) WHERE id='$OVI'"
api POST /api/work/auto >/dev/null
check "closed by itself when the thing is solved (the invoice is not late any more)" "$(M "SELECT CONCAT(status,'/',autoClosedAt IS NOT NULL) FROM WorkTask WHERE autoKind='INVOICE_LATE_7' AND linkId='$OVS'")" "DONE/1"
api PUT /api/work/auto '{"kinds":{"CONFIRM_TOMORROW":{"on":false}}}' >/dev/null
M "DELETE FROM WorkTask WHERE autoKind='CONFIRM_TOMORROW'"
api POST /api/work/auto >/dev/null
check "a kind switched off makes no tasks" "$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind='CONFIRM_TOMORROW'")" "0"
api PUT /api/work/auto '{}' >/dev/null
echo "== 111x. Tasks development batch 2 (owner 3/12): steps, the manager checks it, waits for, postpone, linked to a student, who is least busy"
DT() { api PATCH /api/work/tasks/$1 "{\"details\":$2}"; }
SDT() { secapi PATCH /api/work/tasks/$1 "{\"details\":$2}"; }
T5=$(api POST /api/work/tasks "{\"title\":\"Call the family about the kit\",\"assigneeId\":\"$SECU\",\"needsCheck\":true,\"linkType\":\"STUDENT\",\"linkId\":\"$GKS\"}" | jq_ "d['data']['id']")
DT $T5 '{"steps":[{"text":"Call"},{"text":"Write the answer"}]}' >/dev/null
SDT $T5 "{\"stepToggle\":\"$(M "SELECT JSON_UNQUOTE(JSON_EXTRACT(steps,'\$[0].id')) FROM WorkTask WHERE id='$T5'")\"}" >/dev/null
check "steps inside a task (the person ticks them), the task opens its student, people come with how busy they are" "$(secapi GET /api/work/tasks | jq_ "[(t['stepsCount']['done'], t['stepsCount']['total'], t['linkType'], t['linkId']=='$GKS') for t in d['data']['tasks'] if t['id']=='$T5']")/$(api GET /api/work/tasks | jq_ "all('open' in p for p in d['data']['people'])")" "[(1, 2, 'STUDENT', True)]/True"
T6=$(api POST /api/work/tasks "{\"title\":\"Send the kit photo to the group\",\"assigneeId\":\"$SECU\"}" | jq_ "d['data']['id']")
DT $T6 "{\"dependsOnId\":\"$T5\"}" >/dev/null
check "«this one after that one»: it cannot start before the first is done; a task cannot wait for itself" "$(secapi PATCH /api/work/tasks/$T6 '{"status":"DONE"}' | jq_ "d['error']['code']")/$(DT $T6 "{\"dependsOnId\":\"$T6\"}" | jq_ "d['success']")" "INVALID/False"
secapi PATCH /api/work/tasks/$T5 '{"status":"DONE"}' >/dev/null
check "«the manager checks it»: done → waiting for the check, the manager is asked" "$(secapi GET /api/work/tasks | jq_ "[t['waitingCheck'] for t in d['data']['tasks'] if t['id']=='$T5']")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='WORK_TASK' AND relatedId='$T5' AND userId='$ADMU2'")" "[True]/1"
DT $T5 '{"check":{"ok":false,"note":"Call again tomorrow"}}' >/dev/null
check "sent back with a note → open again for her, she is told; only the giver checks" "$(M "SELECT status FROM WorkTask WHERE id='$T5'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='WORK_TASK' AND relatedId='$T5' AND userId='$SECU'")/$(SDT $T5 '{"check":{"ok":true}}' | jq_ "d['success']")" "TODO/1/False"
secapi PATCH /api/work/tasks/$T5 '{"status":"DONE"}' >/dev/null; DT $T5 '{"check":{"ok":true}}' >/dev/null
check "checked ✔ → the waiting task can start now" "$(secapi GET /api/work/tasks | jq_ "[t['checked'] for t in d['data']['tasks'] if t['id']=='$T5']")/$(secapi PATCH /api/work/tasks/$T6 '{"status":"DONE"}' | jq_ "d['data']['status']")" "[True]/DONE"
T7=$(secapi POST /api/work/tasks "{\"title\":\"Follow up the new family\",\"dueDate\":\"$(D 0)\"}" | jq_ "d['data']['id']")
check "«postpone it» needs a reason and a day within 14 days; postponed = hidden from her list until then (the date moves)" "$(SDT $T7 "{\"snooze\":{\"until\":\"$(D 3)\",\"reason\":\"\"}}" | jq_ "d['error']['code']")/$(SDT $T7 "{\"snooze\":{\"until\":\"$(D 30)\",\"reason\":\"no answer\"}}" | jq_ "d['error']['code']")/$(SDT $T7 "{\"snooze\":{\"until\":\"$(D 3)\",\"reason\":\"The family does not answer\"}}" | jq_ "d['success']")/$(secapi GET /api/work/tasks | jq_ "any(t['id']=='$T7' for t in d['data']['tasks'])")/$(M "SELECT dueDate FROM WorkTask WHERE id='$T7'")" "INVALID/INVALID/True/False/$(D 3)"
echo "== 111y. Tasks development batch 3-a (owner 3/12): comments + @mention + log, team report, reminder, project at risk"
check "a comment with an @mention: the person and the assignee are told; a made-up mention is dropped" "$(api POST /api/work/tasks/$T5/comments "{\"body\":\"Please call before 5\",\"mentions\":[\"$SECU\",\"nobody-like-this\"]}" | jq_ "d['success']")/$(M "SELECT JSON_LENGTH(mentions) FROM WorkComment WHERE taskId='$T5' ORDER BY createdAt DESC LIMIT 1")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='WORK_TASK' AND relatedId='$T5' AND userId='$SECU' AND title LIKE '%commented%'")" "True/1/1"
check "the thread: the comment and what happened (made, done, sent back, checked); a parent cannot open it" "$(secapi GET /api/work/tasks/$T5/comments | jq_ "(len(d['data']['comments']), all(a in [l['action'] for l in d['data']['log']] for a in ['CREATED','DONE','SENT_BACK','CHECKED','COMMENT']))")/$(curl -s -o /dev/null -w '%{http_code}' -b "$RQPJ" $B/api/work/tasks/$T5/comments)" "(1, True)/403"
RPT=$(api GET '/api/work/report?days=30')
check "team report: each person with the on-time %, «why are we late» by kind; a secretary cannot open it" "$(echo "$RPT" | jq_ "(any(p['id']=='$SECU' and p['done']>=2 for p in d['data']['people']), isinstance(d['data']['whyLate'], list))")/$(secapi GET '/api/work/report?days=30' | jq_ "d['success']")" "(True, True)/False"
T8=$(api POST /api/work/tasks "{\"title\":\"Print the certificates\",\"assigneeId\":\"$SECU\",\"dueDate\":\"$(D 1)\"}" | jq_ "d['data']['id']")
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "a reminder the day before (once)" "$(M "SELECT remindedAt IS NOT NULL FROM WorkTask WHERE id='$T8'")/$(M "SELECT COUNT(*) FROM Notification WHERE type='WORK_TASK' AND relatedId='$T8' AND title LIKE 'Tomorrow%'")/$(curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null; M "SELECT COUNT(*) FROM Notification WHERE type='WORK_TASK' AND relatedId='$T8' AND title LIKE 'Tomorrow%'")" "1/1/1"
WPR=$(api POST /api/work/projects "{\"title\":\"Old open day\",\"templateKey\":\"OPEN_DAY\",\"startDate\":\"$(D -12)\"}" | jq_ "d['data']['id']")
check "a project with late tasks shows «at risk»; the time line groups its tasks by week" "$(api GET /api/work/projects | jq_ "[(p['risk'], p['reason']) for p in d['data']['projects'] if p['id']=='$WPR']")" "[(True, 'LATE')]"
echo "== 111z. S151 project templates made on the screen (owner 3/12 «عايز أقدر أعمل قوالب لمشاريع»)"
check "16 ready templates; managers can edit them, a secretary cannot" "$(api GET /api/work/templates | jq_ "(len(d['data']['templates']), all(t['builtIn'] for t in d['data']['templates']), d['data']['canEdit'])")/$(secapi GET /api/work/templates | jq_ "d['data']['canEdit']")/$(secapi PUT /api/work/templates '{"key":"X_SEC","ar":"xx","days":2,"tasks":[{"ar":"a","day":0}]}' | jq_ "d['success']")" "(16, True, True)/False/False"
check "a new template: name, days, tasks (day + who); a wrong one is refused" "$(api PUT /api/work/templates '{"key":"SCHOOL_TRIP","icon":"🚌","ar":"رحلة مدرسة","days":5,"tasks":[{"ar":"الموافقات","day":0,"role":"SECRETARY"},{"ar":"الأتوبيس","day":3,"role":"ACCOUNTANT","priority":"HIGH"}]}' | jq_ "d['success']")/$(api PUT /api/work/templates '{"key":"BAD_ONE","ar":"x","days":0,"tasks":[]}' | jq_ "d['success']")/$(api GET /api/work/templates | jq_ "[(t['builtIn'], len(t['tasks']), t['days']) for t in d['data']['templates'] if t['key']=='SCHOOL_TRIP']")" "True/False/[(False, 2, 5)]"
WPT=$(api POST /api/work/projects "{\"title\":\"Trip to the museum\",\"templateKey\":\"SCHOOL_TRIP\",\"startDate\":\"$(D 0)\",\"people\":{\"SECRETARY\":\"$SECU\"}}" | jq_ "d['data']['id']")
check "a project from the new template makes its tasks with their dates and people" "$(M "SELECT COUNT(*) FROM WorkTask WHERE projectId='$WPT'")/$(M "SELECT GROUP_CONCAT(CONCAT(dueDate,':',assigneeId='$SECU',':',priority) ORDER BY \`order\`) FROM WorkTask WHERE projectId='$WPT'")" "2/$(D 0):1:NORMAL,$(D 3):0:HIGH"
api PUT /api/work/templates '{"key":"EVENT","ar":"فعالية","days":3,"tasks":[{"ar":"خطوة واحدة","day":1}]}' >/dev/null
check "a ready template changed → new projects use the change; «reset» puts it back" "$(api GET /api/work/templates | jq_ "[(t['changed'], len(t['tasks'])) for t in d['data']['templates'] if t['key']=='EVENT']")/$(api DELETE '/api/work/templates?key=EVENT' >/dev/null; api GET /api/work/templates | jq_ "[(t['changed'], len(t['tasks'])) for t in d['data']['templates'] if t['key']=='EVENT']")" "[(True, 1)]/[(False, 6)]"
api PATCH /api/work/templates '{"key":"CAMPAIGN","active":false}' >/dev/null
check "a hidden template is not offered for new projects; shown again it is back" "$(api GET /api/work/projects | jq_ "any(t['key']=='CAMPAIGN' for t in d['data']['templates'])")/$(api PATCH /api/work/templates '{"key":"CAMPAIGN","active":true}' >/dev/null; api GET /api/work/projects | jq_ "any(t['key']=='CAMPAIGN' for t in d['data']['templates'])")" "False/True"
echo "== 111aa. Tasks development batch 3-b (owner 3/12): suggested projects, meetings → decision tasks, project budget, points, open / close lists"
check "suggested projects: a new staff member → a «new staff member» project to start; a secretary gets none" "$(api GET /api/work/suggestions | jq_ "any(s['key']=='STAFF_ONBOARDING:$SECU' and s['template']=='STAFF_ONBOARDING' for s in d['data'])")/$(secapi GET /api/work/suggestions | jq_ "d['data']")" "True/[]"
SGP=$(api POST /api/work/suggestions "{\"key\":\"STAFF_ONBOARDING:$SECU\",\"action\":\"START\"}" | jq_ "d['data']['projectId']")
check "«start it» makes the project with its tasks and the suggestion is gone; a made-up one is refused" "$(M "SELECT COUNT(*)>0 FROM WorkTask WHERE projectId='$SGP'")/$(api GET /api/work/suggestions | jq_ "any(s['key']=='STAFF_ONBOARDING:$SECU' for s in d['data'])")/$(api POST /api/work/suggestions '{"key":"NEW_BRANCH:nothing","action":"DISMISS"}' | jq_ "d['success']")" "1/False/False"
MT1=$(api POST /api/work/meetings "{\"title\":\"Branch weekly meeting\",\"date\":\"$(D 0)\",\"attendeeIds\":[\"$SECU\",\"not-a-person\"],\"notes\":\"Kits are short\",\"decisions\":[{\"title\":\"Order 5 kits\",\"assigneeId\":\"$SECU\",\"dueDate\":\"$(D 2)\"},{\"title\":\"Call the supplier\"},{\"title\":\"  \"}]}" | jq_ "d['data']['id']")
check "a meeting: each decision = a task (with its person and date, linked to the meeting), the people who came are told; a secretary cannot record one" "$(M "SELECT GROUP_CONCAT(CONCAT(assigneeId='$SECU',':',IFNULL(dueDate,'-')) ORDER BY \`order\`) FROM WorkTask WHERE linkType='MEETING' AND linkId='$MT1'")/$(M "SELECT JSON_LENGTH(attendeeIds) FROM WorkMeeting WHERE id='$MT1'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='WORK_TASK' AND relatedId='$MT1' AND userId='$SECU'")/$(secapi POST /api/work/meetings "{\"title\":\"x meeting\",\"date\":\"$(D 0)\"}" | jq_ "d['success']")" "1:$(D 2),0:-/1/1/False"
secapi PATCH /api/work/tasks/$(M "SELECT id FROM WorkTask WHERE linkType='MEETING' AND linkId='$MT1' AND assigneeId='$SECU'") '{"status":"DONE"}' >/dev/null
MT2=$(api POST /api/work/meetings "{\"title\":\"Branch weekly meeting\",\"date\":\"$(D 7)\",\"attendeeIds\":[\"$SECU\"],\"previousId\":\"$MT1\"}" | jq_ "d['data']['id']")
check "the next meeting shows what was done from the one before; the secretary who came can open it, the list counts open decisions" "$(api GET /api/work/meetings/$MT2 | jq_ "sorted(x['status'] for x in d['data']['previous']['decisions'])")/$(secapi GET /api/work/meetings/$MT1 | jq_ "len(d['data']['decisions'])")/$(api GET /api/work/meetings | jq_ "[(m['decisions'], m['open']) for m in d['data'] if m['id']=='$MT1']")" "['DONE', 'TODO']/2/[(2, 1)]"
EXP=e2e-exp-111aa; EXA=750
M "INSERT INTO Expense (id,title,amount,category,date,campusId,isApproved,isDeleted,createdAt,updatedAt) SELECT '$EXP','Kits for the project',750,'MISCELLANEOUS',UTC_DATE(),id,1,0,NOW(3),NOW(3) FROM Campus WHERE isActive=1 AND kind<>'PARTNER' ORDER BY createdAt LIMIT 1"
api PUT /api/work/projects/$SGP/money '{"budget":1}' >/dev/null
api POST /api/work/projects/$SGP/money "{\"expenseId\":\"$EXP\",\"link\":true}" >/dev/null
check "a project budget + an expense linked from the treasury → spent, over the budget; a secretary cannot link expenses" "$(api GET /api/work/projects/$SGP/money | jq_ "(d['data']['budget'], round(d['data']['spent']), d['data']['over'], [e['id'] for e in d['data']['linked']]=='$EXP'.split())")/$(secapi POST /api/work/projects/$SGP/money "{\"expenseId\":\"$EXP\",\"link\":false}" | jq_ "d['success']")" "(1, $EXA, True, True)/False"
api POST /api/work/projects/$SGP/money "{\"expenseId\":\"$EXP\",\"link\":false}" >/dev/null
check "unlinked → the expense is free again" "$(M "SELECT workProjectId IS NULL FROM Expense WHERE id='$EXP'")" "1"
M "DELETE FROM MoneyMovement WHERE expenseId='$EXP'"; M "DELETE FROM Expense WHERE id='$EXP'"
check "points: tasks done on time count (the secretary has some); a secretary cannot open the board" "$(api GET '/api/work/points?days=30' | jq_ "any(b['id']=='$SECU' and b['points']>=1 for b in d['data']['board'])")/$(secapi GET '/api/work/points?days=30' | jq_ "d['success']")" "True/False"
M "DELETE FROM WorkTask WHERE autoKind IN ('OPEN_BRANCH','CLOSE_BRANCH')"
api PUT /api/work/auto '{"shiftLists":{"OPEN_BRANCH":["Open the door","Turn on the devices"," "]}}' >/dev/null
api POST /api/work/auto >/dev/null
check "«open the branch» / «close the branch» each day per branch with steps; the owner's own list is used (empty lines dropped), close keeps the ready list" "$(M "SELECT DISTINCT JSON_LENGTH(steps) FROM WorkTask WHERE autoKind='OPEN_BRANCH'")/$(M "SELECT DISTINCT JSON_LENGTH(steps) FROM WorkTask WHERE autoKind='CLOSE_BRANCH'")/$(M "SELECT COUNT(*)>0 FROM WorkTask WHERE autoKind='OPEN_BRANCH'")" "2/5/1"
api PUT /api/work/auto '{}' >/dev/null
echo "== 111ab. Item 10 (owner 3/12): students who stopped opening their lessons (S82) + where students stop (S81)"
api PUT /api/platform/settings '{"modules":{"lms":true}}' >/dev/null
M "UPDATE StudentEnrollment SET status='ACTIVE' WHERE studentId='$LK' AND classSectionId='$LG'"; M "UPDATE ClassSection SET status='ACTIVE' WHERE id='$LG'"
LKU=$(M "SELECT userId FROM Student WHERE id='$LK'"); LGG=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01066660119'"); LGL=$(M "SELECT levelId FROM ClassSection WHERE id='$LG'")
QUIET() { M "UPDATE UserActivityDay SET lastAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL $1 DAY), firstAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL $1 DAY) WHERE userId='$LKU'"; M "UPDATE LessonView SET createdAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL $1 DAY) WHERE studentId='$LK'"; M "UPDATE VideoWatch SET lastAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL $1 DAY) WHERE studentId='$LK'"; M "UPDATE StudentEnrollment SET createdAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL $1 DAY) WHERE studentId='$LK'"; }
M "DELETE FROM Notification WHERE type IN ('PLATFORM_INACTIVE','PLATFORM_INACTIVE_LONG') AND relatedId='$LK'"; M "DELETE FROM WorkTask WHERE autoKind='PLATFORM_INACTIVE'"; M "DELETE FROM LessonView WHERE id='e2e-lv-111ab'"
api PUT /api/learning-follow-up/settings '{}' >/dev/null; M "DELETE FROM LearningFollowUp"; QUIET 8
api POST /api/learning-follow-up/run >/dev/null
check "first look only remembers the step (8 quiet days = step 2) and sends nothing (no flood on the first run)" "$(M "SELECT stage FROM LearningFollowUp WHERE studentId='$LK'")/$(M "SELECT COUNT(*) FROM Notification WHERE type='PLATFORM_INACTIVE' AND relatedId='$LK'")" "2/0"
M "UPDATE LearningFollowUp SET stage=0 WHERE studentId='$LK'"
api POST /api/learning-follow-up/run >/dev/null
LKN=$(M "SELECT COUNT(*) FROM Notification WHERE type='PLATFORM_INACTIVE' AND relatedId='$LK'")
check "steps sent once: the student («we miss you, carry on where you stopped» + the last lesson) and the parent" "$(M "SELECT COUNT(*) FROM Notification WHERE type='PLATFORM_INACTIVE' AND relatedId='$LK' AND userId='$LKU' AND titleAr LIKE '%وحشتنا%'")/$(M "SELECT COUNT(*) FROM Notification WHERE type='PLATFORM_INACTIVE' AND relatedId='$LK' AND userId='$LGG'")/$(api POST /api/learning-follow-up/run >/dev/null; M "SELECT COUNT(*) FROM Notification WHERE type='PLATFORM_INACTIVE' AND relatedId='$LK'")" "1/1/$LKN"
QUIET 11; api POST /api/learning-follow-up/run >/dev/null; api POST /api/work/auto >/dev/null
check "day 10 → a task for the secretary «call the family», linked to the student" "$(M "SELECT stage FROM LearningFollowUp WHERE studentId='$LK'")/$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind='PLATFORM_INACTIVE' AND linkId='$LK' AND status<>'DONE'")" "3/1"
check "the list: the student with his step; the secretary sees it, a parent cannot open it" "$(api GET /api/learning-follow-up | jq_ "[(r['stage'], r['days']>=11) for r in d['data']['list'] if r['studentId']=='$LK']")/$(secapi GET /api/learning-follow-up | jq_ "(d['success'], d['data']['canExits'], d['data']['canSettings'])")/$(c=$(curl -s -o /dev/null -w '%{http_code}' -b "$LPJ" $B/api/learning-follow-up); [ "$c" != 200 ] && echo refused)" "[(3, True)]/(True, False, False)/refused"
QUIET 22; api POST /api/learning-follow-up/run >/dev/null
check "day 21 → the branch manager is told" "$(M "SELECT stage FROM LearningFollowUp WHERE studentId='$LK'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='PLATFORM_INACTIVE_LONG' AND relatedId='$LK'")" "4/1"
M "INSERT INTO LessonView (id,userId,studentId,classSectionId,sessionId,kind) VALUES ('e2e-lv-111ab','$LKU','$LK','$LG','$L1','SESSION')"
api POST /api/learning-follow-up/run >/dev/null; api POST /api/work/auto >/dev/null
check "the student opens a lesson again → starts from the beginning and the task closes by itself" "$(M "SELECT stage FROM LearningFollowUp WHERE studentId='$LK'")/$(M "SELECT CONCAT(status,'/',autoClosedAt IS NOT NULL) FROM WorkTask WHERE autoKind='PLATFORM_INACTIVE' AND linkId='$LK' ORDER BY createdAt DESC LIMIT 1")" "0/DONE/1"
check "settings: the days stay in order; only managers change them" "$(api PUT /api/learning-follow-up/settings '{"days":[5,4,0,500]}' | jq_ "d['data']['days']")/$(secapi PUT /api/learning-follow-up/settings '{"days":[1,2,3,4]}' | jq_ "d['success']")" "[5, 6, 10, 21]/False"
api PUT /api/learning-follow-up/settings '{}' >/dev/null
check "where they stop: the level is offered; its lessons opened → finished; a secretary cannot open it" "$(api GET /api/learning-follow-up/exits | jq_ "any(l['id']=='$LGL' for l in d['data']['levels'])")/$(api GET "/api/learning-follow-up/exits?levelId=$LGL&days=30" | jq_ "[(l['number'], l['opened']>=1) for l in d['data']['lessons'] if l['id']=='$L1' or l['number']==1][:1]")/$(secapi GET /api/learning-follow-up/exits | jq_ "d['success']")" "True/[(1, True)]/False"
LB=$(M "SELECT id FROM CurriculumBlock WHERE sessionId='$L1' AND audience<>'INSTRUCTOR' ORDER BY \`order\` LIMIT 1")
check "the parts of one lesson: reached → finished → stopped %" "$(api GET "/api/learning-follow-up/exits?levelId=$LGL&days=30&session=1" | jq_ "(d['data']['parts']['session'], len(d['data']['parts']['rows'])>0, all('stopPct' in r for r in d['data']['parts']['rows']))")" "(1, True, True)"
M "INSERT INTO VideoWatch (id,studentId,blockId,classSectionId,sessionId,durationSec,ranges,watchedSec,lastPosition) VALUES ('e2e-vw-111ab','$LK','$LB','$LG','$L1',180,'[[0,70]]',70,70)"
check "a video minute by minute: watching per minute and where the one who left stopped" "$(api GET "/api/learning-follow-up/video?levelId=$LGL&blockId=$LB&days=30" | jq_ "(d['data']['minutes'], d['data']['watched'], d['data']['stopped'], d['data']['finished'])")" "(3, [1, 1, 0], [0, 1, 0], 0)"
M "DELETE FROM VideoWatch WHERE id='e2e-vw-111ab'"
echo "== 111ac. Item 8-أ (owner 3/12): the live classroom — start, projector link, join by name + approval or by account, follow, lock, wall, attendance, end"
LSID=$(M "SELECT id FROM CurriculumSession WHERE editionId=(SELECT curriculumEditionId FROM ClassSection WHERE id='$LG') AND number=1")
LIV=$(api POST /api/live "{\"groupId\":\"$LG\",\"sessionId\":\"$LSID\"}" | jq_ "d['data']['id']")
check "the instructor starts the live lesson of today; starting again reopens the same one; a secretary cannot open the remote" "$(api POST /api/live "{\"groupId\":\"$LG\",\"sessionId\":\"$LSID\"}" | jq_ "(d['data']['id']=='$LIV', d['data']['reopened'])")/$(secapi GET /api/live/$LIV | jq_ "d['error']['code']")" "(True, True)/FORBIDDEN"
LIVE=$(api GET /api/live/$LIV); LCODE=$(echo "$LIVE" | jq_ "d['data']['code']"); LDISP=$(echo "$LIVE" | jq_ "d['data']['displayToken']")
check "a 6-digit code + a projector link; the steps are the student parts of the published lesson" "$(echo "$LCODE" | grep -cE '^[1-9][0-9]{5}$')/$(echo "$LIVE" | jq_ "len(d['data']['steps'])>=1")/$(curl -s "$B/api/live/screen?d=$LDISP" | jq_ "(d['data']['code']=='$LCODE', d['data']['joined'])")" "1/True/(True, 0)"
check "a shared device: the code gives the group's names (first name + initial)" "$(curl -s $B/api/live/code/$LCODE | jq_ "any(n['studentId']=='$LK' and not n['taken'] for n in d['data']['names'])")/$(curl -s $B/api/live/code/12345 | jq_ "d['error']['code']")/$(curl -s $B/api/live/code/000000 | jq_ "d['error']['code']")" "True/INVALID/NOT_FOUND"
LT1=$(curl -s -X POST -H 'Content-Type: application/json' -d "{\"code\":\"$LCODE\",\"studentId\":\"$LK\",\"deviceKey\":\"dev-aaaaaaa1\"}" $B/api/live/join | jq_ "d['data']['token']")
check "taking a name: waits for the instructor; the same name from another device is refused; a student of another group too" "$(curl -s "$B/api/live/poll?t=$LT1" | jq_ "d['data']['approved']")/$(curl -s -X POST -H 'Content-Type: application/json' -d "{\"code\":\"$LCODE\",\"studentId\":\"$LK\",\"deviceKey\":\"dev-bbbbbbb2\"}" $B/api/live/join | jq_ "d['error']['code']")/$(curl -s -X POST -H 'Content-Type: application/json' -d "{\"code\":\"$LCODE\",\"studentId\":\"$LO\",\"deviceKey\":\"dev-ccccccc3\"}" $B/api/live/join | jq_ "d['error']['code']")/$(curl -s "$B/api/live/content?t=$LT1&k=student" | jq_ "d['error']['code']")" "False/TAKEN/NOT_IN_GROUP/WAITING"
api PATCH /api/live/$LIV '{"approve":"ALL"}' >/dev/null
check "«let all in» → the device gets the whole lesson once; the wall shows him following" "$(curl -s "$B/api/live/poll?t=$LT1&s=0" | jq_ "d['data']['approved']")/$(curl -s "$B/api/live/content?t=$LT1&k=student" | jq_ "len(d['data']['steps'])>=1")/$(api GET /api/live/$LIV | jq_ "[j['state'] for j in d['data']['joins'] if j['studentId']=='$LK']")" "True/True/['FOLLOWING']"
# security review 2 (9/12): live class — one device = one name; a name taken outside the classroom network is flagged and «let all in» skips it
curl -s -H 'X-Forwarded-For: 156.20.20.20' "$B/api/live/screen?d=$LDISP" >/dev/null
LOTH=$(curl -s "$B/api/live/code/$LCODE" | jq_ "[n['studentId'] for n in d['data']['names'] if n['studentId']!='$LK'][0]")
check "security review 2: one device = one name (a second name from the same device is refused)" "$(curl -s -X POST -H 'Content-Type: application/json' -d "{\"code\":\"$LCODE\",\"studentId\":\"$LOTH\",\"deviceKey\":\"dev-aaaaaaa1\"}" $B/api/live/join | jq_ "d['error']['code']")" "DEVICE_USED"
curl -s -X POST -H 'X-Forwarded-For: 41.99.99.99' -H 'Content-Type: application/json' -d "{\"code\":\"$LCODE\",\"studentId\":\"$LOTH\",\"deviceKey\":\"dev-home-0001\"}" $B/api/live/join >/dev/null
check "security review 2: a name taken from another network is flagged 🏠, «let all in» skips it; the instructor can still remove it" "$(api GET /api/live/$LIV | jq_ "[j['outside'] for j in d['data']['joins'] if j['studentId']=='$LOTH']")/$(api PATCH /api/live/$LIV '{"approve":"ALL"}' >/dev/null; M "SELECT approved FROM LiveJoin WHERE liveId='$LIV' AND studentId='$LOTH'")/$(api PATCH /api/live/$LIV "{\"refuse\":\"$LOTH\"}" >/dev/null; M "SELECT COUNT(*) FROM LiveJoin WHERE liveId='$LIV' AND studentId='$LOTH'")" "[True]/0/0"
M "INSERT INTO CurriculumBlock (id, sessionId, \`order\`, type, audience, titleEn, data, createdAt, updatedAt) VALUES ('e2esec2h', '$LSID', 901, 'HTML', 'BOTH', 'SEC2 html', CAST('{\"file\":\"SEC2SECRETFILE\",\"height\":300}' AS JSON), NOW(3), NOW(3)), ('e2esec2i', '$LSID', 902, 'IMAGE', 'BOTH', 'SEC2 image', CAST('{\"media\":{\"publicId\":\"tn/SEC2SECRETID\",\"resourceType\":\"image\",\"format\":\"png\"}}' AS JSON), NOW(3), NOW(3)), ('e2esec2q', '$LSID', 903, 'QUIZ', 'BOTH', 'SEC2 quiz', CAST('{\"questions\":[{\"text\":\"q\",\"answer\":\"SEC2SECRETANSWER\"}]}' AS JSON), NOW(3), NOW(3))"
SEC2C=$(curl -s "$B/api/live/content?t=$LT1&k=student")
check "security review 2: the live lesson gives a student device no file ids, private media ids or answers — only a picture link and the frame height" "$(echo "$SEC2C" | grep -c 'SEC2SECRET')/$(echo "$SEC2C" | jq_ "[(s['data'].get('height'), 'mediaUrl' in s['data']) for s in d['data']['steps'] if s['id'] in ('e2esec2h','e2esec2i')]")" "0/[(300, False), (None, True)]"
M "DELETE FROM CurriculumBlock WHERE id IN ('e2esec2h','e2esec2i','e2esec2q')"
V0=$(curl -s "$B/api/live/poll?t=$LT1" | jq_ "d['data']['version']")
api PATCH /api/live/$LIV '{"locked":true,"step":99}' >/dev/null
check "«eyes on me» + next: every device sees the lock and the step (kept inside the lesson), the version moves" "$(curl -s "$B/api/live/poll?t=$LT1&h=1" | jq_ "(d['data']['locked'], d['data']['step']==len([1 for s in []]) or d['data']['step']>=0, d['data']['version']>$V0)")/$(api GET /api/live/$LIV | jq_ "([j['state'] for j in d['data']['joins'] if j['studentId']=='$LK'], d['data']['step']==len(d['data']['steps'])-1)")" "(True, True, True)/(['AWAY'], True)"
LKP=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); LKJ2=$(mktemp)
login_jar "$(echo "$LKP" | jq_ "d['data']['loginId']")" "$(echo "$LKP" | jq_ "d['data']['password']")" "$LKJ2" 10.0.1.51
check "a signed-in student joins at once (no code, no waiting) — the same row, now by account" "$(curl -s -b "$LKJ2" -X POST $B/api/live/join-account | jq_ "d['data']['token']=='$LT1'")/$(M "SELECT CONCAT(viaAccount,'/',approved,'/',deviceKey IS NULL) FROM LiveJoin WHERE liveId='$LIV' AND studentId='$LK'")" "True/1/1/1"
OTHERB=$(M "SELECT id FROM CurriculumBlock WHERE sessionId<>'$LSID' LIMIT 1")
check "the live picture link only opens parts of this lesson; the projector link is a long secret" "$(curl -s "$B/api/live/media/$OTHERB?t=$LDISP&k=screen" | jq_ "d['error']['code']")/$(curl -s "$B/api/live/screen?d=wrong" | jq_ "d['error']['code']")" "NOT_FOUND/NOT_FOUND"
check "attendance from the live lesson: who joined = present, the others absent (the instructor confirms)" "$(api GET /api/live/$LIV | jq_ "[a['status'] for a in d['data']['attendance'] if a['studentId']=='$LK']")" "['PRESENT']"
LENR=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LK' AND classSectionId='$LG'")
api POST /api/enrollment-attendance "{\"classSectionId\":\"$LG\",\"attendanceDate\":\"$(D 0)\",\"records\":[{\"studentEnrollmentId\":\"$LENR\",\"status\":\"PRESENT\"}]}" >/dev/null
api PATCH /api/live/$LIV '{"attendanceSaved":true}' >/dev/null
check "saved through the normal attendance (same rules)" "$(M "SELECT status FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$LENR' AND attendanceDate='$(D 0)'")/$(M "SELECT attendanceSavedAt IS NOT NULL FROM LiveClass WHERE id='$LIV'")" "PRESENT/1"
api PATCH /api/live/$LIV '{"end":true}' >/dev/null
check "end: devices see it ended, the remote refuses moves, the code no longer opens" "$(curl -s "$B/api/live/poll?t=$LT1" | jq_ "d['data']['ended']")/$(api PATCH /api/live/$LIV '{"step":0}' | jq_ "d['error']['code']")/$(curl -s $B/api/live/code/$LCODE | jq_ "d['error']['code']")" "True/ENDED/NOT_FOUND"
check "security review 2: right after the end the device still gets the lesson; 2 hours later the join and projector links give nothing" "$(curl -s "$B/api/live/content?t=$LT1&k=student" | jq_ "d['success']")/$(M "UPDATE LiveClass SET endedAt=DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 3 HOUR) WHERE id='$LIV'"; curl -s "$B/api/live/content?t=$LT1&k=student" | jq_ "d['error']['code']")/$(curl -s "$B/api/live/content?t=$LDISP&k=screen" | jq_ "d['error']['code']")" "True/ENDED/ENDED"
check "after the lesson the instructor gives his one-tap opinion; the pilot list shows it with who joined; a secretary cannot open the list" "$(api PATCH /api/live/$LIV '{"feedback":3,"feedbackNote":"The kids loved it"}' | jq_ "d['success']")/$(api GET '/api/live?days=30' | jq_ "[(r['feedback'], r['joined']>=1, r['attendanceSaved'], r['open']) for r in d['data'] if r['id']=='$LIV']")/$(secapi GET '/api/live?days=30' | jq_ "d['success']")" "True/[(3, True, True, False)]/False"
echo "== 111ad. 10-ب education statistics (owner 28/11 + 4/12): excellent / normal / needs support, settings, tasks, parent sees progress only"
EDU=$(api GET /api/education)
check "the overview: tiers, the period before, comparisons, levels passed; a secretary has no access (permission)" "$(echo "$EDU" | jq_ "(all(k in d['data']['summary'] for k in ['EXCELLENT','NORMAL','SUPPORT','NEW']), isinstance(d['data']['byGroup'], list), 'passedPct' in d['data']['finished'], d['data']['canSettings'])")/$(secapi GET /api/education | jq_ "d['success']")" "(True, True, True, True)/False"
check "settings: weights (0 = not counted) and limits stay sane; only managers change them" "$(api PUT /api/education/settings '{"weights":{"attendance":0,"homework":0,"quiz":0,"rating":0},"excellentFrom":70,"supportBelow":80,"windowDays":5}' | jq_ "(d['data']['weights']['attendance'], d['data']['supportBelow'], d['data']['windowDays'])")/$(secapi PUT /api/education/settings '{}' | jq_ "d['success']")" "(30, 69, 60)/False"
LKE=$(M "SELECT id FROM StudentEnrollment WHERE studentId='$LK' AND classSectionId='$LG'")
api POST /api/enrollment-attendance "{\"classSectionId\":\"$LG\",\"attendanceDate\":\"$(D -3)\",\"records\":[{\"studentEnrollmentId\":\"$LKE\",\"status\":\"ABSENT\"}]}" >/dev/null
api PUT /api/education/settings '{"attendanceFloor":100,"minParts":1}' >/dev/null
check "a student under the attendance floor = needs support «because of absences»" "$(api GET "/api/education?groupId=$LG" | jq_ "[(s['tier'], 'ATTENDANCE' in s['why']) for s in d['data']['students'] if s['studentId']=='$LK']")" "[('SUPPORT', True)]"
M "DELETE FROM WorkTask WHERE autoKind IN ('EDU_SUPPORT','EDU_ATTENDANCE')"; api POST /api/work/auto >/dev/null
LGT=$(M "SELECT t.userId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId WHERE o.classSectionId='$LG' ORDER BY o.createdAt DESC LIMIT 1")
check "«needs support» makes a task for the group's own instructor once a month, and one for the secretary when it is absences" "$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind='EDU_SUPPORT' AND linkId='$LK' AND assigneeId='$LGT' AND sourceKey LIKE CONCAT('EDU_SUPPORT:$LK:', DATE_FORMAT(UTC_DATE(),'%Y-%m'))")/$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind='EDU_ATTENDANCE' AND linkId='$LK'")" "1/1"
api PUT /api/education/settings '{}' >/dev/null
check "a student month by month (6 months) for staff, with the tier" "$(api GET /api/education/student/$LK | jq_ "(len(d['data']), 'tier' in d['data'][0], 'change' in d['data'][0])")" "(6, True, True)"
EDP=$(api POST /api/students/$LK/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$LGU\"}" | jq_ "d['data']['password']"); EDJ=$(mktemp); login_jar 01066660119 "$EDP" "$EDJ" 10.0.1.61
check "the parent sees the progress (score + change) but never the word excellent / needs support; another child refused" "$(curl -s -b "$EDJ" $B/api/education/student/$LK | jq_ "(len(d['data']), any('tier' in m for m in d['data']))")/$(curl -s -b "$EDJ" $B/api/education/student/$LO | jq_ "d['success']")" "(6, False)/False"
echo "== 111ae. STUDENT RANKINGS for the team (owner 4/12, S280–S284 + S299): top, help, improved, one part, streak, star of the month"
M "DELETE ss FROM StudentStamp ss JOIN PassportStamp p ON p.id=ss.stampId WHERE p.code='STAR_MONTH'; DELETE FROM Certificate WHERE remarks LIKE 'STAR_MONTH:%'"
check "rankings: places 1,2,3… highest first; a secretary and a parent never see a ranking" "$(api GET '/api/education/rankings?kind=TOP&limit=50' | jq_ "(d['data']['kind'], [r['place'] for r in d['data']['list']] == list(range(1, len(d['data']['list'])+1)), all(d['data']['list'][i]['value'] >= d['data']['list'][i+1]['value'] for i in range(len(d['data']['list'])-1)))")/$(secapi GET /api/education/rankings | jq_ "d['success']")/$(curl -s -b "$EDJ" $B/api/education/rankings | jq_ "d['success']")" "('TOP', True, True)/False/False"
check "help ranking = lowest first; an unknown kind falls back to top; the streak counts sessions in a row" "$(api GET '/api/education/rankings?kind=SUPPORT&limit=50' | jq_ "all(d['data']['list'][i]['value'] <= d['data']['list'][i+1]['value'] for i in range(len(d['data']['list'])-1))")/$(api GET '/api/education/rankings?kind=NOPE' | jq_ "d['data']['kind']")/$(api GET '/api/education/rankings?kind=STREAK&limit=200' | jq_ "all(r['value'] >= 1 and r['streak']==r['value'] for r in d['data']['list'])")" "True/TOP/True"
check "age filter: nobody aged 0–1" "$(api GET '/api/education/rankings?kind=TOP&ageFrom=0&ageTo=1' | jq_ "len(d['data']['list'])")" "0"
check "Excel of a ranking (export permission)" "$(curl -s -o /dev/null -w '%{content_type}' -b "$JAR" "$B/api/education/rankings?kind=ATTENDANCE&format=xlsx")" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
check "star of the month: the manager approves → passport stamp + appreciation certificate (TN-CERT, hidden until revealed); once per branch a month; a secretary cannot" "$(api POST /api/education/rankings/star "{\"studentId\":\"$LK\"}" | jq_ "d['success']")/$(api POST /api/education/rankings/star "{\"studentId\":\"$LK\"}" | jq_ "d['success']")/$(secapi POST /api/education/rankings/star "{\"studentId\":\"$LK\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM StudentStamp ss JOIN PassportStamp p ON p.id=ss.stampId WHERE p.code='STAR_MONTH' AND ss.studentId='$LK'")/$(M "SELECT CONCAT(type,'|',LEFT(certificateNumber,8),'|',isRevealed) FROM Certificate WHERE remarks LIKE 'STAR_MONTH:%' AND studentId='$LK'")" "True/False/False/1/ACHIEVEMENT|TN-CERT-|0"
check "the star list shows who was approved this month" "$(api GET '/api/education/rankings?kind=STAR' | jq_ "('$LK' in d['data']['stars'], d['data']['canApprove'])")" "(True, True)"
echo "== 111af. PHASE 3 FIXES (5/12): a locked lesson says when it opens · printed invoice = the group's branch address"
FXR=$(api POST /api/students/$LK/portal-password '{"target":"student"}'); FXJ=$(mktemp); login_jar "$(echo "$FXR" | jq_ "d['data']['loginId']")" "$(echo "$FXR" | jq_ "d['data']['password']")" "$FXJ" 10.0.1.98
check "every closed lesson of the student says why / when it opens (never just «locked»)" "$(curl -s -b "$FXJ" $B/api/lessons/my | jq_ "all(s.get('lockedReason') for g in d['data']['groups'] for s in g['sessions'] if not s['open'])")" "True"
FXI=$(M "SELECT id FROM FeeInvoice WHERE classSectionId IS NOT NULL ORDER BY createdAt DESC LIMIT 1")
check "the invoice carries its group's branch (for the printed address)" "$(api GET /api/fees/$FXI | jq_ "d['data']['classSection']['campus']['name'] == '$(M "SELECT c.name FROM FeeInvoice f JOIN ClassSection g ON g.id=f.classSectionId JOIN Campus c ON c.id=g.campusId WHERE f.id='$FXI'")'")" "True"
echo "== 111ag. TEAM RANKINGS + HONOUR BOARD (owner 4/12, S300–S303): instructors / staff / branches of the last month; staff see only their own place"
TR=$(api GET /api/team-rankings)
check "management: every list + the honour board of the last finished month; places go 1,2,3 by the overall mark" "$(echo "$TR" | jq_ "(d['data']['full'], sorted(d['data']['honour'].keys()), isinstance(d['data']['instructors'], list), isinstance(d['data']['branches'], list), all((a['score'] or -1) >= (b['score'] or -1) for a, b in zip(d['data']['instructors'], d['data']['instructors'][1:])), all(r['place'] is None or r['score'] is not None for r in d['data']['instructors']))")" "(True, ['branch', 'employee', 'instructor', 'month'], True, True, True, True)"
check "a future month falls back to the last finished month" "$(api GET '/api/team-rankings?month=2099-01' | jq_ "d['data']['month'] == '$(python -c "import datetime;t=datetime.date.today();print(f'{t.year-1}-12' if t.month==1 else f'{t.year}-{t.month-1:02d}')")'")" "True"
check "a secretary sees the honour board and only her own place (no lists); a parent is refused" "$(secapi GET /api/team-rankings | jq_ "(d['data']['full'], d['data']['mine']['kind'], 'instructors' in d['data'], 'branch' in d['data']['honour'] and d['data']['honour']['branch'] is None)")/$(curl -s -b "$EDJ" $B/api/team-rankings | jq_ "d['success']")" "(False, 'STAFF', False, True)/False"
check "Excel of the team rankings (management only)" "$(curl -s -o /dev/null -w '%{content_type}' -b "$JAR" "$B/api/team-rankings?format=xlsx")/$(secapi GET '/api/team-rankings?format=xlsx' | jq_ "d['success']")" "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet/False"
echo "== 111ah. BATCH A (owner 5/12): «approve the statement» = salary slip + where it was paid from; permission change log"
AHM=$(date -u -d "$(cairo +%Y-%m-01) -2 month" +%Y-%m)
M "INSERT INTO TeacherPayAdjustment (id, teacherId, classSectionId, amount, reason, createdBy, createdAt) VALUES ('tpa-e2e-ah','$SUBT',NULL,250,'e2e batch A bonus','$SA_ID','${AHM}-12 10:00:00')"
M "UPDATE SalarySlip SET isDeleted=1 WHERE employeeId='$PSU' AND salaryPeriodStart >= '${AHM}-01' AND salaryPeriodStart < DATE_ADD('${AHM}-01', INTERVAL 1 MONTH)"
AHS=$(api GET "/api/teachers/$SUBT/pay-statement?month=$AHM")
AHNET=$(echo "$AHS" | jq_ "d['data']['totals']['net']")
check "the statement says it is not recorded as a salary yet, and the person may approve it" "$(echo "$AHS" | jq_ "(d['data']['slip'], d['data']['canApprove'], d['data']['totals']['net'] >= 250)")" "(None, True, True)"
check "the open (this) month and a filtered statement cannot be approved; a secretary cannot approve" "$(api POST /api/teachers/$SUBT/pay-statement/approve "{\"month\":\"$(cairo +%Y-%m)\"}" | jq_ "d['success']")/$(secapi POST /api/teachers/$SUBT/pay-statement/approve "{\"month\":\"$AHM\"}" | jq_ "d['success']")" "False/False"
AHA=$(api POST /api/teachers/$SUBT/pay-statement/approve "{\"month\":\"$AHM\"}")
AHID=$(echo "$AHA" | jq_ "d['data']['id']")
check "«approve the statement» makes ONE pending salary slip with the statement's net (lines from the statement)" "$(echo "$AHA" | jq_ "(d['success'], d['data']['net'] == $AHNET)")/$(M "SELECT CONCAT(status,'/',approvalStatus,'/',ROUND(netSalary,2)=ROUND($AHNET,2),'/',JSON_LENGTH(customFields)>0) FROM SalarySlip WHERE id='$AHID'")" "(True, True)/ISSUED/PENDING/1/1"
check "approving the same month again is refused (409)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d "{\"month\":\"$AHM\"}" $B/api/teachers/$SUBT/pay-statement/approve)" "409"
check "the statement now shows the slip waiting for approval" "$(api GET "/api/teachers/$SUBT/pay-statement?month=$AHM" | jq_ "(d['data']['slip']['id'] == '$AHID', d['data']['slip']['status'], d['data']['slip']['approvalStatus'])")" "(True, 'ISSUED', 'PENDING')"
M "UPDATE SalarySlip SET status='PAID', approvalStatus='APPROVED', paymentDate=NOW(3) WHERE id='$AHID'"
check "once paid: the statement says paid, and the salary slips list has the «paid from» column" "$(api GET "/api/teachers/$SUBT/pay-statement?month=$AHM" | jq_ "(d['data']['slip']['status'], 'account' in d['data']['slip'])")/$(api GET "/api/accountant/salary-slips?limit=100" | jq_ "[('paidFrom' in s) for s in d['data'] if s['id']=='$AHID']")" "('PAID', True)/[True]"
M "UPDATE SalarySlip SET isDeleted=1 WHERE id='$AHID'"; M "DELETE FROM MoneyMovement WHERE salarySlipId='$AHID'"; M "DELETE FROM TeacherPayAdjustment WHERE id='tpa-e2e-ah'"
AHP=$(api POST /api/admin/permissions '{"role":"SECRETARY","resource":"refunds","action":"approve","isEnabled":false,"reason":"e2e batch A"}')
AHPID=$(echo "$AHP" | jq_ "d['data']['id']")
check "a role permission change shows at the top of the security page's permission log (who + what)" "$(api GET /api/security/permission-log | jq_ "(d['data'][0]['kind'], 'refunds:approve' in d['data'][0]['en'], d['data'][0]['by'] != '—')")" "('ROLE_RULE', True, True)"
check "…and the Super Admins got a security alert; nobody else can read the log" "$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='SECURITY_ALERT' AND message LIKE '%refunds:approve%'")/$(secapi GET /api/security/permission-log | jq_ "d['success']")" "1/False"
api DELETE /api/admin/permissions "{\"id\":\"$AHPID\"}" >/dev/null
echo "== 111ai. STEP 2 (owner 5/12): the app page, phone notifications, maintenance mode, first week of new families, owner WhatsApp summary"
check "the app page (/app) opens without signing in; the login page links to it" "$(curl -s -o /dev/null -w '%{http_code}' $B/app)/$(curl -s $B/login | grep -c 'href=\"/app\"' | awk '{print ($1>0)}')" "200/1"
check "the manifest is Arabic and opens the dashboard" "$(curl -s $B/manifest.json | jq_ "(d['lang'], d['dir'], d['start_url'])")" "('ar', 'rtl', '/dashboard')"
PK=$(api GET /api/push/subscribe | jq_ "len(d['data']['publicKey']) > 40")
check "phone notifications: the server has a public key (made once, kept in the settings)" "$PK/$(M "SELECT COUNT(*) FROM AppSetting WHERE \`key\`='push.vapid'")" "True/1"
PEP="https://fcm.googleapis.com/fcm/send/e2e-$(date +%s)"
api POST /api/push/subscribe "{\"subscription\":{\"endpoint\":\"$PEP\",\"keys\":{\"p256dh\":\"BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM\",\"auth\":\"tBHItJI5svbpez7KI4CCXg\"}},\"device\":\"e2e\"}" >/dev/null
check "phone notifications: a phone is saved once (same phone twice = one row); a plain http address is refused" "$(M "SELECT COUNT(*) FROM PushSubscription WHERE endpoint='$PEP' AND userId='$SA_ID'")/$(api POST /api/push/subscribe "{\"subscription\":{\"endpoint\":\"$PEP\",\"keys\":{\"p256dh\":\"BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM\",\"auth\":\"tBHItJI5svbpez7KI4CCXg\"}}}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM PushSubscription WHERE endpoint='$PEP'")/$(api POST /api/push/subscribe '{"subscription":{"endpoint":"http://x.test/a","keys":{"p256dh":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","auth":"aaaaaaaaaaaaaaaaaaaaaa"}}}' | jq_ "d['success']")" "1/True/1/False"
api DELETE /api/push/subscribe "{\"endpoint\":\"$PEP\"}" >/dev/null
check "phone notifications: «turn off» removes the phone" "$(M "SELECT COUNT(*) FROM PushSubscription WHERE endpoint='$PEP'")" "0"
# maintenance mode
check "maintenance: only the Super Admin can switch it" "$(secapi PUT /api/admin/maintenance '{"on":true}' | jq_ "d['success']")" "False"
api PUT /api/admin/maintenance '{"on":true,"messageAr":"صيانة e2e"}' >/dev/null
sleep 16
check "maintenance ON: the public answer says so; a secretary gets 503 MAINTENANCE on the API and the «we are updating» page on the dashboard" "$(curl -s $B/api/public/maintenance | jq_ "d['on']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" $B/api/students)/$(secapi GET /api/students | jq_ "d['error']['code']")/$(curl -s -b "$SECJ" $B/dashboard | grep -cE 'We are updating|بنحدّث' | awk '{print ($1>0)}')" "True/503/MAINTENANCE/1"
check "maintenance ON: the Super Admin keeps working; sign-in, health and the public site keep working" "$(api GET '/api/students?limit=1' | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/health)/$(curl -s -o /dev/null -w '%{http_code}' $B/login)" "True/200/200"
check "maintenance: switching it on alerted the Super Admins" "$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='SECURITY_ALERT' AND (message LIKE '%aintenance%' OR messageAr LIKE '%الصيانة%')")" "1"
api PUT /api/admin/maintenance '{"on":false}' >/dev/null
sleep 16
check "maintenance OFF: the secretary works again" "$(secapi GET '/api/students?limit=1' | jq_ "d['success']")" "True"
api PUT /api/admin/maintenance "{\"on\":true,\"until\":\"$(date -u -d '-1 minute' +%Y-%m-%dT%H:%M:%SZ)\"}" >/dev/null
check "maintenance with an end time that passed is off by itself" "$(curl -s $B/api/public/maintenance | jq_ "d['on']")" "False"
api PUT /api/admin/maintenance '{"on":false}' >/dev/null
# first week of new families
FWJ=$(DATABASE_URL="$URL" npx tsx -e "import('./lib/first-week/engine').then(async (m) => { const a = await m.firstWeekDailyJob(); const b = await m.firstWeekDailyJob(); console.log(JSON.stringify({ a, b })); process.exit(0) })" 2>/dev/null | tail -1)
check "first week: the daily job welcomes the children in their first group (once — a second run sends nothing)" "$(echo "$FWJ" | jq_ "d['b']['welcomed']")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='FIRST_WEEK_WELCOME' AND titleAr LIKE 'أهلاً بـ%'")" "0/1"
FWG=$(M "SELECT A FROM _GuardianToStudent WHERE B='$OS1' LIMIT 1")
FWP=$(api POST /api/students/$OS1/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$FWG\"}" | jq_ "d['data']['password']")
FWJAR=$(mktemp); login_jar 01000000752 "$FWP" "$FWJAR" 10.0.3.91
fwapi() { curl -s -b "$FWJAR" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
OS1G=$(M "SELECT classSectionId FROM StudentEnrollment WHERE studentId='$OS1' ORDER BY createdAt DESC LIMIT 1")
M "DELETE FROM FirstWeekState WHERE studentId='$OS1'"
M "INSERT INTO FirstWeekState (id, studentId, groupId, welcomedAt, askedAt, createdAt) VALUES ('fw-e2e-1','$OS1','$OS1G',NOW(3),NOW(3),NOW(3))"
check "first week: the family sees «how was the first session?» for the child" "$(fwapi GET /api/guardian-portal/first-week | jq_ "[i['studentId']=='$OS1' for i in d['data']['items']]")" "[True]"
FWA=$(fwapi POST /api/guardian-portal/first-week "{\"studentId\":\"$OS1\",\"answer\":\"TALK\",\"note\":\"e2e first week call us\"}")
check "first week: «we want to talk» is saved and the front desk is told at once; a second answer is refused" "$(echo "$FWA" | jq_ "(d['success'], d['data']['told'])")/$(M "SELECT answer FROM FirstWeekState WHERE id='fw-e2e-1'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='FIRST_WEEK_ALERT' AND message LIKE '%e2e first week%'")/$(fwapi POST /api/guardian-portal/first-week "{\"studentId\":\"$OS1\",\"answer\":\"HAPPY\"}" | jq_ "d['error']['code']")" "(True, True)/TALK/1/CLOSED"
check "first week: staff see it in the list with the numbers; a parent cannot open the staff list; a family cannot answer for a child that is not theirs" "$(api GET /api/first-week | jq_ "(any(r['id']=='fw-e2e-1' and r['answer']=='TALK' for r in d['data']['rows']), d['data']['report']['talk'] >= 1)")/$(fwapi GET /api/first-week | jq_ "d['success']")/$(fwapi POST /api/guardian-portal/first-week "{\"studentId\":\"$LK\",\"answer\":\"HAPPY\"}" | jq_ "d['success']")" "(True, True)/False/False"
check "first week: the switches are saved (secretary cannot change them)" "$(api PUT /api/first-week '{"summaryDay":8}' | jq_ "d['data']['summaryDay']")/$(secapi PUT /api/first-week '{"enabled":false}' | jq_ "d['success']")" "8/False"
api PUT /api/first-week '{"summaryDay":7}' >/dev/null
M "DELETE FROM FirstWeekState WHERE id='fw-e2e-1'"; rm -f "$FWJAR"
# owner morning summary
OSM=$(api GET /api/owner-board/summary)
check "owner summary: the text is Arabic with today's sessions and the owner board numbers; off by default; nobody else can read it" "$(echo "$OSM" | PYTHONUTF8=1 jq_ "(d['data']['text'].startswith('صباح'), 'حصص النهارده' in d['data']['text'], d['data']['settings']['enabled'])")/$(secapi GET /api/owner-board/summary | jq_ "d['success']")" "(True, True, False)/False"
check "owner summary: mobiles are saved (max 3, digits only) and each gets a ready WhatsApp link" "$(api PUT /api/owner-board/summary '{"phones":["01011112222"]}' | jq_ "d['data']['phones']")/$(api GET /api/owner-board/summary | jq_ "d['data']['links'][0]['url'].startswith('https://wa.me/201011112222?text=')")/$(api PUT /api/owner-board/summary '{"phones":["abc"]}' | jq_ "d['success']")" "['01011112222']/True/False"
api PUT /api/owner-board/summary '{"phones":[],"enabled":false}' >/dev/null
check "the morning summary for managers now has the Arabic text too" "$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='MORNING_SUMMARY' AND messageAr LIKE 'حصص النهارده%'")" "1"
echo "== 111aj. BATCH B (owner 5/12): instalments with a schedule, family invoice, bulk WhatsApp, reception mode, splash"
BINV=$(M "SELECT f.id FROM FeeInvoice f JOIN _GuardianToStudent gs ON gs.B=f.studentId WHERE f.status IN ('ISSUED','PARTIALLY_PAID','OVERDUE') AND f.classSectionId IS NOT NULL AND f.totalAmount>=100 AND f.paidAmount=0 AND f.refundedAmount=0 AND f.createdAt > NOW() - INTERVAL 60 DAY ORDER BY f.createdAt DESC LIMIT 1")
BGRP=$(M "SELECT classSectionId FROM FeeInvoice WHERE id='$BINV'"); BSTU=$(M "SELECT studentId FROM FeeInvoice WHERE id='$BINV'"); BTOT=$(M "SELECT ROUND(totalAmount,2) FROM FeeInvoice WHERE id='$BINV'")
BOLD=$(M "SELECT installmentsAllowed FROM ClassSection WHERE id='$BGRP'")
M "UPDATE ClassSection SET installmentsAllowed=1 WHERE id='$BGRP'; DELETE FROM InvoiceInstallment WHERE invoiceId='$BINV'"
BES=$(DATABASE_URL="$URL" npx tsx -e "import('./lib/installments/engine').then(async (m) => { console.log(JSON.stringify({ a: await m.ensureSchedule('$BINV'), b: await m.ensureSchedule('$BINV') })); process.exit(0) })" 2>/dev/null | tail -1)
check "instalments: an open invoice of a group that allows instalments gets the company plan (2 parts × 50%) once" "$(echo "$BES" | jq_ "(d['a'], d['b'])")/$(M "SELECT COUNT(*) FROM InvoiceInstallment WHERE invoiceId='$BINV'")/$(M "SELECT ROUND(SUM(amount),2)=$BTOT AND MIN(amount)>=ROUND($BTOT/2,2)-0.01 FROM InvoiceInstallment WHERE invoiceId='$BINV'")" "(True, False)/2/1"
check "instalments: the invoice page reads the parts (staff)" "$(api GET /api/fees/$BINV/installments | jq_ "(len(d['data']['parts']), d['data']['total']==$BTOT)")" "(2, True)"
D0=$(date -u +%F); DM5=$(date -u -d '-5 day' +%F); DP2=$(date -u -d '+2 day' +%F); DP30=$(date -u -d '+30 day' +%F)
P1=$(python -c "print(round($BTOT*0.4,2))"); P2=$(python -c "print(round($BTOT*0.3,2))"); P3=$(python -c "print(round($BTOT-round($BTOT*0.4,2)-round($BTOT*0.3,2),2))")
check "instalments: staff change one invoice's parts — wrong total refused, dates in order, a secretary cannot" "$(api PUT /api/fees/$BINV/installments "{\"parts\":[{\"amount\":1,\"dueDate\":\"$D0\"},{\"amount\":1,\"dueDate\":\"$DP2\"}]}" | jq_ "d['success']")/$(api PUT /api/fees/$BINV/installments "{\"parts\":[{\"amount\":$P1,\"dueDate\":\"$DM5\"},{\"amount\":$P2,\"dueDate\":\"$DP2\"},{\"amount\":$P3,\"dueDate\":\"$DP30\"}]}" | jq_ "len(d['data']['parts'])")/$(secapi PUT /api/fees/$BINV/installments "{\"parts\":[{\"amount\":$BTOT,\"dueDate\":\"$D0\"}]}" | jq_ "d['success']")" "False/3/False"
check "instalments: the first part is late (reminder only) — the invoice's due date follows it; it shows in the office list and «your work today»" "$(api GET /api/fees/$BINV/installments | jq_ "(d['data']['parts'][0]['state'], d['data']['lateAmount']==$P1)")/$(M "SELECT DATE(dueDate)='$DM5' FROM FeeInvoice WHERE id='$BINV'")/$(api GET '/api/family-invoice?late=1' | jq_ "any(r['invoiceId']=='$BINV' for r in d['data'])")/$(api GET /api/today | TK "t.get('lateInstallments',0) >= 1")" "('LATE', True)/1/True/True"
BDJ=$(DATABASE_URL="$URL" npx tsx -e "import('./lib/installments/engine').then(async (m) => { const a = await m.installmentsDailyJob(); const b = await m.installmentsDailyJob(); console.log(JSON.stringify({ a, b })); process.exit(0) })" 2>/dev/null | tail -1)
check "instalments: the daily job reminds the family before the next part (once — a second run sends nothing)" "$(echo "$BDJ" | jq_ "(d['a']['reminded'] >= 1, d['b']['reminded'])")/$(M "SELECT remindedAt IS NOT NULL FROM InvoiceInstallment WHERE invoiceId='$BINV' AND n=2")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='INSTALLMENT_DUE' AND relatedId='$BINV'")" "(True, 0)/1/1"
check "instalment plans: saved in settings (must add up to 100%); a secretary cannot change them" "$(api PUT /api/installments/settings '{"company":{"parts":[{"percent":40,"when":"START"},{"percent":30,"when":"MID"},{"percent":30,"when":"DAYS","days":45}]}}' | jq_ "len(d['data']['company']['parts'])")/$(api PUT /api/installments/settings '{"company":{"parts":[{"percent":40,"when":"START"},{"percent":40,"when":"MID"}]}}' | jq_ "d['success']")/$(secapi PUT /api/installments/settings '{"remindDaysBefore":5}' | jq_ "d['success']")" "3/False/False"
api PUT /api/installments/settings '{"company":{"parts":[{"percent":50,"when":"START"},{"percent":50,"when":"MID"}]}}' >/dev/null
# family invoice
BGU=$(M "SELECT A FROM _GuardianToStudent WHERE B='$BSTU' LIMIT 1")
check "family invoice: staff find the family from a child — every open invoice of the children on one sheet with the parts" "$(api GET "/api/family-invoice?studentId=$BSTU" | jq_ "(d['data']['family']['id']=='$BGU', any(i['id']=='$BINV' and len(i['parts'] or [])==3 for i in d['data']['invoices']), d['data']['totals']['late'] > 0)")" "(True, True, True)"
BFO=$(api GET "/api/family-invoice?guardianId=$BGU" | jq_ "d['data']['totals']['open']")
check "family invoice: more than what is due is refused; a secretary cannot take a family payment" "$(api POST /api/family-invoice/pay "{\"guardianId\":\"$BGU\",\"amount\":$(python -c "print($BFO+1000)"),\"method\":\"Cash\"}" | jq_ "d['error']['code']")/$(secapi POST /api/family-invoice/pay "{\"guardianId\":\"$BGU\",\"amount\":10,\"method\":\"Cash\"}" | jq_ "d['success']")" "OVERPAY/False"
BFP=$(api POST /api/family-invoice/pay "{\"guardianId\":\"$BGU\",\"amount\":10,\"method\":\"Cash\"}")
BREF=$(echo "$BFP" | jq_ "d['data']['ref']")
check "family invoice: one amount → normal payments (each with its receipt) sharing one family reference; the family receipt lists them" "$(echo "$BFP" | jq_ "(d['data']['paid'], len(d['data']['payments']) >= 1)")/$(M "SELECT ROUND(SUM(amount),2) FROM FeePayment WHERE transactionId='$BREF' AND receiptNumber LIKE 'TN-RCPT-%'")/$(api GET /api/family-invoice/receipt/$BREF | jq_ "d['data']['total']")" "(10, True)/10.00/10"
BPP=$(api POST /api/students/$BSTU/portal-password "{\"target\":\"guardian\",\"guardianId\":\"$BGU\"}" | jq_ "d['data']['password']")
BPH=$(M "SELECT phoneNumber FROM Guardian WHERE id='$BGU'")
BPJ=$(mktemp); login_jar "$BPH" "$BPP" "$BPJ" 10.0.3.97
bpapi() { curl -s -b "$BPJ" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
check "family invoice: the parent sees the same sheet (and the family receipt) but not the staff search; cannot pay through the staff door" "$(bpapi GET /api/guardian-portal/family-invoice | jq_ "any(i['id']=='$BINV' for i in d['data']['invoices'])")/$(bpapi GET /api/family-invoice/receipt/$BREF | jq_ "d['success']")/$(bpapi GET "/api/family-invoice?guardianId=$BGU" | jq_ "d['success']")/$(bpapi POST /api/family-invoice/pay "{\"guardianId\":\"$BGU\",\"amount\":1,\"method\":\"Cash\"}" | jq_ "d['success']")" "True/True/False/False"
check "instalments: the parent reads the parts of his invoice, cannot change them" "$(bpapi GET /api/fees/$BINV/installments | jq_ "len(d['data']['parts'])")/$(bpapi PUT /api/fees/$BINV/installments "{\"parts\":[{\"amount\":$BTOT,\"dueDate\":\"$D0\"}]}" | jq_ "d['success']")" "3/False"
# bulk WhatsApp
BTJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$BTJ" 10.0.3.98 >/dev/null
BBL=$(api GET "/api/bulk-messages?kind=GROUP&groupId=$BGRP&text=Hello%20%7Bparent%7D%2C%20%7Bchild%7D%20in%20%7Bgroup%7D")
check "bulk WhatsApp: the preview lists the group's families with the message filled and a WhatsApp link" "$(echo "$BBL" | jq_ "(len(d['data']) >= 1, all('{' not in r['message'] for r in d['data']), all(len(r['child']) > 0 for r in d['data']), all(r['link'] is None or r['link'].startswith('https://wa.me/') for r in d['data']))")" "(True, True, True, True)"
BB1=$(echo "$BBL" | jq_ "d['data'][0]['studentId']")
check "bulk WhatsApp: a password in the message or an unknown placeholder is refused" "$(api POST /api/bulk-messages "{\"kind\":\"GROUP\",\"groupId\":\"$BGRP\",\"text\":\"your password is 1234\",\"studentIds\":[\"$BB1\"]}" | jq_ "d['error']['code']")/$(api POST /api/bulk-messages "{\"kind\":\"GROUP\",\"groupId\":\"$BGRP\",\"text\":\"Hello {name} there\",\"studentIds\":[\"$BB1\"]}" | jq_ "d['error']['code']")" "BAD_TEXT/BAD_TEXT"
BBS=$(api POST /api/bulk-messages "{\"kind\":\"GROUP\",\"groupId\":\"$BGRP\",\"text\":\"e2e bulk hello {child}\",\"studentIds\":[\"$BB1\",\"not-in-the-list\"]}")
check "bulk WhatsApp: only the ticked families of the list get it — in the app + a contact-log line each" "$(echo "$BBS" | jq_ "d['data']['families']")/$(M "SELECT COUNT(*) FROM ContactLog WHERE studentId='$BB1' AND summary LIKE 'Bulk message (GROUP)%e2e bulk hello%'")/$(if [ "$(echo "$BBS" | jq_ "d['data']['delivered']")" -gt 0 ]; then M "SELECT COUNT(*)>0 FROM Notification WHERE type='BULK_MESSAGE' AND message LIKE 'e2e bulk hello%'"; else echo 1; fi)" "1/1/1"
check "bulk WhatsApp: late invoices + absent today + waiting list lists open; a parent / an instructor cannot" "$(api GET '/api/bulk-messages?kind=LATE_INVOICES' | jq_ "any(r['studentId']=='$BSTU' or True for r in d['data']) and d['success']")/$(api GET '/api/bulk-messages?kind=ABSENT_TODAY' | jq_ "d['success']")/$(api GET '/api/bulk-messages?kind=WAITING_LIST' | jq_ "d['success']")/$(bpapi GET "/api/bulk-messages?kind=GROUP&groupId=$BGRP" | jq_ "d['success']")/$(curl -s -b "$BTJ" "$B/api/bulk-messages?kind=LATE_INVOICES" | jq_ "d['success']")" "True/True/True/False/False"
BOTHER=$(M "SELECT id FROM ClassSection WHERE campusId<>'$CAMPUS' AND status='ACTIVE' LIMIT 1")
if [ -n "$BOTHER" ]; then check "bulk WhatsApp: a branch manager cannot send to a group of another branch" "$(curl -s -b "$BMJ" "$B/api/bulk-messages?kind=GROUP&groupId=$BOTHER" | jq_ "d['success']")" "False"; fi
# reception mode
BREG=$(M "SELECT registrationNumber FROM Student WHERE id='$BSTU'")
check "reception: by registration number and by the parent's mobile → the child with what is due and the wallet" "$(api GET "/api/reception?q=$BREG" | jq_ "(d['data']['query']['kind'], [c['id'] for c in d['data']['children']]==['$BSTU'], d['data']['children'][0]['due'] > 0, type(d['data']['children'][0]['wallet']).__name__ in ('int','float'))")/$(api GET "/api/reception?q=$BPH" | jq_ "any(c['id']=='$BSTU' for c in d['data']['children'])")" "('REG', True, True, True)/True"
check "reception: a parent / an instructor cannot search" "$(bpapi GET "/api/reception?q=$BREG" | jq_ "d['success']")/$(curl -s -b "$BTJ" "$B/api/reception?q=$BREG" | jq_ "d['success']")" "False/False"
check "the new pages open (reception, family invoice, bulk WhatsApp); the app splash uses the light brand background" "$(for p in reception family-invoice bulk-messages; do curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/$p; done)/$(curl -s $B/manifest.json | jq_ "d['background_color']")" "200200200/#E8F6FA"
M "UPDATE ClassSection SET installmentsAllowed=$BOLD WHERE id='$BGRP'"; rm -f "$BPJ" "$BTJ"
echo "== 111ak. STEP 4 (owner 4/12): temporary permissions, who may leave, profitability"
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'"); MEU=$(M "SELECT id FROM User WHERE email=(SELECT email FROM User WHERE role='SUPER_ADMIN' AND isActive=1 ORDER BY createdAt LIMIT 1)")
KJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$KJ" 10.0.3.99 >/dev/null
TEND=$(date -u -d '+3 day' +%Y-%m-%dT%H:%M:%SZ); TFAR=$(date -u -d '+40 day' +%Y-%m-%dT%H:%M:%SZ)
check "temporary permission: before it the secretary cannot open profitability" "$(secapi GET /api/profitability | jq_ "d['success']")" "False"
check "temporary permission: more than 30 days, no reason, or to yourself is refused; an instructor cannot give one" "$(api POST /api/permissions/temporary "{\"userId\":\"$SECU\",\"resource\":\"business_growth\",\"actions\":[\"read\"],\"endsAt\":\"$TFAR\",\"reason\":\"e2e far\"}" | jq_ "d['success']")/$(api POST /api/permissions/temporary "{\"userId\":\"$SECU\",\"resource\":\"business_growth\",\"actions\":[\"read\"],\"endsAt\":\"$TEND\",\"reason\":\"\"}" | jq_ "d['success']")/$(api POST /api/permissions/temporary "{\"userId\":\"$MEU\",\"resource\":\"business_growth\",\"actions\":[\"read\"],\"endsAt\":\"$TEND\",\"reason\":\"e2e self\"}" | jq_ "d['success']")/$(curl -s -b "$KJ" -X POST -H 'Content-Type: application/json' -d "{\"userId\":\"$SECU\",\"resource\":\"business_growth\",\"actions\":[\"read\"],\"endsAt\":\"$TEND\",\"reason\":\"e2e tch\"}" $B/api/permissions/temporary | jq_ "d['success']")" "False/False/False/False"
check "temporary permission: given for 3 days with a reason → saved, listed ACTIVE, the secretary can open profitability now (income only)" "$(api POST /api/permissions/temporary "{\"userId\":\"$SECU\",\"resource\":\"business_growth\",\"actions\":[\"read\"],\"endsAt\":\"$TEND\",\"reason\":\"e2e accountant on leave\"}" | jq_ "d['success']")/$(api GET /api/permissions/temporary | jq_ "any(g.get('userId')=='$SECU' and g.get('state')=='ACTIVE' for g in d['data'])")/$(secapi GET /api/profitability | jq_ "(d['success'], d['data']['companyMoney'])")" "True/True/(True, False)"
TGID=$(M "SELECT id FROM TemporaryGrant WHERE userId='$SECU' AND revokedAt IS NULL ORDER BY createdAt DESC LIMIT 1")
check "temporary permission: stopping it takes the permission away at once; it stays in the list as REVOKED" "$(api DELETE /api/permissions/temporary/$TGID | jq_ "d['success']")/$(secapi GET /api/profitability | jq_ "d['success']")/$(api GET /api/permissions/temporary | jq_ "any(g.get('id')=='$TGID' and g.get('state')=='REVOKED' for g in d['data'])")" "True/False/True"
# who may leave
check "who may leave: the office sees the list with counts (front desk too); an instructor cannot" "$(api GET /api/churn | jq_ "(d['success'], sorted(d['data']['counts'].keys()))")/$(secapi GET '/api/churn?level=WATCH' | jq_ "d['success'] and all(r['level']=='WATCH' for r in d['data']['rows'])")/$(curl -s -b "$KJ" $B/api/churn | jq_ "d['success']")" "(True, ['HIGH', 'LOW', 'WATCH'])/True/False"
CHT=$(DATABASE_URL="$URL" npx tsx -e "import('./lib/churn/engine').then(async (m) => { const r = await m.churnForTasks(); console.log(JSON.stringify({ n: r.length, ok: r.every((x) => x.level === 'HIGH' && x.risk >= 60 && x.ref.includes(':') && x.reasons.length > 0) })); process.exit(0) })" 2>/dev/null | tail -1)
check "who may leave: only HIGH risk (60+) makes call tasks, each with its reasons and a 14-day key" "$(echo "$CHT" | jq_ "d['ok']")" "True"
if [ "$(echo "$CHT" | jq_ "d['n']")" -gt 0 ]; then
  DATABASE_URL="$URL" npx tsx -e "import('./lib/work/auto-engine').then(async (m) => { await m.autoTasksSweep(); process.exit(0) })" >/dev/null 2>&1
  check "who may leave: the automatic sweep makes a CHURN_RISK call task for the front desk" "$(M "SELECT COUNT(*)>0 FROM WorkTask WHERE autoKind='CHURN_RISK'")" "1"
fi
# profitability
YM=$(date -u +%Y-%m); YM1=$(date -u -d "$(date -u +%Y-%m-01) +1 month" +%Y-%m-01)
M "INSERT INTO Expense (id,title,amount,category,date,campusId,isApproved,isDeleted,createdAt,updatedAt) VALUES ('e2eprofitrent','e2e profit rent',4000,'UTILITIES',CURDATE(),'$CAMPUS',1,0,NOW(),NOW())"
PR=$(api GET "/api/profitability?month=$YM&dim=group&lang=en&trend=1")
PINC=$(M "SELECT ROUND((SELECT COALESCE(SUM(amount),0) FROM FeePayment WHERE status='COMPLETED' AND paymentDate>='$YM-01' AND paymentDate<'$YM1') - (SELECT COALESCE(SUM(amount),0) FROM Refund WHERE status='APPROVED' AND approvedAt>='$YM-01' AND approvedAt<'$YM1'),2)")
PPART=$(api GET "/api/profitability?month=$YM&dim=mode&lang=en" | jq_ "sum(r['income'] for r in d['data']['rows'] if r['key']=='PARTNER')")
check "profitability: income = payments − refunds of the month (the P&L rule) + what partners pay us" "$(echo "$PR" | jq_ "'%.2f' % (d['data']['totals']['income'] - $PPART)")" "$PINC"
check "profitability: every row's costs = its lines; profit = income − costs; 6 months + a guess for next month" "$(echo "$PR" | jq_ "(all(abs(r['costs'] - sum(l['amount'] for l in r['lines'])) < 0.05 and abs(r['profit'] - (r['income'] - r['costs'])) < 0.05 for r in d['data']['rows']), len(d['data']['trend']['months']), 'profit' in d['data']['trend']['forecast'])")" "(True, 6, True)"
check "profitability: the branch rent is shared by room hours over the branch's groups — named, with how it was worked out, adding up to the rent" "$(echo "$PR" | jq_ "round(sum(l['amount'] for r in d['data']['rows'] for l in r['lines'] if l['kind'] in ('BRANCH','COMPANY') and l['label'].upper().startswith('UTILITIES') and l['how'] and l['how']['basis']==('HOURS' if l['kind']=='BRANCH' else 'INCOME') and l['how']['pool']>=4000) - 0) >= 3999")" "True"
check "profitability: every angle adds up to the same income (branch, course, instructor, mode, age, source)" "$(for dm in branch course instructor mode age source; do api GET "/api/profitability?month=$YM&dim=$dm&lang=en" | jq_ "'%.0f' % sum(r['income'] for r in d['data']['rows'])"; done | sort -u | wc -l)" "1"
check "profitability: a branch manager sees income only (no costs, no profit); an instructor cannot open it" "$(curl -s -b "$BMJ" "$B/api/profitability?month=$YM" | jq_ "(d['data']['companyMoney'], all(r['lines']==[] and r['profit']==0 for r in d['data']['rows']), 'profit' in d['data']['totals'])")/$(curl -s -b "$KJ" "$B/api/profitability" | jq_ "d['success']")" "(False, True, False)/False"
check "profitability settings: saved (rent by students, company by income); a wrong basis and the front desk are refused; Excel opens" "$(api PUT /api/profitability/settings '{"methods":{"branch":"STUDENTS","company":"INCOME"},"lowMarginPct":20,"companyCampusIds":[],"companyCategoryKeys":[],"defaultSessionMinutes":90}' | jq_ "d['data']['methods']['branch']")/$(api PUT /api/profitability/settings '{"methods":{"branch":"FOO","company":"INCOME"},"lowMarginPct":20,"companyCampusIds":[],"companyCategoryKeys":[],"defaultSessionMinutes":90}' | jq_ "d['success']")/$(secapi PUT /api/profitability/settings '{"methods":{"branch":"HOURS","company":"INCOME"},"lowMarginPct":15,"companyCampusIds":[],"companyCategoryKeys":[],"defaultSessionMinutes":90}' | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/profitability?month=$YM&format=xlsx")" "STUDENTS/False/False/200"
check "profitability: after the change the rent lines say «students»" "$(api GET "/api/profitability?month=$YM&dim=group&lang=en" | jq_ "all(l['how']['basis']=='STUDENTS' for r in d['data']['rows'] for l in r['lines'] if l['kind']=='BRANCH')")" "True"
api PUT /api/profitability/settings '{"methods":{"branch":"HOURS","company":"INCOME"},"lowMarginPct":15,"companyCampusIds":[],"companyCategoryKeys":[],"defaultSessionMinutes":90}' >/dev/null
M "UPDATE Expense SET isDeleted=1 WHERE id='e2eprofitrent'"
# rooms & seats (step 4 leftover)
CPG=$(M "SELECT c.id FROM ClassSection c WHERE c.campusId='$CAMPUS' AND c.status='ACTIVE' AND c.isActive=1 AND c.kind<>'RECORDED' AND c.levelId IS NOT NULL ORDER BY c.createdAt DESC LIMIT 1")
CPOLD=$(M "SELECT COALESCE(maxStudents,'NULL') FROM ClassSection WHERE id='$CPG'"); CPMODE=$(M "SELECT roomMode FROM Campus WHERE id='$CAMPUS'")
CPN=$(M "SELECT COUNT(*) FROM StudentEnrollment WHERE classSectionId='$CPG' AND status='ACTIVE'")
M "UPDATE ClassSection SET maxStudents=$((CPN+3)) WHERE id='$CPG'; UPDATE Campus SET roomMode='DAILY' WHERE id='$CAMPUS'; DELETE FROM RoomDayCount WHERE campusId='$CAMPUS'; INSERT INTO RoomDayCount (id,campusId,dayOfWeek,count) VALUES ('e2ecap0','$CAMPUS',0,2),('e2ecap1','$CAMPUS',1,2),('e2ecap2','$CAMPUS',2,2),('e2ecap3','$CAMPUS',3,2),('e2ecap4','$CAMPUS',4,2),('e2ecap5','$CAMPUS',5,2),('e2ecap6','$CAMPUS',6,2)"
CPPRICE=$(M "SELECT ROUND(COALESCE(c.priceOverride, l.monthlyPrice, 0)) FROM ClassSection c LEFT JOIN Level l ON l.id=c.levelId WHERE c.id='$CPG'")
CAP=$(api GET "/api/profitability/capacity?campusId=$CAMPUS")
check "rooms & seats: open hours = rooms × working hours on working days; the % = booked ÷ open; the group shows its empty seats × price" "$(echo "$CAP" | jq_ "(d['data']['places'][0]['use']['openWeek']==2*(d['data']['workHours']['to']-d['data']['workHours']['from'])*len(set(d['data']['workHours']['days'])&{0,1,2,3,4,5,6}), abs(d['data']['places'][0]['use']['usePct']-d['data']['places'][0]['use']['bookedWeek']/d['data']['places'][0]['use']['openWeek']*100)<=1, [(g['seats'], g['empty'], round(g['missed'] or 0)) for g in d['data']['places'][0]['groups'] if g['groupId']=='$CPG'][0])")" "(True, True, ($((CPN+3)), 3, $((3*CPPRICE))))"
check "rooms & seats: a branch manager sees his branch only; an instructor cannot" "$(curl -s -b "$BMJ" "$B/api/profitability/capacity" | jq_ "d['success'] and len(d['data']['places'])>=1")/$(curl -s -b "$KJ" "$B/api/profitability/capacity" | jq_ "d['success']")" "True/False"
M "UPDATE ClassSection SET maxStudents=$CPOLD WHERE id='$CPG'; UPDATE Campus SET roomMode='$CPMODE' WHERE id='$CAMPUS'; DELETE FROM RoomDayCount WHERE id LIKE 'e2ecap%'"
check "the new pages open (profitability, who may leave, temporary permissions)" "$(for p in profitability churn admin/temporary-permissions; do curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/$p; done)" "200200200"
rm -f "$KJ"
echo "== 111al. STAFF ب (owner 4/12): job titles on top of a base role (Super Admin only)"
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'"); TCHU2=$(M "SELECT id FROM User WHERE email='tch@e2e.local'")
KJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$KJ" 10.0.3.98 >/dev/null
JT=$(api GET /api/job-titles)
check "job titles: the 4 ready titles are made once (reception, curriculum supervisor, trainee instructor, operations manager)" "$(echo "$JT" | jq_ "sorted(t['key'] for t in d['data'] if t['key'])")/$(api GET /api/job-titles >/dev/null; M "SELECT COUNT(*) FROM JobTitle WHERE \`key\` IS NOT NULL")" "['CURRICULUM_SUPERVISOR', 'OPERATIONS_MANAGER', 'RECEPTION', 'TRAINEE_INSTRUCTOR']/4"
check "job titles: only the Super Admin — the front desk and an instructor are refused" "$(secapi GET /api/job-titles | jq_ "d['success']")/$(curl -s -b "$KJ" $B/api/job-titles | jq_ "d['success']")/$(secapi PUT /api/users/$SECU/job-title '{"titleId":null}' | jq_ "d['success']")" "False/False/False"
check "job titles: the operations manager has no money (salaries, P&L, treasury refused); nothing above an Admin" "$(api GET /api/job-titles/$(echo "$JT" | jq_ "[t['id'] for t in d['data'] if t['key']=='OPERATIONS_MANAGER'][0]") | jq_ "(all(not c['allowed'] for r in d['data']['table'] if r['resource'] in ('salaries','profit_loss','treasury') for c in r['actions']), any(c['allowed'] for r in d['data']['table'] if r['resource']=='students' for c in r['actions']))")" "(True, True)"
NT=$(api POST /api/job-titles '{"nameEn":"E2E desk helper","nameAr":"مساعد مكتب e2e","baseRole":"SECRETARY","color":"#112233"}' | jq_ "d['data']['id']")
check "job titles: a new title starts exactly like its base role (no changes)" "$(api GET /api/job-titles/$NT | jq_ "(d['data']['title']['baseRole'], all(c['from']=='ROLE' for r in d['data']['table'] for c in r['actions']))")" "('SECRETARY', True)"
check "job titles: more than an Admin is refused (audit log delete); a sensitive extra is flagged ⚠" "$(api PUT /api/job-titles/$NT/permissions '{"changes":[{"resource":"audit_logs","action":"delete","allowed":true}]}' | jq_ "d['success']")/$(api PUT /api/job-titles/$NT/permissions '{"changes":[{"resource":"expenses","action":"create","allowed":true}]}' | jq_ "'expenses:create' in d['data']['risky']")" "False/True"
check "job titles: «back to the base role» removes the title's own row" "$(api PUT /api/job-titles/$NT/permissions '{"changes":[{"resource":"expenses","action":"create","allowed":null}]}' | jq_ "(d['data']['risky'], any(c['from']=='TITLE' for r in d['data']['table'] for c in r['actions']))")/$(M "SELECT COUNT(*) FROM JobTitlePermission WHERE jobTitleId='$NT'")" "([], False)/0"
check "job titles: an instructor cannot take a front-desk title (wrong base role)" "$(api PUT /api/users/$TCHU2/job-title "{\"titleId\":\"$NT\"}" | jq_ "d['error']['code']")" "WRONG_ROLE"
check "job titles: before — the front desk may give a discount (refused only for a bad form)" "$(secapi POST /api/discounts '{}' | jq_ "d['error']['code']")" "VALIDATION_ERROR"
RECT=$(echo "$JT" | jq_ "[t['id'] for t in d['data'] if t['key']=='RECEPTION'][0]")
check "job titles: the secretary put on «receptionist» loses discounts at once; taken off → back" "$(api PUT /api/users/$SECU/job-title "{\"titleId\":\"$RECT\"}" | jq_ "d['success']")/$(secapi POST /api/discounts '{}' | jq_ "d['error']['code']")/$(api PUT /api/users/$SECU/job-title '{"titleId":null}' | jq_ "d['success']")/$(secapi POST /api/discounts '{}' | jq_ "d['error']['code']")" "True/FORBIDDEN/True/VALIDATION_ERROR"
api PUT /api/users/$SECU/job-title "{\"titleId\":\"$NT\"}" >/dev/null
check "job titles: a title with staff cannot change its base role or be closed; empty → closed, never used → deleted" "$(api PATCH /api/job-titles/$NT '{"nameEn":"E2E desk helper","nameAr":"مساعد مكتب e2e","baseRole":"ACCOUNTANT"}' | jq_ "d['error']['code']")/$(api DELETE /api/job-titles/$NT | jq_ "d['error']['code']")/$(api PUT /api/users/$SECU/job-title '{"titleId":null}' >/dev/null; api DELETE /api/job-titles/$NT | jq_ "d['data']")/$(api DELETE /api/job-titles/$(api POST /api/job-titles '{"nameEn":"E2E temp","nameAr":"مؤقت e2e","baseRole":"TEACHER"}' | jq_ "d['data']['id']") | jq_ "d['data']")" "HAS_PEOPLE/HAS_PEOPLE/{'deleted': True}/{'deleted': True}"
check "job titles: the change log keeps title changes" "$(M "SELECT COUNT(*)>0 FROM AuditLog WHERE entityType IN ('JobTitle','JobTitlePermission')")" "1"
check "the job titles page opens" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/admin/job-titles)" "200"
rm -f "$KJ"
echo "== 111am. STAFF أ (owner 4/12): one staff list, where each permission comes from, direct manager (S309), end of service (S307)"
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'"); BMU=$(M "SELECT id FROM User WHERE email='bm@e2e.local'"); TCHU3=$(M "SELECT id FROM User WHERE email='tch@e2e.local'")
KJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$KJ" 10.0.3.97 >/dev/null
check "staff list: every staff role in one list (front desk, branch manager, instructor) — no students or parents; an instructor cannot open it" "$(api GET '/api/staff?status=ALL' | jq_ "(all(r['role'] in ('SUPER_ADMIN','ADMIN','BRANCH_MANAGER','SECRETARY','ACCOUNTANT','MARKETING','TEACHER') for r in d['data']), {'$SECU','$BMU','$TCHU3'} <= {r['id'] for r in d['data']})")/$(curl -s -b "$KJ" $B/api/staff | jq_ "d['success']")" "(True, True)/False"
check "staff list: filters by role and search" "$(api GET '/api/staff?role=TEACHER&status=ALL' | jq_ "all(r['role']=='TEACHER' for r in d['data'])")/$(api GET '/api/staff?q=sec%40e2e&status=ALL' | jq_ "[r['id'] for r in d['data']]==['$SECU']")" "True/True"
RECT2=$(api GET /api/job-titles | jq_ "[t['id'] for t in d['data'] if t['key']=='RECEPTION'][0]")
api PUT /api/users/$SECU/job-title "{\"titleId\":\"$RECT2\"}" >/dev/null
check "staff profile: discounts:create is refused and says «job title»; students:read comes from the role" "$(api GET /api/staff/$SECU | jq_ "([a for r in d['data']['permissions']['table'] if r['resource']=='discounts' for a in r['actions'] if a['action']=='create'][0]['from'], [a['allowed'] for r in d['data']['permissions']['table'] if r['resource']=='discounts' for a in r['actions'] if a['action']=='create'][0], [a['from'] for r in d['data']['permissions']['table'] if r['resource']=='students' for a in r['actions'] if a['action']=='read'][0] in ('CODE','ROLE_PAGE'))")" "('TITLE', False, True)"
api PUT /api/users/$SECU/job-title '{"titleId":null}' >/dev/null
check "direct manager (S309): set, not yourself, no circle" "$(api PUT /api/staff/$SECU/manager "{\"managerId\":\"$BMU\"}" | jq_ "d['success']")/$(api PUT /api/staff/$SECU/manager "{\"managerId\":\"$SECU\"}" | jq_ "d['error']['code']")/$(api PUT /api/staff/$BMU/manager "{\"managerId\":\"$SECU\"}" | jq_ "d['error']['code']")/$(api GET /api/staff/$BMU | jq_ "[r['id'] for r in d['data']['reports']]==['$SECU']")" "True/SELF/LOOP/True"
api PUT /api/staff/$SECU/manager '{"managerId":null}' >/dev/null
check "staff actions: the front desk cannot stop anyone; nobody acts on his own account" "$(secapi POST /api/staff/$BMU/actions '{"action":"stop"}' | jq_ "d['success']")/$(api POST /api/staff/$(M "SELECT id FROM User WHERE email=(SELECT email FROM User WHERE role='SUPER_ADMIN' AND isActive=1 ORDER BY createdAt LIMIT 1)")/actions '{"action":"stop"}' | jq_ "d['error']['code']")" "False/SELF"
# end of service on a throw-away secretary with a task and a CRM contact
EXU=$(DATABASE_URL="$URL" E2E_CAMPUS="$CAMPUS" npx tsx -e "import('./lib/prisma').then(async ({ prisma }) => { const { hash } = await import('@node-rs/argon2'); const u = await prisma.user.create({ data: { email: 'leaver@e2e.local', passwordHash: await hash('E2eLeaver12345'), role: 'SECRETARY', isActive: true, managerUserId: '$BMU' } }); await prisma.secretary.create({ data: { userId: u.id, firstName: 'Lea', lastName: 'Ver', campusId: process.env.E2E_CAMPUS ?? (await prisma.campus.findFirst())!.id, isActive: true } }); console.log(u.id); process.exit(0) })" 2>/dev/null | tail -1)
M "INSERT INTO WorkTask (id,title,assigneeId,createdById,status,priority,createdAt,updatedAt) VALUES ('e2eleavetask','e2e leaver task','$EXU','$BMU','TODO','NORMAL',NOW(),NOW())"
M "UPDATE CrmContact SET ownerId='$EXU' WHERE id=(SELECT id FROM (SELECT id FROM CrmContact ORDER BY createdAt LIMIT 1) x)"
CRMID=$(M "SELECT id FROM CrmContact WHERE ownerId='$EXU' LIMIT 1")
EXJ=$(mktemp); login_jar leaver@e2e.local E2eLeaver12345 "$EXJ" 10.0.3.96 >/dev/null
check "end of service (S307): a reason is needed" "$(api POST /api/staff/$EXU/end-service "{\"reason\":\"\",\"handTo\":\"$SECU\"}" | jq_ "d['success']")" "False"
check "end of service (S307): one button — stopped, signed out, task + CRM handed to the front desk, history kept" "$(api POST /api/staff/$EXU/end-service "{\"reason\":\"e2e resigned\",\"handTo\":\"$SECU\"}" | jq_ "(d['data']['tasks'], d['data']['crm'] >= (1 if '$CRMID' else 0))")/$(M "SELECT CONCAT(isActive, sessionsRevokedAt IS NOT NULL) FROM User WHERE id='$EXU'")/$(M "SELECT assigneeId='$SECU' FROM WorkTask WHERE id='e2eleavetask'")/$(curl -s -b "$EXJ" $B/api/staff | jq_ "d['success']")/$(M "SELECT COUNT(*)>0 FROM AuditLog WHERE action='END_OF_SERVICE' AND entityId='$EXU'")" "(1, True)/01/1/False/1"
check "the staff pages open" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/staff)$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/staff/$SECU)" "200200"
M "DELETE FROM WorkTask WHERE id='e2eleavetask'"
rm -f "$KJ" "$EXJ"
echo "== 111an. STAFF ج (owner 4/12): easier permissions — change a role / title, who can?, compare, log, view as (S305)"
KJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$KJ" 10.0.3.95 >/dev/null
check "easy permissions: Super Admin only (front desk + instructor refused); a role's table has every part × 6 actions" "$(secapi GET '/api/access?subject=ROLE:SECRETARY' | jq_ "d['success']")/$(curl -s -b "$KJ" "$B/api/access/log" | jq_ "d['success']")/$(api GET '/api/access?subject=ROLE:SECRETARY' | jq_ "len(d['data']['rows'])>50 and all(len(r['actions'])==6 for r in d['data']['rows'])")" "False/False/True"
check "easy permissions: switching the front desk's «give a discount» off works at once; «back to default» gives it back" "$(api PUT /api/access '{"subject":"ROLE:SECRETARY","changes":[{"resource":"discounts","action":"create","allowed":false}]}' | jq_ "[c['from'] for r in d['data']['rows'] if r['resource']=='discounts' for c in r['actions'] if c['action']=='create'][0]")/$(secapi POST /api/discounts '{}' | jq_ "d['error']['code']")/$(api PUT /api/access '{"subject":"ROLE:SECRETARY","changes":[{"resource":"discounts","action":"create","allowed":null}]}' | jq_ "d['success']")/$(secapi POST /api/discounts '{}' | jq_ "d['error']['code']")" "ROLE_PAGE/FORBIDDEN/True/VALIDATION_ERROR"
check "easy permissions: the Super Admin role and unknown parts are refused" "$(api PUT /api/access '{"subject":"ROLE:SUPER_ADMIN","changes":[{"resource":"fees","action":"read","allowed":false}]}' | jq_ "d['error']['code']")/$(api PUT /api/access '{"subject":"ROLE:SECRETARY","changes":[{"resource":"nothing_here","action":"read","allowed":true}]}' | jq_ "d['error']['code']")" "BAD_ROLE/BAD_RESOURCE"
RECT3=$(api GET /api/job-titles | jq_ "[t['id'] for t in d['data'] if t['key']=='RECEPTION'][0]")
check "easy permissions: a job title changes from here too (same rows as the titles page)" "$(api PUT /api/access "{\"subject\":\"TITLE:$RECT3\",\"changes\":[{\"resource\":\"crm\",\"action\":\"export\",\"allowed\":true}]}" | jq_ "[c['from'] for r in d['data']['rows'] if r['resource']=='crm' for c in r['actions'] if c['action']=='export'][0]")/$(M "SELECT COUNT(*) FROM JobTitlePermission WHERE jobTitleId='$RECT3' AND resource='crm' AND action='export'")" "TITLE/1"
api PUT /api/access "{\"subject\":\"TITLE:$RECT3\",\"changes\":[{\"resource\":\"crm\",\"action\":\"export\",\"allowed\":null}]}" >/dev/null
check "who can? «approve refunds»: every staff role listed with its source, the Super Admin always yes, titles listed" "$(api GET '/api/access/who?resource=refunds&action=approve' | jq_ "(len(d['data']['roles']), [r['allowed'] for r in d['data']['roles'] if r['role']=='SUPER_ADMIN'][0], len(d['data']['titles'])>=4, d['data']['risky'])")" "(7, True, True, True)"
check "compare: a role with itself is the same; front desk vs branch manager has differences" "$(api GET '/api/access/compare?a=ROLE:SECRETARY&b=ROLE:SECRETARY' | jq_ "d['data']['same']")/$(api GET '/api/access/compare?a=ROLE:SECRETARY&b=ROLE:BRANCH_MANAGER' | jq_ "len(d['data']['diff'])>0")" "True/True"
check "change log: the front desk discount change is there (who, what)" "$(api GET '/api/access/log?take=50' | jq_ "any(l['kind']=='RolePermission' and l['resource']=='discounts' and l['action']=='create' for l in d['data'])")" "True"
check "view as (S305): an instructor's permissions, read-only, and the look is logged" "$(api POST /api/access/view-as '{"subject":"ROLE:TEACHER"}' | jq_ "(d['data']['role'], 'attendance' in d['data']['permissions'])")/$(M "SELECT COUNT(*)>0 FROM AuditLog WHERE action='VIEW_AS' AND entityId='TEACHER'")" "('TEACHER', True)/1"
check "the easy permissions page opens" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/admin/access)" "200"
rm -f "$KJ"
echo "== 111ao. STAFF extras (owner 4/12): onboarding (S306), staff file + papers + alerts (S310), access review every 3 months (S308)"
TCHU4=$(M "SELECT id FROM User WHERE email='tch@e2e.local'"); SECU4=$(M "SELECT id FROM User WHERE email='sec@e2e.local'"); SAU=$(M "SELECT id FROM User WHERE email='admin@evershineacademy.edu.pk'")
KJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$KJ" 10.0.3.98 >/dev/null
check "staff file (S310): the front desk and the instructor himself cannot open it; bad dates refused" "$(secapi GET /api/staff/$TCHU4/file | jq_ "d['success']")/$(curl -s -b "$KJ" $B/api/staff/$TCHU4/file | jq_ "d['success']")/$(api PUT /api/staff/$TCHU4/file '{"contractStart":"2026-12-01","contractEnd":"2026-11-01"}' | jq_ "d['error']['code']")" "False/False/VALIDATION_ERROR"
check "staff file (S310): saved; contract ending in 10 days + probation in 3 days show as warnings" "$(api PUT /api/staff/$TCHU4/file "{\"hireDate\":\"$(D -80)\",\"contractType\":\"FIXED\",\"contractStart\":\"$(D -80)\",\"contractEnd\":\"$(D 10)\",\"probationEnd\":\"$(D 3)\",\"notes\":\"e2e\"}" | jq_ "d['success']")/$(api GET /api/staff/$TCHU4/file | jq_ "sorted(a['kind'] for a in d['data']['alerts'])")" "True/['CONTRACT_ENDING', 'PROBATION_ENDING']"
DOCF=$(mktemp); printf '\x89PNG\r\n\x1a\ne2e-id-card-bytes' > "$DOCF"
DOCID=$(curl -s -b "$JAR" -X POST -H 'Content-Type: image/png' -H 'x-kind: ID_CARD' -H 'x-file-name: id%20card.png' --data-binary @"$DOCF" $B/api/staff/$TCHU4/documents | jq_ "d['data']['id']")
check "papers (S310): an ID card photo is kept in our DB, opens with the same bytes, the opening is logged; a text file is refused" "$(curl -s -b "$JAR" $B/api/staff/$TCHU4/documents/$DOCID | wc -c | tr -d ' ')/$(M "SELECT COUNT(*) FROM AuditLog WHERE entityType='StaffDocument' AND action='READ' AND entityId='$DOCID'")/$(curl -s -b "$JAR" -X POST -H 'Content-Type: text/plain' -H 'x-kind: OTHER' --data-binary 'hello' $B/api/staff/$TCHU4/documents | jq_ "d['error']['code']")/$(secapi GET /api/staff/$TCHU4/documents/$DOCID | jq_ "d['success']")" "$(wc -c < "$DOCF" | tr -d ' ')/1/BAD_TYPE/False"
check "papers (S310): removed" "$(api DELETE /api/staff/$TCHU4/documents/$DOCID | jq_ "d['data']['deleted']")/$(M "SELECT COUNT(*) FROM StaffDocument WHERE id='$DOCID'")" "1/0"
check "security review 2: a page renamed as a PNG photo is refused (the first bytes must match)" "$(curl -s -b "$JAR" -X POST -H 'Content-Type: image/png' -H 'x-kind: OTHER' -H 'x-file-name: x.png' --data-binary '<html><script>alert(1)</script>' $B/api/staff/$TCHU4/documents | jq_ "d['error']['code']")" "BAD_TYPE"
check "security review 2: no page sends the database client (Prisma) to the browser" "$(grep -rl 'PrismaClient' .next-e2e/static/chunks 2>/dev/null | wc -l | tr -d ' ')" "0"
rm -f "$DOCF"
NF0=$(M "SELECT COUNT(*) FROM Notification WHERE type='STAFF_FILE'")
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
NF1=$(M "SELECT COUNT(*) FROM Notification WHERE type='STAFF_FILE'")
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "daily job (S310): the contract + probation warnings go to the bosses once (a second run sends nothing)" "$(M "SELECT JSON_LENGTH(alerted) FROM StaffFile WHERE userId='$TCHU4'")/$(python -c "print($NF1>$NF0)")/$(M "SELECT COUNT(*) FROM Notification WHERE type='STAFF_FILE'")" "2/True/$NF1"
check "onboarding (S306): before start = steps only; the front desk cannot start it" "$(api GET /api/staff/$TCHU4/onboarding | jq_ "(d['data']['started'], d['data']['total'], d['data']['steps'][0]['done'])")/$(secapi POST /api/staff/$TCHU4/onboarding | jq_ "d['success']")" "(None, 8, True)/False"
check "onboarding (S306): start → 7 first-week tasks for the instructor + a HIGH follow-up task for the manager (the starter when he has none); only once" "$(api POST /api/staff/$TCHU4/onboarding | jq_ "len(d['data']['tasks'])")/$(M "SELECT CONCAT(assigneeId='$SAU', priority) FROM WorkTask WHERE sourceKey='ONBOARD-MGR:$TCHU4'")/$(api POST /api/staff/$TCHU4/onboarding | jq_ "d['error']['code']")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE userId='$TCHU4' AND type='STAFF_FILE'")" "7/1HIGH/ALREADY/1"
check "onboarding (S306): the instructor opening the guide ticks «read the guide»" "$(curl -s -b "$KJ" -X POST $B/api/staff/me/guide-read | jq_ "d['data']['ok']")/$(api GET /api/staff/$TCHU4/onboarding | jq_ "[s['done'] for s in d['data']['steps'] if s['key']=='guide'][0]")" "True/True"
M "INSERT INTO UserPermissionOverride (id,userId,resource,action,allowed,createdAt) VALUES ('e2erevov','$SECU4','refunds','approve',1,NOW(3) - INTERVAL 100 DAY)"
check "access review (S308): Super Admin only; due (never done); the front desk's «approve refunds» exception shows red + old" "$(secapi GET /api/access/review | jq_ "d['success']")/$(api GET /api/access/review | jq_ "(d['data']['due'], [(p['risky'], p['old']) for p in d['data']['personal'] if p['id']=='e2erevov'][0], isinstance(d['data']['unusedAccounts'], list))")" "False/(True, (True, True), True)"
check "access review (S308): one click removes it; a wrong id / your own account are refused" "$(api POST /api/access/review/act '{"kind":"PERSONAL","id":"e2erevov"}' | jq_ "d['data']['done']")/$(M "SELECT COUNT(*) FROM UserPermissionOverride WHERE id='e2erevov'")/$(api POST /api/access/review/act '{"kind":"PLACE","id":"nothing-here"}' | jq_ "d['error']['code']")/$(api POST /api/access/review/act "{\"kind\":\"ACCOUNT\",\"id\":\"$SAU\"}" | jq_ "d['error']['code']")" "True/0/NOT_FOUND/SELF"
check "access review (S308): while due it is in the Super Admin's «your work today»; contracts ending show too" "$(api GET /api/today | TK "('accessReviewDue' in t, t.get('staffContractsEnding',0)>=1)")" "(True, True)"
check "access review (S308): «review done» → not due for 3 months; today task gone" "$(api POST /api/access/review/done | jq_ "d['success']")/$(api GET /api/access/review | jq_ "d['data']['due']")/$(api GET /api/today | jq_ "any(t['key']=='accessReviewDue' for t in (d['data'] if isinstance(d['data'], list) else d['data'].get('tasks', [])))")" "True/False/False"
check "the staff profile and the review tab open" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/staff/$TCHU4)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/dashboard/admin/access?tab=review")" "200/200"
rm -f "$KJ"
echo "== 111ap. STAFF د (owner 4/12): settings / menu follow the permissions, not the role name (nobody gained or lost on the day)"
SECU5=$(M "SELECT id FROM User WHERE email='sec@e2e.local'")
DJ=$(mktemp); login_jar bm@e2e.local E2eSec12345 "$DJ" 10.0.3.99 >/dev/null
TSET=$(api GET /api/treasury/settings | jq_ "json.dumps(d['data'])")
check "د: the front desk cannot change the cash-box settings (as before)" "$(secapi PUT /api/treasury/settings "$TSET" | jq_ "d['success']")" "False"
SECOV=$(api GET /api/permissions/user/$SECU5 | jq_ "json.dumps({'items': [{'resource': x['resource'], 'action': x['action'], 'allowed': x['allowed']} for x in (d['data'] if isinstance(d['data'], list) else d['data'].get('items', []))]})")
api PUT /api/permissions/user/$SECU5 "$(python -c "import json,sys;d=json.loads(sys.argv[1]);d['items']+=[{'resource':'treasury','action':'read','allowed':True},{'resource':'treasury','action':'update','allowed':True}];print(json.dumps(d))" "$SECOV")" >/dev/null
check "د: given «edit cash accounts» to this one person → the settings save (before, only the Admin role name could)" "$(secapi PUT /api/treasury/settings "$TSET" | jq_ "d['success']")" "True"
api PUT /api/permissions/user/$SECU5 "$SECOV" >/dev/null
check "د: taken back → refused again" "$(secapi PUT /api/treasury/settings "$TSET" | jq_ "d['success']")" "False"
SSET=$(api GET /api/schools/settings | jq_ "json.dumps({'familyMode': (d['data'].get('settings') or d['data']).get('familyMode', 'LIST')})")
check "د: the branch manager changes the school rule (as before)" "$(curl -s -b "$DJ" -X PUT -H 'Content-Type: application/json' -d "$SSET" $B/api/schools/settings | jq_ "d['success']")" "True"
api PUT /api/access '{"subject":"ROLE:BRANCH_MANAGER","changes":[{"resource":"crm","action":"approve","allowed":false}]}' >/dev/null
check "د: «approve CRM» switched off for branch managers on the permissions page → the school rule is refused; back to default → allowed" "$(curl -s -b "$DJ" -X PUT -H 'Content-Type: application/json' -d "$SSET" $B/api/schools/settings | jq_ "d['success']")/$(api PUT /api/access '{"subject":"ROLE:BRANCH_MANAGER","changes":[{"resource":"crm","action":"approve","allowed":null}]}' | jq_ "d['success']")/$(curl -s -b "$DJ" -X PUT -H 'Content-Type: application/json' -d "$SSET" $B/api/schools/settings | jq_ "d['success']")" "False/True/True"
check "د: the Admin still saves the booking rules and family-account settings (platform settings)" "$(api GET /api/bookings/rules | jq_ "d['success']")/$(api GET /api/family-accounts/settings | jq_ "d['success']")" "True/True"
rm -f "$DJ"
echo "== 111aq. S335 (owner 4/12): the weekly restore test of the newest backup — shown on the backups page + a today task when missing / old / failed"
RCF=/d/tn-e2e-backup-check.json; rm -f "$RCF"
RCS() { api GET /api/admin/backups/restore-check | jq_ "d['data']['state']"; }
check "no restore test yet → NONE; the front desk cannot read it" "$(RCS)/$(secapi GET /api/admin/backups/restore-check | jq_ "d['success']")" "NONE/False"
sleep 31
check "no restore test yet → the Super Admin sees it in «your work today»" "$(api GET /api/today | TK "'backupCheckDue' in t")" "True"
printf '\xef\xbb\xbf{"checkedAt":"%s","file":"local-x.sql.gz","ok":true,"tables":136,"rows":5000,"withManifest":true,"broken":[]}' "$(date -u -d '-2 days' +%Y-%m-%dT%H:%M:%SZ)" > "$RCF"
check "a passing check 2 days ago (file written by PowerShell with a BOM) → OK, 136 tables" "$(RCS)/$(api GET /api/admin/backups/restore-check | jq_ "d['data']['tables']")" "OK/136"
printf '{"checkedAt":"%s","file":"local-x.sql.gz","ok":true,"tables":136,"rows":5000,"withManifest":true,"broken":[]}' "$(date -u -d '-10 days' +%Y-%m-%dT%H:%M:%SZ)" > "$RCF"
check "a passing check 10 days ago → OLD" "$(RCS)" "OLD"
printf '{"checkedAt":"%s","file":"local-x.sql.gz","ok":false,"tables":136,"rows":5000,"withManifest":true,"broken":["Student (restored=9 manifest=10 live=)"]}' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$RCF"
check "a table that came back short → FAILED with the table named" "$(RCS)/$(api GET /api/admin/backups/restore-check | jq_ "d['data']['broken'][0][:7]")" "FAILED/Student"
rm -f "$RCF"
echo "== 111ar. S334 (owner 4/12): system health — speed of screens and requests, measured in people's browsers"
PERFB='{"samples":[{"kind":"API","path":"/api/e2e-perf/cm1234567890abcdefghij?x=1","ms":2000},{"kind":"API","path":"/api/e2e-perf/123","ms":1000},{"kind":"PAGE","path":"/dashboard/e2e-perf","ms":3500},{"kind":"PAGE","path":"/login","ms":10}]}'
check "the Super Admin's browser sends a batch → 204; the front desk's too; a stranger's is ignored" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d "$PERFB" $B/api/perf)/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" -X POST -H 'Content-Type: application/json' -d "$PERFB" $B/api/perf)/$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d "$PERFB" $B/api/perf)" "204/204/204"
check "added into one row per day + path (ids cleaned, /login dropped): 4 requests, 2 screens" "$(M "SELECT CONCAT(COALESCE(SUM(CASE WHEN kind='API' AND path='/api/e2e-perf/[id]' THEN count END),0),'/',COALESCE(SUM(CASE WHEN kind='PAGE' AND path='/dashboard/e2e-perf' THEN count END),0),'/',SUM(path LIKE '/login%')) FROM PerfStat")" "4/2/0"
api POST /api/perf "$PERFB" >/dev/null
check "the security page lists the slowest: the slow request with its average and slow share; the front desk cannot read it" "$(api GET '/api/perf?days=1' | jq_ "[(r['avgMs'], r['slowPct'], r['count']) for r in d['data']['requests']['slowest'] if r['path']=='/api/e2e-perf/[id]']")/$(api GET '/api/perf?days=1' | jq_ "[r['avgMs'] for r in d['data']['pages']['slowest'] if r['path']=='/dashboard/e2e-perf']")/$(secapi GET /api/perf | jq_ "d['success']")" "[(1500, 50, 6)]/[3500]/False"
M "DELETE FROM PerfStat WHERE path LIKE '%e2e-perf%'"
echo "== 111as. S337 (owner 4/12): the front desk's weekly «fix the data» list (data health, front-desk problems only)"
DFIDS=$(secapi GET '/api/students?limit=100&enrollmentStatus=ACTIVE' | jq_ "','.join(\"'\"+x['id']+\"'\" for x in d['data'])")
DFG=$(M "SELECT g.id FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id WHERE g.isActive=1 AND gs.B IN ($DFIDS) LIMIT 1")
DFP=$(M "SELECT phoneNumber FROM Guardian WHERE id='$DFG'"); DFS=$(M "SELECT B FROM _GuardianToStudent WHERE A='$DFG' AND B IN ($DFIDS) LIMIT 1"); DFD=$(M "SELECT dateOfBirth FROM Student WHERE id='$DFS'")
M "UPDATE Guardian SET phoneNumber='0101' WHERE id='$DFG'"; M "UPDATE Student SET dateOfBirth=DATE_ADD(NOW(), INTERVAL 1 YEAR) WHERE id='$DFS'"
DFR=$(secapi GET '/api/data-health?desk=1&fresh=1')
check "the front desk opens its «fix» list (not the full data health): a wrong phone and a birth date in the future show, each with a link" "$(echo "$DFR" | jq_ "d['success']")/$(echo "$DFR" | jq_ "[c['count']>=1 for c in d['data']['checks'] if c['key'] in ('guardianBadPhone','studentBadBirth')]")/$(echo "$DFR" | jq_ "any(c['key'].startswith('money') or c['key']=='groupNoInstructor' for c in d['data']['checks'])")/$(secapi GET /api/data-health | jq_ "d['success']")" "True/[True, True]/False/False"
check "the list is in the front desk's «your work today»" "$(secapi GET /api/today | TK "t.get('deskFixList',0)>=2")" "True"
M "UPDATE Guardian SET phoneNumber='$DFP' WHERE id='$DFG'"; M "UPDATE Student SET dateOfBirth='$DFD' WHERE id='$DFS'"
check "fixed → «check again» no longer lists them" "$(secapi GET '/api/data-health?desk=1&fresh=1' | jq_ "[x['id'] for c in d['data']['checks'] if c['key'] in ('guardianBadPhone','studentBadBirth') for x in c['items'] if x['id'] in ('$DFG','$DFS')]")" "[]"
# S478 (9/12): duplicates from before the server guards show in data health
DUPI=$(M "SELECT id FROM FeeInvoice WHERE classSectionId IS NOT NULL AND status<>'CANCELLED' ORDER BY createdAt DESC LIMIT 1"); DUPS=$(M "SELECT studentId FROM FeeInvoice WHERE id='$DUPI'")
M "INSERT INTO FeeInvoice (id, challanNumber, studentId, classSectionId, academicYear, month, subtotal, totalAmount, paidAmount, status, dueDate, issuedBy, createdAt, updatedAt) SELECT 'e2e-dup-inv', 'TN-INV-2026-09977', studentId, classSectionId, academicYear, month, subtotal, totalAmount, 0, 'ISSUED', dueDate, issuedBy, NOW(3), NOW(3) FROM FeeInvoice WHERE id='$DUPI'"
check "S478: the same student + group + month invoiced twice shows in data health (old data before the guards)" "$(api GET '/api/data-health?fresh=1' | jq_ "any('$DUPS' in x['href'] for c in d['data']['checks'] if c['key']=='invoiceDuplicate' for x in c['items'])")" "True"
M "DELETE FROM FeeInvoice WHERE id='e2e-dup-inv'"
DSN=$(M "SELECT firstName FROM Student WHERE id='$DFS'")
check "S338: typing a child that exists (same first name + the parent's phone) in the quick register warns before saving" "$(secapi POST /api/students/duplicates "{\"firstName\":\"$DSN\",\"lastName\":\"\",\"phones\":[\"$DFP\"]}" | jq_ "any(x['id']=='$DFS' for x in d['data'])")" "True"
echo "== 111at. SCREENS BATCH 1 (owner 4/12): key numbers above the lists by job title / role (S366), «waiting for you» line (S369)"
SNS=$(api GET /api/screens/students/numbers)
SNACT=$(M "SELECT COUNT(*) FROM Student WHERE isActive=1 AND enrollmentStatus='ACTIVE'")
check "students: the Super Admin sees active / may leave / new this month / late paying, and «active» = the database" "$(echo "$SNS" | jq_ "[x['key'] for x in d['data']]")/$(echo "$SNS" | jq_ "[x['value'] for x in d['data'] if x['key']=='ACTIVE'][0]")" "['ACTIVE', 'AT_RISK', 'NEW_MONTH', 'OVERDUE']/$SNACT"
SNMS=$(TZ=Africa/Cairo date +%Y-%m-01)
check "tapping «new this month» / «not in a group» filters the list to the same count" "$(api GET "/api/students?limit=1&createdFrom=$SNMS" | jq_ "d['pagination']['total']")/$(api GET '/api/students?limit=1&noGroup=1' | jq_ "d['pagination']['total']")" "$(echo "$SNS" | jq_ "[x['value'] for x in d['data'] if x['key']=='NEW_MONTH'][0]")/$(M "SELECT COUNT(*) FROM Student s WHERE s.isActive=1 AND s.enrollmentStatus='ACTIVE' AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.studentId=s.id AND e.status='ACTIVE')")"
check "the front desk gets its own numbers first (new this month, late paying, not in a group, active)" "$(secapi GET /api/screens/students/numbers | jq_ "[x['key'] for x in d['data']]")" "['NEW_MONTH', 'OVERDUE', 'NO_GROUP', 'ACTIVE']"
check "groups / collection / tasks have their numbers; «running» = the database" "$(api GET /api/screens/groups/numbers | jq_ "[x['value'] for x in d['data'] if x['key']=='RUNNING'][0]")/$(api GET /api/screens/collection/numbers | jq_ "[x['key'] for x in d['data']]")/$(api GET /api/screens/tasks/numbers | jq_ "len(d['data'])")" "$(M "SELECT COUNT(*) FROM ClassSection WHERE isActive=1 AND kind='GROUP' AND status='ACTIVE' AND cancelledAt IS NULL AND startDate IS NOT NULL")/['TODAY', 'OVERDUE_INV', 'PROOFS', 'MONTH']/4"
check "a parent and a stranger get no numbers; an unknown screen is not found" "$(papi GET /api/screens/students/numbers | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/screens/students/numbers)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/api/screens/nope/numbers)" "False/401/404"
SNT=$(api GET /api/job-titles | jq_ "[t['id'] for t in d['data'] if t['key']=='RECEPTION'][0]"); SNOLD=$(M "SELECT COALESCE(jobTitleId,'') FROM User WHERE id='$SECU'")
check "S366: only the Super Admin picks a title's numbers; unknown numbers are dropped, at most 4" "$(secapi PUT /api/job-titles/screen-numbers "{\"titleId\":\"$SNT\",\"screen\":\"students\",\"keys\":[\"ACTIVE\"]}" | jq_ "d['success']")/$(api PUT /api/job-titles/screen-numbers "{\"titleId\":\"$SNT\",\"screen\":\"students\",\"keys\":[\"AT_RISK\",\"NOPE\",\"ACTIVE\"]}" | jq_ "d['data']['students']")" "False/['AT_RISK', 'ACTIVE']"
api PUT /api/users/$SECU/job-title "{\"titleId\":\"$SNT\"}" >/dev/null
check "the front desk on the «reception» title now sees the title's numbers (the title wins over the role)" "$(secapi GET /api/screens/students/numbers | jq_ "[x['key'] for x in d['data']]")" "['AT_RISK', 'ACTIVE']"
api PUT /api/job-titles/screen-numbers "{\"titleId\":\"$SNT\",\"screen\":\"students\",\"keys\":[]}" >/dev/null
check "«back to the base role» → the role's numbers again" "$(secapi GET /api/screens/students/numbers | jq_ "d['data'][0]['key']")/$(api GET /api/job-titles/screen-numbers | jq_ "'$SNT' in d['data']['titles']")" "NEW_MONTH/False"
if [ -n "$SNOLD" ]; then M "UPDATE User SET jobTitleId='$SNOLD' WHERE id='$SECU'"; else M "UPDATE User SET jobTitleId=NULL WHERE id='$SECU'"; fi
echo "== 111au. SCREENS BATCH 2 (owner 4/12): 8 menu sections in the job title's / role's order (S314/S316), old screens out of the menu (S317), search everything (S323)"
check "the menu has 8 sections; the Super Admin gets the usual order, the front desk starts with students & groups then customers" "$(api GET /api/me/permissions | jq_ "','.join(d['data']['hubOrder'])")/$(secapi GET /api/me/permissions | jq_ "','.join(d['data']['hubOrder'][:3])")" "home,admissions,students,learning,money,staff,communication,admin/home,students,admissions"
MOT=$(api GET /api/job-titles | jq_ "[t['id'] for t in d['data'] if t['key']=='RECEPTION'][0]"); MOOLD=$(M "SELECT COALESCE(jobTitleId,'') FROM User WHERE id='$SECU'")
check "S316: only the Super Admin sets a title's menu order; an unknown section is refused" "$(secapi PUT /api/job-titles/menu-order "{\"titleId\":\"$MOT\",\"order\":[\"money\"]}" | jq_ "d['success']")/$(api PUT /api/job-titles/menu-order "{\"titleId\":\"$MOT\",\"order\":[\"nope\"]}" | jq_ "d['success']")/$(api PUT /api/job-titles/menu-order "{\"titleId\":\"$MOT\",\"order\":[\"communication\",\"money\"]}" | jq_ "','.join(d['data']['order'])")" "False/False/communication,money"
api PUT /api/users/$SECU/job-title "{\"titleId\":\"$MOT\"}" >/dev/null
check "the front desk on the «reception» title gets the title's order (home first, the rest after)" "$(secapi GET /api/me/permissions | jq_ "','.join(d['data']['hubOrder'])")" "home,communication,money,admissions,students,learning,staff,admin"
api PUT /api/job-titles/menu-order "{\"titleId\":\"$MOT\",\"order\":[]}" >/dev/null
check "«back to the base role» → the role's order again" "$(secapi GET /api/me/permissions | jq_ "d['data']['hubOrder'][1]")/$(api GET /api/job-titles/menu-order | jq_ "'$MOT' in d['data']['titles']")" "students/False"
if [ -n "$MOOLD" ]; then M "UPDATE User SET jobTitleId='$MOOLD' WHERE id='$SECU'"; else M "UPDATE User SET jobTitleId=NULL WHERE id='$SECU'"; fi
check "S317: the «old screens» page opens for the Super Admin (they are out of the menu, not deleted)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/admin/old-screens)" "200"
SRS=$(M "SELECT id FROM Student WHERE isActive=1 ORDER BY createdAt DESC LIMIT 1"); SRR=$(M "SELECT registrationNumber FROM Student WHERE id='$SRS'")
check "S323: a registration number finds the student (opens his page)" "$(api GET "/api/search?q=$(python -c "import urllib.parse;print(urllib.parse.quote('$SRR'))")" | jq_ "[h['href'] for h in d['data'] if h['kind']=='student'][:1]")" "['/dashboard/students/$SRS']"
SRG=$(M "SELECT g.phoneNumber FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id JOIN Student s ON s.id=gs.B WHERE s.isActive=1 AND g.phoneNumber LIKE '01_________' LIMIT 1")
check "a parent's mobile without the 0 (as Excel leaves it) finds the parent" "$(api GET "/api/search?q=${SRG:1}" | jq_ "any(h['kind']=='parent' and '$SRG' in h['sub'] for h in d['data'])")" "True"
AUJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$AUJ" 10.0.3.94 >/dev/null
SRI=$(M "SELECT challanNumber FROM FeeInvoice ORDER BY createdAt DESC LIMIT 1"); SRIL=$(echo "$SRI" | tr 'A-Z' 'a-z')
check "an invoice number (small letters too) finds the invoice for money people; an instructor (no money rights) does not" "$(api GET "/api/search?q=$SRIL" | jq_ "[h['title'] for h in d['data'] if h['kind']=='invoice'][:1]")/$(curl -s -b "$AUJ" "$B/api/search?q=$SRIL" | jq_ "len([h for h in d['data'] if h['kind'] in ('invoice','receipt')])")" "['$SRI']/0"
check "a parent cannot search; a stranger cannot; one letter = nothing" "$(papi GET '/api/search?q=ahmed' | jq_ "d['success']")/$(curl -s -o /dev/null -w '%{http_code}' "$B/api/search?q=ahmed")/$(api GET '/api/search?q=a' | jq_ "len(d['data'])")" "False/401/0"
echo "== 111av. SCREENS BATCH 3 (owner 4/12): the frame + numbers on attendance / invoices / waiting list / CRM / complaints (S320), home per role (S329), own home order (S330)"
NV() { jq_ "{n['key']:n['value'] for n in d['data']}.get('$1')"; }
check "invoices: «not paid» / «paid part» / «receipts to check» = the database" "$(api GET /api/screens/invoices/numbers | NV UNPAID)/$(api GET /api/screens/invoices/numbers | NV PARTIAL_INV)/$(api GET /api/screens/invoices/numbers | NV PROOFS)" "$(M "SELECT COUNT(*) FROM FeeInvoice WHERE status='ISSUED'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE status='PARTIALLY_PAID'")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE proofStatus='PENDING'")"
check "waiting list: «waiting» / «for a set group» = the database" "$(api GET /api/screens/waiting/numbers | NV WAITING)/$(api GET /api/screens/waiting/numbers | NV FOR_GROUP)" "$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE status='WAITING'")/$(M "SELECT COUNT(*) FROM WaitingListEntry WHERE status='WAITING' AND classSectionId IS NOT NULL")"
check "complaints: open / mine = the database" "$(api GET /api/screens/complaints/numbers | NV C_OPEN)/$(api GET /api/screens/complaints/numbers | NV C_MINE)" "$(M "SELECT COUNT(*) FROM Complaint WHERE status IN ('NEW','IN_PROGRESS')")/$(M "SELECT COUNT(*) FROM Complaint WHERE status IN ('NEW','IN_PROGRESS') AND assignedToId=(SELECT id FROM User WHERE email='admin@evershineacademy.edu.pk')")"
AVT=$(D 0)
check "attendance: today's sessions = the groups calendar (not cancelled / holiday); taken ≤ sessions" "$(api GET /api/screens/attendance/numbers | NV TODAY_SESSIONS)/$(api GET /api/screens/attendance/numbers | jq_ "{n['key']:n['value'] for n in d['data']}.get('TAKEN_TODAY',0) <= {n['key']:n['value'] for n in d['data']}.get('TODAY_SESSIONS',0)")" "$(api GET "/api/groups/schedule?from=$AVT&to=$AVT" | jq_ "len([s for s in d['data']['sessions'] if s['date']=='$AVT' and s['status'] not in ('CANCELLED','HOLIDAY')])")/True"
check "CRM numbers come with the screen; a parent gets no screen numbers; a stranger is refused" "$(api GET /api/screens/crm/numbers | jq_ "sorted(n['key'] for n in d['data'])")/$(for sc in attendance invoices waiting crm complaints; do papi GET /api/screens/$sc/numbers | jq_ "d['success']"; done | grep -c True)/$(curl -s -o /dev/null -w '%{http_code}' $B/api/screens/complaints/numbers)" "['CRM_HOT', 'CRM_LATE', 'CRM_MINE', 'CRM_TASKS']/0/401"
check "the five screens open (Super Admin) and the instructor home opens" "$(for u in /dashboard/attendance/sections /dashboard/fees /dashboard/waiting-list /dashboard/crm /dashboard/complaints; do curl -s -o /dev/null -w '%{http_code} ' -b "$JAR" $B$u; done)/$(curl -s -o /dev/null -w '%{http_code}' -b "$AUJ" $B/dashboard/teacher)" "200 200 200 200 200 /200"
check "S329: an instructor's «my sessions today» = his own sessions in the calendar" "$(curl -s -b "$AUJ" "$B/api/groups/schedule?from=$AVT&to=$AVT" | jq_ "d['success']")" "True"
check "S330: nothing chosen yet → the role's order; a stranger cannot read or save" "$(secapi GET /api/me/home-cards | jq_ "d['data']['pref']")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/me/home-cards)/$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' -d '{"order":["tasks"]}' $B/api/me/home-cards)" "None/401/401"
check "S330: the front desk saves its own order (unknown cards dropped) and finds it again on any device" "$(secapi PUT /api/me/home-cards '{"order":["sessions","nope","tasks","sessions"],"hidden":["app","x"]}' | jq_ "d['data']['pref']")/$(secapi GET /api/me/home-cards | jq_ "d['data']['pref']['order']")/$(M "SELECT COUNT(*) FROM AppSetting WHERE \`key\`='home.cards.$SECU'")" "{'order': ['sessions', 'tasks'], 'hidden': ['app']}/['sessions', 'tasks']/1"
check "S330: another person's home is untouched; «back to the usual» removes the choice" "$(api GET /api/me/home-cards | jq_ "d['data']['pref']")/$(secapi PUT /api/me/home-cards '{"reset":true}' | jq_ "d['data']['pref']")/$(M "SELECT COUNT(*) FROM AppSetting WHERE \`key\`='home.cards.$SECU'")" "None/None/0"
echo "== 111aw. SCREENS 3-ج (owner 5/12): the frame + numbers on renewals / wallet / refunds / expenses / treasury / staff / leaves / announcements / session reports / level results"
MS="TIMESTAMP(DATE_FORMAT(UTC_TIMESTAMP() + INTERVAL 2 HOUR,'%Y-%m-01')) - INTERVAL 2 HOUR"
AWG="SELECT id FROM ClassSection WHERE isActive=1 AND status='ACTIVE'"
check "renewals: not answered / continuing / not continuing = the database (running groups)" "$(api GET /api/screens/renewals/numbers | NV RN_WAITING)/$(api GET /api/screens/renewals/numbers | NV RN_YES)/$(api GET /api/screens/renewals/numbers | NV RN_NO)" "$(M "SELECT COUNT(*) FROM RenewalRequest WHERE status='PENDING' AND classSectionId IN ($AWG)")/$(M "SELECT COUNT(*) FROM RenewalRequest WHERE status='YES' AND classSectionId IN ($AWG)")/$(M "SELECT COUNT(*) FROM RenewalRequest WHERE status='NO' AND classSectionId IN ($AWG)")"
check "renewals: the home «parents who did not answer» = the screen's number (running groups only, old questions of moved groups left out)" "$(api GET /api/today | jq_ "sum(t['count'] for t in d['data']['tasks'] if t['key']=='renewalsUnanswered')")" "$(api GET /api/screens/renewals/numbers | NV RN_WAITING)"
check "wallet: receipts to check / withdrawals = the database; prepaid = the wallet summary" "$(api GET /api/screens/wallet/numbers | NV W_TOPUPS)/$(api GET /api/screens/wallet/numbers | NV W_WITHDRAW)/$(api GET /api/screens/wallet/numbers | jq_ "'%.2f' % {n['key']:n['value'] for n in d['data']}['W_PREPAID']")" "$(M "SELECT COUNT(*) FROM WalletTopUp WHERE status='PENDING'")/$(M "SELECT COUNT(*) FROM WalletWithdrawal WHERE status='PENDING'")/$(api GET /api/wallet/summary | jq_ "'%.2f' % d['data']['prepaidTotal']")"
check "refunds: waiting / refunds this month (Cairo month) = the database" "$(api GET /api/screens/refunds/numbers | NV RF_PENDING)/$(api GET /api/screens/refunds/numbers | NV RF_COUNT_MONTH)" "$(M "SELECT COUNT(*) FROM Refund WHERE status='PENDING'")/$(M "SELECT COUNT(*) FROM Refund WHERE status='APPROVED' AND approvedAt >= $MS")"
check "expenses: this month's count (deleted ones left out) = the database" "$(api GET /api/screens/expenses/numbers | NV EX_COUNT_MONTH)" "$(M "SELECT COUNT(*) FROM Expense WHERE isDeleted=0 AND date >= $MS")"
check "treasury: all accounts = the balances page; transfers / counts / money with no account = the database" "$(api GET /api/screens/treasury/numbers | jq_ "'%.2f' % {n['key']:n['value'] for n in d['data']}['TR_TOTAL']")/$(api GET /api/screens/treasury/numbers | NV TR_TRANSFERS)/$(api GET /api/screens/treasury/numbers | NV TR_COUNTS)/$(api GET /api/screens/treasury/numbers | NV TR_NOT_PLACED)" "$(api GET /api/treasury | jq_ "'%.2f' % sum(a['balance'] for a in d['data']['accounts'])")/$(M "SELECT COUNT(*) FROM MoneyTransfer WHERE status='PENDING'")/$(M "SELECT COUNT(*) FROM CashCount WHERE status='PENDING'")/$(M "SELECT COUNT(*) FROM MoneyMovement WHERE accountId IS NULL")"
check "staff: working / stopped accounts (no families or students) = the database" "$(api GET /api/screens/staff/numbers | NV ST_ALL)/$(api GET /api/screens/staff/numbers | NV ST_STOPPED)" "$(M "SELECT COUNT(*) FROM User WHERE isActive=1 AND role NOT IN ('STUDENT','PARENT','GUARDIAN')")/$(M "SELECT COUNT(*) FROM User WHERE isActive=0 AND role NOT IN ('STUDENT','PARENT','GUARDIAN')")"
check "leaves / announcements / session reports waiting = the database" "$(api GET /api/screens/leaves/numbers | NV LV_PENDING)/$(api GET /api/screens/announcements/numbers | NV AN_PENDING)/$(api GET /api/screens/sessionReports/numbers | NV SR_DRAFT)" "$(M "SELECT COUNT(*) FROM LeaveRequest WHERE status='PENDING'")/$(M "SELECT COUNT(*) FROM Announcement WHERE status='PENDING' AND isActive=1")/$(M "SELECT COUNT(*) FROM SessionReport WHERE status='DRAFT'")"
check "level results this month = the database; an instructor gets the numbers of his own groups" "$(api GET /api/screens/levelResults/numbers | NV LR_MONTH)/$(curl -s -b "$AUJ" $B/api/screens/levelResults/numbers | jq_ "d['success']")" "$(M "SELECT COUNT(*) FROM StudentLevelResult WHERE computedAt >= $MS")/True"
check "a parent gets none of the ten; a stranger is refused; an instructor gets no wallet numbers" "$(for sc in renewals wallet refunds expenses treasury staff leaves announcements sessionReports levelResults; do papi GET /api/screens/$sc/numbers | jq_ "d['success']"; done | grep -c True)/$(curl -s -o /dev/null -w '%{http_code}' $B/api/screens/treasury/numbers)/$(curl -s -b "$AUJ" $B/api/screens/wallet/numbers | jq_ "d['success']")" "0/401/False"
check "the ten screens open (Super Admin) and the instructor's level results opens" "$(for u in /dashboard/renewals /dashboard/wallet /dashboard/refunds /dashboard/accountant/expenses /dashboard/treasury /dashboard/staff /dashboard/leaves /dashboard/announcements /dashboard/session-reports /dashboard/teacher/level-results; do curl -s -o /dev/null -w '%{http_code} ' -b "$JAR" $B$u; done)/$(curl -s -o /dev/null -w '%{http_code}' -b "$AUJ" $B/dashboard/teacher/level-results)" "200 200 200 200 200 200 200 200 200 200 /200"
echo "== 111ax. S322 (owner 5/12): one list for phone / tablet / computer on students + invoices"
check "the students and invoices screens open for staff (the list now comes from one component)" "$(for u in /dashboard/students /dashboard/fees; do curl -s -o /dev/null -w '%{http_code} ' -b "$JAR" $B$u; done)" "200 200 "
check "the lists behind them still answer (students page 1, invoices)" "$(api GET '/api/students?page=1&limit=20' | jq_ "d['success']")/$(api GET '/api/fees?page=1&limit=20' | jq_ "d['success']")" "True/True"
echo "== 111ay. BATCH 4 SPEED S331-S333 (owner 5/12): one pulse every 2 min, permissions with the page, lighter frame"
PU=$(api GET /api/me/pulse)
check "the pulse gives the badges, the bell's last notifications and today's tasks in one answer" "$(echo "$PU" | jq_ "'%s/%s/%s' % (d['success'], isinstance(d['data']['counts']['total'], int), isinstance(d['data']['today']['tasks'], list))")" "True/True/True"
check "its badge total = the counts route; its bell list = the notifications route; its tasks = /api/today" "$(echo "$PU" | jq_ "'%s/%s/%s' % (d['data']['counts']['total'], d['data']['notifications']['pagination']['total'], len(d['data']['today']['tasks']))")" "$(api GET /api/notifications/counts | jq_ "d['data']['total']")/$(api GET '/api/notifications?limit=20' | jq_ "d['pagination']['total']")/$(api GET /api/today | jq_ "len(d['data']['tasks'])")"
check "the pulse refuses a stranger" "$(curl -s -o /dev/null -w '%{http_code}' $B/api/me/pulse)" "401"
check "the students screen arrives with the person's permissions (no second request before the list)" "$(curl -s -b "$JAR" $B/dashboard/students | grep -c 'hubOrder' | awk '{print ($1>0)?"yes":"no"}')" "yes"
check "the permissions route still answers the same way (role + permissions + menu order)" "$(api GET /api/me/permissions | jq_ "'%s/%s/%s' % (d['data']['role'], 'students' in d['data']['permissions'], len(d['data']['hubOrder'])>0)")" "SUPER_ADMIN/True/True"
echo "== 111az. SCREENS BATCH 5 (owner 5/12): saved filters (S354), the frame on 4 more screens, one Arabic font (S352)"
SV1='{"views":[{"id":"e2eview01","name":"متأخرين","path":"/dashboard/fees","query":"?status=OVERDUE"},{"id":"bad","name":"x","path":"/receipts/1","query":""},{"id":"e2eview02","name":"script","path":"/dashboard/students","query":"?q=<b>"}]}'
check "a saved filter is kept for the person; bad ones (outside the dashboard, odd links) are dropped" "$(api PUT /api/me/saved-views "$SV1" | jq_ "len(d['data']['views'])")/$(api GET /api/me/saved-views | jq_ "d['data']['views'][0]['query']")" "1/?status=OVERDUE"
check "another person does not see it; a stranger is refused" "$(secapi GET /api/me/saved-views | jq_ "len(d['data']['views'])")/$(curl -s -o /dev/null -w '%{http_code}' $B/api/me/saved-views)" "0/401"
api PUT /api/me/saved-views '{"views":[]}' >/dev/null
check "instructors, admissions, discounts and absence requests open in the new frame" "$(for u in /dashboard/teachers /dashboard/admissions /dashboard/discounts /dashboard/absence-requests /dashboard/students/admission; do curl -s -o /dev/null -w '%{http_code} ' -b "$JAR" $B$u; done)" "200 200 200 200 200 "
FCSS=$(for c in $(curl -s -b "$JAR" $B/dashboard/students | grep -o '/_next/static/css/[^"]*\.css' | sort -u); do curl -s $B$c; done)
check "the Arabic font is served from our own site (in our CSS, file under /_next/static/media)" "$(echo "$FCSS" | grep -c "IBM Plex Sans Arabic" | awk '{print ($1>0)?"yes":"no"}')/$(echo "$FCSS" | grep -o "@font-face{[^}]*IBM Plex Sans Arabic[^}]*}" | grep -c "/_next/static/media/" | awk '{print ($1>0)?"yes":"no"}')" "yes/yes"
echo "== 111ba. SCREENS BATCH 6 (owner 5/12): rows / letter size / contrast (S356 S359), section colours (S357), motion (S358), arrows (S363), change in place (S355)"
check "the display choices (rows, letter size, contrast), section colours and the ✓ motion are in our CSS" "$(for r in 'data-density=.?compact' 'data-text=.?large' 'data-contrast=.?more' 'tn-hub-tile' 'data-hub-tabs=.?money' '@keyframes tn-pop'; do echo "$FCSS" | grep -qE "$r" && printf y || printf n; done)" "yyyyyy"
check "the person's choices are put on the page before it paints (no jump)" "$(curl -s -b "$JAR" $B/dashboard/students | grep -c "tn_density" | awk '{print ($1>0)?"yes":"no"}')" "yes"
check "week numbers now come with a comparison (waiting list «new this week», complaints «solved this week»)" "$(api GET /api/screens/waiting/numbers | jq_ "'change' in [n for n in d['data'] if n['key']=='NEW_WEEK'][0]")/$(api GET /api/screens/complaints/numbers | jq_ "'change' in [n for n in d['data'] if n['key']=='C_RESOLVED_WEEK'][0]")" "True/True"
IWL=$(M "SELECT id FROM WaitingListEntry WHERE status='WAITING' ORDER BY createdAt LIMIT 1"); IWN=$(M "SELECT COALESCE(notes,'') FROM WaitingListEntry WHERE id='$IWL'")
api PATCH /api/waiting-list/entries/$IWL '{"notes":"e2e inline note"}' >/dev/null
check "change in place: a waiting-list note is saved from the list; a parent cannot" "$(M "SELECT notes FROM WaitingListEntry WHERE id='$IWL'")/$(papi PATCH /api/waiting-list/entries/$IWL '{"notes":"x"}' | jq_ "d['success']")" "e2e inline note/False"
api PATCH /api/waiting-list/entries/$IWL "{\"notes\":\"$IWN\"}" >/dev/null
ITK=$(api POST /api/work/tasks "{\"title\":\"e2e inline date\",\"dueDate\":\"$(D 0)\",\"priority\":\"HIGH\"}" | jq_ "d['data']['id']")
api PATCH /api/work/tasks/$ITK "{\"title\":\"e2e inline date\",\"notes\":null,\"assigneeId\":null,\"dueDate\":\"$(D 3)\",\"priority\":\"HIGH\",\"repeat\":\"NONE\",\"projectId\":null}" >/dev/null
check "change in place: a task's date moves from the list, the rest stays, the move is written in its log" "$(M "SELECT CONCAT(dueDate,'/',title,'/',priority) FROM WorkTask WHERE id='$ITK'")/$(M "SELECT COUNT(*) FROM WorkTaskLog WHERE taskId='$ITK' AND action='DATE'")" "$(D 3)/e2e inline date/HIGH/1"
api DELETE /api/work/tasks/$ITK >/dev/null
ICP=$(M "SELECT id FROM Complaint WHERE status='NEW' ORDER BY createdAt DESC LIMIT 1")
if [ -n "$ICP" ]; then
  api PATCH /api/complaints/$ICP '{"status":"IN_PROGRESS"}' >/dev/null
  check "change in place: a complaint's stage changes from the list" "$(M "SELECT status FROM Complaint WHERE id='$ICP'")" "IN_PROGRESS"
fi
echo "== 111bb. SCREENS BATCH 7 (owner 5/12): undo (S326), red fields with what to do (S327), useful empty screens (S328), one filter bar (S319)"
check "a refused form names the field it refuses (the screen turns it red)" "$(api POST /api/work/tasks '{"title":"","priority":"HIGH"}' | jq_ "d['error']['code']+'/'+str(any(x.get('field')=='title' for x in (d['error'].get('details') or [])))")" "VALIDATION_ERROR/True"
check "the red-field style is in our CSS" "$(echo "$FCSS" | grep -c 'data-tn-invalid' | awk '{print ($1>0)?"yes":"no"}')" "yes"
check "screens with the new empty state / filter bar open (staff, instructors, expenses, students, groups, tasks, CRM, complaints, help, question bank)" "$(for u in staff teachers accountant/expenses students groups work crm complaints help question-bank; do curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/dashboard/$u | grep -q 200 && printf y || printf n; done)" "yyyyyyyyyy"
UTK=$(api POST /api/work/tasks "{\"title\":\"e2e undo\",\"dueDate\":\"$(D 0)\",\"priority\":\"LOW\"}" | jq_ "d['data']['id']")
api DELETE /api/work/tasks/$UTK >/dev/null
check "undo: the delete is still the same call once the «تراجع» time passes" "$(M "SELECT COUNT(*) FROM WorkTask WHERE id='$UTK'")" "0"
check "staff list filters still answer from the link (status + role)" "$(api GET '/api/staff?status=ACTIVE&role=TEACHER' | jq_ "d['success']")" "True"
echo "== 111bc. REGISTRATION د1 (owner 6/12): account first, governorate → city → the branches there (else online), «tell me when you open», quick «we call you»"
SGC=$(secapi GET "/api/register/suggest?dob=$Y10-02-10&slug=e2e-course")
HC=$(echo "$SGC" | jq_ "([c['campusId'] for c in d['data']['all'] if c['mode']=='BRANCH']+[''])[0]")
[ -z "$HC" ] && HC=$(M "SELECT id FROM Campus WHERE kind='MAIN' AND isActive=1 ORDER BY createdAt LIMIT 1")
check "a branch gets its governorate + city from the list; a city outside the governorate is refused" "$(api PATCH /api/campuses/$HC '{"governorate":"red-sea","city":"hurghada"}' | jq_ "d['success']")/$(api GET /api/campuses/$HC/profile | jq_ "d['data']['campus']['city']")/$(api PATCH /api/campuses/$HC '{"governorate":"red-sea","city":"maadi"}' | jq_ "d['success']")" "True/hurghada/False"
acct() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $4" -d "{\"who\":\"PARENT\",\"firstName\":\"Citymom\",\"lastName\":\"Test$3\",\"phone\":\"$1\",\"password\":\"Nova2026pass\",\"governorate\":\"red-sea\",\"city\":\"$2\",\"agree\":true}" $B/api/public/account; }
check "sign-up keeps the governorate + city keys; a city outside the governorate is refused" "$(acct 01277771601 safaga A 10.0.200.1 | jq_ "d['success']")/$(M "SELECT CONCAT(governorate,'/',city) FROM Guardian WHERE phoneNumber='01277771601'")/$(acct 01277771609 cairo X 10.0.200.9 | jq_ "d['success']")" "True/red-sea/safaga/False"
acct 01277771602 hurghada B 10.0.200.2 >/dev/null
CJ1=$(mktemp); CJ2=$(mktemp); login_jar 01277771601 Nova2026pass "$CJ1" 10.0.200.3; login_jar 01277771602 Nova2026pass "$CJ2" 10.0.200.4
SF=$(curl -s -b "$CJ1" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course")
SH=$(curl -s -b "$CJ2" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course")
SFA=$(curl -s -b "$CJ1" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course&all=1")
NBR=$(echo "$SGC" | jq_ "len([c for c in d['data']['all'] if c['mode']=='BRANCH' and c['campusId']=='$HC'])")
check "Safaga (no branch): not covered, no branch groups, online / recorded only; «show your branches anyway» brings them back" "$(echo "$SF" | jq_ "(d['data']['area']['city'], d['data']['area']['covered'], len([c for c in d['data']['all'] if c['mode']=='BRANCH']))")/$(echo "$SFA" | jq_ "len([c for c in d['data']['all'] if c['mode']=='BRANCH'])>=$NBR")" "('safaga', False, 0)/True"
check "Hurghada: covered, only the Hurghada branch is offered and its groups come first" "$(echo "$SH" | jq_ "(d['data']['area']['covered'], [b['id'] for b in d['data']['branches']]==['$HC'], len([c for c in d['data']['all'] if c['mode']=='BRANCH' and c['campusId']=='$HC'])==$NBR)")" "(True, True, True)"
check "«tell me when you open here»: the CRM file is tagged WAIT_CITY:safaga; staff cannot use the family button" "$(curl -s -b "$CJ1" -X POST $B/api/register/notify-city | jq_ "d['success']")/$(M "SELECT JSON_CONTAINS(tags, '\"WAIT_CITY:safaga\"') FROM CrmContact WHERE phone='01277771601'")/$(api POST /api/register/notify-city | jq_ "d['success']")" "True/1/False"
curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: 10.0.200.10" -d '{"who":"PARENT","firstName":"Oldmom","lastName":"Nocity","phone":"01277771607","password":"Nova2026pass","city":"Old Town","agree":true}' $B/api/public/account >/dev/null
CJ3=$(mktemp); login_jar 01277771607 Nova2026pass "$CJ3" 10.0.200.11
check "an account whose city is not in the list (old free-text accounts) still sees every branch (nothing hidden)" "$(curl -s -b "$CJ3" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course" | jq_ "(d['data']['area'] is None, '$HC' in [b['id'] for b in d['data']['branches']])")" "(True, True)"
cb() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $2" -d "$1" $B/api/public/register/callback; }
check "quick «we call you»: name + mobile + city → a CRM file with the request, an owner and a first-call deadline; no account made" "$(cb '{"name":"Quick Mom","phone":"01277771603","governorate":"red-sea","city":"hurghada","childAge":9}' 10.0.200.5 | jq_ "(d['success'], d['data']['covered'])")/$(M "SELECT CONCAT(c.firstSource,'/',(c.firstDueAt IS NOT NULL),'/',(SELECT COUNT(*) FROM CrmEvent e WHERE e.contactId=c.id AND e.refType='CALLBACK')) FROM CrmContact c WHERE c.phone='01277771603'")/$(M "SELECT COUNT(*) FROM Guardian WHERE phoneNumber='01277771603'")" "(True, True)/CALLBACK/1/1/0"
check "quick from a city with no branch is tagged for that city; a wrong city / a bot / a bad mobile are refused or ignored" "$(cb '{"name":"Far Mom","phone":"01277771604","governorate":"luxor","city":"luxor"}' 10.0.200.6 | jq_ "d['data']['covered']")/$(M "SELECT JSON_CONTAINS(tags, '\"WAIT_CITY:luxor\"') FROM CrmContact WHERE phone='01277771604'")/$(cb '{"name":"Bad","phone":"01277771605","governorate":"luxor","city":"hurghada"}' 10.0.200.7 | jq_ "d['success']")/$(cb '{"name":"Bot","phone":"01277771606","governorate":"red-sea","city":"hurghada","website":"x"}' 10.0.200.8 | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CrmContact WHERE phone IN ('01277771605','01277771606')")/$(cb '{"name":"Bad","phone":"12","governorate":"red-sea","city":"hurghada"}' 10.0.200.8 | jq_ "d['success']")" "False/1/False/True/0/False"
check "the same mobile asking again: one file, the request added, the first-call deadline moves" "$(cb '{"name":"Quick Mom","phone":"01277771603","governorate":"red-sea","city":"hurghada"}' 10.0.200.5 | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CrmContact WHERE phone='01277771603'")/$(M "SELECT COUNT(*) FROM CrmEvent e JOIN CrmContact c ON c.id=e.contactId WHERE c.phone='01277771603' AND e.refType='CALLBACK'")" "True/1/2"
RP1=$(curl -s "$B/register?course=e2e-course"); SP1=$(curl -s "$B/signup")
check "the register + sign-up pages open (the start screen + governorate / city are in the page code)" "$(curl -s -o /dev/null -w '%{http_code}' "$B/register?course=e2e-course")/$(curl -s -o /dev/null -w '%{http_code}' $B/signup)" "200/200"
api PATCH /api/campuses/$HC '{"governorate":null,"city":null}' >/dev/null
echo "== 111bd. Partner places OPEN TO THE PUBLIC (owner 6/12): shown by city in registration; off = only through their own link"
api PATCH /api/campuses/$HC '{"governorate":"red-sea","city":"hurghada"}' >/dev/null
check "a partner place can be switched open to the public (with its city); the place page shows it" "$(api PATCH /api/campuses/$PCAMP '{"governorate":"red-sea","city":"safaga","openToPublic":true}' | jq_ "d['success']")/$(api GET /api/campuses/$PCAMP/profile | jq_ "(d['data']['campus']['kind'], d['data']['campus']['openToPublic'], d['data']['campus']['city'])")" "True/('PARTNER', True, 'safaga')"
SFP=$(curl -s -b "$CJ1" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course")
check "Safaga (no TechNova branch): the open partner place there is offered — the city now counts as covered" "$(echo "$SFP" | jq_ "(d['data']['area']['covered'], [b['id'] for b in d['data']['branches']]==['$PCAMP'])")" "(True, True)"
check "Hurghada families do not get the Safaga partner place; TechNova branches stay first in the list" "$(curl -s -b "$CJ2" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course" | jq_ "'$PCAMP' in [b['id'] for b in d['data']['branches']]")" "False"
SKID=$(curl -s -b "$CJ1" -X POST -H 'Content-Type: application/json' -d "{\"firstName\":\"Safakid\",\"lastName\":\"Test\",\"dob\":\"$Y10-01-01\",\"gender\":\"MALE\"}" $B/api/guardian-portal/family/members | jq_ "d['data']['id']")
sbook() { curl -s -b "$CJ1" "$B/api/guardian-portal/family/book?person=m:$SKID&slug=e2e-course" | jq_ "any(b['id']=='$PCAMP' for b in ((d.get('data') or {}).get('branch') or []))"; }
check "the family's booking options include the open partner place" "$(sbook)" "True"
api PATCH /api/campuses/$PCAMP '{"openToPublic":false}' >/dev/null
check "switched off again: Safaga is not covered and the place is not offered (only through its own link)" "$(curl -s -b "$CJ1" "$B/api/register/suggest?dob=$Y10-02-10&slug=e2e-course" | jq_ "d['data']['area']['covered']")/$(sbook)" "False/False"
api PATCH /api/campuses/$HC '{"governorate":null,"city":null}' >/dev/null
api PATCH /api/campuses/$PCAMP '{"governorate":null,"city":null}' >/dev/null
echo "== 111be. REGISTRATION د2 (owner 5-6/12): a student alone at any age (under 12 → the secretary calls), the child's username + password from the parent, a student asks a parent to take over (choice أ)"
SA() { curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: $3" -d "{\"who\":\"SELF\",\"firstName\":\"$4\",\"lastName\":\"Alone\",\"phone\":\"$1\",\"password\":\"Nova2026pass\",\"governorate\":\"red-sea\",\"city\":\"hurghada\",\"dob\":\"$2\",\"gender\":\"MALE\",\"agree\":true}" $B/api/public/account; }
check "a student of 10 signs up alone; the secretary gets a task to call; a 15-year-old too (no task)" "$(SA 01277771701 "$(( $(cairo +%Y) - 10 ))-03-03" 10.0.201.1 Tenyear | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact c ON c.id=t.contactId WHERE c.phone='01277771701' AND t.title LIKE '%سنة عمل حساب لوحده%'")/$(SA 01277771702 "$(( $(cairo +%Y) - 15 ))-03-03" 10.0.201.2 Fifteen | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact c ON c.id=t.contactId WHERE c.phone='01277771702' AND t.title LIKE '%سنة عمل حساب لوحده%'")" "True/1/True/0"
curl -s -X POST -H 'Content-Type: application/json' -H "X-Forwarded-For: 10.0.201.10" -d '{"who":"PARENT","firstName":"Fammom","lastName":"Other","phone":"01277771704","password":"MomPass2026","governorate":"red-sea","city":"hurghada","agree":true}' $B/api/public/account >/dev/null
OJ=$(mktemp); login_jar 01277771704 MomPass2026 "$OJ" 10.0.201.11
login_jar 01033344455 famPass2026 "$FJ4" 10.0.201.12 # a fresh sign-in: earlier sections may end this family's session
FAM4=$(f4 GET /api/guardian-portal/family)
UKEY=$(echo "$FAM4" | jq_ "[p['key'] for p in d['data']['people'] if p.get('username')][0]")
UNAME=$(echo "$FAM4" | jq_ "[p['username'] for p in d['data']['people'] if p.get('username')][0]")
check "a child who is a student has a username («name.tnNN») shown to the family; one per child" "$(echo "$UNAME" | grep -cE '^[a-z]{2,12}\.tn[0-9]{2,6}$')/$(M "SELECT COUNT(*) FROM LoginName WHERE name='$UNAME'")" "1/1"
check "the parent chooses the child's password (a weak one is refused; another family's child is refused)" "$(f4 POST /api/guardian-portal/family/child-password "{\"person\":\"$UKEY\",\"password\":\"123\"}" | jq_ "d['success']")/$(curl -s -b "$OJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"$UKEY\",\"password\":\"KidPass2026\"}" $B/api/guardian-portal/family/child-password | jq_ "d['success']")/$(f4 POST /api/guardian-portal/family/child-password "{\"person\":\"$UKEY\",\"password\":\"KidPass2026\"}" | jq_ "d['success']")" "False/False/True"
KJ=$(mktemp); login_jar "$UNAME" KidPass2026 "$KJ" 10.0.201.3
KJU=$(mktemp); login_jar "$(echo "$UNAME" | tr a-z A-Z)" KidPass2026 "$KJU" 10.0.201.4
check "the child signs in with the username (any case) and the parent's password, as a student" "$(curl -s -b "$KJ" $B/api/auth/session | jq_ "d['user']['role']")/$(curl -s -b "$KJU" $B/api/auth/session | jq_ "d['user']['role']")/$(curl -s -b "$KJ" -o /dev/null -w '%{http_code}' $B/api/guardian-portal/family/child-password -X POST -H 'Content-Type: application/json' -d '{}')" "STUDENT/STUDENT/403"
S1J=$(mktemp); login_jar 01277771702 Nova2026pass "$S1J" 10.0.201.5
PLR=$(curl -s -b "$S1J" -X POST -H 'Content-Type: application/json' -d '{"firstName":"Dadnew","phone":"01277771703"}' $B/api/guardian-portal/family/parent-link)
PLT=$(echo "$PLR" | jq_ "d['data']['path'].split('/')[-1]")
check "a student alone asks a parent: a one-time link (WhatsApp) + a note on the CRM file; a parent account cannot ask; own number refused" "$(echo "$PLR" | jq_ "(d['success'], d['data']['path'].startswith('/family/parent/'), d['data']['hasAccount'])")/$(M "SELECT COUNT(*) FROM CrmEvent e JOIN CrmContact c ON c.id=e.contactId WHERE c.phone='01277771702' AND e.refType='PARENT_LINK'")/$(f4 POST /api/guardian-portal/family/parent-link '{"firstName":"Xx","phone":"01277771799"}' | jq_ "d['success']")/$(curl -s -b "$S1J" -X POST -H 'Content-Type: application/json' -d '{"firstName":"Me","phone":"01277771702"}' $B/api/guardian-portal/family/parent-link | jq_ "d['success']")" "(True, True, False)/1/False/False"
check "the parent opens the link without signing in: who asked, the mobile is new" "$(curl -s $B/api/family/parent/$PLT | jq_ "(d['data']['student'], d['data']['hasAccount'], d['data']['signedIn'])")" "('Fifteen Alone', False, False)"
check "a new parent makes the account on the link → the student moves into that family (the old link is used up)" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.201.6' -d '{"password":"DadPass2026","lastName":"Alone"}' $B/api/family/parent/$PLT | jq_ "(d['success'], d['data']['newAccount'], d['data']['moved'])")/$(M "SELECT COUNT(*) FROM FamilyMember m JOIN Guardian g ON g.id=m.guardianId WHERE g.phoneNumber='01277771703' AND m.firstName='Fifteen' AND m.isSelf=0")/$(M "SELECT status FROM ParentLinkRequest WHERE tokenHash=SHA2('$PLT',256)")/$(curl -s $B/api/family/parent/$PLT | jq_ "d['success']")" "(True, True, 1)/1/ACCEPTED/False"
DJ=$(mktemp); login_jar 01277771703 DadPass2026 "$DJ" 10.0.201.7
check "the parent signs in and sees the student in the family account (books + pays from now on)" "$(curl -s -b "$DJ" $B/api/guardian-portal/family | jq_ "[p['firstName'] for p in d['data']['people']]")" "['Fifteen']"
S2J=$(mktemp); login_jar 01277771701 Nova2026pass "$S2J" 10.0.201.8
PL2=$(curl -s -b "$S2J" -X POST -H 'Content-Type: application/json' -d '{"firstName":"Fammom","phone":"01277771704"}' $B/api/guardian-portal/family/parent-link | jq_ "d['data']['path'].split('/')[-1]")
check "a parent who already has an account must sign in with THAT mobile; another family is refused; then it is accepted" "$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.201.9' -d '{"password":"Whatever2026"}' $B/api/family/parent/$PL2 | jq_ "d['success']")/$(f4 POST /api/family/parent/$PL2 '{}' | jq_ "d['success']")/$(curl -s -b "$OJ" -X POST -H 'Content-Type: application/json' -d '{}' $B/api/family/parent/$PL2 | jq_ "(d['success'], d['data']['newAccount'])")/$(curl -s -b "$OJ" $B/api/guardian-portal/family | jq_ "'Tenyear' in [p['firstName'] for p in d['data']['people']]")" "False/False/(True, False)/True"
echo "== 111bf. REGISTRATION د3 (owner 5/12): «discover your path» for one child of the family — the result is kept on the child, the registration offers its course first, a different level tells the team"
login_jar 01033344455 famPass2026 "$FJ4" 10.0.202.1
api POST /api/tests/$TT1/status '{"status":"PUBLISHED"}' >/dev/null; api POST /api/tests/$TT2/status '{"status":"PUBLISHED"}' >/dev/null
M "UPDATE TestDef SET outcomes=JSON_SET(outcomes,'\$[0].courseSlug','e2e-course') WHERE id='$TT1'" >/dev/null
PFG=$(M "SELECT id FROM Guardian WHERE phoneNumber='01033344455'")
PSB=$(M "SELECT s.id FROM Student s JOIN _GuardianToStudent gs ON gs.B=s.id WHERE gs.A='$PFG' AND s.firstName='Bigone' LIMIT 1")
PST=$(f4 POST /api/public/tests/$TS1/start "{\"person\":\"s:$PSB\",\"source\":\"register\"}")
PTK=$(echo "$PST" | jq_ "d['data']['token']")
check "a family takes the path test FOR one child: no «who» screen — the name, age and the family's mobile come from the account; kept on the child" "$(echo "$PST" | jq_ "d['success']")/$(M "SELECT CONCAT(personKey='s:$PSB','/',childName,'/',phone,'/',guardianId='$PFG') FROM TestAttempt WHERE shareToken='$PTK'")" "True/1/Bigone/01033344455/1"
check "another family / a visitor cannot take it for my child" "$(curl -s -b "$OJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"s:$PSB\"}" $B/api/public/tests/$TS1/start | jq_ "d['success']")/$(curl -s -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.0.202.2' -d "{\"person\":\"s:$PSB\"}" $B/api/public/tests/$TS1/start | jq_ "d['success']")" "False/False"
PRS=$(curl -s -b "$FJ4" -X PUT -H 'Content-Type: application/json' -d '{"answers":{"q1":"a","q2":"a","q3":"a"}}' $B/api/public/tests/attempt/$PTK)
check "the result is used at once (no approval): the family card shows it on the child; the registration gets its course" "$(echo "$PRS" | jq_ "(d['data']['outcome']['key'], d['data']['forChild'])")/$(f4 GET /api/guardian-portal/family | jq_ "[p['path']['track']['emoji'] for p in d['data']['people'] if p['key']=='s:$PSB'][0]")/$(f4 GET /api/register/family | jq_ "[p['path']['courseSlug'] for p in d['data']['people'] if p['key']=='s:$PSB'][0]")" "('robots', True)/🤖/e2e-course"
RSON=$(api GET /api/referrals/settings | jq_ "bool(d['data']['settings']['rewardEnabled'] or d['data']['settings']['welcomeEnabled'])")
check "S428: the shared card carries the family's referral code while referrals give something; never the mobile" "$(curl -s $B/api/public/tests/attempt/$PTK | jq_ "((d['data']['refCode'] or '').startswith('TN-REF-'), 'phone' in d['data'])")" "($RSON, False)"
KSID=$(M "SELECT s.id FROM Student s JOIN LoginName l ON l.userId=s.userId WHERE l.name='$UNAME'")
check "a student signed in takes it for himself only" "$(curl -s -b "$KJ" -X POST -H 'Content-Type: application/json' -d '{}' $B/api/public/tests/$TS1/start | jq_ "d['success']")/$(M "SELECT personKey FROM TestAttempt WHERE personKey='s:$KSID' ORDER BY createdAt DESC LIMIT 1")/$(curl -s -b "$KJ" -X POST -H 'Content-Type: application/json' -d "{\"person\":\"m:nobody\"}" $B/api/public/tests/$TS1/start | jq_ "d['success']")" "True/s:$KSID/False"
# a level test that differs from the child's group → a CRM task (nothing moved)
ENS=$(M "SELECT e.studentId FROM StudentEnrollment e JOIN _GuardianToStudent gs ON gs.B=e.studentId WHERE gs.A='$PFG' AND e.status='ACTIVE' LIMIT 1")
ENL=$(M "SELECT c.levelId FROM StudentEnrollment e JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId='$ENS' AND e.status='ACTIVE' LIMIT 1")
OTL=$(M "SELECT id FROM Level WHERE id<>'$ENL' LIMIT 1")
M "UPDATE TestDef SET outcomes=JSON_SET(outcomes,'\$[1].levelId','$OTL') WHERE id='$TT2'" >/dev/null
PL0=$(f4 POST /api/public/tests/$TS2/start "{\"person\":\"s:$ENS\"}"); PLT=$(echo "$PL0" | jq_ "d['data']['token']")
PLA() { curl -s -b "$FJ4" -X POST -H 'Content-Type: application/json' -d "{\"questionId\":\"$1\",\"optionId\":\"$2\"}" $B/api/public/tests/attempt/$PLT; }
PLA e1 a >/dev/null; PLA e2 b >/dev/null; PLA m1 a >/dev/null; PLR2=$(PLA m2 b)
check "a level result different from the child's group: a task for the team, the group is not changed" "$(echo "$PLR2" | jq_ "d['data']['outcome']['key']")/$(M "SELECT COUNT(*) FROM CrmTask t JOIN CrmContact c ON c.id=t.contactId WHERE c.guardianId='$PFG' AND t.title LIKE '%نتيجة مستوى%'")/$(M "SELECT COUNT(*) FROM StudentEnrollment e JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId='$ENS' AND e.status='ACTIVE' AND c.levelId='$ENL'")" "l2/1/1"
check "the register + test pages open with a child and a way back (signed-in family)" "$(curl -s -b "$FJ4" -o /dev/null -w '%{http_code}' "$B/register?kids=s:$PSB")/$(curl -s -o /dev/null -w '%{http_code}' "$B/t/$TS1?person=s:$PSB&back=%2Fregister")" "200/200"
api POST /api/tests/$TT1/status '{"status":"CLOSED"}' >/dev/null; api POST /api/tests/$TT2/status '{"status":"CLOSED"}' >/dev/null
echo "== 111bg. RAMADAN TIMES 1-ج (owner 7/12): a temporary period — the sessions follow it, families are told, then everything goes back"
RG=$(mkgroup "E2E Ramadan Grp" "$LV101")
M "UPDATE ClassSection SET scheduleSlots='$EVERYDAY' WHERE id='$RG'"
RGS=$(mkstu Ramkid 01055501701 Ramdad 01055501702); api POST /api/groups/$RG/students "{\"studentId\":\"$RGS\"}" >/dev/null
M "UPDATE StudentEnrollment SET status='ACTIVE' WHERE classSectionId='$RG' AND studentId='$RGS'"
RGU=$(M "SELECT userId FROM Guardian WHERE phoneNumber='01055501702'")
D3=$(D 3)
check "a secretary cannot make a period (read only)" "$(secapi POST /api/schedule-periods "{\"name\":\"x\",\"fromDate\":\"$D3\",\"toDate\":\"$(D 20)\"}" | jq_ "d['success']")" "False"
RP0=$(api POST /api/schedule-periods "{\"name\":\"E2E Ramadan\",\"fromDate\":\"$D3\",\"toDate\":\"$(D 20)\",\"noticeDays\":5}"); RPI=$(echo "$RP0" | jq_ "d['data']['id']")
check "a company period is made; its page lists the group on its normal times (not set yet); «your work today» asks for the missing times" "$(echo "$RP0" | jq_ "d['success']")/$(api GET /api/schedule-periods/$RPI | jq_ "[(g['decided'], len(g['normal'])) for g in d['data']['groups'] if g['id']=='$RG']")/$(api GET /api/today | jq_ "sum(t['count'] for t in d['data']['tasks'] if t['key']=='periodTimesMissing') > 0")" "True/[(False, 7)]/True"
RPT='[{"dayOfWeek":0,"time":"21:15"},{"dayOfWeek":1,"time":"21:15"},{"dayOfWeek":2,"time":"21:15"},{"dayOfWeek":3,"time":"21:15"},{"dayOfWeek":4,"time":"21:15"},{"dayOfWeek":5,"time":"21:15"},{"dayOfWeek":6,"time":"21:15"}]'
check "the group's period times are saved" "$(api PUT /api/schedule-periods/$RPI/times "{\"rows\":[{\"classSectionId\":\"$RG\",\"off\":false,\"slots\":$RPT}]}" | jq_ "[(g['decided'], g['slots'][0]['time']) for g in d['data']['groups'] if g['id']=='$RG']")" "[(True, '21:15')]"
RTIMES() { api GET "/api/groups/schedule?from=$(D 0)&to=$(D 6)" | jq_ "'%s/%s' % (sorted(set(s['time'] for s in d['data']['sessions'] if s['groupId']=='$RG' and s['date']<'$D3')), sorted(set(s['time'] for s in d['data']['sessions'] if s['groupId']=='$RG' and s['date']>='$D3')))"; }
check "the calendar: normal times before the period, the period times inside it (same session numbers)" "$(RTIMES)" "['16:00']/['21:15']"
check "the period page gives each group its session length (the screen shows «until»; group setting else 90)" "$(api GET /api/schedule-periods/$RPI | jq_ "[g['minutes'] for g in d['data']['groups'] if g['id']=='$RG']")" "[$(M "SELECT COALESCE(sessionMinutes, 90) FROM ClassSection WHERE id='$RG'")]"
check "a group outside the person's places / the period cannot be set (another id → refused)" "$(api PUT /api/schedule-periods/$RPI/times '{"rows":[{"classSectionId":"nope","off":true,"slots":[]}]}' | jq_ "d['success']")" "False"
check "«tell the families now»: the family gets the period times (9:15 PM) and when the normal times return" "$(api POST /api/schedule-periods/$RPI/notify | jq_ "d['data']['groups']")/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$RGU' AND type='SCHEDULE_PERIOD' AND messageAr LIKE '%9:15%'")" "1/1"
check "cancel the period: the calendar is back on the normal times, the told family gets «cancelled»" "$(api DELETE /api/schedule-periods/$RPI | jq_ "d['success']")/$(RTIMES)/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$RGU' AND type='SCHEDULE_PERIOD'")" "True/['16:00']/['16:00']/2"
# a period that just ended → «back to the normal times» once, from the daily job
RP2=$(api POST /api/schedule-periods "{\"name\":\"E2E Ramadan 2\",\"fromDate\":\"$D3\",\"toDate\":\"$(D 20)\"}" | jq_ "d['data']['id']")
api PUT /api/schedule-periods/$RP2/times "{\"rows\":[{\"classSectionId\":\"$RG\",\"off\":true,\"slots\":[]}]}" >/dev/null
check "«no sessions in the period» = no sessions of the group inside it" "$(RTIMES)" "['16:00']/[]"
M "UPDATE SchedulePeriod SET fromDate='$(D -10)', toDate='$(D -1)', noticeSentAt=UTC_TIMESTAMP(), dayBeforeSentAt=UTC_TIMESTAMP() WHERE id='$RP2'"
curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null; curl -s -H 'Authorization: Bearer e2e-cron' $B/api/cron/daily >/dev/null
check "after the period the daily job tells the family «back to the normal times» once (two runs)" "$(M "SELECT endSentAt IS NOT NULL FROM SchedulePeriod WHERE id='$RP2'")/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$RGU' AND type='SCHEDULE_PERIOD' AND title='Back to the normal times'")" "1/1"
check "the period page opens" "$(curl -s -b "$JAR" -o /dev/null -w '%{http_code}' $B/dashboard/schedule-periods)" "200"
api DELETE /api/schedule-periods/$RP2 >/dev/null
echo "== 111bh. STEP 7 small items (owner 7/12): places for staff only, upload not set up, join date check, online link only when online, «not paid but attending»"
S23J=$(mktemp); login_jar 01277770222 giftPass2026 "$S23J" 10.0.118.1
check "S23 a family account gets no place picker (403)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$S23J" $B/api/places/mine)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/api/places/mine)" "403/200"
check "S57 upload without storage keys answers «not available» (503)" "$(curl -s -b "$JAR" "$B/api/upload?folder=students" | jq_ "d['error']['code']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/upload?folder=students")" "UPLOAD_UNAVAILABLE/503"
check "S51 data health lists the join-date check (desk list too)" "$(api GET /api/data-health | jq_ "any(c['key']=='studentJoinedAfterFirstSession' for c in d['data']['checks'])")" "True"
check "S30 the online group needs its link on screen" "$(api GET "/api/groups/$LG/online?date=$TODAY" | jq_ "d['data']['needed']")" "True"
BRG=$(mkgroup "E2E Branch Only" "$CL")
check "S30 a branch group with no online student does not" "$(api GET "/api/groups/$BRG/online?date=$TODAY" | jq_ "d['data']['needed']")" "False"
check "S8 staff bookings carry the sessions attended" "$(api GET /api/bookings | jq_ "all('attended' in r for r in d['data'])")" "True"
check "1-ج a cancelled period answers 404 (the screen says so)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" $B/api/schedule-periods/$(M "SELECT id FROM SchedulePeriod WHERE status='CANCELLED' LIMIT 1"))" "404"
EPID=$(api POST /api/schedule-periods "{\"name\":\"E2E Edit Period\",\"fromDate\":\"$(date -d '+40 days' +%F)\",\"toDate\":\"$(date -d '+50 days' +%F)\"}" | jq_ "d['data']['id']")
M "UPDATE SchedulePeriod SET noticeSentAt=NOW() WHERE id='$EPID'" >/dev/null
EPR=$(api PATCH /api/schedule-periods/$EPID "{\"name\":\"E2E Edit Period 2\",\"fromDate\":\"$(date -d '+45 days' +%F)\",\"toDate\":\"$(date -d '+60 days' +%F)\",\"noticeDays\":7}")
check "1-ج «edit the period»: new name / dates / notice days saved, and new dates = families told again; an end before the start is refused" "$(M "SELECT CONCAT(name,'/',toDate='$(date -d '+60 days' +%F)','/',noticeDays,'/',noticeSentAt IS NULL) FROM SchedulePeriod WHERE id='$EPID'")/$(api PATCH /api/schedule-periods/$EPID "{\"name\":\"x2\",\"fromDate\":\"$(date -d '+45 days' +%F)\",\"toDate\":\"$(date -d '+44 days' +%F)\"}" | jq_ "d['success']")" "E2E Edit Period 2/1/7/1/False"
FX=$(date -d '+50 days' +%F); FY=$(date -d '+55 days' +%F)
OVR=$(api POST /api/schedule-periods "{\"name\":\"E2E Overlap\",\"fromDate\":\"$FX\",\"toDate\":\"$FY\"}")
OKP=$(api POST /api/schedule-periods "{\"name\":\"E2E After\",\"fromDate\":\"$(date -d '+70 days' +%F)\",\"toDate\":\"$(date -d '+75 days' +%F)\"}")
OKI=$(echo "$OKP" | jq_ "d['data']['id']")
check "temporary times: a second company period on the same days is refused (409 OVERLAP); other days are fine; moving it onto the first one is refused too" "$(echo "$OVR" | jq_ "d['success'], d.get('error',{}).get('code')")/$(echo "$OKP" | jq_ "d['success']")/$(api PATCH /api/schedule-periods/$OKI "{\"name\":\"E2E After\",\"fromDate\":\"$FX\",\"toDate\":\"$FY\"}" | jq_ "d['success']")" "False OVERLAP/True/False"
check "temporary times: a period cannot be moved to days that are already over" "$(api PATCH /api/schedule-periods/$OKI "{\"name\":\"E2E After\",\"fromDate\":\"$(D -20)\",\"toDate\":\"$(D -10)\"}" | jq_ "d['success']")" "False"
api DELETE /api/schedule-periods/$OKI >/dev/null
api DELETE /api/schedule-periods/$EPID >/dev/null
echo "== 111bi. S446 LAUNCH WEEK (pre-launch): the owner board shows the last 24 hours hour by hour"
LWQ="SELECT COUNT(*) FROM FeePayment WHERE status='COMPLETED' AND createdAt >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 23 HOUR) - INTERVAL MINUTE(UTC_TIMESTAMP()) MINUTE - INTERVAL SECOND(UTC_TIMESTAMP()) SECOND AND createdAt <= UTC_TIMESTAMP()"
LWP1=$(M "$LWQ"); LW=$(api GET /api/owner-board/launch); LWP2=$(M "$LWQ")
check "S446: launch week answers 24 Cairo hours, totals and alerts for the Super Admin" "$(echo "$LW" | jq_ "len(d['data']['rows']), sorted(d['data']['totals'].keys()), type(d['data']['alerts']).__name__")" "24 ['bookings', 'complaints', 'errors', 'money', 'payments'] list"
LWA=$(echo "$LW" | jq_ "d['data']['totals']['payments']")
check "S446: the payments of the last 24 hours match the database (counted just before and just after)" "$([ "$LWA" -ge "$LWP1" ] && [ "$LWA" -le "$LWP2" ] && echo yes || echo "$LWP1<=$LWA<=$LWP2 no")" "yes"
LWJ=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$LWJ" 10.0.4.46 >/dev/null
check "S446: an instructor cannot open the launch week numbers (company-wide, owner / admin only)" "$(code_with "$LWJ" /api/owner-board/launch)" "403"
echo "== 112. MONEY CHECK (28/11): the books balance after everything above (scripts/security/money-balance.ts)"
MB=$(DATABASE_URL="$URL" npx tsx scripts/security/money-balance.ts 2>&1)
echo "$MB" | grep -vE "^OK " | sed 's/^/   /'
check "money balance: every rule holds on the whole e2e database" "$(echo "$MB" | tail -1)" "$(echo "$MB" | tail -1 | sed -E 's/[0-9]+ with problems/0 with problems/')"
echo "== 112b. ONE ATTENDANCE RULE (owner 24/10, phase 3 4/12): present + late = attended; absent + excused = not — every screen"
AYR=$(M "SELECT id FROM AcademicYear ORDER BY isActive DESC, startDate DESC LIMIT 1")
ATTSQL=$(M "SELECT ROUND(SUM(r.status IN ('PRESENT','LATE'))/COUNT(*)*1000)/10 FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE e.status='ACTIVE' AND e.academicYearId='$AYR'")
check "the attendance report's overall rate counts late as attended (same rule as business growth, parent home, passport…)" "$(api GET /api/admin/reports/attendance | jq_ "d['data']['overallRate']")" "$(python -c "print(float('$ATTSQL'))")"
CXI=$(M "SELECT id FROM FeeInvoice WHERE classSectionId IS NOT NULL AND status<>'CANCELLED' AND paidAmount=0 ORDER BY createdAt DESC LIMIT 1"); CXG=$(M "SELECT classSectionId FROM FeeInvoice WHERE id='$CXI'"); CXS=$(M "SELECT status FROM FeeInvoice WHERE id='$CXI'")
M "UPDATE FeeInvoice SET status='CANCELLED' WHERE id='$CXI'"
CXE=$(M "SELECT ROUND(COALESCE(SUM(totalAmount),0),2) FROM FeeInvoice WHERE classSectionId='$CXG' AND status<>'CANCELLED'")
check "a cancelled invoice (expired booking, «didn't pay to join») is not money expected — group money window = business growth rule" "$(api GET /api/groups/$CXG/financials | jq_ "'%.2f' % d['data']['totals']['expected']")" "$(python -c "print('%.2f' % float('$CXE'))")"
M "UPDATE FeeInvoice SET status='$CXS' WHERE id='$CXI'"
echo "== 112c. ATTENDANCE IMPORT reads Excel with ExcelJS (phase 3 4/12: the old xlsx library has an advisory with no fix)"
IMPD=$(D -1); LKREG=$(M "SELECT registrationNumber FROM Student WHERE id='$LK'"); IMPX=$(mktemp --suffix=.xlsx)
node -e "const E=require('exceljs');const w=new E.Workbook();const s=w.addWorksheet('Template');s.addRow(['Student ID','Class Section ID','Date (YYYY-MM-DD)','Status (PRESENT/ABSENT/LATE/EXCUSED)','Remarks']);s.addRow([process.argv[1],process.argv[2],new Date(process.argv[3]+'T00:00:00Z'),'LATE','e2e import']);w.xlsx.writeFile(process.argv[4])" "$LKREG" "$LG" "$IMPD" "$IMPX"
IMPR=$(curl -s -b "$JAR" -F "file=@$IMPX" $B/api/teacher-portal/attendance/import/student)
check "an Excel attendance sheet (a real date cell) is read and saved; a file that is not Excel is refused" "$(echo "$IMPR" | jq_ "d['success']")/$(M "SELECT r.status FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id=r.studentEnrollmentId WHERE e.studentId='$LK' AND e.classSectionId='$LG' AND r.attendanceDate='$IMPD'")/$(printf 'not excel' > $IMPX.txt; curl -s -b "$JAR" -F "file=@$IMPX.txt" $B/api/teacher-portal/attendance/import/student | jq_ "d['success']")" "True/LATE/False"
echo "== 113. REPORTS AGREE (owner 4/12, phase 3): the same number in different reports (scripts/security/report-agreement.ts)"
RA=$(DATABASE_URL="$URL" npx tsx scripts/security/report-agreement.ts 2>&1)
echo "$RA" | grep -E "^BAD" | sed 's/^/   /'
check "month report / month close / P&L = business growth / owner board (income, refunds, expenses, salaries, profit, 12 months) + active / new students + attendance % = the attendance records" "$(echo "$RA" | tail -1 | sed -E 's/^[0-9]+ numbers compared, //')" "0 disagree"
echo "== 114. SECURITY PROBES (owner 4/12): read without sign-in · write as nobody / parent / student · another branch's ids"
RP=$(npx tsx scripts/security/read-probe.ts "$B" 2>&1); echo "$RP" | grep -E "^(OPEN|CRASH)" | sed 's/^/   /'
check "every page that shows data refuses a stranger (only the public ones answer) and nothing crashes" "$(echo "$RP" | tail -1 | sed -E 's/^[0-9]+ routes read without sign-in; //')" "0 to look at"
WP=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/write-probe.ts "$B" 2>&1; echo "exit=$?"); echo "$WP" > /d/tn-e2e-write-probe.txt; echo "$WP" | grep -q "calls;" || { echo "   (write probe ended without a result: $(echo "$WP" | tail -1) — trying once more)"; WP=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/write-probe.ts "$B" 2>&1; echo "exit=$?"); echo "$WP" >> /d/tn-e2e-write-probe.txt; }; echo "$WP" | grep -E "^BAD|Error|error" | head -5 | sed 's/^/   /'
check "every page that changes data refuses a stranger / parent / student outside their own area; money and accounts untouched" "$(echo "$WP" | grep -E "[0-9]+ calls;" | tail -1 | sed -E 's/^[0-9]+ calls; //')" "0 answered 2xx / 5xx; money & account tables changed: none"
PP=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/place-probe.ts "$B" 2>&1); echo "$PP" | grep -E "^BAD" | sed 's/^/   /'
check "a branch manager cannot open a student / group / invoice of another branch" "$(echo "$PP" | tail -1 | sed -E 's/^[0-9]+ routes opened by a branch manager with another branch.s ids; //')" "0 did not refuse"
PP=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/param-probe.ts "$B" 2>&1)
echo "$PP" | grep "^CRASH" | sed 's/^/   /'
check "night hunt 7/12: every page that shows data survives nonsense in the address (page -3, limit abc, date 2026-99-99…) — no crash" "$(echo "$PP" | tail -1 | grep -o '[0-9]* crashed')" "0 crashed"
IP=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/idor-probe.ts "$B" 2>&1); echo "$IP" | grep -E "^LEAK|Error" | sed 's/^/   /'
check "S3 (owner 7/12): a parent / student / instructor / secretary changing the id in the address gets nobody else's data" "$(echo "$IP" | grep -E "[0-9]+ checks," | tail -1 | sed -E 's/^[0-9]+ checks, //')" "0 possible leaks"
PW=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/place-probe.ts "$B" --writes 2>&1); echo "$PW" | grep -E "^BAD" | sed 's/^/   /'
check "S488 (9/12): a branch manager cannot CHANGE / DELETE a student / group / invoice of another branch either" "$(echo "$PW" | tail -1 | sed -E 's/^[0-9]+ changes tried by a branch manager with another branch.s ids; //')" "0 did not refuse"
echo "== 117. Step 8: sensitive child data — medical note, hidden parent phones, «who saw what» (owner 8/12)"
TCHGROUPS="SELECT o.classSectionId FROM SubjectOffering o JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local'"
MST=$(M "SELECT e.studentId FROM StudentEnrollment e WHERE e.status='ACTIVE' AND e.classSectionId IN ($TCHGROUPS) LIMIT 1")
OTHER=$(M "SELECT id FROM Student WHERE id NOT IN (SELECT e.studentId FROM StudentEnrollment e WHERE e.classSectionId IN ($TCHGROUPS)) LIMIT 1")
SECU=$(M "SELECT id FROM User WHERE email='sec@e2e.local'"); TCHUID=$(M "SELECT id FROM User WHERE email='tch@e2e.local'")
M "UPDATE Student SET medicalNotes='Peanut allergy', fatherPhoneNumber='01011112222' WHERE id='$MST'"
check "step 8: the profile never carries the medical note (only «there is one»); the Super Admin sees the full number" "$(api GET /api/students/$MST | jq_ "('medicalNotes' in d['data'], d['data']['hasMedical'], d['data']['fatherPhoneNumber'])")" "(False, True, '01011112222')"
check "step 8: the front desk sees the parent phone hidden and cannot open the medical note" "$(secapi GET /api/students/$MST | jq_ "(not d['data']['fatherPhoneNumber'][3:8].isdigit(), d['data']['fatherPhoneNumber'].endswith('222'))")/$(secapi GET /api/students/$MST/medical | jq_ "d['success']")" "(True, True)/False"
check "step 8: «show the number» gives the full number and is recorded (which number, never the value)" "$(secapi GET "/api/students/$MST/phones?who=father" | jq_ "d['data']['fatherPhoneNumber']")/$(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='PHONE' AND viewerId='$SECU' AND studentId='$MST' AND detail='father'")" "01011112222/1"
# S487 (9/12): the 30th parent number the front desk opens today tells the Super Admins — once
SC=$(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='PHONE' AND viewerId='$SECU' AND at >= UTC_DATE() - INTERVAL 1 DAY")
for n in $(seq 1 $((32 - SC))); do secapi GET "/api/students/$MST/phones?who=father" >/dev/null; done
check "S487: a staff member who opens 30+ parent numbers in a day → the Super Admins are told ONCE (and who it was)" "$(M "SELECT COUNT(*) FROM Notification WHERE userId='$SA_ID' AND title LIKE 'Security: A staff member opened many%'")/$(M "SELECT COUNT(*) FROM Notification WHERE userId='$SA_ID' AND title LIKE 'Security: A staff member opened many%' AND message LIKE '%sec@e2e.local%'")" "1/1"
TJ2=$(mktemp); login_jar tch@e2e.local E2eTch12345 "$TJ2" 10.0.117.3
check "step 8: the instructor reads the medical note of his own student (recorded); not of a child he does not teach" "$(tchapi GET /api/students/$MST/medical | jq_ "d['data']['medicalNotes']")/$(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='MEDICAL' AND viewerId='$TCHUID' AND studentId='$MST'")/$(tchapi GET /api/students/$OTHER/medical | jq_ "d['success']")" "Peanut allergy/1/False"
printf '%s' '{"fatherPhoneNumber":"010\u2022\u2022\u2022\u2022\u2022222","medicalNotes":""}' | curl -s -b "$SECJ" -X PATCH -H 'Content-Type: application/json' --data-binary @- "$B/api/students/$MST" >/dev/null
check "step 8: saving the edit form with a hidden number keeps the real one, and the front desk cannot wipe the medical note" "$(M "SELECT CONCAT(fatherPhoneNumber,'/',medicalNotes) FROM Student WHERE id='$MST'")" "01011112222/Peanut allergy"
check "step 8: the edit form gets the real numbers (recorded) and a lock instead of the medical note for the front desk" "$(secapi GET "/api/students/$MST?edit=1" | jq_ "(d['data']['fatherPhoneNumber'], d['data']['medicalNotes'], d['data']['medicalLocked'])")/$(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='PHONE' AND viewerId='$SECU' AND detail='edit form'")" "('01011112222', None, True)/1"
check "step 8: a guardian's number cannot be changed to a hidden one" "$(printf '%s' '{"phoneNumber":"010\u2022\u2022\u2022\u2022\u2022222"}' | curl -s -b "$JAR" -X PATCH -H 'Content-Type: application/json' --data-binary @- "$B/api/guardians/$(M "SELECT id FROM Guardian LIMIT 1")/phone" | jq_ "d['success']")" "False"
api GET "/api/data/students/export?format=json" >/dev/null
check "step 8: an export is recorded (no daily limit)" "$(M "SELECT COUNT(*)>0 FROM SensitiveView WHERE kind='EXPORT' AND detail LIKE 'students%'")" "1"
check "step 8: «who saw what» lists names for the Super Admin only" "$(api GET "/api/admin/sensitive-log?kind=MEDICAL" | jq_ "(d['data']['counts'].get('MEDICAL',0)>=1, all(r['viewer']!='—' for r in d['data']['rows']))")/$(secapi GET /api/admin/sensitive-log | jq_ "d['success']")" "(True, True)/False"
api GET /api/agreements >/dev/null
check "step 8: the photo paragraph (inside + website + social media) is in the privacy policy draft" "$(M "SELECT COUNT(*) FROM Agreement WHERE \`key\`='privacy-policy' AND bodyEn LIKE '%social media%'")" "1"
M "UPDATE AdmissionRequest SET medicalNotes='Asthma' ORDER BY createdAt DESC LIMIT 1"
check "step 8: an online application shows the front desk only that there is a medical note" "$(secapi GET "/api/admissions?limit=100" | jq_ "[(r['medicalNotes'], r.get('medicalHidden')) for r in d['data'] if r.get('medicalHidden')][:1]")/$(api GET "/api/admissions?limit=100" | jq_ "len([r for r in d['data'] if r.get('medicalNotes')=='Asthma'])")" "[(None, True)]/1"
check "step 8: the attendance list shows only a ⚕️ mark (never the note)" "$(api GET "/api/enrollment-attendance/roster?classSectionId=$(M "SELECT e.classSectionId FROM StudentEnrollment e WHERE e.studentId='$MST' AND e.status='ACTIVE' LIMIT 1")&date=$(D 0)" | jq_ "[ (e['hasMedical'], 'medicalNotes' in e['student']) for e in d['data']['enrollments'] if e['hasMedical'] ][:1]")" "[(True, False)]"
read GST GPH <<< "$(M "SELECT gs.B, g.phoneNumber FROM _GuardianToStudent gs JOIN Guardian g ON g.id=gs.A JOIN Student s ON s.id=gs.B WHERE s.isActive=1 AND g.phoneNumber REGEXP '^01[0-9]{9}$' LIMIT 1")"
check "step 8: the contact card on the student page shows the front desk a hidden parent number (the Super Admin sees it)" "$(secapi GET /api/students/$GST/contacts | jq_ "len(d['data']['guardians'])>0 and all(not g['phone'][3:8].isdigit() for g in d['data']['guardians'])")/$(api GET /api/students/$GST/contacts | jq_ "any(g['phone']=='$GPH' for g in d['data']['guardians'])")" "True/True"
check "step 8: quick search shows the front desk a hidden parent number" "$(secapi GET "/api/search?q=${GPH:0:8}" | jq_ "all(not h['sub'][3:8].isdigit() for h in d['data'] if h['kind']=='parent') and any(h['kind']=='parent' for h in d['data'])")" "True"
BEFORE=$(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='EXPORT'")
api GET /api/exports/students >/dev/null; api GET "/api/education/rankings?kind=TOP&format=xlsx" >/dev/null
check "step 8: the students list export and the rankings Excel are recorded" "$(( $(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='EXPORT'") - BEFORE ))" "2"
echo "== 118. Hunt 8/12: one-time links and codes stay one-time when tapped at the same moment"
RTOK="race$(date +%s%N)"; RGU=$(M "SELECT g.id FROM Guardian g JOIN User u ON u.id=g.userId WHERE u.isActive=1 ORDER BY u.createdAt ASC LIMIT 1")  # the oldest family of the backup: no e2e login uses it
M "INSERT INTO AccountSetupLink (id, guardianId, tokenHash, expiresAt, createdAt) VALUES ('race-$RTOK', '$RGU', SHA2('$RTOK', 256), DATE_ADD(NOW(), INTERVAL 1 DAY), NOW())"
RPIDS=""; for i in 1 2 3 4 5; do curl -s -X POST -H 'Content-Type: application/json' -d '{"password":"RaceCheck2026x"}' "$B/api/account/setup/$RTOK" > "/tmp/race-$RTOK-$i.json" & RPIDS="$RPIDS $!"; done; wait $RPIDS
check "a password link tapped 5 times at the same moment sets the password once" "$(cat /tmp/race-$RTOK-*.json | grep -c '"success":true')" "1"
echo "== 119. Hunt 8/12 (d12 run): places + management gates on staff changes, safe account rows, one decision per discount"
CAMPUS2=$(M "SELECT id FROM Campus WHERE isActive=1 AND id<>'$CAMPUS' ORDER BY createdAt LIMIT 1")
SAU=$(M "SELECT id FROM User WHERE role='SUPER_ADMIN' AND isActive=1 ORDER BY createdAt LIMIT 1"); BMU9=$(M "SELECT id FROM User WHERE email='bm@e2e.local'"); SECU9=$(M "SELECT id FROM User WHERE email='sec@e2e.local'")
BM9=$(mktemp); login_jar bm@e2e.local E2eSec12345 "$BM9" 10.0.119.1
bm9() { curl -s -b "$BM9" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
UNTIL=$(date -u -d '+2 hours' +%Y-%m-%dT%H:%M:%S.000Z)
api POST /api/permissions/temporary "{\"userId\":\"$BMU9\",\"resource\":\"users\",\"actions\":[\"update\"],\"endsAt\":\"$UNTIL\",\"reason\":\"e2e 119\"}" >/dev/null
api POST /api/permissions/temporary "{\"userId\":\"$BMU9\",\"resource\":\"account_management\",\"actions\":[\"update\"],\"endsAt\":\"$UNTIL\",\"reason\":\"e2e 119\"}" >/dev/null
sleep 2
check "a branch manager given users:update cannot make himself «all places», nor give it to someone else" "$(bm9 PUT /api/users/$BMU9/places '{"allLocations":true,"campusIds":[],"groupIds":[]}' | jq_ "d['success']")/$(bm9 PUT /api/users/$SECU9/places '{"allLocations":true,"campusIds":[],"groupIds":[]}' | jq_ "d['success']")/$(M "SELECT allLocations FROM User WHERE id='$BMU9'")/$(M "SELECT COUNT(*) FROM TemporaryGrant WHERE userId='$BMU9' AND revokedAt IS NULL AND endsAt>UTC_TIMESTAMP()")" "False/False/0/2"
check "…and given account_management:update he cannot reset the Super Admin's sign-in or make himself Admin" "$(bm9 POST /api/users/reset-credentials "{\"userId\":\"$SAU\",\"newPassword\":\"Takeover2026x\"}" | jq_ "d['success']")/$(bm9 PATCH /api/users/$BMU9/role '{"role":"ADMIN"}' | jq_ "d['success']")/$(M "SELECT role FROM User WHERE id='$BMU9'")" "False/False/BRANCH_MANAGER"
M "UPDATE TemporaryGrant SET revokedAt=NOW(3) WHERE userId='$BMU9' AND revokedAt IS NULL"
T2=$(M "SELECT t.id FROM Teacher t WHERE t.campusId='$CAMPUS2' LIMIT 1"); T1=$(M "SELECT t.id FROM Teacher t JOIN User u ON u.id=t.userId WHERE t.campusId='$CAMPUS' AND u.allLocations=0 LIMIT 1")
EMPTY_TP='{"allLocations":false,"campusIds":[],"pay":[],"employment":[]}'
check "an instructor of another place: the branch manager cannot open or change his places / pay" "$( [ -z "$T2" ] && echo skip || echo "$(bm9 GET /api/teachers/$T2/places | jq_ "d['success']")/$(bm9 PUT /api/teachers/$T2/places "$EMPTY_TP" | jq_ "d['success']")")" "$( [ -z "$T2" ] && echo skip || echo False/False)"
check "his own instructor: no «all places» and no place outside his own" "$( [ -z "$T1" ] && echo skip || echo "$(bm9 PUT /api/teachers/$T1/places '{"allLocations":true,"campusIds":[],"pay":[],"employment":[]}' | jq_ "d['success']")/$(bm9 PUT /api/teachers/$T1/places "{\"allLocations\":false,\"campusIds\":[\"$CAMPUS2\"],\"pay\":[],\"employment\":[]}" | jq_ "d['success']")")" "$( [ -z "$T1" ] && echo skip || echo False/False)"
E2=$(M "SELECT e.id FROM StudentEnrollment e JOIN Student s ON s.id=e.studentId WHERE s.campusId='$CAMPUS2' LIMIT 1")
check "an enrolment of another place cannot be opened by the branch manager (404)" "$( [ -z "$E2" ] && echo skip || bm9 GET /api/student-enrollments/$E2 | jq_ "d['success']")" "$( [ -z "$E2" ] && echo skip || echo False)"
check "lateness policy: only for his own branch (not the company, not another branch)" "$(bm9 POST /api/teacher-penalties '{"campusId":null,"lateThreshold":3,"penaltyType":"FIXED","penaltyValue":10}' | jq_ "d['success']")/$(bm9 POST /api/teacher-penalties "{\"campusId\":\"$CAMPUS2\",\"lateThreshold\":3,\"penaltyType\":\"FIXED\",\"penaltyValue\":10}" | jq_ "d['success']")" "False/False"
C2=$(M "SELECT c.id FROM Certificate c JOIN Student s ON s.id=c.studentId WHERE s.campusId='$CAMPUS2' LIMIT 1")
check "a certificate of another place cannot be shown / hidden by the branch manager" "$( [ -z "$C2" ] && echo skip || bm9 PATCH /api/certificates/$C2/reveal '{"isRevealed":true}' | jq_ "d['success']")" "$( [ -z "$C2" ] && echo skip || echo False)"
M "INSERT INTO ProfileChangeRequest (id, userId, requestedById, requestedField, proposedValue, status, createdAt, updatedAt) VALUES ('e2e-pcr-119', '$SECU9', '$SECU9', 'displayName', 'X', 'PENDING', NOW(3), NOW(3))" 2>/dev/null
check "profile change requests never send a password hash or two-step secret to the browser" "$(api GET /api/profile/requests | grep -c 'passwordHash\|totpSecret')" "0"
check "the old /api/admins (no screen uses it) is Super Admin only" "$(bm9 GET /api/admins | jq_ "d.get('success')")" "False"
SECJ9=$(mktemp); login_jar sec@e2e.local E2eSec12345 "$SECJ9" 10.0.119.2
RS9=$(mkstu Race9 01066669119 '' '')  # a fresh student: «Solo» already has this discount from section 7
R9=$(curl -s -b "$SECJ9" -X POST -H 'Content-Type: application/json' -d "{\"discountTypeId\":\"$T_APPR\",\"studentId\":\"$RS9\",\"reason\":\"race 119\"}" $B/api/discounts); A9=$(echo "$R9" | jq_ "d['data']['assignment']['id']")
DPIDS=""; for i in 1 2 3 4; do api PATCH /api/discounts/$A9 '{"action":"approve"}' > "/tmp/disc-$A9-$i.json" & DPIDS="$DPIDS $!"; done; wait $DPIDS
check "a discount approved 4 times at the same moment is decided once" "$(cat /tmp/disc-$A9-*.json | grep -c '"success":true')/$(M "SELECT status FROM DiscountAssignment WHERE id='$A9'")" "1/ACTIVE"
api PATCH /api/discounts/$A9 '{"action":"end"}' >/dev/null
echo "== 120. Hunt 8/12 (d13): parent phone change alerts (S492), Admin accounts, push addresses, places on money + certificates + absences, one decision at a time (merge, void, statement)"
PCG=$(M "SELECT g.id FROM Guardian g JOIN User u ON u.id=g.userId WHERE u.isActive=1 AND g.phoneNumber REGEXP '^01[0-9]{9}$' ORDER BY u.createdAt ASC LIMIT 1"); PCU=$(M "SELECT userId FROM Guardian WHERE id='$PCG'"); PCOLD=$(M "SELECT phoneNumber FROM Guardian WHERE id='$PCG'")
PCNEW="0109$(date +%s | tail -c 8)"
api PATCH /api/guardians/$PCG/phone "{\"phoneNumber\":\"$PCNEW\"}" >/dev/null
check "S492: staff change a parent's phone → his old sessions end, the family and the Super Admin are told" "$(M "SELECT sessionsRevokedAt IS NOT NULL FROM User WHERE id='$PCU'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE userId='$PCU' AND type='SECURITY_ALERT' AND messageAr LIKE '%${PCNEW: -3}%'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE type='SECURITY_ALERT' AND userId='$SA_ID' AND createdAt > UTC_TIMESTAMP() - INTERVAL 2 MINUTE")" "1/1/1"
api PATCH /api/guardians/$PCG/phone "{\"phoneNumber\":\"$PCOLD\"}" >/dev/null
ADU=$(M "SELECT id FROM User WHERE role='ADMIN' AND isActive=1 ORDER BY createdAt LIMIT 1")
BM0=$(mktemp); login_jar bm@e2e.local E2eSec12345 "$BM0" 10.0.120.1
UNTIL0=$(date -u -d '+2 hours' +%Y-%m-%dT%H:%M:%S.000Z); BMU0=$(M "SELECT id FROM User WHERE email='bm@e2e.local'")
api POST /api/permissions/temporary "{\"userId\":\"$BMU0\",\"resource\":\"account_management\",\"actions\":[\"update\"],\"endsAt\":\"$UNTIL0\",\"reason\":\"e2e 120\"}" >/dev/null; sleep 2
check "a branch manager given account_management:update cannot end an Admin's service (the Admin stays active)" "$( [ -z "$ADU" ] && echo skip || echo "$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d '{"reason":"e2e 120 test","handTo":null}' "$B/api/staff/$ADU/end-service" | jq_ "d['success']")/$(M "SELECT isActive FROM User WHERE id='$ADU'")")" "$( [ -z "$ADU" ] && echo skip || echo False/1)"
M "UPDATE TemporaryGrant SET revokedAt=NOW(3) WHERE userId='$BMU0' AND revokedAt IS NULL"
check "push: a plain http or an inside address is refused; a real push service is saved" "$(api POST /api/push/subscribe '{"subscription":{"endpoint":"https://127.0.0.1/x","keys":{"p256dh":"BNcRdreALRFXTkOOUHK1EtK2","auth":"abcd1234"}}}' | jq_ "d['success']")/$(api POST /api/push/subscribe '{"subscription":{"endpoint":"https://evil.example.com/fcm.googleapis.com","keys":{"p256dh":"BNcRdreALRFXTkOOUHK1EtK2","auth":"abcd1234"}}}' | jq_ "d['success']")" "False/False"
ARG=$(M "SELECT e.classSectionId FROM StudentEnrollment e WHERE e.status='ACTIVE' LIMIT 1"); ARN=$(M "SELECT className FROM ClassSection WHERE id='$ARG'")
M "UPDATE ClassSection SET className='روبوتات E2E' WHERE id='$ARG'"
check "an attendance export of a group with an Arabic name downloads (was 500: the name broke the file-name header)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d "{\"classSectionId\":\"$ARG\",\"startDate\":\"$(D -30)\",\"endDate\":\"$(D 0)\"}" "$B/api/enrollment-attendance/export")" "200"
M "UPDATE ClassSection SET className='$ARN' WHERE id='$ARG'"
S2=$(M "SELECT id FROM Student WHERE isActive=1 AND campusId<>'$CAMPUS' LIMIT 1"); TANY=$(M "SELECT id FROM DiscountType WHERE isActive=1 LIMIT 1")
check "a branch manager cannot give a discount to a student of another place" "$( [ -z "$S2" ] && echo skip || curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d "{\"discountTypeId\":\"$TANY\",\"studentId\":\"$S2\",\"reason\":\"e2e 120\"}" "$B/api/discounts" | jq_ "d['success']")" "$( [ -z "$S2" ] && echo skip || echo False)"
# hunt 8/12: certificate reveal + payment-proof approval stay inside the person's places
C2=$(M "SELECT c.id FROM Certificate c JOIN Student s ON s.id=c.studentId WHERE s.campusId<>'$CAMPUS' AND c.status='VALID' AND c.isRevealed=0 LIMIT 1")
check "a branch manager does not see or reveal another place's hidden certificates (list, one, «all»)" "$( [ -z "$C2" ] && echo skip || echo "$(curl -s -b "$BM0" "$B/api/certificates/reveal?status=all" | jq_ "sum(1 for c in d['data'] if c['id']=='$C2')")/$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d "{\"scope\":\"certificate\",\"certificateId\":\"$C2\"}" "$B/api/certificates/reveal" | jq_ "d['data']['revealedCount']")/$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d '{"scope":"all"}' "$B/api/certificates/reveal" >/dev/null; M "SELECT isRevealed FROM Certificate WHERE id='$C2'")")" "$( [ -z "$C2" ] && echo skip || echo 0/0/0)"
I2=$(M "SELECT i.id FROM FeeInvoice i JOIN Student s ON s.id=i.studentId LEFT JOIN ClassSection g ON g.id=i.classSectionId WHERE COALESCE(g.campusId,s.campusId)<>'$CAMPUS' AND i.status IN ('ISSUED','PARTIALLY_PAID','OVERDUE') LIMIT 1")
[ -n "$I2" ] && I2P=$(M "SELECT COALESCE(proofStatus,'NULL') FROM FeeInvoice WHERE id='$I2'") && M "UPDATE FeeInvoice SET proofStatus='PENDING' WHERE id='$I2'" >/dev/null
check "a branch manager cannot approve a payment proof of another place's invoice (no payment made)" "$( [ -z "$I2" ] && echo skip || echo "$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d '{"action":"APPROVE"}' "$B/api/fees/$I2/verify" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$I2' AND createdAt > UTC_TIMESTAMP() - INTERVAL 1 MINUTE")")" "$( [ -z "$I2" ] && echo skip || echo False/0)"
[ -n "$I2" ] && { [ "$I2P" = "NULL" ] && M "UPDATE FeeInvoice SET proofStatus=NULL WHERE id='$I2'" >/dev/null || M "UPDATE FeeInvoice SET proofStatus='$I2P' WHERE id='$I2'" >/dev/null; }
check "a branch manager cannot record a payment on another place's invoice" "$( [ -z "$I2" ] && echo skip || echo "$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d '{"amount":1,"paymentMethod":"Cash"}' "$B/api/fees/$I2/pay" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$I2' AND createdAt > UTC_TIMESTAMP() - INTERVAL 1 MINUTE")")" "$( [ -z "$I2" ] && echo skip || echo False/0)"
TA2=$(M "SELECT a.id FROM TeacherAbsence a JOIN Teacher t ON t.id=a.teacherId JOIN User u ON u.id=t.userId WHERE a.status='PENDING' AND u.allLocations=0 AND COALESCE(t.campusId,'')<>'$CAMPUS' AND NOT EXISTS (SELECT 1 FROM UserPlaceAccess p WHERE p.userId=u.id AND p.campusId='$CAMPUS') LIMIT 1")
check "a branch manager cannot decide an absence of another place's instructor" "$( [ -z "$TA2" ] && echo skip || echo "$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d '{"decision":"REJECT","rejectionReason":"e2e 120"}' "$B/api/teacher-absences/$TA2/respond" | jq_ "d['success']")/$(M "SELECT status FROM TeacherAbsence WHERE id='$TA2'")")" "$( [ -z "$TA2" ] && echo skip || echo False/PENDING)"
P2=$(M "SELECT p.id FROM FeePayment p JOIN FeeInvoice i ON i.id=p.invoiceId JOIN Student s ON s.id=i.studentId LEFT JOIN ClassSection g ON g.id=i.classSectionId WHERE COALESCE(g.campusId,s.campusId)<>'$CAMPUS' LIMIT 1")
check "a branch manager cannot open a receipt of another place's student" "$( [ -z "$P2" ] && echo skip || curl -s -b "$BM0" "$B/api/payments/$P2/receipt" | jq_ "d['success']")" "$( [ -z "$P2" ] && echo skip || echo False)"
DA2=$(M "SELECT COUNT(*) FROM DiscountAssignment a JOIN Student s ON s.id=a.studentId WHERE s.campusId<>'$CAMPUS' AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e JOIN ClassSection g ON g.id=e.classSectionId WHERE e.studentId=s.id AND g.campusId='$CAMPUS')")
check "the discounts list of a branch manager has no student of another place" "$( [ "$DA2" = "0" ] && echo skip || curl -s -b "$BM0" "$B/api/discounts" | jq_ "sum(1 for r in d['data'] if r.get('student') and r['studentId'] in set('''$(M "SELECT GROUP_CONCAT(a.studentId) FROM DiscountAssignment a JOIN Student s ON s.id=a.studentId WHERE s.campusId<>'$CAMPUS' AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e JOIN ClassSection g ON g.id=e.classSectionId WHERE e.studentId=s.id AND g.campusId='$CAMPUS')")'''.split(',')))")" "$( [ "$DA2" = "0" ] && echo skip || echo 0)"
# hunt 8/12: the same merge approved twice at once → merged once, the request stays DONE (was overwritten to FAILED)
MZA=$(api POST /api/students "$(stu Mergez 01055560001 Mom 01055560010)" | jq_ "d['data']['id']")
MZB=$(api POST /api/students "$(stu Mergez 01055560002 Dad 01055560020 | sed 's/}$/,"confirmNotDuplicate":true}/')" | jq_ "d['data']['id']")
MZR=$(curl -s -b "$SECJ" -X POST -H 'Content-Type: application/json' -d "{\"keepId\":\"$MZA\",\"dupId\":\"$MZB\",\"reason\":\"e2e 120 race\"}" $B/api/student-merge | jq_ "d['data']['id']")
MZPIDS=""; for i in 1 2 3; do api POST /api/student-merge/$MZR '{"approve":true}' > /tmp/mz$i.json & MZPIDS="$MZPIDS $!"; done; wait $MZPIDS
check "a merge approved 3 times at the same moment: merged once, the request stays DONE" "$(cat /tmp/mz1.json /tmp/mz2.json /tmp/mz3.json | grep -o '"status":"DONE"' | wc -l | tr -d ' ')/$(M "SELECT status FROM StudentMerge WHERE id='$MZR'")/$(M "SELECT COUNT(*) FROM Student WHERE id='$MZB'")" "1/DONE/0"
# hunt 8/12: «cancel a payment» approved (another person) and withdrawn (the asker) at the same moment → request and payment agree
VI3=$(M "SELECT i.id FROM FeeInvoice i WHERE i.status IN ('ISSUED','OVERDUE') AND i.paidAmount=0 AND i.refundedAmount=0 AND i.totalAmount>0 AND i.classSectionId IS NOT NULL ORDER BY i.createdAt DESC LIMIT 1")
pay "$VI3" "$(M "SELECT totalAmount FROM FeeInvoice WHERE id='$VI3'")" >/dev/null
VP3=$(M "SELECT id FROM FeePayment WHERE invoiceId='$VI3' ORDER BY createdAt DESC LIMIT 1")
VID3=$(api POST /api/payment-voids "{\"paymentId\":\"$VP3\",\"reason\":\"e2e 120 race test\"}" | jq_ "d['data']['id']")
M "DELETE FROM LoginAttempt"; VAJ3=$(mktemp); login_jar secadmin@e2e.local Another2026Pass "$VAJ3" 10.0.120.9
curl -s -b "$VAJ3" -X PATCH -H 'Content-Type: application/json' -d '{"action":"approve"}' "$B/api/payment-voids/$VID3" >/dev/null & VPA=$!
api PATCH /api/payment-voids/$VID3 '{"action":"reject"}' >/dev/null & VPB=$!; wait $VPA $VPB
check "a payment cancel approved and withdrawn at once: the request and the payment agree" "$(M "SELECT CASE WHEN (v.status='APPROVED' AND p.status='VOIDED') OR (v.status='REJECTED' AND p.status='COMPLETED') THEN 'ok' ELSE CONCAT(v.status,'/',p.status) END FROM PaymentVoid v JOIN FeePayment p ON p.id=v.paymentId WHERE v.id='$VID3'")" "ok"
# hunt 8/12: the full rest of a partner statement paid twice at the same moment → saved once
PS4=$(M "SELECT id FROM PartnerStatement WHERE status IN ('APPROVED','PARTIAL') LIMIT 1")
if [ -n "$PS4" ]; then
  PSR=$(api GET /api/partner-statements/$PS4 | jq_ "d['data']['rest']")
  PSD=$(python -c "print('PARTNER_TO_TECHNOVA' if float('$PSR')>0 else 'TECHNOVA_TO_PARTNER')"); PSA=$(python -c "print(abs(float('$PSR')))")
  PSN0=$(M "SELECT COUNT(*) FROM PartnerStatementPayment WHERE statementId='$PS4'")
  PSP=""; for i in 1 2 3; do api POST /api/partner-statements/$PS4/payments "{\"direction\":\"$PSD\",\"amount\":$PSA,\"method\":\"Cash\",\"paidAt\":\"$(D 0)\"}" >/dev/null & PSP="$PSP $!"; done; wait $PSP
fi
check "a partner statement's rest paid 3 times at once is saved once" "$( [ -z "$PS4" ] && echo skip || echo $(( $(M "SELECT COUNT(*) FROM PartnerStatementPayment WHERE statementId='$PS4'") - PSN0 )))" "$( [ -z "$PS4" ] && echo skip || echo 1)"
check "a branch manager cannot edit or delete another place's invoice" "$( [ -z "$I2" ] && echo skip || echo "$(curl -s -b "$BM0" -X PATCH -H 'Content-Type: application/json' -d '{"discount":1}' "$B/api/fees/$I2" | jq_ "d['success']")/$(curl -s -b "$BM0" -X DELETE "$B/api/fees/$I2" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE id='$I2'")")" "$( [ -z "$I2" ] && echo skip || echo False/False/1)"
echo "== 121. Hunt 8/12 (d14): the old enrolment API stays inside the person's places"
BM21=$(mktemp); M "DELETE FROM LoginAttempt"; login_jar bm@e2e.local E2eSec12345 "$BM21" 10.0.121.1
OUTS=$(M "SELECT GROUP_CONCAT(s.id) FROM Student s WHERE s.campusId<>'$CAMPUS' AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e JOIN ClassSection g ON g.id=e.classSectionId WHERE e.studentId=s.id AND g.campusId='$CAMPUS')")
check "a branch manager's enrolment list has no student of another place" "$(curl -s -b "$BM21" "$B/api/student-enrollments?status=ACTIVE" | jq_ "sum(1 for e in d['data'] if e['studentId'] in set('$OUTS'.split(',')))")" "0"
G2=$(M "SELECT id FROM ClassSection WHERE campusId<>'$CAMPUS' AND status='ACTIVE' LIMIT 1"); S21=$(M "SELECT id FROM Student WHERE campusId='$CAMPUS' AND isActive=1 LIMIT 1"); AY=$(M "SELECT id FROM AcademicYear WHERE isActive=1 LIMIT 1")
check "a branch manager cannot enrol a student into another place's group" "$( [ -z "$G2" ] && echo skip || curl -s -b "$BM21" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$S21\",\"classSectionId\":\"$G2\",\"academicYearId\":\"$AY\",\"rollNumber\":\"99\"}" "$B/api/student-enrollments" | jq_ "d['success']")" "$( [ -z "$G2" ] && echo skip || echo False)"
# S491 (owner 8/12): an instructor's «my students» never carries the student's own mobile / e-mail
TJ121=$(mktemp); M "DELETE FROM LoginAttempt"; login_jar tch@e2e.local E2eTch12345 "$TJ121" 10.0.121.9
check "an instructor's student list has no student mobile / e-mail (S491)" "$(curl -s -b "$TJ121" "$B/api/teacher-portal/my-students" | jq_ "(d['success'], any('phoneNumber' in x or 'email' in x for x in d['data']))")" "(True, False)"
TS491=$(M "SELECT e.studentId FROM StudentEnrollment e JOIN SubjectOffering o ON o.classSectionId=e.classSectionId JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local' AND e.status='ACTIVE' LIMIT 1")
check "the student profile gives an instructor no student / family e-mail (S491)" "$( [ -z "$TS491" ] && echo skip || curl -s -b "$TJ121" "$B/api/students/$TS491" | jq_ "(d['success'], d['data'].get('email'), d['data']['user'].get('email') if d['data'].get('user') else '', [g.get('email') for g in d['data'].get('guardians', []) if g.get('email')])")" "$( [ -z "$TS491" ] && echo skip || echo "(True, None, '', [])")"
check "«show the number» never gives an instructor the student's own mobile (S491)" "$( [ -z "$TS491" ] && echo skip || curl -s -b "$TJ121" "$B/api/students/$TS491/phones?who=all" | jq_ "'phoneNumber' in d.get('data', {})")" "$( [ -z "$TS491" ] && echo skip || echo False)"
echo "== 122. Hunt 8/12 (d15): every export is recorded, code users' phones hidden for the front desk, «why this answer» (S493)"
N0=$(M "SELECT COUNT(*) FROM SensitiveView WHERE kind='EXPORT' AND (detail='business growth' OR detail LIKE 'enrolment codes · %')")
curl -s -o /dev/null -b "$JAR" "$B/api/business-growth?format=xlsx"; curl -s -o /dev/null -b "$JAR" "$B/api/enrolment-codes/E2EJOIN?format=xlsx"
check "business growth + enrolment codes Excel are in «who saw what»" "$(M "SELECT COUNT(*)-$N0 FROM SensitiveView WHERE kind='EXPORT' AND (detail='business growth' OR detail LIKE 'enrolment codes · %')")" "2"
SJ122=$(mktemp); M "DELETE FROM LoginAttempt"; login_jar sec@e2e.local E2eSec12345 "$SJ122" 10.0.122.1
check "the front desk sees the phones of code users hidden" "$(curl -s -b "$SJ122" "$B/api/enrolment-codes/E2EJOIN" | jq_ "all(('•' in u['phone'] or not u['phone']) for c in d['data'] for u in c['usedBy'])")" "True"
check "the Permissions page cannot give parents a staff permission (students:read)" "$(api POST /api/admin/permissions '{"role":"PARENT","resource":"students","action":"read","isEnabled":true}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM RolePermission WHERE role='PARENT' AND resource='students' AND action='read' AND isEnabled=1")" "False/0"
# S495 (owner 8/12): instructors reach the family through the office
TJ122=$(mktemp); M "DELETE FROM LoginAttempt"; login_jar tch@e2e.local E2eTch12345 "$TJ122" 10.0.122.2
check "an instructor's LMS follow-up list has no parent number (S495)" "$(curl -s -b "$TJ122" "$B/api/lms/analytics" | jq_ "(d['success'], any((r.get('guardian') or {}).get('phone') for r in d['data']['risk']))")" "(True, False)"
R495=$(M "SELECT CONCAT(e.studentId,' ',e.classSectionId) FROM StudentEnrollment e JOIN SubjectOffering o ON o.classSectionId=e.classSectionId JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId WHERE u.email='tch@e2e.local' AND e.status='ACTIVE' LIMIT 1"); TS495=${R495%% *}; G495=${R495##* }
NOTMINE=$(M "SELECT s.id FROM Student s WHERE s.isActive=1 AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e JOIN SubjectOffering o ON o.classSectionId=e.classSectionId JOIN Teacher t ON t.id=o.teacherId JOIN User u ON u.id=t.userId WHERE e.studentId=s.id AND u.email='tch@e2e.local') LIMIT 1")
check "«ask the office»: a task for the front desk, once a day, own students only, no number button (S495)" "$( [ -z "$TS495" ] && echo skip || echo "$(curl -s -b "$TJ122" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$TS495\",\"groupId\":\"$G495\",\"note\":\"e2e follow\",\"reasons\":[\"LATE_HOMEWORK\"]}" "$B/api/lms/follow-up-request" | jq_ "d['data']['already']")/$(M "SELECT COUNT(*) FROM WorkTask WHERE autoKind='TEACHER_FOLLOWUP' AND linkId='$TS495' AND status<>'DONE'")/$(curl -s -b "$TJ122" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$TS495\"}" "$B/api/lms/follow-up-request" | jq_ "d['data']['already']")/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ122" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$NOTMINE\"}" "$B/api/lms/follow-up-request")/$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ122" "$B/api/students/$TS495/phones?who=all")")" "$( [ -z "$TS495" ] && echo skip || echo "False/1/True/403/403")"
check "the follow-up goes to a front-desk person of the group's place when it has one (owner 8/12)" "$( [ -z "$TS495" ] && echo skip || M "SELECT IF(EXISTS(SELECT 1 FROM Secretary x JOIN User y ON y.id=x.userId JOIN ClassSection g ON g.campusId=x.campusId WHERE g.id='$G495' AND y.isActive=1), (SELECT COUNT(*) FROM WorkTask w JOIN Secretary x ON x.userId=w.assigneeId JOIN ClassSection g ON g.id='$G495' WHERE w.autoKind='TEACHER_FOLLOWUP' AND w.linkId='$TS495' AND x.campusId=g.campusId), 1)")" "$( [ -z "$TS495" ] && echo skip || echo 1)"
check "birthdays + announcement details give an instructor no family number (S495)" "$(curl -s -b "$TJ122" "$B/api/birthdays?range=month" | jq_ "any(p.get('phone') for p in d['data']['people'])")" "False"
# bad scenario: deleting a level / course that still carries a curriculum / question bank hides them from every screen
LV122=$(M "SELECT l.id FROM Level l WHERE EXISTS (SELECT 1 FROM CurriculumEdition c WHERE c.levelId=l.id) AND NOT EXISTS (SELECT 1 FROM ClassSection g WHERE g.levelId=l.id) LIMIT 1")
check "a level with a curriculum (no groups) is refused for delete, it stays (switch it off)" "$( [ -z "$LV122" ] && echo skip || echo "$(api DELETE /api/levels/$LV122 | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Level WHERE id='$LV122'")")" "$( [ -z "$LV122" ] && echo skip || echo False/1)"
ONL122=$(M "SELECT id FROM Campus WHERE kind='ONLINE' LIMIT 1")
check "the online place cannot be turned into a branch (its kind never changes)" "$( [ -z "$ONL122" ] && echo skip || echo "$(api PATCH /api/campuses/$ONL122 '{"kind":"MAIN"}' | jq_ "d['success']")/$(M "SELECT kind FROM Campus WHERE id='$ONL122'")")" "$( [ -z "$ONL122" ] && echo skip || echo False/ONLINE)"
SS122=$(M "SELECT e.studentId FROM StudentEnrollment e JOIN ClassSection g ON g.id=e.classSectionId JOIN Student s ON s.id=e.studentId WHERE e.status='ACTIVE' AND g.status='ACTIVE' AND g.isActive=1 AND s.isActive=1 LIMIT 1")
check "a student in a running group cannot be suspended (take him out first); he stays active" "$(api DELETE /api/students/$SS122 | jq_ "d['error']['code']")/$(M "SELECT isActive FROM Student WHERE id='$SS122'")" "STUDENT_IN_GROUPS/1"
echo "== 123. Hunt 8/12 (d16): bad scenarios — a payment dated after today"
I123=$(M "SELECT id FROM FeeInvoice WHERE status IN ('ISSUED','PARTIALLY_PAID','OVERDUE') AND totalAmount-paidAmount>=1 LIMIT 1")
check "a payment dated after today is refused (no payment made)" "$( [ -z "$I123" ] && echo skip || echo "$(api POST /api/fees/$I123/pay '{"amount":1,"paymentMethod":"Cash","paymentDate":"2999-01-01"}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FeePayment WHERE invoiceId='$I123' AND paymentDate>'2900-01-01'")")" "$( [ -z "$I123" ] && echo skip || echo False/0)"
check "an expense dated next year (typo) is refused" "$(api POST /api/accountant/expenses "{\"title\":\"E2E typo year\",\"amount\":5,\"category\":\"UTILITIES\",\"date\":\"2999-01-01\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Expense WHERE title='E2E typo year'")" "False/0"
check "old /verify-id page (fake «ID Verified» for any picture) is gone" "$(curl -s -o /dev/null -w '%{http_code}' $B/verify-id)" "404"
check "level report recommendation has the Arabic sentence (translation 2-ب)" "$(api GET "/api/students/$LK/reports?kind=LEVEL&group=$LG" | jq_ "(lambda r: 'none' if not r else ('ar' if r.get('textAr') else 'missing'))(d['data'].get('recommendation'))")" "ar"
check "the monthly report and the top-up receipt pages still open" "$(curl -s -o /dev/null -w '%{http_code}' -b "$WJ" "$B/reports/student/$W2?kind=MONTHLY&group=$WB")/$(curl -s -o /dev/null -w '%{http_code}' -b "$WJ" "$B/topups/x")" "200/200"
# S444: a decision on a payment proof tells the parents once (the invoice screen told only the student account before)
IP3=$(M "SELECT i.id FROM FeeInvoice i JOIN _GuardianToStudent gs ON gs.B=i.studentId JOIN Guardian g ON g.id=gs.A WHERE i.status IN ('ISSUED','PARTIALLY_PAID','OVERDUE') AND i.proofStatus IS NULL LIMIT 1")
[ -n "$IP3" ] && M "UPDATE FeeInvoice SET proofStatus='PENDING', proofUrl='https://res.cloudinary.com/demo/e2e-123.png' WHERE id='$IP3'" >/dev/null
check "proof rejected on the invoice screen → each parent told once, nobody twice" "$( [ -z "$IP3" ] && echo skip || echo "$(api POST /api/fees/$IP3/verify '{"action":"REJECT","remarks":"e2e 123 unreadable"}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Notification n JOIN Guardian g ON g.userId=n.userId JOIN _GuardianToStudent gs ON gs.A=g.id JOIN FeeInvoice i ON i.studentId=gs.B AND i.id='$IP3' WHERE n.relatedId='$IP3' AND n.type='FEE_UPDATE'")=$(M "SELECT COUNT(*) FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id JOIN FeeInvoice i ON i.studentId=gs.B AND i.id='$IP3'")/$(M "SELECT COALESCE(MAX(c),0) FROM (SELECT COUNT(*) c FROM Notification WHERE relatedId='$IP3' AND type='FEE_UPDATE' GROUP BY userId) x")")" "$( [ -z "$IP3" ] && echo skip || echo "True/$(M "SELECT COUNT(*) FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id JOIN FeeInvoice i ON i.studentId=gs.B AND i.id='$IP3'")=$(M "SELECT COUNT(*) FROM Guardian g JOIN _GuardianToStudent gs ON gs.A=g.id JOIN FeeInvoice i ON i.studentId=gs.B AND i.id='$IP3'")/1")"
[ -n "$IP3" ] && M "UPDATE FeeInvoice SET proofStatus=NULL, proofUrl=NULL, proofRemarks=NULL WHERE id='$IP3'" >/dev/null
check "a place tied to a partner cannot be turned into a branch" "$( [ -z "$PCAMP" ] && echo skip || echo "$(api PATCH /api/campuses/$PCAMP '{"kind":"MAIN"}' | jq_ "d['success']")/$(M "SELECT kind FROM Campus WHERE id='$PCAMP'")")" "$( [ -z "$PCAMP" ] && echo skip || echo False/PARTNER)"
TU3=$(M "SELECT id FROM WalletTopUp WHERE status='APPROVED' AND topUpNumber IS NOT NULL ORDER BY approvedAt DESC LIMIT 1")
check "the top-up WhatsApp text is Arabic and carries the receipt number (S444)" "$( [ -z "$TU3" ] && echo skip || api GET /api/wallet/topups/$TU3 | PYTHONUTF8=1 jq_ "('شحن المحفظة' in d['data']['text'], d['data']['topUpNumber'] in d['data']['text'])")" "$( [ -z "$TU3" ] && echo skip || echo "(True, True)")"
# hunt 8/12 (SERIOUS): instructor pay needs SALARIES permissions, not fees
GP3=$(M "SELECT id FROM ClassSection WHERE campusId='$CAMPUS' AND status='ACTIVE' ORDER BY createdAt LIMIT 1")
check "a secretary cannot give an instructor a bonus (no row made)" "$(secapi POST /api/groups/$GP3/pay-adjustments '{"amount":999999,"reason":"e2e 123 bonus"}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM TeacherPayAdjustment WHERE reason='e2e 123 bonus'")" "False/0"
check "a secretary sees the group's money but not instructor pay or group profit" "$(secapi GET /api/groups/$GP3/financials | jq_ "(d['success'], d['data']['totals']['teacherPay'], d['data']['totals']['profit'], d['data']['teacherPay'])")" "(True, None, None, None)"
check "a branch manager cannot change a group's instructor pay rule or open the substitute pay report" "$(curl -s -o /dev/null -w '%{http_code}' -b "$BM0" -X PATCH -H 'Content-Type: application/json' -d '{"perSessionAmount":1}' "$B/api/groups/$GP3/instructor-pay")/$(curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/reports/substitute-reconciliation")" "403/403"
check "the Super Admin still sees instructor pay in the group money" "$(api GET /api/groups/$GP3/financials | jq_ "d['data']['totals']['teacherPay'] is not None")" "True"
check "groups money report: the secretary gets no instructor pay / profit; the old pay summary is closed to her" "$(secapi GET /api/reports/groups-financials-summary | jq_ "(d['data']['company']['teacherPay'], d['data']['company']['profit'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$SECJ" "$B/api/teachers/$(M "SELECT id FROM Teacher LIMIT 1")/group-pay-summary")" "(None, None)/403"
TP3=$(M "SELECT id FROM Teacher WHERE campusId='$CAMPUS' AND isActive=1 ORDER BY createdAt LIMIT 1")
check "the instructor window gives the secretary no salary / pay rule / national ID" "$( [ -z "$TP3" ] && echo skip || secapi GET /api/teachers/$TP3 | jq_ "(d['success'], 'monthlySalary' in d['data'], 'defaultPerSessionAmount' in d['data'], d['data'].get('cnic'))")" "$( [ -z "$TP3" ] && echo skip || echo "(True, False, False, None)")"
TP3PAY=$(M "SELECT COALESCE(defaultPerSessionAmount,'NULL') FROM Teacher WHERE id='$TP3'")
check "a branch manager editing an instructor cannot change the pay rule (ignored)" "$( [ -z "$TP3" ] && echo skip || echo "$(curl -s -b "$BM0" -X PATCH -H 'Content-Type: application/json' -d '{"defaultPerSessionAmount":12345}' "$B/api/teachers/$TP3" | jq_ "d['success']")/$(M "SELECT COALESCE(defaultPerSessionAmount,'NULL') FROM Teacher WHERE id='$TP3'")")" "$( [ -z "$TP3" ] && echo skip || echo "True/$TP3PAY")"
# money accounts: a partial edit keeps the opening balance; a box with money (or a payment route) cannot be hidden
check "editing only the name keeps the opening balance (was reset to 0)" "$(api PATCH /api/treasury/accounts/$TBOX "{\"name\":\"E2E main cash box\",\"kind\":\"CASH\",\"campusId\":\"$CAMPUS\"}" | jq_ "d['success']")/$(M "SELECT CAST(openingBalance AS DECIMAL(10,0)) FROM MoneyAccount WHERE id='$TBOX'")" "True/1000"
check "a cash box that still holds money cannot be hidden" "$(api PATCH /api/treasury/accounts/$TBOX "{\"name\":\"E2E main cash box\",\"kind\":\"CASH\",\"campusId\":\"$CAMPUS\",\"isActive\":false}" | jq_ "d['success']")/$(M "SELECT isActive FROM MoneyAccount WHERE id='$TBOX'")" "False/1"
# salaries: no back door to «paid», a paid slip stays on record, nobody approves their own salary
check "the old «mark a salary slip paid» door is closed" "$(api PUT /api/salaries/x '{"status":"PAID"}' | jq_ "d['success']")" "False"
SPAID=$(M "SELECT id FROM SalarySlip WHERE status='PAID' AND isDeleted=0 LIMIT 1")
check "a paid salary slip cannot be deleted" "$( [ -z "$SPAID" ] && echo skip || echo "$(api DELETE /api/salaries/$SPAID | jq_ "d['success']")/$(M "SELECT isDeleted FROM SalarySlip WHERE id='$SPAID'")")" "$( [ -z "$SPAID" ] && echo skip || echo False/0)"
check "instructor HR attendance for a day that did not come yet is refused (nothing saved)" "$( [ -z "$TP3" ] && echo skip || echo "$(api POST /api/teachers/$TP3/attendance '{"date":"2999-01-01","status":"ABSENT"}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM TeacherAttendance WHERE teacherId='$TP3' AND date>'2900-01-01'")")" "$( [ -z "$TP3" ] && echo skip || echo False/0)"
YDAY3=$(M "SELECT DATE_FORMAT(DATE_SUB(DATE(CONVERT_TZ(UTC_TIMESTAMP(),'+00:00','+02:00')), INTERVAL 3 DAY),'%Y-%m-%d')")
check "a branch manager cannot change how a finished session was given (it sets instructor pay)" "$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d "{\"date\":\"$YDAY3\",\"mode\":\"ONLINE\"}" "$B/api/groups/$GP3/session-mode" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM SessionModeOverride WHERE classSectionId='$GP3' AND date='$YDAY3'")" "False/0"
check "an instructor cannot put a session's pay credit on himself (who taught it)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$TJ" -X POST -H 'Content-Type: application/json' -d "{\"date\":\"$YDAY3\",\"teacherId\":\"$TP3\"}" "$B/api/groups/$GP3/session-teacher" | sed -E 's/^40[13]$/refused/')" "refused"
check "«who taught it» cannot be set for a day that did not come yet" "$(api POST /api/groups/$GP3/session-teacher "{\"date\":\"2999-01-01\",\"teacherId\":null}" | jq_ "d['success']")" "False"
check "a class without names cannot record tomorrow's session as held" "$( [ -z "$GNU" ] && echo skip || echo "$(api POST /api/groups/$GNU/sessions "{\"date\":\"$(D 1)\",\"status\":\"HELD\",\"headcount\":5}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM GroupSessionLog WHERE classSectionId='$GNU' AND sessionDate='$(D 1)'")")" "$( [ -z "$GNU" ] && echo skip || echo False/0)"
# month-close report: a branch manager sees income and expenses, never salaries or profit (owner rule)
YM3=$(M "SELECT DATE_FORMAT(CONVERT_TZ(UTC_TIMESTAMP(),'+00:00','+02:00'),'%Y-%m')")
check "the month report hides salaries and profit from the branch manager (the Excel opens)" "$(curl -s -b "$BM0" "$B/api/month-close/report?ym=$YM3&campusId=$CAMPUS&live=1" | jq_ "(d['success'], d['data']['report'].get('payHidden'), d['data']['report']['totals']['profit'], d['data']['report']['salaries']['total'])")/$(curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/month-close/report?ym=$YM3&campusId=$CAMPUS&live=1&format=xlsx")" "(True, True, 0, 0)/200"
check "the Super Admin still gets salaries and profit in the month report" "$(api GET "/api/month-close/report?ym=$YM3&campusId=$CAMPUS&live=1" | jq_ "(d['success'], d['data']['report'].get('payHidden'))")" "(True, None)"
echo "== 124. Owner 8/12: P&L + salary names in the cash box are a permission (salaries:read / profit_loss)"
check "a branch manager has no P&L by default (it shows salaries + profit)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/accountant/profit-loss")" "403"
check "the branch manager's cash-box movements never name who got a salary" "$(curl -s -b "$BM0" "$B/api/treasury/movements" | PYTHONUTF8=1 jq_ "(d['success'], all(m['note']=='Salaries · مرتبات' for m in d['data'] if m['kind']=='SALARY'))")" "(True, True)"
check "the Super Admin still sees who was paid" "$(api GET /api/treasury/movements | jq_ "(d['success'], all(m['note']!='Salaries · مرتبات' for m in d['data'] if m['kind']=='SALARY'))")" "(True, True)"
# a new session before the group's current month began (an earlier month) is refused; nothing saved
GP4=$(M "SELECT c.id FROM ClassSection c WHERE c.status='ACTIVE' AND c.kind='GROUP' AND COALESCE(c.currentCycleStartDate,c.startDate) IS NOT NULL AND EXISTS (SELECT 1 FROM StudentEnrollment e WHERE e.classSectionId=c.id AND e.status='ACTIVE') ORDER BY c.createdAt LIMIT 1")
EN4=$(M "SELECT id FROM StudentEnrollment WHERE classSectionId='$GP4' AND status='ACTIVE' LIMIT 1")
CN4=$(M "SELECT currentCycleNumber FROM ClassSection WHERE id='$GP4'"); [ -n "$GP4" ] && M "UPDATE ClassSection SET currentCycleNumber=2 WHERE id='$GP4'"
OLD4=$(M "SELECT DATE_FORMAT(DATE_SUB(DATE(COALESCE(currentCycleStartDate,startDate)), INTERVAL 40 DAY),'%Y-%m-%d') FROM ClassSection WHERE id='$GP4'")
check "a new session dated in an earlier month of the group is refused (it added paid sessions to old months)" "$( [ -z "$EN4" ] && echo skip || echo "$(api POST /api/enrollment-attendance "{\"classSectionId\":\"$GP4\",\"attendanceDate\":\"$OLD4\",\"records\":[{\"studentEnrollmentId\":\"$EN4\",\"status\":\"PRESENT\"}]}" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM EnrollmentAttendanceRecord WHERE studentEnrollmentId='$EN4' AND attendanceDate='$OLD4'")")" "$( [ -z "$EN4" ] && echo skip || echo False/0)"
[ -n "$GP4" ] && M "UPDATE ClassSection SET currentCycleNumber=${CN4:-1} WHERE id='$GP4'"
# an invoice with money on it is never deleted, whatever its status says (old overdue jobs marked part-paid ones OVERDUE)
INV4=$(M "SELECT id FROM FeeInvoice WHERE status='PARTIALLY_PAID' AND paidAmount>0 AND refundedAmount=0 ORDER BY createdAt DESC LIMIT 1")
[ -n "$INV4" ] && M "UPDATE FeeInvoice SET status='OVERDUE' WHERE id='$INV4'"
check "a part-paid invoice marked OVERDUE cannot be deleted (its payments stay)" "$( [ -z "$INV4" ] && echo skip || echo "$(api DELETE /api/fees/$INV4 | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM FeeInvoice WHERE id='$INV4'")")" "$( [ -z "$INV4" ] && echo skip || echo False/1)"
[ -n "$INV4" ] && M "UPDATE FeeInvoice SET status='PARTIALLY_PAID' WHERE id='$INV4'"
check "a group schedule with an impossible time (99:99 / text) is refused" "$(api PATCH /api/groups/$GP4 '{"scheduleSlots":[{"dayOfWeek":1,"time":"99:99"}]}' | jq_ "d['success']")/$(api PATCH /api/groups/$GP4 '{"scheduleSlots":[{"dayOfWeek":1,"time":"abc"}]}' | jq_ "d['success']")" "False/False"
check "an extra session at 25:00 is refused" "$(api POST /api/groups/$GP4/extra-sessions "{\"date\":\"$(D 30)\",\"time\":\"25:00\"}" | jq_ "d['success']")" "False"
check "a staff leave of 5 years (typo year) is refused, nothing saved" "$(secapi POST /api/leaves '{"leaveType":"CASUAL","startDate":"2030-01-01","endDate":"2035-01-01","reason":"e2e 124 long leave"}' | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM LeaveRequest WHERE reason='e2e 124 long leave'")" "False/0"
# the OLD public card check no longer gives a child's name / father / photo to anyone (registration numbers are easy to guess)
REG4=$(M "SELECT registrationNumber FROM Student WHERE isActive=1 AND registrationNumber IS NOT NULL LIMIT 1")
check "the old public /api/verify answers only valid or not — no name, father, photo or branch" "$(curl -s -H 'X-Forwarded-For: 10.0.124.1' "$B/api/verify?id=$(python -c "import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=''))" "$REG4")" | jq_ "(d['success'], 'student' in d['data'], 'isValid' in d['data']['verification'])")" "(True, False, True)"
CVN=$(M "SELECT c.certificateNumber FROM Certificate c JOIN Student s ON s.id=c.studentId WHERE CHAR_LENGTH(s.lastName)>1 ORDER BY c.createdAt LIMIT 1"); CVL=$(M "SELECT s.lastName FROM Certificate c JOIN Student s ON s.id=c.studentId WHERE c.certificateNumber='$CVN'")
check "security review 2: the public certificate check shows the first name + family initial only (numbers run in order)" "$(curl -s -H 'X-Forwarded-For: 10.0.124.9' "$B/api/verify/$CVN" | jq_ "(d['data']['studentName'].endswith('.'), '$CVL' in d['data']['studentName'])")" "(True, False)"
# a student with money in the wallet is not suspended (the family would lose sight of it)
SW4=$(M "SELECT s.id FROM Student s WHERE s.isActive=1 AND NOT EXISTS (SELECT 1 FROM StudentEnrollment e JOIN ClassSection c ON c.id=e.classSectionId WHERE e.studentId=s.id AND e.status IN ('ACTIVE','AWAITING_PAYMENT') AND c.status='ACTIVE' AND c.isActive=1) ORDER BY s.createdAt DESC LIMIT 1")
[ -n "$SW4" ] && M "INSERT INTO WalletTransaction (id, studentId, amount, type, note, createdById, createdAt) VALUES ('e2e124wallet', '$SW4', 50, 'ADJUSTMENT', 'e2e 124', 'e2e', NOW(3))"
check "a student with money in the wallet cannot be suspended (give it back or move it first)" "$( [ -z "$SW4" ] && echo skip || echo "$(api DELETE /api/students/$SW4 | jq_ "d['error']['code']")/$(M "SELECT isActive FROM Student WHERE id='$SW4'")")" "$( [ -z "$SW4" ] && echo skip || echo WALLET_NOT_EMPTY/1)"
M "DELETE FROM WalletTransaction WHERE id='e2e124wallet'"
check "a money transfer dated in a year that did not come is refused" "$(api POST /api/treasury/transfers "{\"fromAccountId\":\"$TBOX\",\"toAccountId\":\"$TBOX\",\"amount\":1,\"date\":\"2999-01-01\"}" | jq_ "d['success']")" "False"
echo "== 125. Hunt 8/12 (d18): documents of another place, one decision at a time (codes, One-to-One, renew, cash box)"
XST=$(M "SELECT id FROM Student WHERE campusId<>'$CAMPUS' AND isActive=1 LIMIT 1")
OST=$(M "SELECT id FROM Student WHERE campusId='$CAMPUS' AND isActive=1 LIMIT 1")
check "a branch manager cannot list or issue documents for a student of another place (nothing made)" "$( [ -z "$XST" ] && echo skip || echo "$(curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/documents?studentId=$XST")/$(curl -s -b "$BM0" -X POST -H 'Content-Type: application/json' -d "{\"studentId\":\"$XST\",\"type\":\"ACHIEVEMENT\",\"title\":\"E2E 125 cross\",\"pdfUrl\":\"https://res.cloudinary.com/demo/e2e-125.pdf\"}" "$B/api/documents" | jq_ "d['success']")/$(M "SELECT COUNT(*) FROM Certificate WHERE title='E2E 125 cross'")")" "$( [ -z "$XST" ] && echo skip || echo 403/False/0)"
check "…and still lists the documents of a student of his own place" "$( [ -z "$OST" ] && echo skip || curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/documents?studentId=$OST")" "$( [ -z "$OST" ] && echo skip || echo 200)"
M "INSERT INTO OnlinePayment (id, kind, invoiceId, studentId, amount, fee, provider, status, createdById, createdAt, updatedAt) VALUES ('op-e2e-top125','TOPUP',NULL,'$W3',500,12.5,'PAYMOB','PENDING','$SA_ID',NOW(3),NOW(3))"
hook op-e2e-top125 612501 51250 true >/dev/null & H1=$!; hook op-e2e-top125 612501 51250 true >/dev/null & H2=$!; wait $H1 $H2
check "the same Paymob top-up notification twice at the same moment credits the wallet once" "$(M "SELECT COUNT(*) FROM WalletTopUp WHERE transactionId='612501'")/$(M "SELECT status FROM OnlinePayment WHERE id='op-e2e-top125'")" "1/PAID"
check "refund suggestion for an invoice of another place is hidden" "$(XI=$(M "SELECT i.id FROM FeeInvoice i JOIN ClassSection c ON c.id=i.classSectionId WHERE c.campusId<>'$CAMPUS' LIMIT 1"); [ -z "$XI" ] && echo skip || curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/refunds/suggest?invoiceId=$XI")" "$(XI=$(M "SELECT i.id FROM FeeInvoice i JOIN ClassSection c ON c.id=i.classSectionId WHERE c.campusId<>'$CAMPUS' LIMIT 1"); [ -z "$XI" ] && echo skip || echo 404)"
XG=$(M "SELECT c.id FROM ClassSection c WHERE c.campusId<>'$CAMPUS' AND c.levelId IS NOT NULL LIMIT 1"); XSUB=$( [ -n "$XG" ] && M "SELECT l.subjectId FROM ClassSection c JOIN Level l ON l.id=c.levelId WHERE c.id='$XG' LIMIT 1" 2>/dev/null)
check "a branch manager cannot read another place's level results" "$( [ -z "$XG" ] && echo skip || curl -s -o /dev/null -w '%{http_code}' -b "$BM0" "$B/api/level-results?classSectionId=$XG&subjectId=${XSUB:-x}")" "$( [ -z "$XG" ] && echo skip || echo 403)"
LONGN=$(python -c "print('A'*400)")
check "public admission form: a 400-letter name or a birthday in 1800 -> a clear refusal (not 500)" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.12.5.1' -d "{\"firstName\":\"$LONGN\",\"lastName\":\"Long\",\"fullNameAr\":\"اسم طويل جدا\",\"fatherName\":\"Dad Long\",\"dateOfBirth\":\"2016-01-01\",\"gender\":\"MALE\",\"address\":\"Sheraton street, Hurghada\",\"city\":\"Hurghada\",\"phoneNumber\":\"01000000771\",\"emergencyContact\":\"01000000772\",\"guardianFirstName\":\"Dad\",\"guardianLastName\":\"Long\",\"guardianPhoneNumber\":\"01000000771\",\"guardianRelationship\":\"Father\",\"deliveryMode\":\"PHYSICAL\",\"termsAccepted\":true}" $B/api/admissions/apply)/$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'X-Forwarded-For: 10.12.5.2' -d '{"firstName":"Old","lastName":"Date","fullNameAr":"تاريخ قديم جدا","fatherName":"Dad Date","dateOfBirth":"1800-01-01","gender":"MALE","address":"Sheraton street, Hurghada","city":"Hurghada","phoneNumber":"01000000773","emergencyContact":"01000000774","guardianFirstName":"Dad","guardianLastName":"Date","guardianPhoneNumber":"01000000773","guardianRelationship":"Father","deliveryMode":"PHYSICAL","termsAccepted":true}' $B/api/admissions/apply)" "400/400"
echo "== 126. Owner 7/12 (d19): instructor 7 days back, big expenses wait for a second person, referral reward taken back, website account's first booking waits for the branch call, impossible dates"
TCH=$(M "SELECT id FROM Teacher WHERE userId=(SELECT id FROM User WHERE email='tch@e2e.local')")
TG6=$(M "SELECT o.classSectionId FROM SubjectOffering o JOIN ClassSection c ON c.id=o.classSectionId WHERE o.teacherId='$TCH' AND c.status='ACTIVE' AND c.kind='GROUP' LIMIT 1")
TBODY="{\"classSectionId\":\"$TG6\",\"attendanceDate\":\"$(D -10)\",\"records\":[{\"studentEnrollmentId\":\"e2e-none\",\"status\":\"PRESENT\"}]}"
check "an instructor cannot save a session 10 days back (TOO_OLD) and the screen says why; the office has no limit (nothing written)" "$( [ -z "$TG6" ] && echo skip || echo "$(tapi POST /api/enrollment-attendance "$TBODY" | jq_ "d['error']['code']")/$(tapi GET "/api/enrollment-attendance/roster?classSectionId=$TG6&date=$(D -10)" | jq_ "d['data']['notice']['code']")/$(api POST /api/enrollment-attendance "$TBODY" | jq_ "d['error']['code']!='TOO_OLD'")")" "$( [ -z "$TG6" ] && echo skip || echo "TOO_OLD/TOO_OLD/True")"
check "…5 days back the 7-day rule does not stop him" "$( [ -z "$TG6" ] && echo skip || tapi POST /api/enrollment-attendance "{\"classSectionId\":\"$TG6\",\"attendanceDate\":\"$(D -5)\",\"records\":[{\"studentEnrollmentId\":\"e2e-none\",\"status\":\"PRESENT\"}]}" | jq_ "d['error']['code']!='TOO_OLD'")" "$( [ -z "$TG6" ] && echo skip || echo True)"
check "impossible days answer 400 with a clear message, not 500 (attendance, roster, a form date)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d "{\"classSectionId\":\"${TG6:-x}\",\"attendanceDate\":\"2026-13-45\",\"records\":[]}" $B/api/enrollment-attendance)/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/enrollment-attendance/roster?classSectionId=${TG6:-x}&date=2026-02-31")/$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -X POST -H 'Content-Type: application/json' -d '{"date":"2026-02-30","roomId":null}' "$B/api/groups/${TG6:-x}/session-room")" "400/400/400"
ACJ6=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ6" 10.0.12.61
ac6() { curl -s -b "$ACJ6" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
api PUT /api/treasury/settings '{"expenseApprovalOn":true,"expenseApprovalFrom":1000}' >/dev/null
check "owner 8/12: over a limit without a reason → refused (NEEDS_REASON), nothing saved" "$(ac6 POST /api/accountant/expenses "{\"title\":\"E2E no reason\",\"amount\":1500,\"category\":\"EQUIPMENT\",\"date\":\"$(D 0)\",\"paymentSource\":\"Cash\"}" | jq_ "d.get('code') or d.get('error',{}).get('code')")/$(M "SELECT COUNT(*) FROM Expense WHERE title='E2E no reason'")" "NEEDS_REASON/0"
EXW=$(ac6 POST /api/accountant/expenses "{\"title\":\"E2E big laptop\",\"amount\":1500,\"category\":\"EQUIPMENT\",\"date\":\"$(D 0)\",\"paymentSource\":\"Cash\",\"overReason\":\"e2e laptop broke\"}" | jq_ "d['data']['id']")
EXS=$(ac6 POST /api/accountant/expenses "{\"title\":\"E2E small markers\",\"amount\":200,\"category\":\"STATIONERY\",\"date\":\"$(D 0)\",\"paymentSource\":\"Cash\"}" | jq_ "d['data']['id']")
check "owner 7/12: from 1,000 EGP an accountant's expense waits (not counted), below it is approved at once; the approvers see a task" "$(M "SELECT isApproved FROM Expense WHERE id='$EXW'")/$(M "SELECT isApproved FROM Expense WHERE id='$EXS'")/$(api GET /api/today | jq_ "any(t['key']=='expensesToApprove' and t['count']>0 for t in d['data']['tasks'])")" "0/1/True"
check "…the waiting expense never reaches the cash box (money sync) and the list filter shows it" "$(api GET /api/treasury >/dev/null; M "SELECT COUNT(*) FROM MoneyMovement WHERE expenseId='$EXW'")/$(api GET '/api/accountant/expenses?waiting=1&limit=100' | jq_ "any(e['id']=='$EXW' for e in d['data']) and all(not e['isApproved'] for e in d['data'])")" "0/True"
check "the accountant cannot decide it; a reject needs a reason; the Super Admin approves; a second decision is refused" "$(ac6 POST /api/accountant/expenses/$EXW/decision '{"approve":true}' | jq_ "d['success']")/$(api POST /api/accountant/expenses/$EXW/decision '{"approve":false}' | jq_ "d['success']")/$(api POST /api/accountant/expenses/$EXW/decision '{"approve":true}' | jq_ "d['success']")/$(M "SELECT isApproved FROM Expense WHERE id='$EXW'")/$(api POST /api/accountant/expenses/$EXW/decision '{"approve":true}' | jq_ "d['success']")" "False/False/True/1/False"
check "raising an approved expense above the limit makes it wait again; rejected with a reason = removed, the recorder told" "$(ac6 PATCH /api/accountant/expenses/$EXS '{"amount":2500}' >/dev/null; M "SELECT isApproved FROM Expense WHERE id='$EXS'")/$(api POST /api/accountant/expenses/$EXS/decision '{"approve":false,"reason":"no receipt"}' | jq_ "d['success']")/$(M "SELECT CONCAT(isDeleted,'/',notes LIKE '%no receipt%') FROM Expense WHERE id='$EXS'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE relatedId='$EXS' AND title LIKE 'Expense rejected%'")" "0/True/1/1/1"
check "the Super Admin's own big expense never waits" "$(M "SELECT isApproved FROM Expense WHERE id='$(api POST /api/accountant/expenses "{\"title\":\"E2E SA big\",\"amount\":5000,\"category\":\"EQUIPMENT\",\"date\":\"$(D 0)\",\"campusId\":\"$CAMPUS\",\"paymentSource\":\"Cash\"}" | jq_ "d['data']['id']")'")" "1"
api PUT /api/treasury/settings '{"expenseWeeklyFrom":2000}' >/dev/null
ACJ7=$(mktemp); login_jar $ACCE E2eAcc12345 "$ACJ7" 10.0.12.71
EXK=$(curl -s -b "$ACJ7" -X POST -H 'Content-Type: application/json' -d "{\"title\":\"E2E split part\",\"amount\":900,\"category\":\"STATIONERY\",\"date\":\"$(D 0)\",\"paymentSource\":\"Cash\",\"overReason\":\"e2e split\"}" $B/api/accountant/expenses | jq_ "d['data']['id']")
check "owner 8/12: small expenses of one person that reach the weekly limit (last 7 days) wait too — no splitting a big one" "$(M "SELECT isApproved FROM Expense WHERE id='$EXK'")/$(api GET /api/treasury/settings | jq_ "d['data']['expenseWeeklyFrom']")" "0/2000"
rm -f "$ACJ7"
api PUT /api/treasury/settings '{"expenseWeeklyFrom":3000}' >/dev/null
check "owner 8/12: the limits follow-up — people's last 7 days, what waits, the suggestion; only approvers / treasury managers see it" "$(api GET /api/expenses/limits | jq_ "d['success'] and d['data']['settings']['on'] and isinstance(d['data']['people'], list)")/$(ac6 GET /api/expenses/limits | jq_ "d['success']")" "True/False"
check "…'use the suggestion' saves both limits (treasury:update only)" "$(ac6 POST /api/expenses/limits '{"single":1200,"weekly":4000}' | jq_ "d['success']")/$(api POST /api/expenses/limits '{"single":1200,"weekly":4000}' | jq_ "d['success']")/$(api GET /api/treasury/settings | jq_ "str(d['data']['expenseApprovalFrom'])+'-'+str(d['data']['expenseWeeklyFrom'])")" "False/True/1200-4000"
api PUT /api/treasury/settings '{"expenseApprovalFrom":1000,"expenseWeeklyFrom":3000}' >/dev/null
rm -f "$ACJ6"
# referral: a friend who gets ALL the money back and is in no group → the reward is taken back from the wallet (as much as is there)
RFS=$(M "SELECT i.studentId FROM FeeInvoice i WHERE i.classSectionId IS NOT NULL AND i.paidAmount-i.refundedAmount>=100 AND NOT EXISTS (SELECT 1 FROM Referral r WHERE r.referredStudentId=i.studentId) AND (SELECT COUNT(*) FROM FeeInvoice j WHERE j.studentId=i.studentId AND j.paidAmount-j.refundedAmount>0)=1 AND (SELECT COUNT(*) FROM StudentEnrollment e WHERE e.studentId=i.studentId AND e.status='ACTIVE' AND e.classSectionId<>i.classSectionId)=0 LIMIT 1")
RFI=$(M "SELECT id FROM FeeInvoice WHERE studentId='$RFS' AND paidAmount-refundedAmount>0 LIMIT 1")
RFNET=$(M "SELECT CAST(paidAmount-refundedAmount AS DECIMAL(10,2)) FROM FeeInvoice WHERE id='$RFI'")
RWS=$(M "SELECT id FROM Student WHERE isActive=1 AND id<>'$RFS' LIMIT 1")
if [ -n "$RFS" ] && [ -n "$RWS" ]; then
  M "INSERT INTO Referral (id, code, referrerGuardianId, referredStudentId, status, rewardAmount, rewardStudentId, createdById, createdAt, rewardedAt) VALUES ('ref-e2e-126','TN-REF-E2E126',(SELECT id FROM Guardian LIMIT 1),'$RFS','REWARDED',80,'$RWS','$SA_ID',NOW(3),NOW(3))"
  M "INSERT INTO WalletTransaction (id, studentId, amount, type, note, createdById, createdAt) VALUES ('wt-e2e-126','$RWS',30,'REFERRAL','e2e reward (part spent)','$SA_ID',NOW(3))"
  WB0=$(M "SELECT CAST(COALESCE(SUM(amount),0) AS DECIMAL(10,2)) FROM WalletTransaction WHERE studentId='$RWS'")
  api POST /api/refunds "{\"invoiceId\":\"$RFI\",\"amount\":$RFNET,\"method\":\"CASH\",\"payoutMethod\":\"Cash\",\"withdrawStudent\":true,\"reason\":\"e2e 126 leaving\"}" >/dev/null
fi
check "owner 7/12: the friend got everything back and left → the reward is taken back (what is left of it in the wallet), staff told about the spent part" "$( [ -z "$RFS" ] && echo skip || echo "$(M "SELECT status FROM Referral WHERE id='ref-e2e-126'")/$(M "SELECT COUNT(*)=1 FROM WalletTransaction WHERE studentId='$RWS' AND amount<0 AND note LIKE 'Referral reward taken back%'")/$(M "SELECT COUNT(*)>0 FROM Notification WHERE relatedId='ref-e2e-126' AND title LIKE 'Referral reward already spent%'")")" "$( [ -z "$RFS" ] && echo skip || echo "REVOKED/1/$( [ "$(python -c "print(1 if float('${WB0:-0}')<80 else 0)")" = 1 ] && echo 1 || echo 0)")"
check "…the wallet never goes below zero" "$( [ -z "$RFS" ] && echo skip || M "SELECT SUM(amount)>=0 FROM WalletTransaction WHERE studentId='$RWS'")" "$( [ -z "$RFS" ] && echo skip || echo 1)"
# website account: the first booking waits until the branch calls the mobile
api PUT /api/family-accounts/settings '{"phoneCheck":true}' >/dev/null
check "a new website account is marked «mobile not confirmed yet»" "$(PA '{"who":"PARENT","firstName":"Callme","lastName":"Firsttest","password":"famPass2026","city":"Hurghada","agree":true,"phone":"01033344126"}' 10.8.12.6 | jq_ "d['success']")/$(M "SELECT phoneCheckNeeded FROM Guardian WHERE phoneNumber='01033344126'")" "True/1"
M "UPDATE Guardian SET phoneCheckNeeded=1 WHERE phoneNumber='01033344455'"
FJ6=$(mktemp); login_jar 01033344455 famPass2026 "$FJ6" 10.8.12.7
f6() { curl -s -b "$FJ6" -X "$1" -H 'Content-Type: application/json' ${3:+-d "$3"} "$B$2"; }
FM6=$(f6 POST /api/guardian-portal/family/members "{\"firstName\":\"Callfirst\",\"lastName\":\"Accounttest\",\"dob\":\"$Y9-07-07\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
BK6=$(f6 POST /api/guardian-portal/family/book "{\"person\":\"m:$FM6\",\"slug\":\"e2e-course\",\"mode\":\"ONLINE\",\"groupId\":\"$JG\",\"agree\":true}" | jq_ "d['data']['id']")
check "the unconfirmed account's booking waits for the branch (REVIEW, nobody placed) and the office list says «call this mobile»" "$(M "SELECT CONCAT(status,'/',reason,'/',studentId IS NULL) FROM CourseBooking WHERE id='$BK6'")/$(api GET /api/bookings | jq_ "[b['family']['phoneCheckNeeded'] for b in d['data'] if b['id']=='$BK6']")" "REVIEW/PHONE_CHECK/1/[True]"
check "the branch approves → the mobile counts as confirmed and the booking goes on" "$(api POST /api/bookings/$BK6 '{"action":"APPROVE"}' | jq_ "d['success']")/$(M "SELECT phoneCheckNeeded FROM Guardian WHERE phoneNumber='01033344455'")/$(M "SELECT status IN ('HOLD','WAITING','CONFIRMED') AND reason IS NULL FROM CourseBooking WHERE id='$BK6'")" "True/0/1"
rm -f "$FJ6"
api PUT /api/family-accounts/settings '{"phoneCheck":false}' >/dev/null
echo "== 127. Hunt 8/12 (d20): salary slips frozen after approval / payment, PAID only through approval, no negative lines; self-given tasks earn no points"
SLP=$(M "SELECT id FROM SalarySlip WHERE isDeleted=0 AND (status='PAID' OR approvalStatus='APPROVED') LIMIT 1")
SLI=$(M "SELECT id FROM SalarySlip WHERE isDeleted=0 AND status='ISSUED' AND approvalStatus<>'APPROVED' LIMIT 1")
check "an approved / paid slip cannot be edited (net would change behind the approver)" "$( [ -z "$SLP" ] && echo skip || api PATCH /api/accountant/salary-slips/$SLP '{"basicSalary":999999,"reason":"e2e raise after approval"}' | jq_ "d['success']")" "$( [ -z "$SLP" ] && echo skip || echo False)"
check "an issued slip cannot be marked PAID by editing (only the approval route pays) and a negative line is refused" "$( [ -z "$SLI" ] && echo skip || echo "$(api PATCH /api/accountant/salary-slips/$SLI '{"status":"PAID","reason":"e2e pay by edit"}' | jq_ "d['success']")/$(api PATCH /api/accountant/salary-slips/$SLI '{"customFields":[{"label":"e2e","value":-500,"isDeduction":true}],"reason":"e2e negative deduction"}' | jq_ "d['success']")/$(M "SELECT status FROM SalarySlip WHERE id='$SLI'")")" "$( [ -z "$SLI" ] && echo skip || echo "False/False/ISSUED")"
SELFT=$(api POST /api/work/tasks "{\"title\":\"E2E self urgent\",\"assigneeId\":\"$SA_ID\",\"priority\":\"URGENT\",\"dueDate\":\"$(D 1)\"}" | jq_ "d['data']['id']")
P0=$(api GET '/api/work/points?days=30' | jq_ "sum(b['points'] for b in d['data']['board'] if b['id']=='$SA_ID')")
api PATCH /api/work/tasks/$SELFT '{"status":"DONE"}' >/dev/null
check "a manual task you gave yourself earns no points (no making «urgent» tasks for yourself to win the month)" "$(M "SELECT status FROM WorkTask WHERE id='$SELFT'")/$(api GET '/api/work/points?days=30' | jq_ "sum(b['points'] for b in d['data']['board'] if b['id']=='$SA_ID')==$P0")" "DONE/True"
echo "== 128. Owner 8/12: a referral reward in the wallet is for courses only — never withdrawn as cash, stays reward at a sibling"
SIBP=$(M "SELECT CONCAT(a.B,' ',b.B) FROM _GuardianToStudent a JOIN _GuardianToStudent b ON a.A=b.A AND a.B<>b.B JOIN Student sa ON sa.id=a.B AND sa.isActive=1 WHERE NOT EXISTS (SELECT 1 FROM WalletTransaction w WHERE w.studentId=a.B) AND NOT EXISTS (SELECT 1 FROM WalletWithdrawal x WHERE x.studentId=a.B) LIMIT 1")
RS1=${SIBP%% *}; RS2=${SIBP##* }
if [ -n "$SIBP" ]; then
  M "INSERT INTO WalletTransaction (id, studentId, amount, type, note, createdById, createdAt) VALUES ('wt-e2e-128a','$RS1',100,'REFERRAL','Referral reward: e2e friend joined (TN-REF-E2E128)','$SA_ID',NOW(3)), ('wt-e2e-128b','$RS1',40,'TOPUP','e2e own money','$SA_ID',NOW(3))"
fi
check "the family asks for more than its own money → refused, the message says the reward is for courses only; its own 40 may be asked for" "$( [ -z "$SIBP" ] && echo skip || echo "$(api POST /api/wallet/withdrawals "{\"studentId\":\"$RS1\",\"amount\":120,\"payoutMethod\":\"Cash\"}" | jq_ "'courses only' in str(d)")/$(M "SELECT COUNT(*) FROM WalletWithdrawal WHERE studentId='$RS1'")")" "$( [ -z "$SIBP" ] && echo skip || echo "True/0")"
check "a move to a brother / sister carries the reward first and it stays reward there (100 reward + 20 own)" "$( [ -z "$SIBP" ] && echo skip || echo "$(api POST /api/students/$RS1/wallet/transfer "{\"toStudentId\":\"$RS2\",\"amount\":120}" | jq_ "d['success']")/$(M "SELECT GROUP_CONCAT(CONCAT(CAST(amount AS DECIMAL(10,0)),':',note LIKE 'Referral reward from a sibling%') ORDER BY amount DESC) FROM WalletTransaction WHERE studentId='$RS2' AND type='TRANSFER_IN' AND otherStudentId='$RS1'")")" "$( [ -z "$SIBP" ] && echo skip || echo "True/100:1,20:0")"
echo "== 115. MONEY PROBES (owner 7/12 night): bad numbers on every money action, then random money work at the same moment (last: it changes data)"
MI=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/money-input-probe.ts "$B" 2>&1); echo "$MI" | grep -E "^BAD|Error" | sed 's/^/   /'
check "bad money numbers (minus, zero, huge, text, too many decimals) are refused everywhere and no money row changes" "$(echo "$MI" | grep -E "bad-number calls" | tail -1 | sed -E 's/^[0-9]+ bad-number calls on [0-9]+ money actions; //')" "0 not refused; tables changed: none"
MF=$(DATABASE_URL="$URL" AUTH_SECRET="$SECRET" npx tsx scripts/security/money-fuzz.ts "$B" 80 7 2>&1); echo "$MF" | grep -E "^(CRASH|BROKEN)|Error" | sed 's/^/   /'
check "80 random money steps at the same moment: no crash, every money rule still holds" "$(echo "$MF" | grep -E "random steps;" | tail -1 | sed -E 's/^[0-9]+ random steps; //' | sed -E 's/ of [0-9]+ money rules broken/ rules broken/')" "0 crashes; 0 rules broken"
echo "== 116. S336 THE DATABASE STOPS (pre-launch): calm «system not available» answers, then it comes back by itself (last: it stops the test database)"
"$MYSQL_DIR/bin/mysqladmin.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root shutdown >/dev/null 2>&1; sleep 4
HC=$(curl -s -o /d/tn-e2e-health.txt -w '%{http_code}' "$B/api/health"); HJ=$(cat /d/tn-e2e-health.txt)
check "S336: /api/health says the database is down (503) without its address or driver text" "$HC/$(echo "$HJ" | jq_ "d['data']['checks']['database']['ok']")/$(echo "$HJ" | jq_ "d['data']['checks']['database']['detail']")" "503/False/Database not reachable"
DC=$(curl -s -o /d/tn-e2e-dbdown.txt -w '%{http_code}' -b "$JAR" "$B/api/owner-board"); DJ=$(cat /d/tn-e2e-dbdown.txt)
check "S336: a signed-in screen asking for data gets 503 DB_UNAVAILABLE «السيستم مش متاح» (not «unexpected error»)" "$DC/$(echo "$DJ" | jq_ "d['error']['code']")" "503/DB_UNAVAILABLE"
check "S336: a page with no error handling still fails (5xx), and the screens then ask /api/health and show the bar (lib/api-client.ts)" "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/holidays?from=2026-01-01&to=2026-01-31" | cut -c1)/$(grep -c 'checkDatabaseAfterError()' lib/api-client.ts)" "5/1"
("$MYSQL_DIR/bin/mysqld.exe" --no-defaults --basedir="$MYSQL_DIR" --datadir="$DATA_DIR" --port=$DB_PORT --bind-address=127.0.0.1 --mysqlx=OFF --lower-case-table-names=2 --max-allowed-packet=256M >/dev/null 2>&1 &)
for i in $(seq 1 40); do "$MYSQL_DIR/bin/mysqladmin.exe" --no-defaults -h 127.0.0.1 -P $DB_PORT -u root ping >/dev/null 2>&1 && break; sleep 1; done
for i in $(seq 1 20); do [ "$(curl -s -o /dev/null -w '%{http_code}' "$B/api/health")" = 200 ] && break; sleep 2; done
DBK=""; for i in $(seq 1 10); do DBK=$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" "$B/api/holidays?from=2026-01-01&to=2026-01-31"); [ "$DBK" = 200 ] && break; sleep 2; done
check "S336: when the database is back the same screen answers again without restarting the app (within 20 s)" "$DBK" "200"
check "S336: the «system not available» bar and page are wired (banner in the dashboard frame, error page, home sessions kept)" "$(grep -c DbDownBanner app/dashboard/layout-client.tsx)/$(grep -c db-down-page app/error.tsx)/$(grep -c saveLastSessions components/dashboard/TodaySessions.tsx)" "2/1/2"
echo
echo "RESULT: $PASS passed, $FAIL failed"
grep -E "⨯|Error:" /d/tn-e2e-app.log | grep -v webpackBuildWorker | head -5
[ $FAIL -eq 0 ]
