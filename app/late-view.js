// The new system without lateness (the owner, 30.12.2026, after seeing the new system:
// "תעיף את כל האדומים והאיחורים האלה. לא רוצה שיהיה שום דבר"). One switch for the new
// tree (app/) and, once NEW_FOR_ALL is on, for the server too:
//   false  nothing is "באיחור" on any screen of the new system: no tab, no counter, no tile,
//          no filter, no red/pink because of a passed deadline or a stuck step (טבלת ניהול,
//          "הטבלה שלי", "המשימות שלי", the client card, the morning message). An item whose
//          deadline passed is an open item of "היום". "תקוע, מחכים ללקוח" stays as plain
//          words, never red and never a warning. No lateness notification goes out.
//   true   the business-day lateness of docs/ops.md section 162, as before 30.12.2026.
// No data changes either way: deadlines, targets and marks stay as they are.
// The live tree has its own switch (app/live/late-off.js, section 162א).
export const SHOW_LATE = false;

// "ממתין ללקוח": the hourly ring to whoever holds the wait (rule `waitNag`). Off, as in the
// live system (30.12.2026); the status "ממתין ללקוח" stays on the screens.
export const WAITING_RING = false;
