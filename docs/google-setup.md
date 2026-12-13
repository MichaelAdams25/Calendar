# Connecting Google Calendar

Daystar Calendar can show your Google Calendar events on the day cards and the
month grid, and send your to-dos to a calendar of their own in your Google
account (so they're on your phone too). Google only lets registered apps read calendars, so
you register this app yourself, once, in your own free Google Cloud account.
It takes about 10 minutes.

**What the app can and can't do**
- You sign in on Google's own page in your web browser. The app never sees your password.
- It asks for two permissions:
  - **See your calendars** (`calendar.readonly`), to show your events.
  - **Make secondary calendars and manage their events** (`calendar.app.created`),
    to send your to-dos. This only covers calendars the app creates itself; it
    **can't change your other calendars**. Everything goes into one calendar
    called **"To-dos (Calendar app)"**. You can untick this permission if you only
    want to see events.
  - **See, create and delete its own configuration data in your Google Drive**
    (`drive.appdata`), only for **syncing with your phone** (Settings > Sync). It
    covers one hidden folder that only this app can see; it **can't see your Drive
    files**. You can untick it if you don't sync.
- Your sign-in is stored encrypted with Windows' own per-user encryption in
  `%APPDATA%\Calendar\google-token.bin`. Synced events are cached in
  `%APPDATA%\Calendar\google-events.json` so they show while you're offline.
- **Disconnect** (in the app's Google window) revokes the access at Google and
  deletes both files. You can also remove access at any time at
  https://myaccount.google.com/permissions.

---

## 1. Create a Google Cloud project

1. Go to https://console.cloud.google.com/ and sign in with the Google account
   that owns your calendar.
2. Use the project picker at the top to choose **New project**. Give it any
   name (for example "My Calendar app") and create it. Make sure it's selected.

## 2. Turn on the Google Calendar API

1. Open **APIs & Services → Library** (or search "Google Calendar API" in the top search bar).
2. Open **Google Calendar API** and click **Enable**.

### Also for syncing with your phone: the Google Drive API

In the same **APIs & Services → Library**, open **Google Drive API** and click
**Enable**. (Only needed for Settings > Sync.)

## 3. Set up the consent screen

Google's menus for this are under **Google Auth Platform** (older layouts call it
**OAuth consent screen**).

1. Click **Get started** (or **Configure consent screen**).
2. **App name:** anything, e.g. "My Calendar". **Support email:** your email.
3. **Audience:** choose **External**.
4. **Contact email:** your email. Agree to the policy and create.
5. Under **Audience** → **Test users**, click **Add users** and add your own
   Google address.

## 4. Create the Desktop client and download it

1. Go to **Clients** (or **APIs & Services → Credentials → Create credentials →
   OAuth client ID**).
2. **Application type:** **Desktop app**. This must be "Desktop app", not "Web application".
3. Name it anything and click **Create**.
4. Click **Download JSON** (the file is named like `client_secret_….json`).
   Keep it somewhere safe; it identifies your app to Google.

## 5. Connect in Daystar Calendar

1. Click **Google** at the top of the app.
2. Click **Import client file…** and choose the JSON you downloaded.
3. Click **Connect Google Calendar**. Your browser opens Google's sign-in.
4. Pick your account. Google will warn **"Google hasn't verified this app"**.
   That's expected for a personal app you made yourself: click **Continue**.
5. Tick the boxes allowing the app to **see your calendars** and **make secondary calendars** (the second is needed to send to-dos), then continue.
6. The browser says "Connected to Google Calendar". Close the tab and your events appear in the app.

---

## Sending to-dos to Google

Once connected, the app sends your to-dos to the "To-dos (Calendar app)"
calendar automatically. **Only changes are sent**: a couple of seconds after you
add, edit, tick or delete a to-do, just that to-do is updated in Google.
Changes made while offline are sent when you're back online. Turn it off, send
now, or remove the whole calendar from Google in the app's **Google** window.

- One-off to-dos become events (all-day, or at the to-do's time for as long as its
  duration, or 30 minutes if it has none) and
  are marked "free", so they don't block your time.
- Repeating to-dos become repeating events.
- Importance sets the event colour. Reminders become Google reminders (Google
  allows up to 5, at most 4 weeks ahead).
- Edits made in Google are **not** copied back to the app.

If you add the to-dos permission later (or connected before it existed), click
**Reconnect to allow** in the Google window.

## Syncing with your phone

**Settings > Sync** keeps the to-dos on this PC and the Daystar Calendar phone app the
same. They sync through one file in the app's hidden Google Drive folder.

1. Turn on the **Google Drive API** (step 2 above).
2. If you connected Google before syncing existed, the Sync page offers **Reconnect
   Google**: tick the box allowing the app to keep its own data in your Google Drive.
3. Tick **Keep this PC and my phone in step**, and do the same on the phone.

The first sync combines both devices' to-dos (categories with the same name become
one), and a copy of this PC's to-dos from before is kept as
`%APPDATA%\Calendar\calendar-data.before-sync.json`. After that, changes go both
ways: shortly after a change, when the app starts or comes back, every 15 minutes,
and with **Sync now**. If the same detail of a to-do was changed on both devices before
they synced, the most recent change wins; different changes are both kept.
Settings, reminder history and Focus progress stay per device. **Start over…**
replaces the shared copy with this device's to-dos (nothing is deleted on either device).

## Staying signed in: Testing vs. In production

While your consent screen is in **Testing** status, Google ends the sign-in
**every 7 days**. The app will then show "Your Google sign-in expired or was
removed. Connect again." and you sign in again.

To avoid that, go to **Google Auth Platform → Audience** and click **Publish
app** to move it to **In production**. For a personal app you don't need to
submit it for verification. You'll keep seeing the "hasn't verified this app"
warning when signing in, but the sign-in won't expire weekly.

## Troubleshooting

| Message | Fix |
|---|---|
| *That is a "Web application" client* | Create a new client of type **Desktop app** (step 4) and import that file. |
| *Access was not granted* / *Calendar access was not granted* | Connect again and tick the calendar permission box. |
| *Access blocked: … has not completed the Google verification process* (in the browser) | Your account isn't a test user. Add it under **Audience → Test users** (step 3.5), or publish the app. |
| *The Google Calendar API is not enabled* | Do step 2, wait a minute, then click **Sync now**. |
| *Reconnect Google and allow the app to manage its own calendar* | Click **Reconnect to allow** and tick the "make secondary calendars" box. |
| *Your Google sign-in expired or was removed* | Click **Connect Google Calendar** again. See "Testing vs. In production" above. |
| *The Google Drive API is not enabled* (Settings > Sync) | Turn on the Google Drive API (step 2), wait a minute, then **Sync now**. |
| *Syncing needs one more Google permission* | **Reconnect Google** on the Sync page and tick the Google Drive box. |

Only calendars that are ticked (visible) in Google Calendar are synced, from 30
days back to 6 months ahead. The app syncs at startup, every 15 minutes, after
the PC wakes up, and when you click **Sync now**.

## About Auth0

Auth0 isn't needed for this app: it signs in to Google directly. If you do
switch to Auth0 later, note that the app still needs a **Google** access token
with the calendar permissions above. Auth0 keeps that token on its side, and it
can only be fetched through Auth0's Management API from a server you run
(Auth0 doesn't allow that from a desktop app, because it needs a secret).
Sending and syncing only ever ask `auth.accessToken()` (in `src/google/auth.js`)
for a token, so that one piece is what you would swap.
