# Website «للمدارس والجهات» section: what the control panel must manage (owner 10/12)

Owner rule: the whole website is managed from the internal system. Nothing in this section is hard-coded.
Trial design: public artifact NEFvtAxn4itJzYQGiM4MYV, home page section `#biz`.

## 1. Body types (`SiteOrgType`) — «إنت مين؟» buttons
name, icon, example sentence («مثال لشغلنا مع …»), the matching «نوع الجهة» in the consult form, order, on/off.
Today: school, nursery, hotel, company, association, learning centre, university, club / youth centre, government body.

## 2. Services (`SiteOrgService`)
name, icon, one line, status AVAILABLE («متاحة») / SOON («قريبًا») / HIDDEN, which body types it fits (many-to-many),
link (details page OR «اسأل عنها» = opens the consult form with the service filled), order, home page yes/no.
Today 9: training in your place, TechNova Inside, STEM labs (soon), teacher training (soon), interactive experiences,
systems and apps, camps and workshops (soon), competitions and hackathons (soon), kits and curricula (soon).

## 3. «إزاي بنشتغل معاك؟» steps — list of {number, title, line}, editable.

## 4. Quick quote — the three lists come from 1 (types), a count list (editable) and 2 (services).
The request lands in the CRM (6-4 `CrmContact` org kinds + 6-5 `CrmOpportunity` deal in the first stage) with
type, count and service filled, assigned by the CRM rules; the team sees it on «Your work today».

## 5. Organisations FAQ — {icon, question, answer, order, on/off}; shared with the help centre if useful.

## 6. Nova lines — the speech bubble sentences (default + «تناسب {type}»), editable.

## 7. Screen + permissions
One screen «الموقع › للمدارس والجهات» with tabs: types, services, steps, quick quote lists, FAQ, Nova lines.
RBAC resource e.g. `site_content` (Super Admin + Admin by default). Plugs into the settings centre (keep-one-system).
