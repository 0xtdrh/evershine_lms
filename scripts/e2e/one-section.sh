#!/usr/bin/env bash
# Run ONE section of daily-cycle.sh on a fresh local test copy (same setup), to re-check a section after a fix without the
# 2-hour run. It makes the few people the late sections expect: a secretary, an instructor, a family account, a published course.
#   E2E_PROD=1 bash scripts/e2e/one-section.sh 144 "D:/TechNovaBackups/<backup>.sql.gz"
set -u
S=scripts/e2e/daily-cycle.sh; OUT=scripts/e2e/.tmp-one-section.sh; N="$1"; shift
a=$(grep -n '^echo "== 1\. admission"' $S | cut -d: -f1); from=$(grep -n "^echo \"== $N\. " $S | cut -d: -f1)
[ -n "$from" ] || { echo "no section $N"; exit 1; }
to=$(awk -v f="$from" 'NR>f && /^echo "== /{print NR; exit}' $S)
{ sed -n "1,$((a-1))p" $S | tr -d '\r'
  for f in 'login_jar()' 'secapi()' 'cairo()' 'tapi()' 'fapi()' 'PA()' ; do
    l=$(grep -n "^$f" $S | head -1 | cut -d: -f1)
    if [ "$f" = 'login_jar()' ]; then sed -n "$l,$((l+3))p" $S; else sed -n "${l}p" $S; fi
  done | tr -d '\r'
  grep '^CAIRO_OFF=' $S | tr -d '\r'; grep '^TR100=' $S | tr -d '\r'
  cat <<'SEED'
cat > scripts/e2e/.tmp-people.ts <<'TS'
import { prisma } from '../../lib/prisma'
import { hash } from '@node-rs/argon2'
async function main() {
  const campusId = process.env.E2E_CAMPUS!
  await prisma.user.create({ data: { email: 'sec@e2e.local', passwordHash: await hash('E2eSec12345'), role: 'SECRETARY', isActive: true } })
  const u = await prisma.user.create({ data: { email: 'tch@e2e.local', passwordHash: await hash('E2eTch12345'), role: 'TEACHER', isActive: true } })
  await prisma.teacher.create({ data: { userId: u.id, employeeId: 'TN-TCH-E2E', firstName: 'Cal', lastName: 'Teacher', cnic: 'e2e-cnic-cal', dateOfBirth: new Date('1990-01-01'), gender: 'MALE', qualification: 'BSc', joiningDate: new Date(), phoneNumber: '01077770001', email: 'tch@e2e.local', address: 'Hurghada', city: 'Hurghada', emergencyContact: '01077770001', campusId, designation: 'Teacher' } })
  await prisma.$disconnect()
}
main()
TS
DATABASE_URL="$URL" E2E_CAMPUS="$CAMPUS" npx tsx scripts/e2e/.tmp-people.ts; rm -f scripts/e2e/.tmp-people.ts
SECJ=$(mktemp); login_jar sec@e2e.local E2eSec12345 "$SECJ" 10.0.0.95
check "a family account" "$(PA '{"who":"PARENT","firstName":"Famdad","lastName":"Accounttest","password":"famPass2026","city":"Hurghada","agree":true,"phone":"01033344455"}' 10.8.1.1 | jq_ "d['success']")" "True"
FJ=$(mktemp); login_jar 01033344455 famPass2026 "$FJ" 10.8.2.1
FM1=$(fapi POST /api/guardian-portal/family/members "{\"firstName\":\"Littleone\",\"lastName\":\"Accounttest\",\"dob\":\"$(( $(cairo +%Y) - 6 ))-01-15\",\"gender\":\"MALE\"}" | jq_ "d['data']['id']")
M "INSERT INTO CourseListing (id, refType, refId, slug, \`show\`, sortOrder, createdAt, updatedAt) SELECT 'e2e-listing-100','TRACK','$TR100','e2e-course',1,0,NOW(),NOW() FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM CourseListing WHERE refId='$TR100')"
SEED
  sed -n "$from,$((to-1))p" $S | tr -d '\r'
  echo 'echo; echo "RESULT: $PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]'
} > $OUT
bash -n $OUT && bash $OUT "$@"; rc=$?; rm -f $OUT; exit $rc
