// generated — edit app/ instead. Source: app/late-off.js. Regenerate: node scripts/sync-functions.mjs
// Lateness is hidden everywhere (the owner, 30.12.2026), until the new lateness rules
// (business days) go live. One switch for the whole app and the reminders:
//   false  nothing is "באיחור" on any screen (no tab, no counter, no red/pink because of a
//          passed deadline: an item whose deadline passed is an open item of "היום"), and no
//          lateness notification goes out (every reminder step marked `overdue`: "באיחור",
//          "עדיין באיחור", the copies to the managers and the owners, the minute-ladder's late
//          rings, the late table of the owners' 19:00 summary).
//   true   exactly the behaviour before 30.12.2026.
// No data changes either way: deadlines and marks stay as they are.
export const SHOW_LATE = false;

// "ממתין ללקוח": the hourly ring to whoever holds the wait, until the wait is removed
// (rule `waitNag` in app/reminder-rules.js). Off by the owner, 30.12.2026; the status
// "ממתין ללקוח" itself stays on the screens. true restores the ring.
export const WAITING_RING = false;
