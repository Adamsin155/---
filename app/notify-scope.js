// Which notifications go out in the new system (the owner, 30.12.2026; docs/ops.md, section 168).
// Ofir's spec: "כששלב נסגר, האחראי על השלב הבא מקבל משימה. תזכורת אחת בבוקר לכל עובד: מה באיחור ומה
// להיום. לא הודעה על כל שינוי. שלב שבאיחור של 3 ימי עבודה מופיע גם אצל המנהל." With NEW_FOR_ALL
// (app/new-system.js) on, only:
//   morning   the 08:30 message (app/morning-digest.js), also to the owners (the managers' part
//             replaces their 19:00 summary);
//   handoff   a step closed and the owner of the next one hears it, once at that moment;
//   nag       "נודניק": a task given on the spot, every 30 minutes until done (the owner keeps it);
//   shoot     Eli's shoot-day messages: set, moved, cancelled, and his day itself (v15);
//   action    someone's own act, once when it happens: a task, an urgent task, a question and its
//             answer, a decision, a note to a worker, a client's request or low score.
// Everything else (ringing ladders, "עדיין באיחור", copies to the managers, "ממתין ללקוח" every hour,
// "האפיון הסתיים?", "הלקוח לא ענה", the daily lists and follow-ups, the monthly rounds, the owners'
// 19:00 summary and Sunday digest, Lior's 12:00 and 16:00 lists) is not sent. Off, nothing changes.
// Who each one goes to follows the owners of the new system ("v17 per Ofir", app/owners-v17.js; docs/ops.md,
// section 170): app/reminder-rules.js asks doerOf for the hand-offs whose person moved.
// Pure: no DOM, no network (tests/notify-scope.test.mjs). app/reminder-engine.js reads it.
import { NEW_FOR_ALL } from './new-system.js';

const ALL = '*';
// rule id -> [why, steps it keeps ('*' every step of the rule)]. A rule that is not here sends nothing.
// Each line is a one-line change.
export const KEEP = {
  // Hand-offs: the first message of a step that just opened for its owner.
  deal: ['handoff', ['now']],                    // a new deal: who sets the characterization meeting (3; v17 Stav)
  dealNew: ['handoff', ['now']],                 // a deal from the field: whoever prepares contracts (no "עוד אף אחד לא לקח")
  started: ['handoff', ['start']],               // "השעון שלך התחיל": the setup after the characterization
  access: ['handoff', ['now']],                  // "קיבלת גישות"
  accessForm: ['handoff', ['ofir']],             // the client filled the logins: the pages' owner
  accessClosed: ['handoff', ALL],                // a broken access fixed
  broken: ['handoff', ['now']],                  // an access marked broken: Lior fixes it
  vault: ['handoff', ['logo']],                  // no logo: Ilai makes one
  graphics9: ['handoff', ['irit']],              // the 9 graphics approved: who sends them (v17 Anna/Nadia; the step id stays)
  graphicsRest: ['handoff', ['irit']],
  graphicsRestStart: ['handoff', ['next']],      // the morning after the shoot: the rest of the graphics
  graphicsUpload: ['handoff', ['now']],
  highlightsUpload: ['handoff', ['now']],
  clientLink: ['handoff', ['now']],
  shootDate: ['handoff', ['start']],             // characterization done: Irit sets the shoot day
  handScripts: ['handoff', ALL],                 // shoot day set: the scripts (HAND_NEXT, a morning line)
  natali: ['handoff', ['lior']],                 // a star's day set: Lior arranges makeup and ride
  focusCall: ['handoff', ['next']],
  shootNext: ['handoff', ALL],                   // a package's next shoot day to set
  monthlyShoot: ['handoff', ALL],                // a monthly client's next shoot day to set
  fast: ['handoff', ['now']],                    // the graphics to check reached their checker (v17 Anna/Nadia)
  editing: ['handoff', ['assigned']],            // an editor was assigned
  qa: ['handoff', ['now']],                      // "מוכן לבדיקה", once (no "מחכה 40 דקות"); v17: the one of Anna/Nadia who did not edit
  qaReturn: ['handoff', ['now']],                // returned for fixes
  clientFixes: ['handoff', ['editor']],
  approved: ['handoff', ['irit', 'lior']],       // the QA approved: who sends (v17 Anna/Nadia), the campaign can be built
  publish: ['handoff', ['start', 'gantt']],      // the client approved: Ilai schedules; all scheduled: Irit sends the Gantt
  finalReady: ['handoff', ['ilai']],
  finalCheck: ['handoff', ['open']],
  tell: ['handoff', ['now']],                    // a client's request done: tell the client
  // "נודניק".
  nag: ['nag', ALL],
  nagDone: ['nag', ALL],                         // the giver hears it was done, once
  // Eli's shoot-day messages.
  shootSet: ['shoot', ALL],
  shoot: ['shoot', ['eli2h', 'endEli']],         // his day only, not Lior's ladder of the day
  eliAway: ['shoot', ALL],                       // "אני לא ביום הצילום הזה": Irit, once
  makeupSet: ['shoot', ALL],                     // the same for Natali's makeup artist
  makeupAnswer: ['shoot', ALL],
  // Someone's own act, once.
  task: ['action', ['created']],
  urgent: ['action', ['now']],
  exception: ['action', ['nobody', 'blocking', 'list']],
  staffNote: ['action', ALL],
  question: ['action', ALL],
  questionAnswered: ['action', ALL],
  changeRequest: ['action', ALL],
  changeDecided: ['action', ALL],
  exceptionDecided: ['action', ALL],
  pauseDecided: ['action', ALL],
  contractDecided: ['action', ALL],
  briefDone: ['action', ALL],
  gfxAuto: ['action', ALL],
  gfxFix: ['action', ALL],
  editorMissing: ['action', ALL],                // the editor says a logo, a phone or footage is missing
  clientFix: ['action', ['now', 'irit']],        // the client asked for a fix on the status page
  clientScore: ['action', ['now', 'owner']],     // a low score from the client
  availabilitySubmitted: ['action', ALL],
  availabilityChange: ['action', ALL],
  dealSigned: ['action', ALL],
  dealSent: ['action', ALL],
  dealCancelled: ['action', ALL],
  calShootHeld: ['action', ALL],                 // the calendar reading stopped itself: someone must look
};

// The digests that still go out: the morning message, Lior's summary after his shoot (it carries only
// what is kept) and a burst (several kept pushes of one minute as one).
export const KEEP_DIGESTS = new Set(['morning', 'shoot', 'burst']);

// The OFF step of a hand-over ("עבר ל…") follows its rule.
export function keeps(r) {
  const k = KEEP[r.rule];
  if (!k) return false;
  return k[1] === ALL || k[1].includes(r.step) || r.step === 'off';
}

// The candidates (app/reminder-engine.js) that may go out: all of them while the switch is off.
export const inScope = (reminders, on = NEW_FOR_ALL) => (on ? reminders.filter(keeps) : reminders);
export const digestInScope = (d, on = NEW_FOR_ALL) => !on || !d.key || KEEP_DIGESTS.has(d.kind);
