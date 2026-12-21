# WhatsApp API ready (fix batch part د, 22/12) — S1716–S1718 + S1738–S1742

Owner (21/12): «حاول تعمل حساب كل حاجة». No Meta keys yet → everything is built, and switches itself OFF while
`WHATSAPP_CLOUD_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` are missing (today's wa.me buttons stay exactly as they are).
e2e drives it against a small MOCK Meta server (`WHATSAPP_API_BASE=http://127.0.0.1:5098`).

## One road for every message
`sendWhatsAppText(phone, text, { now?, kind?, studentId?, guardianId?, bulk? })` (lib/messaging/whatsapp.ts) stays the ONE door.
With keys it now writes a row in **`WhatsAppMessage`** (the outbox) and:
1. phone wrote «إيقاف / STOP» and the message is MARKETING → not sent (S1740). Money / absence / times = SERVICE, always sent.
2. month limit reached (S1718) → status MANUAL (goes to the «send by hand» list, S1741).
3. quiet hours → HELD (the existing S1353 rule; released in the morning by the queue).
4. bulk (S1742) → QUEUED only; the queue sends N a minute (setting), never all at once.
5. otherwise sent now; a failure → retry after 2 / 10 / 30 min, then FAILED (→ «send by hand» list + a task for the desk).

## Meta's webhook (S1717, S1739, S1740)
`/api/webhooks/whatsapp`: GET = Meta's verify (`WHATSAPP_VERIFY_TOKEN`); POST checked with `X-Hub-Signature-256`
(`WHATSAPP_APP_SECRET`). Statuses → sent / delivered / read / failed on the outbox row (+ the contact-log line says it).
A family's reply → **`WhatsAppInbound`** tied to the guardian by phone, the place's desk is told (event WHATSAPP_REPLY);
«إيقاف / stop / الغاء» → **`WhatsAppOptOut`**; «تشغيل / start» removes it.

## Settings (AppSetting `whatsapp.settings`)
monthLimit (messages, 0 = none), costPerMessage (EGP, for the counter), alertPct (80), perMinute (queue speed),
templates [{ name, lang, purpose, status }] (S1738 — the list we submit to Meta; status typed by the team until the
API reads it).

## فين (where)
| What | Where | Who |
|---|---|---|
| Outbox + statuses + month counter + cost | **/dashboard/whatsapp** (Communication hub), tab «الرسايل» | bulk_messages:read |
| Replies inbox (S1739) | same page, tab «الردود» (+ bell for the place desk) | bulk_messages:read |
| Send by hand list (S1741) | same page, tab «ابعتها بإيدك» + today task `whatsappManual` | bulk_messages:read |
| Stop list (S1740) | same page, tab «وقفوا التسويق» | bulk_messages:read |
| Limit / cost / speed / templates (S1718, S1738) | same page, tab «الإعدادات» | platform_settings:update |
| Staff buttons send through the API (S1716) | `components/whatsapp/WaSend.tsx` on receipt, top-up, certificates, birthdays, monthly card, locked lessons, account invite | the screen's own people |
| 80% alert | Super Admin bell (event WHATSAPP_LIMIT), once a month | — |

Schema: three NEW tables only (add-only). Nothing changes without keys.
