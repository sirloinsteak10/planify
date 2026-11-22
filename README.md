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

```bash
node server.mjs
```

Then open http://127.0.0.1:8765. Data is saved in the browser's local storage.

## Sign in with Google

The profile button in the top bar signs in with Google. Signing in also connects that account's primary Google Calendar to Next up and the Calendar page, so there is no separate connect step. On later visits Planify signs back in on its own, and it renews access when the hour-long Google token runs out. Sign out in the same menu stops this.

1. In Google Cloud, enable the Google Calendar API.
2. Create an OAuth client of type Web application.
3. Add this site's origin, including the scheme and port, under Authorized JavaScript origins.
4. Add the site's page address, for example `https://planify.example/`, under Authorized redirect URIs. Locally that is `http://127.0.0.1:8765/`.
5. If the consent screen is in testing, add each Google account that will sign in as a test user.
6. Give Planify that client ID. Planify does not use a client secret.
   - On planify.lunabeachclubbali.com, which nginx serves as a static page, pass it to the deploy script once: `sudo GOOGLE_CLIENT_ID=<id> bash deploy/planify-deploy.sh`. The script writes it into the deployed `index.html` and keeps it on later deploys.
   - With `node server.mjs`, or on Cursor hosting, set it as the `GOOGLE_CLIENT_ID` environment variable.

Planify asks Google for read-only access to calendar events, plus the account's name, email and photo. The access token stays in the browser tab. Until a client ID is set, Next up keeps its built-in day.

When the page is opened as a Claude artifact, it still uses Claude's Google Calendar connector.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".
