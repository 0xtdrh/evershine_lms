# Website media: what the control panel must manage (owner 10/12)

Owner decision: the WHOLE website is managed from the internal system, ESPECIALLY media.
No code change should be needed to add a photo, video, series or album.
Trial design: public artifact NEFvtAxn4itJzYQGiM4MYV (`index.html` short part, `media.html`, `album-alexandria.html`).

## 1. Media item (one table, e.g. `SiteMedia`)
| Field | Meaning |
|---|---|
| kind | VIDEO (uploaded file) · IMAGE (uploaded file) · LINK (YouTube / Facebook / Instagram / TikTok / Drive) · NEWS |
| file / url | Uploaded file (our storage) OR an outside link. YouTube links play inside the page; other links open the site. |
| thumbnail | Cover image (auto from the video when possible, staff may replace) |
| title, subtitle | Arabic first (English later for the EN site) |
| category | IN_CLASS · STUDENT_PROJECT · EVENT · LEARNING_SERIES · ABOUT · NEWS (list editable) |
| programs | Zero or more of the 6 programs (filter «حسب البرنامج») |
| seriesId + episode label | Optional; puts the item in a series row in order |
| albumId | Optional; puts the item in an event album |
| albumOnly | Shown only inside its album, not in the main library |
| newsLink | For NEWS: the page it opens |
| date | Publish date (sort «الأحدث», badge «جديد» for 14 days) |
| views | Counted by the server (sort «الأكثر مشاهدة») |
| featured | One item = the big video at the top of the media part |
| onHome | Picked for the home page short part (6 items) |
| status | DRAFT · PUBLISHED · HIDDEN |
| consent | Parents' consent recorded for children who appear (must be YES to publish) |

## 2. Series (`SiteMediaSeries`)
name, description, order, status (ACTIVE / SOON). Examples: «AI ببساطة», «إزاي وليه؟».
Staff can add a new series at any time; it shows as its own row.

## 3. Album (`SiteMediaAlbum`)
name, place, date, description, cover, status. One page per album (event / competition).

## 4. Stories (later, need content from the owner)
Project of the month (first name + age only), before / after, parents' videos. Each is a media item with a special category.

## 5. Screens
- Media list with filters, add by UPLOAD or by LINK, drag order, featured / home picks.
- Series and albums managers.
- Permissions: a new RBAC resource (e.g. `site_media`), Super Admin + Admin by default.
- Plugs into the settings centre and the one-system rules (keep-one-system).
