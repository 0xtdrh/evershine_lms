# Fix batch 22/12 — what was built and WHERE (owner rule «فين بالظبط»)

Night of 22/12 (owner asleep, plan `D:\TechNova-Tests\night-prompt-22-12.md`). One main place per item; other places only link.
Test sheet area **FB** (FX was taken). Status of all 60 items checked first: `D:\TechNova-Tests\FB - fix batch 22-12\worklist.md`.

## Part أ + ب (small fixes, notifications, first-visit windows)
| S | What | فين (main place) | Also |
|---|---|---|---|
| S842 | stopped account + right password → «حسابك موقوف» | /login | — |
| S843 | signed out because the password changed → says why | /login?expired=1&why= | lib/api-client signOutToLogin |
| S846 | forgot password with a phone → WhatsApp + call the branch | /forgot-password | /api/public/branch-contact |
| S852 | «حصة زيادة (5 — الشهر 4 حصص)» instead of «حصة 5 من 4» | lib/groups/session-label.ts | attendance, my schedule, substitutions, today sessions, parent cards |
| S855 | why no refund when a stop is confirmed | /dashboard/student-requests (toast) | — |
| S933 | automatic task titles in English for English screens | /dashboard/work | calendar tasks |
| S940 | cancelled group = ONE family message (no extra «money refunded») | lib/groups/start.ts | approveRefund `quiet` |
| S946 | `{عنده}` = عنده / عندها / عندهم | /dashboard/bulk-messages | — |
| S937 | «accepted the rules of 3 groups» = one line | parent home news | — |
| S938 | advance dialog warns below the minimum | /dashboard/groups → «رحّل» | — |
| S847 | ready group → «ابدأ الجروب: سجّل أول حضور» | group card (groups page) | opens attendance |
| S848 | paid recorded course needs a published curriculum | lib/recorded/engine.ts (409 NO_CURRICULUM) | — |
| S845 | recorded booking records the rules acceptance | lib/bookings/engine.ts | — |
| S893 | online child → One-to-One request starts «online» | my-children → One-to-One card | — |
| S1108 | One-to-One from the register → branch filled | /dashboard/one-to-one?student= | — |
| S1109 | passkey card: lock + «your data is not sent to us» | Passkey card | — |
| S1110 | student count next to each class (partner follower) | partner portal → followers | — |
| S887 | local copy: backups page explains instead of an error | /dashboard/admin/backups | — |
| S934 | 2nd track test for the same ages asks before publishing | /dashboard/tests/[id] | 409 OTHER_MAIN |
| S939 | «شارك» on the child's path card | my-family path card | /t/r/<token> |
| S13 | red confirm buzzes on Android | components/ui/confirm-dialog | — |
| S56 | error → WhatsApp / e-mail | /dashboard/admin/security (errors) | — |
| S27 | data health → «ابعت للمطوّر» | /dashboard/data-health | — |
| S853 | slip print / PDF from the salary-slips list | salary-slips (expanded row) | opens /dashboard/salaries?slip= |
| S1111 | sweep = ONE «مهام جديدة ليك النهارده (N)» per person | notifications bell | lib/work/auto-engine |
| S932 | late tasks = ONE message per person | notifications bell | lib/work/engine workDailyJob |
| S851 | auto windows one after another: agreements → group rules → spotlight → late fees → questionnaire → tour → birthday | hooks/use-dialog-turn.ts | — |
| S850 | parent sections «ملفي» / «حسابي» (not «الإدارة») | sidebar | — |

## Part ج (ease items) — done tonight
| Item | فين | Also |
|---|---|---|
| Attendance by a tap (S31) | instructor attendance: tap the name = next state | coloured dot |
| Tell the management (S32) | attendance notice (instructor) | event GROUP_ATTENDANCE_HELP → BM + desk |
| Sessions in the phone calendar (S641) | my-children → Sessions tab card | private signed .ics link, refreshes itself |
| Siblings discount before confirm (S844) | booking window summary | the invoice still decides |
| ▶ in the guide (S476) | /dashboard/guide (owner pastes links) | AppSetting guide.videos |
| Unusual sign-in alert (S312) | Super Admin bell (security alert) | new device / 00–05 Cairo; staff only |
| Which cash box paid the slip | already built (salary-slips «اتصرف من …») | — |

## Left for part ج-2 / parked
bulk actions on several students (S347), saved filters, ONE salary screen (merge salaries + salary-slips), partner page in 4
groups, «reset training data» (S1011 — needs the training copy, owner OK before touching it). Bigger fix items listed in the worklist.
