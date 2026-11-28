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

Open `index.html` in a browser. On the self-hosted site, tasks, events, projects, and the rest of the saved state live in one server copy, so the browser and the installed app stay the same without a reload. Opening the file on its own, with no state service, still uses this browser's local storage.

The installed app is a service worker (`sw.js`). The previous worker cached the page and every read of `/api/state`, so an open PWA kept showing its own copy after the website saved. This worker does not cache `/api`, and it loads the page from the network.

Google Calendar and the signed-in user's name and photo only work when the page is opened as a Claude artifact; elsewhere the app falls back to its built-in data.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".

## Self-hosted site (planify.lunabeachclubbali.com)

`deploy/` has the nginx config, the shared-state service, and the deploy script. Outside Claude, the Google Calendar connector isn't available, so the site reads your calendar from `/calendar.ics` instead. Editable data (task status, events, projects, subscriptions, purchases, and saved view settings) is stored by `planify-state.py` and read back by every open client.

Copy these to `/tmp` before deploying: `index.html` as `planify-index.html`, `sw.js` as `planify-sw.js`, `manifest.webmanifest` as `planify-manifest.webmanifest`, plus `deploy/planify-state.py`, `deploy/planify-state.service`, and (first install only) `deploy/nginx-planify.conf`. The deploy script installs the state service on localhost, replaces the service worker, and adds an `/api/` proxy if the site config does not have one. It does not change the auth snippet. Until that service is running, and until `sw.js` is replaced, the installed app keeps its own cached copy.

1. **Protect the site first.** The app contains internal data, and the calendar feed would be public too. Copy `deploy/planify-auth.conf.example` to `/etc/nginx/snippets/planify-auth.conf` and create the password file it names.
2. **Add the calendar feed.** In Google Calendar, copy your calendar's *Secret address in iCal format*, then copy `deploy/planify-calendar.conf.example` to `/etc/nginx/snippets/planify-calendar.conf` and paste the address into it.
3. Update `/etc/nginx/sites-available/planify.lunabeachclubbali.com` with the `include` lines and the `/api/` proxy from `deploy/nginx-planify.conf` (the deploy script installs the config the first time and adds the proxy if it is missing), then run `sudo nginx -t && sudo systemctl reload nginx`.

Without the feed, Next up still shows project due dates and subscription renewals, and says the calendar isn't connected.
