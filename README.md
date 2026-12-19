# Daystar Calendar

A desktop calendar for Windows for keeping track of to-dos and goals (it was called
just "Calendar" at first). It is
built with Electron and plain HTML, CSS and JavaScript (no framework).

![Icon](src/assets/icon.png)

> **The app to give people is `dist/Daystar Calendar/`** (or `dist/Daystar Calendar.zip`),
> with **Daystar Calendar.exe** inside. It's made by `npm run build` and isn't stored
> in the repository, so build it again after any change. See [Giving it to someone else](#giving-it-to-someone-else).
> To tell everyone's copy about a new version, publish the zip as a GitHub Release
> ([Releasing an update](#releasing-an-update)).

## Features

**Views**
- **Days**: a fan of day cards with yesterday, today and the next five days, like a hand of playing cards. Later days fade into the distance.
- **One-Page**: today at a glance, the day's to-dos, a month calendar and the week, all on one screen.
- **Month** and **Year** views. Click any day to open it.

**To-dos**
- Grouped into categories you name and colour yourself (Work, School, Casual and Other to start with).
- Description, sub-tasks, importance (the day card takes the colour of its most important unfinished to-do), time and duration.
- **Repeats**: daily, weekly on chosen weekdays, monthly on a date or on certain weeks ("1st and 3rd Sunday", "last Friday"), and yearly, with an end date or a number of times.
- **Reminders**: as many as you like per to-do, shown as Windows notifications with snooze. Reminders missed while the PC was off still show up afterwards, if they were due within the last day.
- **Focus mode** for people who find it hard to get started: gentle nudges until you start, a break reminder on long tasks, and a check-in at the end.
- Ready-made suggested to-dos, and a clock face for picking times.

**Calendar extras**
- US federal holidays and common observances, worked out offline for any year.
- Moon phases, solstices and equinoxes, sunrise and sunset, and the evening constellations, all calculated on your PC.
- Weather forecast on the day cards (Open-Meteo, free and with no account).
- Your own pictures as the background and banner.
- Font, text size, opacity and layout settings.
- Tells you when a new version is published (can be switched off in Settings > Updates).

**Google Calendar (optional)**
- Shows your Google Calendar events alongside your to-dos (read-only).
- Sends your to-dos to a separate Google calendar called "To-dos (Calendar app)", so they're on your phone too. The app can't change your other calendars.
- Setup takes about 10 minutes in your own Google Cloud account. See [docs/google-setup.md](docs/google-setup.md).

## Giving it to someone else

People don't use this project folder: they use the built app. Make it with:

```
npm run build
```

This creates, inside this project:

| What | Use it for |
| --- | --- |
| `dist/Daystar Calendar/` | **The app.** Give this whole folder (for example on a USB stick). They double-click **Daystar Calendar.exe** inside it. |
| `dist/Daystar Calendar.zip` | The same folder zipped, easier to email or upload. They unzip it, then double-click the .exe. |
| `dist/Daystar Calendar - with Google.zip` | The same plus the Google client file (`google-client.json` from the project folder, git-ignored), so Google works without setup. **Send it by hand to trusted testers for their first install; never upload it to GitHub.** Later updates (Update now) keep that file. |

Give one or the other, not both. Keep the folder together: the .exe needs the files next to it.

- It works on Windows 10 or 11 (64-bit). They don't need Node.js or anything else.
- Only the 5 example pictures are included, not the ones in your own `artwork` folder.
  None of your to-dos, settings or sign-ins are included either: each person's data is
  in their own `%APPDATA%\Calendar`.
- A `How to use.txt` in the folder explains the first start, including Windows'
  "Windows protected your PC" warning (the app isn't signed: More info, then Run anyway).
- `dist/` is not on GitHub (it's in `.gitignore`), so after changing the app, or on a
  fresh copy of this repository, run `npm run build` again.

### Releasing an update

Every copy asks GitHub once a day for the newest **release** of this repository and,
if it's newer than its own version, shows "Daystar Calendar X is available". **Update now**
downloads the release's zip (only from this repository, checked against GitHub's size and
SHA-256 fingerprint), installs it into the folder the app runs from and reopens it; people's
own pictures and suggestions in that folder are kept. In a protected folder such as
Program Files, Windows asks for permission once. Nothing is downloaded or installed without
that click, and nothing about the person is sent. Anyone can switch it all off in
**Settings > Updates > "Prevent the app from updating or looking for updates."**

To publish a new version:

1. Raise `"version"` in `package.json` (for example `0.2.0` to `0.3.0`).
2. `npm test`, then `npm run build`.
3. Commit and push.
4. On GitHub: **Releases > Draft a new release**. Make a tag named after the version
   with a `v` in front (`v0.3.0`), write what's new (paste from `docs/release-notes-<version>.md` if there is one), attach `dist/Daystar Calendar.zip` (the one **without** the Google secret, never the "with Google" zip)
   (Update now needs it), and click **Publish release**. Drafts and pre-releases are ignored.

Copies notice it within a day (or straight away with **Check now** in Settings > Updates).
Copies newer than 0.3.0 can click **Update now**; 0.3.0 and older copies are updated by
quitting the app and replacing their Daystar Calendar folder with the new one. To-dos aren't
in that folder, so nothing is lost either way.

**Your own copy:** the built app is also installed on this PC in
`C:\Program Files\Daystar Calendar` (the same files as `dist/Daystar Calendar/`). It is
updated through its own update notice from a published release (or by copying a new
`dist/Daystar Calendar` folder over it, which needs administrator rights).
Running `npm start` points the Start Menu shortcut and the startup entry at the
development version; opening the installed .exe points them back.

## Running it

You need Windows and [Node.js](https://nodejs.org/).

```
npm install
npm start
```

On its first run the app also:
- sets itself to open when you sign in to Windows (switch this off in Windows' Startup apps settings), and
- adds a Start Menu shortcut, which Windows needs before it will show the app's notifications.

Closing the window hides the app to the tray, where its reminders keep running.
To quit, right-click the tray icon and choose **Quit**.

### Trying it without touching your own to-dos

Set `CALENDAR_DATA_DIR` to an empty folder to run with separate data. This also
skips the start-at-sign-in setting and the Start Menu shortcut:

```powershell
$env:CALENDAR_DATA_DIR = "$env:TEMP\calendar-test"; npm start
```

`node tools/sample-tasks.js add` adds some sample to-dos for trying out a busy day,
and `node tools/sample-tasks.js remove` takes them away. Quit the app before running either.

## Your data

- Everything is stored on your PC in `%APPDATA%\Calendar` (the folder kept its old name). To-dos are kept in
  `calendar-data.json`, with a backup of the previous save.
- The Google sign-in is encrypted with Windows' own per-user encryption, and
  your Google client file is never added to Git.
- Weather requests send only your location rounded to two decimal places. Moon,
  sun, stars and holidays need no internet at all.
- Background pictures go in the `artwork` folder next to the app.

## Project layout

| Path | What's there |
|---|---|
| `src/main.js`, `src/preload.js` | The app window and the bridge (`window.calendarApi`) between the page and Windows |
| `src/renderer/` | The page: views, to-dos, settings and all the calendar maths |
| `src/google/` | Google sign-in, sync and sending to-dos |
| `src/dataStore.js`, `src/notify.js`, `src/weather.js`, `src/art.js` | Saving, notifications and tray, weather, artwork |
| `tools/` | Icon and placeholder-art generators, sample to-dos |
| `docs/` | Google setup guide, email helper plan |
| [`ANDROID-TODO.md`](ANDROID-TODO.md) | Where the Android version lives |

`CLAUDE.md` (and its copy `AGENTS.md`) has detailed notes on how each part works.
They are kept up to date as the app grows.

## Planned

- The Android version, under way as a separate project next to this one
  ([AndroidCalendar](https://github.com/MichaelAdams25/AndroidCalendar); see [ANDROID-TODO.md](ANDROID-TODO.md)).
- An optional helper that suggests to-dos from emails you have labelled, read-only
  and with your approval for each one. It is built but switched off.
