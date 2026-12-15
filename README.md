# Daystar Calendar

A desktop calendar for Windows for keeping track of to-dos and goals (it was called
just "Calendar" at first). It is
built with Electron and plain HTML, CSS and JavaScript (no framework).

![Icon](src/assets/icon.png)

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

**Google Calendar (optional)**
- Shows your Google Calendar events alongside your to-dos (read-only).
- Sends your to-dos to a separate Google calendar called "To-dos (Calendar app)", so they're on your phone too. The app can't change your other calendars.
- Setup takes about 10 minutes in your own Google Cloud account. See [docs/google-setup.md](docs/google-setup.md).

## Giving it to someone else

```
npm run build
```

This makes `dist/Daystar Calendar/` (and the same folder zipped as `dist/Daystar Calendar.zip`).
Give that folder or zip to anyone with Windows 10 or 11 (64-bit): they double-click
**Daystar Calendar.exe** inside it. They don't need Node.js. Only the example pictures
are included, not the ones in your own `artwork` folder, and none of your to-dos or
sign-ins: each person's data is in their own `%APPDATA%\Calendar`. A `How to use.txt`
in the folder explains the first start (including Windows' "Windows protected your PC"
warning, since the app isn't signed).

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
