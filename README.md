# Planify

Project and finance planner for Luna Beach Club, built as a single-page web app (`index.html`).

## Pages

- **Home**: tasks in progress, projects due, subscription spend, a switchable timeline (projects or subscription renewals) and a Next up panel that combines Google Calendar events, project due dates and subscription renewals.
- **Calendar**: project start and due dates, plus task due dates.
- **Tasks**: board with drag-and-drop, per-card status, and custom statuses.
- **Projects**: project cards with status, dates and links to Notion.
- **Subscriptions**: subscription tracker with priority, status, renewal dates and monthly cost (IDR).
- **Purchases**: purchase request (PR) table with priority, status, filters and CSV copy.
- **AI**: floating quick chat + AI page for general Q&A and short slideshows (Status / Standup / Free). Planify task/calendar data is not sent to the model.

## Running it

Open `index.html` in a browser. Data is saved in the browser's local storage.

Google Calendar and the signed-in user's name and photo only work when the page is opened as a Claude artifact; elsewhere the app falls back to its built-in data.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".

## Self-hosted site (planify.lunabeachclubbali.com)

`deploy/` has the nginx config and deploy script.

### Install as an app (PWA)

Planify is a Progressive Web App. On a phone or desktop (Chrome / Edge / Safari):

1. Open `https://planify.lunabeachclubbali.com`
2. Use **Add to Home Screen** / **Install app**
3. It opens standalone (no browser chrome), with offline shell caching via `sw.js`

Icons live in `icons/`; the install manifest is `manifest.webmanifest`.

### Google Sign-In + Calendar (recommended)

Use **Sign in with Google** (profile button in the header). Signing in also syncs Google Calendar.

1. In [Google Cloud Console](https://console.cloud.google.com/), create an OAuth **Web application** client ID and enable the **Google Calendar API**.
2. Add `https://planify.lunabeachclubbali.com` under Authorized JavaScript origins.
3. Set the Client ID in `config.js` (see `config.js.example`), or paste it once in the sign-in dialog.
4. Click the profile button → **Sign in with Google** as `romy@lunabeachclubbali.com`.

### Optional iCal proxy

Alternatively, proxy a private iCal feed to `/calendar.ics`: copy `deploy/planify-calendar.conf.example` to `/etc/nginx/snippets/planify-calendar.conf`, paste the secret iCal address, then `nginx -t && systemctl reload nginx`.

### Planify AI (Gemini proxy)

Design notes: `docs/ai-design.md`. The UI calls `/api/ai/chat` and `/api/ai/slides`.

1. Copy `ai-server/` to the VPS (it ships with the repo under `/var/www/planify/ai-server`).
2. Create `/etc/planify/ai.env` from `deploy/planify-ai.env.example` and set `GEMINI_API_KEY`.
3. Install the systemd unit from `deploy/planify-ai.service.example` → `systemctl enable --now planify-ai`.
4. Ensure nginx includes the `/api/ai/` proxy from `deploy/nginx-planify.conf`, then `nginx -t && systemctl reload nginx`.
5. Open Planify → AI button or **AI** in the nav.
