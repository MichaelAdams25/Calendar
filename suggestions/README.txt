Suggested tasks from a helper
=============================

An AI assistant or a script can suggest to-dos by writing .json files in this
folder. They show up in the Calendar app under "Suggested Tasks > From your
helper", where you add or dismiss each one. Nothing is added by itself.

Format (UTF-8), for example "email.json":

{
  "source": "Email helper",
  "suggestions": [
    {
      "id": "email-2026-12-14-dentist",
      "text": "Confirm the dentist appointment",
      "reason": "The dentist's email from Monday asks for a reply by Friday",
      "date": "2026-12-18",
      "time": "09:00",
      "duration": 10,
      "importance": "medium",
      "section": "Doctor/Health",
      "notes": "Reply to the email or call the office.",
      "subtasks": ["Check the calendar", "Reply"]
    }
  ]
}

- Only "text" is required. Keep it short, like a to-do.
- "id": anything that stays the same for the same suggestion. It's how the app
  remembers that you added or dismissed it, so it isn't offered again.
- "reason": why it's suggested. Shown to you, not saved in the to-do.
- "duration": minutes. "importance": none, low, medium, high or critical.
- "section": the name of one of your sections.
- A helper may replace its own file whenever it likes. Use one file per helper.
- Leave out passwords, codes, account numbers and other private details.
