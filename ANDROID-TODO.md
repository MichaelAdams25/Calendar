# Android version

The Android version of Daystar Calendar is a **separate project** next to this one:
`../CalendarAndroid` (its own folder and Git repository, on GitHub at
https://github.com/MichaelAdams25/AndroidCalendar), so nothing done for Android
can change this desktop app.

Its living checklist is `CalendarAndroid/ANDROID-TODO.md`, and its notes are
`CalendarAndroid/CLAUDE.md`. (This file used to hold the checklist; it moved there
when the work started.)

How the two fit together:
- The phone app **copies** this project's page (`src/renderer/`) with
  `npm run copy-desktop` in the Android project. It never edits files here.
- The page only reaches the device through `window.calendarApi` (`src/preload.js` here);
  the phone supplies its own. Only ever add to that contract; never rename or remove parts.
- A change both versions need is made **here first**, tested on Windows, committed, and
  then copied over.
