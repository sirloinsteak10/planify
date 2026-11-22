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

## Google Calendar

Next up and the Calendar page read the signed-in person's primary Google Calendar.

1. In Google Cloud, enable the Google Calendar API.
2. Create an OAuth client of type Web application.
3. Add this site's origin, including the scheme and port, under Authorized JavaScript origins.
4. If the consent screen is in testing, add the Google account as a test user.
5. Set that client ID as `GOOGLE_CLIENT_ID`. Planify does not use a client secret.

Connect asks Google for read-only access to calendar events, plus the account's name and photo. The access token stays in the browser. Until a client ID is set, Next up keeps its built-in day.

When the page is opened as a Claude artifact, it still uses Claude's Google Calendar connector.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".
