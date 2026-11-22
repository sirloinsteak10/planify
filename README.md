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

## Planify user IDs

On planify.lunabeachclubbali.com, nginx asks for a Planify user ID and password before the page opens. The page then shows who is signed in. Manage users on the server:

```bash
sudo bash planify-user.sh add maya      # asks for a password (10+ characters); run again to change it
sudo bash planify-user.sh remove maya
sudo bash planify-user.sh list
```

Users are stored in `/etc/nginx/planify.htpasswd` with SHA-512 password hashes, and changes apply immediately.

## Connect Google Calendar

Without a Google client ID, each person connects their own calendar from the profile menu or the Next up panel:

1. In Google Calendar settings, open the calendar under **Settings for my calendars**, then **Integrate calendar**.
2. Copy the **Secret address in iCal format** and paste it into Planify.

Planify saves the address in that browser, separately for each user ID. It fetches the calendar through `/gcal-ics/` on the same site: nginx serves that path only to signed-in users, and only forwards it to `calendar.google.com`. Planify refreshes the calendar every 5 minutes, and Google can take a few hours to publish changes to this address. Anyone with the address can read the calendar. If it leaks, reset it in the same Google settings page and paste the new one.

`node server.mjs` serves the same `/gcal-ics/` path for local testing.

## Sign in with Google (optional)

If a Google OAuth client ID is set, the profile button signs in with Google instead. Signing in also connects that account's primary Google Calendar to Next up and the Calendar page, so there is no separate connect step. On later visits Planify signs back in on its own, and it renews access when the hour-long Google token runs out. Sign out in the same menu stops this.

1. In Google Cloud, enable the Google Calendar API.
2. Create an OAuth client of type Web application.
3. Add this site's origin, including the scheme and port, under Authorized JavaScript origins.
4. Add the site's page address, for example `https://planify.example/`, under Authorized redirect URIs. Locally that is `http://127.0.0.1:8765/`.
5. If the consent screen is in testing, add each Google account that will sign in as a test user.
6. Give Planify that client ID. Planify does not use a client secret.
   - On planify.lunabeachclubbali.com, which nginx serves as a static page, pass it to the deploy script once: `sudo GOOGLE_CLIENT_ID=<id> bash deploy/planify-deploy.sh`. The script writes it into the deployed `index.html` and keeps it on later deploys.
   - With `node server.mjs`, or on Cursor hosting, set it as the `GOOGLE_CLIENT_ID` environment variable.

Planify asks Google for read-only access to calendar events, plus the account's name, email and photo. The access token stays in the browser tab.

## Deploying to planify.lunabeachclubbali.com

Copy the files to the server, add at least one user, then deploy:

```bash
scp index.html root@31.97.66.253:/tmp/planify-index.html
scp deploy/nginx-planify.conf deploy/nginx-planify-ssl.conf deploy/planify-deploy.sh deploy/planify-user.sh root@31.97.66.253:/tmp/
ssh -t root@31.97.66.253 'bash /tmp/planify-user.sh add <user-id> && bash /tmp/planify-deploy.sh'
```

The deploy script keeps backups in `/var/backups/planify`. If nginx rejects the new config, the script restores the previous one. It also gets the Let's Encrypt certificate on the first deploy.

## Tests

```bash
node --test tests/*.test.mjs api/*.test.js
```

When the page is opened as a Claude artifact, it still uses Claude's Google Calendar connector.

Tasks and projects were copied once from the Notion databases "IT Internal Brief 2026" and "IT Big Picture 2026".
