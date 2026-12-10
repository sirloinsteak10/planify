# Planify

Project and finance planner for Luna Beach Club, built as a single-page web app (`index.html`).

## Pages

- **Home**: tasks in progress, projects due, subscription spend, a switchable timeline (projects or subscription renewals) and a Next up panel that combines Google Calendar events, project due dates and subscription renewals.
- **Calendar**: project start and due dates, plus task due dates.
- **Tasks**: board with drag-and-drop, per-card status, custom statuses, and an optional cover image.
- **Projects**: project cards with status, dates, an optional cover image, and links to Notion.
- **Subscriptions**: subscription tracker with priority, status, renewal dates and monthly cost (IDR).
- **Purchases**: purchase request (PR) table with priority, status, filters and CSV copy.

## Running it

Open `index.html` in a browser. Data is saved in the browser's local storage.

Google Calendar and the signed-in user's name and photo only work when the page is opened as a Claude artifact; elsewhere the app falls back to its built-in data.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".

## Self-hosted site (planify.lunabeachclubbali.com)

`deploy/` has the nginx config and deploy script. Outside Claude, the Google Calendar connector isn't available, so the site reads your calendar from `/calendar.ics` instead:

1. **Protect the site first.** The app contains internal data, and the calendar feed would be public too. Copy `deploy/planify-auth.conf.example` to `/etc/nginx/snippets/planify-auth.conf` and create the password file it names.
2. **Add the calendar feed.** In Google Calendar, copy your calendar's *Secret address in iCal format*, then copy `deploy/planify-calendar.conf.example` to `/etc/nginx/snippets/planify-calendar.conf` and paste the address into it.
3. Update `/etc/nginx/sites-available/planify.lunabeachclubbali.com` with the two `include` lines from `deploy/nginx-planify.conf` (the deploy script only installs the config the first time), then run `sudo nginx -t && sudo systemctl reload nginx`.

Without the feed, Next up still shows project due dates and subscription renewals, and says the calendar isn't connected.
