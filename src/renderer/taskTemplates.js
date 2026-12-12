// Ready-made to-dos for the "Suggested Tasks" window (suggestDialog.js).
//
// Each category: { id, label, sections, tasks }
//   sections: words looked for in the user's section names, best first, to
//             choose where its to-dos go (see SuggestDialog.sectionFor)
//   tasks:    [text, minutes, importance, sub-tasks, notes]   (all but text optional)
// Add or change lines freely.

const TaskTemplates = [
  {
    id: 'home', label: 'Home', sections: ['home', 'house', 'chore', 'personal', 'other'],
    tasks: [
      ['Do the laundry', 90, 'none', ['Wash', 'Dry', 'Fold and put away']],
      ['Clean the kitchen', 30, 'none', ['Dishes', 'Counters', 'Floor']],
      ['Clean the bathroom', 30, 'none', ['Sink and mirror', 'Toilet', 'Shower', 'Floor']],
      ['Vacuum', 25],
      ['Take out the trash and recycling', 10],
      ['Change the bed sheets', 15],
      ['Tidy one room', 20, 'none', [], 'Pick just one. Done is better than perfect.'],
      ['Water the plants', 10],
      ['Clear out the fridge', 20],
    ],
  },
  {
    id: 'errands', label: 'Errands', sections: ['errand', 'shopping', 'personal', 'other'],
    tasks: [
      ['Groceries', 60, 'none', ['Check what is running low', 'Write the list', 'Shop', 'Put everything away']],
      ['Pick up a package', 20],
      ['Return an order', 30, 'none', ['Print the label', 'Pack it', 'Drop it off'], 'Check the last day for returns.'],
      ['Fill up the car', 15],
      ['Book a car service', 10],
      ['Get a haircut', 45],
      ['Buy a gift', 45, 'medium'],
    ],
  },
  {
    id: 'work', label: 'Work', sections: ['work', 'job', 'office', 'business'],
    tasks: [
      ['Plan the day', 15, 'none', ['Check the calendar', 'Pick the three most important things']],
      ['Clear the inbox', 30, 'none', ['Delete and archive', 'Quick replies', 'Turn the rest into to-dos']],
      ['Prepare for a meeting', 30, 'medium', ['Read the agenda', 'Write down questions', 'Gather documents']],
      ['Follow up after a meeting', 20, 'medium', ['Tidy the notes', 'Send a summary', 'Add my action items']],
      ['Focused work on one project', 90, 'high', [], 'Phone away, notifications off.'],
      ['Write a status update', 20],
      ['File expenses', 20],
      ['Weekly review', 45, 'medium', ['What got done', 'What is still open', 'Plan next week']],
    ],
  },
  {
    id: 'study', label: 'Study', sections: ['school', 'study', 'class', 'college', 'university', 'learn'],
    tasks: [
      ['Study session', 50, 'none', ['Review the last notes', 'Work through new material', 'Test myself']],
      ['Work on an assignment', 90, 'high', ['Read the instructions', 'Outline', 'First draft', 'Check and hand in']],
      ['Read a chapter', 45],
      ['Go over class notes', 25],
      ['Prepare for an exam', 120, 'high', ['List the topics', 'Review the weakest first', 'Practice questions']],
      ['Email a teacher a question', 10],
      ['Pack my bag for tomorrow', 10],
    ],
  },
  {
    id: 'health', label: 'Health', sections: ['health', 'doctor', 'medical', 'fitness', 'personal'],
    tasks: [
      ['Book a doctor appointment', 10, 'medium'],
      ['Book a dentist appointment', 10, 'medium'],
      ['Refill a prescription', 10, 'high'],
      ['Go for a walk', 30],
      ['Workout', 45, 'none', ['Warm up', 'Main workout', 'Stretch']],
      ['Plan meals for the week', 30, 'none', ['Pick meals', 'Write the shopping list']],
      ['Wind down for an early night', 30],
    ],
  },
  {
    id: 'people', label: 'Friends and family', sections: ['family', 'friend', 'social', 'casual', 'fun', 'personal'],
    tasks: [
      ['Call a family member', 20],
      ['Message a friend I have not talked to lately', 10],
      ['Plan something fun with friends', 20, 'none', ['Suggest a date', 'Pick a place', 'Book it if needed']],
      ['Plan a birthday', 45, 'medium', ['Gift', 'Card', 'Plans for the day']],
      ['Send a thank-you note', 15],
      ['Game or movie night', 150],
    ],
  },
  {
    id: 'money', label: 'Money and paperwork', sections: ['money', 'finance', 'bills', 'admin', 'personal', 'other'],
    tasks: [
      ['Pay the bills', 20, 'high'],
      ['Check the budget', 30, 'none', ['Look through recent spending', 'Adjust the plan for the month']],
      ['Cancel a subscription I do not use', 15],
      ['Sort the mail', 15],
      ['Gather tax documents', 60, 'medium', ['Income', 'Receipts', 'Last year\'s return']],
      ['Renew an ID, licence or registration', 30, 'high', [], 'Check when it expires and what to bring.'],
      ['Back up the computer', 20],
    ],
  },
  {
    id: 'self', label: 'For me', sections: ['casual', 'fun', 'hobby', 'self', 'personal', 'other'],
    tasks: [
      ['Time for a hobby', 60],
      ['Read for fun', 30],
      ['Take a proper break', 20, 'none', [], 'Away from the screen.'],
      ['Write in a journal', 15],
      ['Do one thing I have been putting off', 25, 'medium', ['Pick it', 'Do only the first step', 'Decide whether to keep going']],
      ['Plan a day off', 20],
    ],
  },
];
