# Planify

Project and finance planner for Luna Beach Club, built as a single-page web app (`index.html`).

## Pages

- **Home**: tasks in progress, projects due, subscription spend, a switchable timeline (projects or subscription renewals) and a Next up panel that combines Google Calendar events, project due dates and subscription renewals.
- **Calendar**: project start and due dates, plus task due dates.
- **Tasks**: board with drag-and-drop, per-card status, and custom statuses.
- **Projects**: project cards with status, dates and links to Notion.
- **Subscriptions**: subscription tracker with priority, status, renewal dates and monthly cost (IDR).
- **Purchases**: purchase request (PR) table with priority, status, filters and CSV copy.

## Running it

Open `index.html` in a browser. Data is saved in the browser's local storage.

Google Calendar and the viewer's name and photo only work when the page is opened as a Claude artifact. Those come from the Claude session and Claude's Google Calendar connector. This app has no username or password login. Elsewhere it falls back to its built-in data.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".

## Self-hosted site (planify.lunabeachclubbali.com)

`deploy/` has the nginx config and deploy script. Outside Claude, the Google Calendar connector isn't available, so the site reads your calendar from `/calendar.ics` instead.

The self-hosted site has no login. nginx does not ask for a username or password, so anyone who can open the host can use the app and, once the calendar snippet is installed, `/calendar.ics`.

1. **Add the calendar feed.** In Google Calendar, copy your calendar's *Secret address in iCal format*, then copy `deploy/planify-calendar.conf.example` to `/etc/nginx/snippets/planify-calendar.conf` and paste the address into it.
2. Update `/etc/nginx/sites-available/planify.lunabeachclubbali.com` so it matches `deploy/nginx-planify.conf` (the deploy script only installs the config the first time), then run `sudo nginx -t && sudo systemctl reload nginx`. If an older config still includes `planify-auth`, delete that include and `/etc/nginx/snippets/planify-auth.conf`. The next run of the deploy script does the same. `/etc/nginx/.planify-htpasswd` is unused after that and can be deleted. This does not change SSH or other server access.

Without the feed, Next up still shows project due dates and subscription renewals, and says the calendar isn't connected.
