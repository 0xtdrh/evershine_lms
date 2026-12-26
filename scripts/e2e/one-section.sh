#!/usr/bin/env bash
# Run ONE section of daily-cycle.sh on a fresh local test copy (same setup), to re-check a section after a fix without the
# 2-hour run. It makes the few people the late sections expect: a secretary, an instructor, a family account, a published course.
#   E2E_PROD=1 bash scripts/e2e/one-section.sh 144 "D:/TechNovaBackups/<backup>.sql.gz"
set -u
S=scripts/e2e/daily-cycle.sh; OUT=scripts/e2e/.tmp-one-section.sh; N="$1"; shift
a=$(grep -n '^echo "== 1\. admission"' $S | cut -d: -f1)
# several sections in order: 134,136,146
for n in ${N//,/ }; do grep -qE "^(echo; )?echo \"== $n\. " $S || { echo "no section $n"; exit 1; }; done
section() { local from to; from=$(grep -nE "^(echo; )?echo \"== $1\. " $S | cut -d: -f1); to=$(awk -v f="$from" 'NR>f && (/^(echo; )?echo "== / || /^echo "RESULT:/){print NR; exit}' $S); sed -n "$from,$((to-1))p" $S | tr -d '\r'; }
{ sed -n "1,$((a-1))p" $S | tr -d '\r'
  for f in 'stu()' 'mkgroup()' 'mkstu()' 'mktype()' 'tc39()' 'login_jar()' 'secapi()' 'cairo()' 'D()' 'tapi()' 'fapi()' 'PA()' 'pay()' 'sess()' 'rec()' 'bal()' 'code_with()' 'accapi()' ; do
    l=$(grep -n "^$f" $S | head -1 | cut -d: -f1)
    if [ "$f" = 'login_jar()' ]; then sed -n "$l,$((l+3))p" $S; else sed -n "${l}p" $S; fi
  done | tr -d '\r'
  grep '^EVERYDAY=' $S | head -1 | tr -d '\r';   grep '^CAIRO_OFF=' $S | tr -d '\r'; grep '^TR100=' $S | tr -d '\r'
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
M "UPDATE Track SET minAge=8, maxAge=12 WHERE id='$TR100'" # like the full run: another published track for the same age
M "INSERT INTO CourseListing (id, refType, refId, slug, \`show\`, sortOrder, createdAt, updatedAt) SELECT 'e2e-listing-100','TRACK','$TR100','e2e-track',1,0,NOW(),NOW() FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM CourseListing WHERE refId='$TR100')"
# values the partner sections read from earlier ones (the first setup also makes the Nova levels)
api POST /api/admin/setup >/dev/null; api POST /api/campuses/online >/dev/null # bookings «live online» need the online place
NLEVEL=$(M "SELECT l.id FROM Level l JOIN AcademicSubject s ON s.id=l.subjectId WHERE s.code LIKE 'NOVA-%' ORDER BY s.code, l.\`order\` LIMIT 1")
SA_ID=$(M "SELECT id FROM User WHERE role='SUPER_ADMIN' ORDER BY createdAt LIMIT 1"); GID=none; ST2=none; ST3=none; ACCE=refund-acc@e2e.local
CL=$NLEVEL; PJ=$FJ; RQPJ=$FJ; LK=none
PHF=$(mktemp); printf '\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9' > "$PHF"; TXF=$(mktemp); printf 'not a photo at all' > "$TXF"
api POST /api/users/create-accountant "{\"firstName\":\"Refund\",\"lastName\":\"Accountant\",\"email\":\"$ACCE\",\"password\":\"E2eAcc12345\",\"phoneNumber\":\"01055550001\",\"campusId\":\"$CAMPUS\"}" >/dev/null
SEED
  for n in ${N//,/ }; do section "$n"; done
  echo 'echo; echo "RESULT: $PASS passed, $FAIL failed"; [ $FAIL -eq 0 ]'
} > $OUT
bash -n $OUT && bash $OUT "$@"; rc=$?; rm -f $OUT; exit $rc
