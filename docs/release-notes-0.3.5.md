# Daystar Calendar 0.3.5

## What's new

**Upcoming holidays in the One-Page view**
- The "At a glance" panel has a new **Upcoming holidays** block under "Coming up". It lists every
  holiday you have switched on in Settings > Holidays for the next 30 days, public holidays and
  observances alike (for example Yule when only the Wiccan holidays are on).
- Before this, "Coming up" showed only public (federal) holidays, so a person who had turned on
  other holidays saw "No holidays" even though they appeared on the day cards. "Coming up" now
  covers anniversaries, birthdays and important to-dos.
- If nothing is due, the block says so and points to Settings > Holidays.

**Updates keep the Google connection**
- Some copies were given a Google connection file (`google-client.json`, in the app's
  `resources` folder). **Update now** used to mirror that folder, which would have deleted the file
  and left Google Calendar disconnected after an update. It now leaves that file alone: it is
  neither removed nor replaced. Pictures and suggestions were already kept.
- The Google window shows "Ready: this app already includes its Google connection" when that file
  is present, and still lets you use your own client file instead. Copies without the file work
  exactly as before (set up your own Google Cloud client, see `docs/google-setup.md`).
- This release's download does not include any Google connection file.

## Updating
Copies on 0.3.1 or later can click **Update now**. Older copies: quit the app and replace the
Daystar Calendar folder with the new one. Your to-dos are stored in `%APPDATA%\Calendar`, so
nothing is lost either way.
