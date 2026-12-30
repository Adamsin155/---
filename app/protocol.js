// The office's work protocol: the code mirror of docs/protocols/general.md merged
// with each employee's protocol (docs/protocols/irit.md, lior.md, ofir.md,
// nirel.md, editors.md). Where they differ, the employee protocols are newer and
// win; every such choice is listed in docs/protocols/merge.md.
// Item keys are stored with each check, so never rename or reuse a key; retire it
// instead and add a new one. Bump PROTOCOL_VERSION when the protocol changes.
// Retired in v3 (Shirel removed from the protocol): p02.m.shirel, p11.ok.shirel.
// v5 (stage 3, part 2: the office's flows and the intake, one version):
//   - Retired: p29.told ("הגאנט מלא" tells Irit by itself, system-plan section 3).
//   - p27.toilai is Ilai's "קיבלתי" on the final versions (it closes the editing).
//   - Scripts are due at the end of business day 2 and the Zoom on day 3 (decision 14).
//   - After "the characterization ended" (the mark p04.ended, decision 12) the rest
//     of the form is due within 60 minutes.
// v6 (the owner's decisions of 3.10.2026):
//   - The shoot day (11, and Natali's 11ב) is set right after the WhatsApp group is
//     opened (anchor 'group'), by the end of the next business day; both moved to the
//     station "הצטרפות". Clients that started before keep the old timing
//     (protocol-versions.js `replace`).
//   - New: 7ב and 23ב, Ilai uploads the graphics the client approved within 30
//     office minutes; 23 gets the client's approval as an optional item (p23.approved,
//     until now only a mark of the status page).
// v7 (the owner's decision of 6.10.2026):
//   - New: 8ב, Ofir uploads the Highlights to the client's pages within 30 office
//     minutes of preparing them (process 8 complete), and marks it (p08b.posted).
// 7.10.2026, package 1 of the protocol audit (docs/ops.md, section 37), still v7: the
// words follow the owner's decisions (the graphics, the logos, the Gantt and the
// scripts are in the system, not in Excel or Google Docs; the finished VIDEOS stay in
// the client's Google Drive, the owner's decision of 7.10.2026 after checking the
// storage quota; the contract has 10 office minutes). Keys and items are unchanged.
// v8 (the owner's decisions of 8.10.2026 after the full-flow simulation; docs/ops.md, section 49):
//   - New: 5ב (Irit sends the client the link to the logins form, right after the
//     characterization) and 7א (Irit sends the client the link to the status page, once
//     the first 9 graphics are ready). Both carry `link`: the card has "העתקת הקישור".
//   - New item p05.allnets: process 5 is not complete while nobody said that no other
//     network of the client is still without a login.
//   - A review has its own clock, from the moment the work arrives (`due.afterMark`,
//     now a list of stages): Irit's check of the 9 graphics (7), Ofir's check of the
//     rest (23) and Irit's sending of them. The review items need the work first
//     (`requires`), so they are on nobody's list before it arrives.
//   - The review of the 9 graphics has one owner, Irit (Lior no longer carries it).
//   - 14 is a daily follow-up (`recurring: 'daily'`): one answer per client per working
//     day (p14.day) until the shoot day; its eight topics stay, as what can be stuck.
//   - 11 stays open while the shoot day has no date (`setHere` on p11.calendar).
//   - "The end of a business day" is the office's close (18:00; erev chag 13:00)
//     everywhere (addBusinessDays in protocol-logic.js), and 34 is due at 18:00.
// v9 (the owner's decision of 10.10.2026; docs/ops.md, section 57):
//   - The graphics are checked by Ofir alone, the first 9 (7) as the rest (23): the
//     seven checks of 7 are his, and a new item, p07.ofir, is his approval. Irit only
//     sends them to the client once he approved (p07.sent needs p07.ofir), and her link
//     to the status page (7א) opens then. A mistake goes back to Ilai as in 23
//     (p07.return.N, p07.fixed.N: QA_KINDS in app/office-marks.js). Lior has no item.
//   - The editor is assigned by Ofir alone (22א): Lior keeps only "the drive came back".
//     The server no longer assigns by itself; the load is a suggestion in Ofir's dialog.
//   - Both have a fast ladder of their own (FAST_LADDER below): 10 minutes from the
//     moment the work reaches Ofir, 5 more, then Lior is told, then Ofir every 10
//     minutes; counted and rung on working days until 21:00.
// v10 (the owner's approval of 10.10.2026 after the audit of the written protocols against
// the system; docs/ops.md, section 58):
//   - The five critical mistakes of editing (the head of docs/protocols/editors.md) are five
//     ticks of the editor's self-check (p22.self.*) and five of Ofir's quality control
//     (p25.q.*): CRITICAL_MISTAKES below.
//   - New: 29ב, Ilai's final check of all his work on the client (13 points, then "the work
//     on the client is complete", which tells Irit), once the Gantt is full and sent.
//   - Irit's sending of the Gantt (p29.sent) has its own clock, from the moment Ilai marked
//     the Gantt full; the renewal (34) has a real deadline, RENEWAL_DAYS after it opens.
//   - Fixes that remained after the Zoom (13): once Lior says so (the mark p13.left) the item
//     p13.fixes is asked for, due at the end of the next business day (`neededIf`).
//   - Ofir's fast ladder waits while he is in a characterization meeting (FAST_LADDER.meeting).
//   - p05.newlogo is not ticked while the client's files hold no logo (`guard: 'logoFile'`).
//   Marks that are not items (they hold nothing open): p13.left, p16.read (the photographer
//   read the scripts), p18b.files (the raw material and the chosen take per script).
// v11 (the owner's decisions of 21.10.2026, after the staff training):
//   - Ofir connects the client to Metricool when he takes the accesses (5): the item
//     p06.metricool is his (it opens with process 6, the moment the accesses came in, and
//     keeps its 30 minutes). Ilai no longer has it; his final check (p29b.c.metricool) and
//     his Gantt still show the connection. Same key: nothing is reopened or moved.
//   - A process marked "ממתין ללקוח" reminds whoever marked it every hour, in the working
//     hours, until the wait is cleared (the reminder rule `waitNag`). No item changes.
// 25.10.2026, still v11 (the owner's decision: a shoot day without influencers, Lior and one
// photographer; docs/ops.md, section 69): `when` conditions that are true of every shoot
// that has no crew (PHOTOGRAPHERS, SOLO below), so nothing changes for a day with influencers
// or for any client that had one. On a day without influencers: no influencers to check in
// the contract, to approve, to remind or to arrive before (p11.influencers,
// p11.ok.influencers, p15.influencers, p16.early, p17.broll, p17b.broll); the testimonial is
// not required (p19.testimonial, `variant`); Lior sets the day's number of videos (the mark
// p18.count, app/production.js). With Eliel, who has no account, Eli's processes (17ב, 18ב,
// 19ב) do not apply and the drive is Lior's confirmation alone (p19.took).
// 26.10.2026, still v11 (the owner): the full characterization form is filled in the meeting
// itself. So once "האפיון הסתיים" (p04.ended) is marked, process 4 has no clock any more (its
// `due.stopsAt`): no deadline, no ring, never late or "עכשיו", for every client, whatever version
// it started under. Its items stay open to fill in, and before the mark nothing changes (two
// hours from the meeting). It was "the rest of the form within 60 minutes" (decision 12, v5).
// Keys and items are unchanged.
// 28.10.2026, still v11 (the owner): two more influencers, Niro Levi and "הצל" (Yoav Eliasi),
// whose shoot day runs exactly as Natali Dadon's (SHOOT_TYPES `star`, isStarDay): the makeup
// artist and the ride (11ב, 15), the three-hour day (20), Nirel preselected and seeing the
// client, the same advice for the scripts. Natali's words name the day's own influencer
// (starWords; applied to every process of the client in app/protocol-logic.js). Keys unchanged.
// v12 (the owner's decision of 3.11.2026; docs/ops.md, section 92): Lior's work is four things only.
//   - The campaign (30): one item, p30.live ("הקמפיין עלה"), with the campaign's start date and its
//     daily budget on the item's note as JSON (`form: 'campaign'`; app/lior-four.js). p30.picked left.
//   - A pre-shoot form (new process 36, shown as "11ג"; the database's keys take no letter past ב):
//     the date and time, the address, who films and the influencers, written to the shoot's own
//     fields. Its item p36.form closes when the form is saved whole.
//   - The scripts (12): one Google Docs link with all of them (clients.links.scripts_doc). Saving it
//     closes the new item p12.link by itself. The scripts page stays for whoever uses it; nothing
//     waits on it (p12.scripts, p12.numbered, p12.docs left).
//   - The Zoom (13): one item, p13.zoom (p13.approved and p13.fixes left, and with them the mark
//     p13.left and its clock).
//   - Left Lior, and moved to nobody (`retired: 12`): his items of 2 (p02.deal, p02.team; the intro
//     message is Irit's alone), 6 (p06.recovered), 10, 11ב, 12א, 31, the whole shoot day (15–21) and
//     22א's "ליאור החזיר את הכונן". A retired process or item is kept here only for the history of
//     its marks: it applies to no client, whatever version it started under (applicableProcesses),
//     so it is in no list, rings nobody and is never late. Irit's work is unchanged (11, 14); Eli's
//     17ב/18ב/19ב are unchanged, and 22א now opens on the evening of the shoot day itself (it waited
//     for Lior's closing of the day, 19).
//   Kept: 34 and 35. The new items are for every client (`always` in app/protocol-versions.js).
// v13 (the owner's decisions of 9.11.2026, after the staff went over their checklists; docs/ops.md,
// section 119): what they marked "מיותר" left (`retired: 13`; the exact list is in app/protocol-versions.js
// and in the section). Its notifications, late lines and summary lines left with it, for every client.
//   - 2 (the WhatsApp group) left whole; 11's clock starts at the contract's signing (anchor 'signed').
//   - 3 and 11 have no checkboxes: one line for Irit, "לקבוע אפיון" / "לקבוע יום צילום", that closes by
//     itself when the date is in the system (`auto` items with `setHere`). A package with more shoot days:
//     "יום צילום 1 מתוך 2", and the next day's line opens on the 1st of the month after the last day
//     (app/shoot-plan.js nextShootDay).
//   - 14 is no longer a daily answer: its two topics (scripts, the shoot day) stay.
//   - 7א left (the status page's link stays in the client card); 1 keeps only "חתם".
//   - Ilai: 9 is one item (p09.file); 29ב keeps 4 points, "בגאנט ותואם לתזמון" one of them (ganttok);
//     the scheduling (28) and the full Gantt (29) are one mark the system writes (GANTT_READY) when every
//     content row of the Gantt is scheduled. Eli: two drive checks are one (p19b.checked).
// v14 (the owner's decision of 10.11.2026, after the editors (Nadia, Yariv, Anna, Nirel) went over
// their checklist, "סדר בסימונים"; docs/ops.md, section 126): what they marked "מיותר" left
// (`retired: 14`), for every client, with its reminders and late lines:
//   - 22: "התקבל הכונן" (p22.received), the logo and phone checks, "נערכו לפי התסריטים" (p22.edited),
//     the B-Roll, closing and "כל הכמות" self-checks, and three of the five critical mistakes in the
//     editor's self-check (stable, angles, export; Ofir still checks all five in 25). 22 keeps the
//     footage and scripts checks, the spelling check, and sound and exposure.
//   - 24: the Dropbox upload (p24.dropbox). The folder, the Drive and the notice to Ofir stay.
//   The editing starts at the assignment (p22a.assigned, "the drive handed over"): the editor's page
//   has no "ממתין לכונן" / "קיבלתי את הכונן והתחלתי" step, and "עוד לא התחלת" rings nobody.
//   - The characterizer (Noam, Shiel, Ofir; Ofir marked "לאחד" on all of it): one mark per process.
//     5: "התקבלו הגישות והחומרים" (p05.got) for the seven items; 6: "הגישות נבדקו, הרשתות סודרו
//     וחוברו ל־Metricool" (p06.ok) for the nine; 8 and 8ב: "ה־Highlights הוכנו והועלו לרשתות"
//     (p08.ok, in 8; 8ב left whole). The old keys are still written where the system writes them
//     (the vault, the client's logins form, the characterization form's materials), as marks: once
//     all of them are resolved, the merged item is passed by them (`passedIf: { all }`), so a client
//     whose old marks were all done is done. 4 (the characterization form) is unchanged.
// v16 (the owner's decisions of 30.12.2026, "מי צריך משתמש" of the management table; docs/ops.md,
// section 166): who owns which step. Keys, items and clocks are unchanged; only owners move:
//   - Characterization (4) is Ofir's: Amit no longer shares it (CHAR_PAIR) and is no longer offered as
//     the one who characterizes; a client still set to her is Ofir's (CHAR_MOVED). Shiel's and Lior's
//     meetings stay theirs, as today.
//   - The accesses and the connections (5, 6, with Metricool) and the campaigns (30) are Anna's and
//     Nadia's (ACCESS_PAIR): the client's own editor among them first, else Anna; the other shares it.
//   - Amit: page design only, the Highlights (8, "עיצוב עמודים" in the table).
//   - Yariv answers for the editing on time (EDIT_TIMING): the late editing of every editor is in his
//     morning reminder. Irit keeps setting the shoot days (11). Stav (retention) has no item here: she
//     has no clients screen (open question in the section).

import { INFLUENCERS, STARS } from './catalog.js';
import { ownersV17 } from './new-system.js';

export const PROTOCOL_VERSION = 16;
// The version that retired a process or an item (`retired`): what is retired applies to nobody.
export const isRetired = (entry) => Number.isInteger(entry?.retired) && entry.retired <= PROTOCOL_VERSION;

// The five critical mistakes of editing, in the order and the words of the editors' written
// protocol ("נקודות חשובות: טעויות קריטיות", docs/protocols/editors.md and nirel.md):
// [key, the short name, the editor's self-check, Ofir's check, what is written to the editor
// when it fails (the line of a return for fixes)].
export const CRITICAL_MISTAKES = [
  ['sound', 'סאונד', 'אין בעיות סאונד, והמוזיקה לא עוברת את המינוס 20 dB', 'אין בעיות סאונד; המוזיקה לא עוברת את המינוס 20 dB', 'בעיית סאונד, או מוזיקה שעוברת את המינוס 20 dB'],
  ['exposure', 'חשיפה', 'התוכן מאוזן: לא שרוף, לא מואר מדי ולא חשוך מדי', 'התוכן מאוזן: לא שרוף, לא מואר מדי ולא חשוך מדי', 'התוכן שרוף, מואר מדי או חשוך מדי'],
  ['stable', 'ייצוב', 'אין רעידות מצלמה (Warp Stabilizer, לרוב בבי־רולים)', 'אין רעידות מצלמה (Warp Stabilizer)', 'המצלמה רועדת: לייצב ב־Warp Stabilizer'],
  ['angles', 'זוויות', 'נעשה שימוש בכל זוויות המצלמה שצולמו, לא רק בזווית אחת', 'נעשה שימוש בכל זוויות המצלמה שצולמו', 'לא נעשה שימוש בכל זוויות המצלמה שצולמו'],
  ['export', 'הגדרות ייצוא', 'הסרטונים יצאו רק בהגדרות שהוגדרו מראש, בלי בעיית פיקסלים', 'הייצוא בהגדרות שהוגדרו מראש, בלי בעיית פיקסלים', 'הסרטון לא יצא בהגדרות שהוגדרו מראש (בעיית פיקסלים)'],
];
// The words of the group, wherever the five are listed.
// v14: the editor's self-check (22) no longer asks these three (the editors: "מיותר"); Ofir's (25) does.
export const EDITOR_MISTAKES_RETIRED = ['stable', 'angles', 'export'];
export const CRITICAL_TITLE = 'חמש הטעויות הקריטיות של העריכה';
// The line of a return for fixes that names a critical mistake.
export const mistakeIssue = (key) => { const m = CRITICAL_MISTAKES.find(([k]) => k === key); return m ? `טעות קריטית · ${m[1]}: ${m[4]}` : ''; };

// The renewal (34): it opens RENEWAL_LEAD_DAYS (60, app/protocol-logic.js) before the
// contract ends, and is due this many days after it opens (v10; until then its deadline
// was the day it opened). A one-line change.
export const RENEWAL_DAYS = 14;

// Ilai's final check before his work on a client is complete (29ב; docs/protocols/ilai.md,
// step 10), in the protocol's order. "הדרייב" of the graphics is the client's file in the
// system (the owner's decision of 7.10.2026), and the number of graphics is the package's.
// v13 (Ilai's review, 9.11.2026): the third field is the version that retired the point; "בגאנט" and
// "תואם לתזמון" are one point now (ganttok).
export const FINAL_CHECK = [
  ['nets', 'כל הרשתות קיימות', 13], ['access', 'כל הגישות נמצאות במערכת', 13], ['metricool', 'כל הרשתות מחוברות ל־Metricool', 13],
  ['look', 'הנראות של כל העמודים מסודרת', 13], ['logo', 'הלוגו מסודר', 13], ['graphics', 'כל הגרפיקות לפי החבילה מוכנות', 13],
  ['gfiles', 'כל הגרפיקות נמצאות בתיק הלקוח במערכת', 13], ['vfiles', 'הסרטונים נמצאים בדרייב של הלקוח', 13], ['vsched', 'הסרטונים תוזמנו'],
  ['gsched', 'הגרפיקות תוזמנו'], ['gantt', 'כל התוכן נמצא בגאנט', 13], ['match', 'הגאנט תואם לתזמון', 13],
  ['ganttok', 'כל התוכן בגאנט ותואם לתזמון'], ['updated', 'כל הפעולות שביצעתי עודכנו במערכת'],
];
// v13: the scheduling (28) is done when every content row of the client's Gantt is scheduled or posted.
// The system writes this mark once (app/gantt-auto.js); Irit's sending (p29.sent) waits for it.
export const GANTT_READY = 'p28.auto';

// Office hours, in Israel time (decisions 1–2 in docs/plan/decisions.md).
// Deadlines of minutes or hours that start from an office event (a deal coming
// in, a finished process) run only inside these hours; a deal that arrives at
// night is due the next working morning. On erev chag (EREV in holidays.js) the
// office closes at erevEnd; Chol HaMoed is a normal day.
export const WORK_HOURS = { start: 9, end: 18, erevEnd: 13 };

// The fast ladder of the two things only Ofir does (protocol v9, the owner's decision of
// 10.10.2026; docs/ops.md, section 57): checking the graphics Ilai handed over (7, 23)
// and assigning the editor once the shoot day is closed (22א). Every number is here, a
// one-line change each:
//   minutes  from the moment the work reaches him (T0) until it is late;
//   more     the extra minutes he then has before the manager is told;
//   every    from then on he is rung again every so many minutes, until it is done.
// `window`: these two ladders count and ring on working days (Sunday–Thursday, not on
// holidays) between `from` and `until`, Israel time; on erev chag the day ends when the
// office closes (WORK_HOURS.erevEnd). It is theirs alone: the office hours above and the
// sending hours of every other reminder (08:30–19:00) are not changed by it.
export const FAST_LADDER = {
  who: 'ofir', // whose ladder it is
  manager: 'lior', // who is told when he is late (the owners instead, while Lior is on a shoot day)
  window: { from: '08:30', until: '21:00' },
  review: { minutes: 10, more: 5, every: 10 }, // the graphics: the first 9 (7) and the rest (23)
  // v10: while Ofir is the characterizer of a meeting in progress (from its time until
  // "האפיון הסתיים", at most `capHours`, the window the protocol gives a meeting) neither
  // ladder counts. The first ring still goes out; the minutes start when the meeting ends.
  meeting: { pause: true, capHours: 2 },
};

// People named in the protocol. `key` is stored in the database (staff.person).
export const PEOPLE = {
  irit: { key: 'irit', name: 'עירית', role: 'מנהלת משרד ותפעול לקוחות' },
  lior: { key: 'lior', name: 'ליאור', role: 'ניהול, תוכן, קמפיינים וימי צילום' },
  ofir: { key: 'ofir', name: 'אופיר', role: 'אפיונים, פיקוח ובקרת איכות' },
  ilai: { key: 'ilai', name: 'עילאי', role: 'גרפיקה, סושיאל ותזמון', graphics: true },
  nirel: { key: 'nirel', name: 'ניראל', role: 'עריכת סרטוני נטלי, נירו, הצל ואריק, גרפיקה ומשימות מורכבות', editor: true, graphics: true },
  // v16 (30.12.2026): Nadia and Anna also take the accesses, the connections and the campaigns
  // (ACCESS_PAIR); Yariv answers for the editing on time (EDIT_TIMING).
  nadia: { key: 'nadia', name: 'נדיה', role: 'עריכת וידאו, גישות, חיבורים וקמפיינים', editor: true },
  yariv: { key: 'yariv', name: 'יריב', role: 'עריכת וידאו ועמידה בזמני העריכה', editor: true },
  anna: { key: 'anna', name: 'אנה', role: 'עריכת וידאו, גישות, חיבורים וקמפיינים', editor: true },
  eli: { key: 'eli', name: 'אלי', role: 'צלם ימי הצילום' },
  // Amit (the owner's decision of 15.11.2026): exactly what Noam did, beside Ofir. The
  // characterization meetings (4), the logins taken there (5), checking them and setting the pages
  // up with Metricool (6) and the Highlights (8), of the clients Irit picks her for
  // (clients.characterizer). A new client is still Ofir's (DEFAULT_CHARACTERIZER). Since 17.11.2026 she
  // shares all of it with Ofir on every client either of them owns (CHAR_PAIR below; docs/ops.md, section 139).
  // v16 (the owner, 30.12.2026): page design only, the Highlights (8). The characterization is Ofir's.
  amit: { key: 'amit', name: 'עמית', role: 'עיצוב עמודים' },
  // Noam left the company (the owner, 10.11.2026); Ofir took over all her work (FORMER_PEOPLE).
  // She stays here only so the history still shows her name (old marks, notes, and old clients
  // whose `characterizer` is 'noam'). `left`: no list, picker, menu or table offers her.
  noam: { key: 'noam', name: 'נעם', role: 'עבדה במשרד עד 10.11.2026', left: true },
  // Shiel (the owner's decision of 9.11.2026): characterizations only. The meetings (4) and the
  // logins taken there (5) of the clients he characterizes; their pages and Highlights (6, 8, 8ב)
  // are Ofir's (pagesOwnerOf). He gets no notification at all (SILENT_PEOPLE).
  shiel: { key: 'shiel', name: 'שיאל', role: 'אפיונים' },
  // Field sales (decision of 3.10.2026): sends new deals to Irit from deal.html and
  // sees only his own deals. Not part of the client protocol (no items, no clients).
  stav: { key: 'stav', name: 'סתיו', role: 'סוכן שטח', sales: true },
  amos: { key: 'amos', name: 'עמוס', role: 'סוכן שטח', sales: true },
  // Natali Dadon's makeup artist (the owner, 15.11.2026; docs/ops.md, section 133): one screen only,
  // "הימים שלי עם נטלי" (makeup.html): the days of a shoot with Natali (shoot_type 'natali' only),
  // the hour she arrives at Natali's home (two hours before the shoot), and "מאשרת" / "לא יכולה".
  // Not part of the client protocol (no items, no clients, no tasks): `makeup`, as `sales` is.
  tal: { key: 'tal', name: 'טל', role: 'מאפרת של נטלי דדון', makeup: true },
  // The office's bookkeeper (the owner, 16.11.2026; docs/ops.md, section 137): one screen only,
  // "לקוחות לחשבוניות" (bookkeeper.html): the active clients with what she types into an invoice
  // (the contact, the business, ח.פ, phone, email, the monthly and the whole contract's amount with
  // VAT). Not part of the client protocol (no items, no clients, no tasks): `bookkeeper`, as `makeup`.
  gal: { key: 'gal', name: 'גל', role: 'מנהלת חשבונות', bookkeeper: true },
  // Omer (the owner, 9.12.2026; docs/ops.md, section 161): the clients and their cards, the contracts with
  // their prices (the builder, the sent quotes, editing an unsigned one), the characterizations, the
  // scripts and the Zoom meetings with clients. No item of the protocol is his (no reminders, SILENT_PEOPLE),
  // no vault, no income, no payments, no manager or team screen (CLIENT_DESK in app/manager-rules.js).
  omer: { key: 'omer', name: 'עומר', role: 'לקוחות, חוזים, אפיונים ותסריטים' },
  // Until Ofir assigns an editor, editing items belong to "the assigned editor".
  editor: { key: 'editor', name: 'העורך המשויך', role: 'עד ששויך עורך' },
};

// People who left, and who took their work over (Noam, 10.11.2026: Ofir). A client still set to
// one of them is worked by the replacement; the history keeps the old name (characterizedBy).
export const FORMER_PEOPLE = { noam: 'ofir' };
export const isFormer = (person) => !!PEOPLE[person]?.left;
// Who may run a characterization meeting (the client's `characterizer`), and who does
// when none was set: Ofir (Noam from 1.11 until she left on 10.11.2026; Lior only when
// nobody else can). Amit since 15.11.2026 (the owner), picked per client; never the default.
// Pages that need "who characterizes" read characterizerOf.
// v16 (30.12.2026): the characterization is Ofir's; Amit is no longer offered (CHAR_MOVED below).
export const CHARACTERIZERS = ['ofir', 'shiel', 'lior'];
export const DEFAULT_CHARACTERIZER = 'ofir';
// Who ran (or will run) the meeting as written on the client: for history and names.
export const characterizedBy = (c) => c?.characterizer || DEFAULT_CHARACTERIZER;
// v16: a client still set to Amit is characterized by Ofir (the history keeps her name: characterizedBy).
export const CHAR_MOVED = { amit: 'ofir' };
// Who does the characterizer's work now (someone who left is replaced).
export const characterizerOf = (c) => { const b = FORMER_PEOPLE[characterizedBy(c)] || characterizedBy(c); return CHAR_MOVED[b] || b; };
// Whose are the pages and the Highlights (6, 8) of a client: the one who characterizes it,
// Amit or Ofir (Amit since 15.11.2026, as Noam was). When Lior ran the meeting (only when nobody
// else could) or Shiel did (he does only the characterization, 9.11.2026), Ofir's.
// v16 (the owner, 30.12.2026): the accesses and the connections of every client (5, 6 with Metricool),
// and its campaigns (30), are Anna's and Nadia's: the client's own editor among them answers for it
// first (they each work their own clients), else the first of the pair; the other shares it (either
// marks it, either takes it, "אני על זה"; answersFor below). A one-line change each.
export const ACCESS_PAIR = ['anna', 'nadia'];
export const accessOwnerOf = (c) => [c?.editor, c?.editor2].find((e) => ACCESS_PAIR.includes(e)) || ACCESS_PAIR[0];
export const withAccess = (c) => { const a = accessOwnerOf(c); return [a, ...ACCESS_PAIR.filter((p) => p !== a)]; };
// Who checks the accesses, opens a missing network and hears of a fixed login (the vault, the client's
// logins form, the tasks of the card): until v16 the characterizer's, Amit or Ofir; now the access owner.
export const PAGES_INSTEAD = { lior: 'ofir', shiel: 'ofir' };
export const pagesOwnerOf = (c) => accessOwnerOf(c);
// v16: who answers for the editing on time (Yariv): every editor's late editing is in his morning reminder.
export const EDIT_TIMING = 'yariv';
// Ofir and Amit share the characterization (the owner, 17.11.2026: "the same permission as Ofir";
// docs/ops.md, section 139). Wherever one of them owns a step of 4, 5, 6 or 8 of a client, the other
// owns it too: both see it in their work, either marks it, either takes it ("אני על זה"). The client's
// characterizer (clients.characterizer) stays first: the reminders go to them (characterizerOf,
// pagesOwnerOf), and while nobody took the step only they are late for it (answersFor). Shiel's and
// Lior's meetings stay theirs alone (Ofir has no part in them either).
// v16 (30.12.2026): the characterization is Ofir's alone, so the pair is Ofir only (withPair adds nobody).
export const CHAR_PAIR = ['ofir'];
export const withPair = (list) => (list.some((p) => CHAR_PAIR.includes(p)) ? [...list, ...CHAR_PAIR.filter((p) => !list.includes(p))] : list);
// Who answers for a step nobody took: the partner who was added by withPair (or withAccess) is not late for it.
const PAIRS = [CHAR_PAIR, ACCESS_PAIR];
// v17 (Ofir's domains, the new system only; app/owners-v17.js): the accesses (5, 5ב, 6) are Anna's, Nadia's and
// Ofir's together. The first of them answers for a step nobody took; the others see it and share it.
export const ACCESS_TRIO = [...ACCESS_PAIR, 'ofir'];
export const answersFor = (owners = []) => { const pair = (ownersV17() ? [ACCESS_TRIO, ...PAIRS] : PAIRS).find((x) => x.length > 1 && x.includes(owners[0])); return pair ? owners.filter((p) => p === owners[0] || !pair.includes(p)) : owners; };
// Who gets no notification at all (the owner, 9.11.2026: Shiel): no push, no WhatsApp, no reminder,
// no line in the owners' 19:00 table, and nobody is reminded instead when his own work is late
// (app/reminder-engine.js, app/day-summary.js). Nor is anyone offered to give them a task.
// Gal, the bookkeeper (16.11.2026): nothing to be told of; her screen is a list to look at.
// Omer (9.12.2026): no protocol reminders or nags (the owner).
export const SILENT_PEOPLE = ['shiel', 'gal', 'omer'];
// v17 (the new system): the scripts (12, 13) are Omer's, so he hears of them (the morning message, the hand-off).
export const SILENT_PEOPLE_V17 = ['shiel', 'gal'];
export const isSilent = (person) => (ownersV17() ? SILENT_PEOPLE_V17 : SILENT_PEOPLE).includes(person);

// What each person sees when they sign in. 'office': their own work first, plus
// the office screens (all clients, daily control, performance). 'own': only their
// own work and the clients it belongs to. 'sales': only deal.html and their own
// deals (no client is theirs). 'makeup': only makeup.html, Natali's shoot days (Tal, 15.11.2026).
// 'bookkeeper': only bookkeeper.html, the active clients for invoices (Gal, 16.11.2026).
// The owner (no person) sees the office.
export const SCOPE = { irit: 'office', lior: 'office', ofir: 'office', ilai: 'own', nirel: 'own', nadia: 'office', yariv: 'own', anna: 'office', eli: 'own', amit: 'office', shiel: 'own', stav: 'sales', amos: 'sales', tal: 'makeup', gal: 'bookkeeper', omer: 'office' };
export const scopeOf = (person) => (person ? SCOPE[person] || 'own' : 'office');
export const isSales = (person) => !!PEOPLE[person]?.sales;
// The field sales who see which days are taken by shoot days on "יומן" (Lior's request,
// approved by the owner on 22.11.2026; docs/ops.md, section 146): dates and a count only,
// from public.sales_shoot_days, never a client. One line to add another; the database keeps
// the same list (public.sales_calendar_people(), 20261222100000_sales_shoot_days.sql).
export const SALES_CALENDAR = ['stav'];
export const seesShootDaysOnly = (person) => isSales(person) && SALES_CALENDAR.includes(person);
// Who receives graphics tasks (`graphics` above: Ilai and Nirel, 17.11.2026). A task given to one
// of them about graphics closes by itself when the work shows (app/gfx-auto-logic.js). The same
// list is in public.staff_task_create_brief (20261216100000_gfx_auto.sql).
export const GRAPHICS_PEOPLE = () => Object.values(PEOPLE).filter((p) => p.graphics && !p.left).map((p) => p.key);
export const isGraphics = (person) => !!PEOPLE[person]?.graphics && !PEOPLE[person]?.left;
// Natali's makeup artist (15.11.2026): her one screen is makeup.html, and nothing of the clients.
export const isMakeup = (person) => !!PEOPLE[person]?.makeup;
// The bookkeeper (16.11.2026): her one screen is bookkeeper.html, and nothing else of the system.
export const isBookkeeper = (person) => !!PEOPLE[person]?.bookkeeper;
// Whoever has ONE screen and nothing else (Tal, Gal): that screen, or null for everyone else.
export const oneScreenOf = (person) => (isMakeup(person) ? 'makeup.html' : isBookkeeper(person) ? 'bookkeeper.html' : null);

// The people of the client protocol (everyone but the "assigned editor" placeholder
// and sales): for owner pickers, work lists and the reminders' digests.
// Who left (`left`) is in no list (only their name stays, for the history).
export const STAFF_PEOPLE = () => Object.values(PEOPLE).filter((p) => p.key !== 'editor' && !p.sales && !p.makeup && !p.bookkeeper && !p.left);
// Everyone on the team, sales too: the team screen (team.html) and who has reminders.
export const TEAM_PEOPLE = () => Object.values(PEOPLE).filter((p) => p.key !== 'editor' && !p.left);
// Who can be given work (a task, a decision, a pass item): the protocol's people but the silent.
export const ASSIGNABLE_PEOPLE = () => STAFF_PEOPLE().filter((p) => !isSilent(p.key));

// Editors a client can be assigned to: every editor, any shoot (since 21.10.2026 Nirel too;
// she stays the one preselected for Natali Dadon's shoots, app/qa-logic.js preselected).
export const EDITORS = ['nadia', 'yariv', 'anna', 'nirel'];
export const editorsFor = () => EDITORS;
// The editors of a shoot (the client, or a round's view of it): the main one (`editor`)
// and, when two work together, the second (`editor2`; the owner's request of 21.10.2026).
// The second one sees the client, gets the same notices and marks the editing steps.
export const editorsOf = (x) => [x?.editor, x?.editor2].filter((e, i, a) => e && e !== 'editor' && a.indexOf(e) === i);
export const isEditorOf = (x, person) => !!person && editorsOf(x).includes(person);
// "נדיה + יריב" (a name not in PEOPLE stays as it is).
export const editorNames = (x) => editorsOf(x).map((e) => PEOPLE[e]?.name || e).join(' + ');
// How the package's videos are split between the two (`editor_split`: { nadia: 8, yariv: 4 },
// kept with the assignment). Even by default, the main editor taking the odd one.
export const evenSplit = (total, main, second) => {
  const n = Number(total) || 0;
  return n > 0 ? { [main]: Math.ceil(n / 2), [second]: Math.floor(n / 2) } : null;
};
// Why a split cannot be saved (null: it can). With a known count it must add up to it;
// without one it is optional, and any whole numbers do.
export function splitProblem(split, total, main, second) {
  const a = split?.[main];
  const b = split?.[second];
  const n = Number(total) || 0;
  if (a == null && b == null && !n) return null;
  if (![a, b].every((v) => Number.isInteger(v) && v >= 0 && v <= 500)) return 'כמה סרטונים לכל אחד? מספר שלם.';
  if (n && a + b !== n) return `ביחד ${a + b}, ובחבילה ${n}. צריך שיסתכם ב־${n}.`;
  return null;
}
// One editor's share of the shoot: { mine, total, other } (other: the partner's key), or null.
export function shareOf(x, person) {
  const s = x?.editor_split;
  const pair = editorsOf(x);
  if (!s || pair.length < 2 || !pair.includes(person) || !Number.isInteger(s[person])) return null;
  const other = pair.find((e) => e !== person);
  return { mine: s[person], total: s[person] + (Number(s[other]) || 0), other };
}

// Social networks kept in the access vault (the passwords themselves are encrypted in the database).
export const NETWORKS = [
  ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'],
  ['google', 'Google Business'], ['meta', 'Meta Business'], ['other', 'אחר'],
];

// Reasons to escalate to Lior (every employee protocol: "update Lior on any exception").
export const ESCALATIONS = [
  'עובד אינו עומד בזמן', 'לקוח אינו משתף פעולה', 'לקוח מתלונן', 'משימה תקועה', 'עיכוב ביום צילום',
  'בעיה בתהליך', 'בקשה חריגה של לקוח', 'בעיה בין עובדים', 'נדרשת החלטה ניהולית', 'אין מי שייצא לאפיון',
];

// A brief for tasks handed to Nirel (and anyone else who fixes something for a client):
// she does not work out alone what the client wants.
export const BRIEF_FIELDS = [
  ['problem', 'מה הבעיה המדויקת'], ['disliked', 'מה הלקוח לא אהב'], ['change', 'מה בדיוק צריך לשנות'], ['keep', 'מה צריך להישאר כמו שהוא'],
  ['result', 'מה התוצאה הרצויה'], ['materials', 'אילו חומרים רלוונטיים'],
];
export const BRIEF_REQUIRED = new Set(['nirel']);
// What Nirel must always receive (nirel.md): the problem, what to change, what stays, the result.
export const BRIEF_MUST = ['problem', 'change', 'keep', 'result'];

// Ofir's Thursday status summary for every client.
export const STATUS_FIELDS = [
  ['current', 'מצב נוכחי', 'איפה הלקוח נמצא עכשיו'], ['missing', 'מה חסר', 'מה עדיין לא בוצע'],
  ['next', 'פעולה הבאה', 'מה צריך לקרות עכשיו'],
];

// The shoot types (clients.shoot_type, and a round's). `star`: a day with one influencer that
// runs as Natali Dadon's (Natali; Niro and "הצל" since 28.10.2026, app/catalog.js STARS), with
// `short`, the name inside a sentence. The stars first, Denis, Michel and Semion last.
const starType = (inf) => ({ key: INFLUENCERS[inf].shootType, name: INFLUENCERS[inf].name, short: INFLUENCERS[inf].short, star: true });
export const SHOOT_TYPES = {
  ...Object.fromEntries(STARS.map((inf) => [INFLUENCERS[inf].shootType, starType(inf)])),
  dms: { key: 'dms', name: 'דניס, מישל וסמיון' },
};
export const STAR_TYPES = Object.values(SHOOT_TYPES).filter((t) => t.star).map((t) => t.key);
// Whether a shoot type is a day like Natali's (the type itself, never a client).
export const isStarDay = (type) => !!SHOOT_TYPES[type]?.star;
// The star's name inside a sentence ("נירו"), '' for any other day.
export const starShort = (type) => (isStarDay(type) ? SHOOT_TYPES[type].short : '');
// A text written for Natali's day, said for the day of `type`: her names become the star's own.
// Unchanged for Natali and for any day that is not a star's. The texts never put a letter
// before her name ("של נטלי", never "לנטלי"): "הצל" takes no prefix (tests/new-influencers.test.mjs).
export function starWords(text, type) {
  if (typeof text !== 'string' || !isStarDay(type) || type === 'natali') return text;
  const { name, short } = SHOOT_TYPES.natali;
  return text.replaceAll(name, SHOOT_TYPES[type].name).replaceAll(short, SHOOT_TYPES[type].short);
}
// A process (or a resolved one) as said for the client's day: titles, the protocol's words, the
// advice and the items' labels. The same object when nothing changes.
const PROC_WORDS = ['title', 'sla', 'what', 'rule', 'ownerNote'];
export function starProcess(p, type) {
  if (!isStarDay(type) || type === 'natali' || !p) return p;
  const said = Object.fromEntries(PROC_WORDS.filter((k) => typeof p[k] === 'string').map((k) => [k, starWords(p[k], type)]));
  return {
    ...p, ...said,
    ...(p.guidance?.natali ? { guidance: { ...p.guidance, [type]: starWords(p.guidance.natali, type) } } : {}),
    items: (p.items || []).map((i) => (typeof i.label === 'string' && i.label.includes(SHOOT_TYPES.natali.short) ? { ...i, label: starWords(i.label, type) } : i)),
  };
}

// A shoot day WITHOUT influencers (the owner's decision of 25.10.2026): Lior goes with one
// photographer to film the client (some clients have such a day every month). "מי מצלם" is
// kept with the shoot itself, as the photographer's key, never in a column of its own: the
// client's own shoot in clients.deliverables.shoot_crew, a round's in its entry of
// clients.rounds (shoot_crew). Such a shoot has no shoot_type (nobody is coming). A
// shoot_type always wins (a day with influencers): a dialog that sets only the type never
// leaves a stale crew behind. Eliel has no account in the system: he is a name only, so his
// steps are Lior's (the drive is "הכונן אצלי", Lior's confirmation alone).
export const PHOTOGRAPHERS = { eli: { key: 'eli', name: 'אלי' }, eliel: { key: 'eliel', name: 'אליאל' } };
// `minutes`: how long such a day is in the calendars and the shoot-day timeline (the written
// protocol gives it no window; three hours, as Natali's day). A one-line change.
export const SOLO = { key: 'solo', name: 'בלי משפיענים', minutes: 180 };
// The photographer of a solo shoot (the client, or a round's view of it), or null for a day
// with influencers. A round's view carries its own `shoot_crew` (roundContext).
export function crewOf(x) {
  if (!x || x.shoot_type) return null;
  const v = Object.prototype.hasOwnProperty.call(x, 'shoot_crew') ? x.shoot_crew : x.deliverables?.shoot_crew;
  return PHOTOGRAPHERS[v] ? v : null;
}
export const isSolo = (x) => !!crewOf(x);
// Who films the day: the solo day's photographer; Eli on every day with influencers.
export const photographerOf = (x) => crewOf(x) || 'eli';
export const eliFilms = (x) => photographerOf(x) === 'eli';
// "ליאור + אליאל" (a solo day), or ''.
export const crewWords = (x) => (isSolo(x) ? `ליאור + ${PHOTOGRAPHERS[crewOf(x)].name}` : '');
// The day's name wherever the shoot type's name is shown: "נטלי דדון", or
// "בלי משפיענים · ליאור + אליאל"; '' while nothing is chosen.
export const shootTypeName = (x) => (isSolo(x) ? `${SOLO.name} · ${crewWords(x)}` : SHOOT_TYPES[x?.shoot_type]?.name || '');
// "With whom" is answered: a type, or a solo day's photographer.
export const hasShootType = (x) => !!(x?.shoot_type || crewOf(x));

export const CLIENT_STATUS = {
  active: 'פעיל',
  ending: 'מסיים התקשרות',
  ended: 'הסתיים',
  cancelled: 'ההסכם בוטל',
};

// Processes that must be checked item by item, never with "mark the whole process":
// the ones with a hard rule (18, 19, 21), quality control (25), and the recurring call (31).
export const NO_BULK = new Set(['p18', 'p19', 'p21', 'p25', 'p31']);

// Links kept in the client card (never passwords), in display order, with the
// item after which each one is expected (`after: null`: never asked for) and the
// address it should look like (`hint`; null: any https address, with `placeholder`).
export const LINKS = [
  { key: 'whatsapp', label: 'קבוצת WhatsApp', after: null, hint: 'chat.whatsapp.com' }, // v13: 2 left the protocol
  // The finished videos are in the client's Drive folder (the editor opens it: p24.folder).
  { key: 'drive', label: 'תיקיית הסרטונים ב־Drive', after: 'p24.folder', hint: 'drive.google.com' },
  { key: 'scripts', label: 'תסריטים (קישור לשיתוף)', after: 'p12.docs', hint: null, placeholder: 'הקישור לשיתוף מעמוד התסריטים' },
  // v12: one Google Docs file with all the scripts. Saving it closes p12.link (app/lior-four.js);
  // `strict`: an address of another site is refused, not only warned about.
  { key: 'scripts_doc', label: 'קובץ התסריטים (Google Docs)', after: null, hint: 'docs.google.com', strict: true },
  // The Gantt is gantt.html; a sheet's link from before is still shown, never asked for.
  { key: 'gantt', label: 'גאנט ישן בגיליון (לא חובה)', after: null, hint: 'docs.google.com' },
  { key: 'dropbox', label: 'Dropbox', after: 'p24.dropbox', hint: 'dropbox.com' },
  { key: 'metricool', label: 'Metricool', after: 'p06.metricool', hint: 'metricool.com' },
  { key: 'meta', label: 'Meta Business', after: 'p10.ready', hint: 'business.facebook.com' },
];

// Package quantities shown in the card, in order.
export const DELIVERABLES = [
  { key: 'videos', label: 'סרטונים', one: 'סרטון' },
  { key: 'graphics', label: 'גרפיקות', one: 'גרפיקה' },
  { key: 'collabs', label: 'קולאבים', one: 'קולאב' },
  { key: 'stories', label: 'סטורי אצל המשפיענים', one: 'סטורי' },
  { key: 'ch14', label: 'אייטם בערוץ 14', one: 'אייטם' },
  { key: 'monthly', label: 'תכנים מהצלם החודשי', one: 'תוכן' },
];

// Approvals that "not relevant" never replaces: what depends on them waits for a real approval.
export const APPROVALS = new Set(['p25.approved', 'p13.approved', 'p27.approved', 'p07.approved', 'p23.approved']);

// The two daily reviews (processes 32 and 33) and what each one goes over.
export const REVIEW_TOPICS = {
  p32: ['חוזים', 'חתימות', 'פגישות אפיון', 'ימי צילום', 'משימות פתוחות', 'אישורי לקוחות', 'תיקונים', 'עובדים שטרם סיימו משימות', 'לקוחות שצריך לחזור אליהם', 'הודעות יומיות ללקוחות'],
  p33: ['איפה כל לקוח נמצא', 'מה כבר בוצע', 'מה חסר ולמה', 'אצל מי המשימה ומתי היא אמורה להסתיים', 'האם הלקוח מחכה לתשובה או לחומר', 'מה תקוע ולמה', 'מה צריך לעשות כדי לקדם', 'תקינות המערכת: סטטוסים, אחראים ומועדי יעד'],
};

// The nine topics of the weekly call (process 31), in the protocol's order.
export const CALL_TOPICS = [
  ['campaigns', 'קמפיינים'], ['leads', 'לידים'], ['results', 'תוצאות'], ['videos', 'סרטונים'],
  ['published', 'תכנים שעלו'], ['upcoming', 'תכנים עתידיים'], ['problems', 'בעיות'],
  ['improve', 'דברים שצריך לשפר'], ['requests', 'בקשות חדשות'],
];

// Owners may depend on the client (who ran the characterization, which editor was assigned).
const characterizer = (c) => withPair([characterizerOf(c)]);
// v16 (30.12.2026): the accesses are Anna's and Nadia's (withAccess), whoever runs the meeting.
const accessOwners = (c) => withAccess(c);
const editorOf = (c) => (c.editor ? editorsOf(c) : ['editor']);
// A day like Natali's: hers, Niro's or that of "הצל" (28.10.2026).
const isStar = (c) => isStarDay(c.shoot_type);
const isDms = (c) => c.shoot_type === 'dms';
// A day without influencers (25.10.2026): what is the influencers' only does not apply, and
// what is Eli's applies only when he is the one who films. Both are true of every shoot that
// has no crew, so nothing changes for a day with influencers.
const withInfluencers = (c) => !isSolo(c);
const eliOnDay = (c) => eliFilms(c);
// v15 (the owner, 27.12.2026): Eli's day is two marks, "בוצע יום צילום" and "חומרים הועלו לדרייב",
// and "אני לא ביום הצילום הזה" when he is not there. Only shoot days from ELI_SIMPLE.from on: the old
// steps he never marked left with 17ב, 18ב and the old 19ב, and are counted nowhere.
// An object, so the tests of a day in October 2026 can open it (ELI_SIMPLE.from = an earlier date).
export const ELI_SIMPLE = { from: '2026-12-27T00:00:00+02:00' };
// A day with no date yet will be set ahead of today, so it is a new one (and stands for the shoot day in the plan).
export const eliNewDay = (c) => eliFilms(c) && (!c?.shoot_at || new Date(c.shoot_at) >= new Date(ELI_SIMPLE.from));
export const ELI_ABSENT = 'p19b.absent';

// Anchors for due dates. `start` is when a process can begin; `due` is its deadline.
//   { from: 'deal' | 'group' | 'char' | 'charEnd' | 'shoot' | 'contractEnd' | 'p05' … , minutes|hours|days|businessDays|at }
//   'group': when the WhatsApp group was opened (p02.opened); inside a shoot round, the round's start.
//   from 'pNN' means "when process NN was completed"; 'item:pNN.x' when that one item was done.
//   prevBusinessDay: the business day before the anchor ("the day before the shoot").
//   afterMark: { key, minutes }: once that mark is done, the deadline is `minutes` after it.
//     A list of them is the stages of one process, in order: the last stage whose mark is
//     done sets the deadline, so work that is handed on inside a process (made, then
//     checked, then sent) gives each person a clock that starts when the work reaches
//     them. `office: true` counts the minutes in office time; `businessDays` instead of
//     minutes is the end of that business day after the mark.
//     `fast: 'review'` (v9): Ofir's check of the work that mark hands him, on the fast
//     ladder's own minutes and window (FAST_LADDER). `qa` names the process whose
//     returns for fixes count: handed again after a fix, the minutes start again; while
//     it is back with whoever fixes, the deadline is the fix's own.
// `sla` is the protocol's own wording and is always shown.
// `round: true`: the process repeats for every extra shoot round (a second shoot day).
// Item `noBulk`: a confirmation by the client or someone outside the office; never marked in bulk.
// Item `requires`: keys that must be done first ("only after Ofir approves").
// Item `requiresFields`: client details that must be filled before it can be marked.
// Item `setHere: { unless, keep }`: its missing details keep the process open and on its owner's
//   list, where they are filled in (docs/ops.md, section 47; fieldGap in protocol-logic.js),
//   unless the process `unless` is already behind the client. Once the item is ticked only
//   the details in `keep` still hold the process open.
// A process with several owners can be claimed by one of them (key `pNN.claim`).
// Process `link: 'access' | 'status'`: its card carries "העתקת הקישור" (the client's logins
//   form, the client's status page); the link is made on that press when there is none.
// Process `recurring: 'daily'` with `until`: asked once every working day from its start
//   until the day of that anchor (14: the shoot day). It is a counted line on its owner's
//   list, not a card (app/mine-flow.js), and it is never late.
// Item `guard`: what the system looks at before the mark is taken (app/mark-guards.js):
//   it is refused only when the system knows there is nothing behind it.
// Item `word`: the word on its "סיימתי" pill when it is a one-tap answer.
// Process `bulkWord`: the words of its "mark them all" button, where the list is one check (29ב).
// Item `passedIf: key`: an item that was put before a step clients had already taken. Where
//   that step is done and this item has no mark, it is history: not asked, and it holds nothing.
// Item `neededIf: key` (v10): an optional item that is asked for once that mark is done
//   (p13.fixes once Lior said that fixes remained after the Zoom: the mark p13.left).
// Item `variant: (client) => ({ label, optional } | null)` (25.10.2026): the same item, said
//   differently for some shoots: on a day without influencers the testimonial video is not
//   required, and its words do not name the influencers. The key and the owners never change.

export const PHASES = [
  { key: 'onboarding', title: 'קליטת לקוח ואפיון' },
  { key: 'parallel', title: 'מיד לאחר פגישת האפיון', note: 'התהליכים בשלב הזה מתחילים במקביל.' },
  { key: 'prep', title: 'הכנה ליום הצילום' },
  { key: 'eve', title: 'יום לפני הצילום', needs: ['shoot_type', 'shoot_at'] },
  { key: 'shoot', title: 'יום הצילום', needs: ['shoot_type', 'shoot_at'] },
  { key: 'post', title: 'עריכה ומסירה' },
  { key: 'publish', title: 'לאחר אישור התוכן' },
  { key: 'ongoing', title: 'ניהול שוטף' },
  { key: 'renewal', title: 'חידוש וסיום' },
];

// When work counts as late (the owner, 30.12.2026; docs/ops.md, section 162): business-day
// targets per domain of the management table, counted from the deal (a shoot round: from
// the day it was added) or from the shoot day, at the office's close. A process of a domain
// is never late before its domain's target, whatever its own (minutes, hours) says; any
// other process is late from the end of the business day after its own deadline at the
// earliest (lateDeadline in app/protocol-logic.js). Each number is a one-line change.
// p06's Metricool connection is part of 6, so 6 sits under its first domain (אפיון).
export const LATE_DOMAINS = [
  { key: 'char', title: 'אפיון', from: 'deal', days: 3, procs: ['p04', 'p05', 'p05b', 'p06'] },
  { key: 'setup', title: 'הקמה', from: 'deal', days: 4, procs: ['p07', 'p07b', 'p08'] },
  { key: 'scripts', title: 'תסריטים', from: 'deal', days: 7, procs: ['p12', 'p13'] },
  { key: 'sched', title: 'קביעת יום צילום', from: 'deal', days: 10, procs: ['p11'] },
  { key: 'edit', title: 'עריכה', from: 'shoot', days: 14, procs: ['p22', 'p22a', 'p24', 'p25', 'p26', 'p27'] },
];

// The 8 stations of the client journey (docs/plan/system-plan.md, section 4):
// where an existing client is placed when imported, and the owner's bar. Each
// station is a run of processes in PROCESSES order; against PHASES above:
//   הצטרפות      onboarding 1–3 (the deal, the WhatsApp group, setting the meeting)
//                and, since v6, 11 and 11ב (the shoot day is set right after the group)
//   אפיון        onboarding 4–6 (the meeting, access with 5ב, the pages) + parallel 7, 7א, 7ב, 8, 8ב, 9, 10
//   תוכן ואישור  prep (12א, 12, 13, 14, and since v12 36, Lior's pre-shoot form, "11ג")
//   יום צילום    eve (15, 16) + shoot (17–21, with 17ב, 18ב, 19ב)
//   עריכה ובקרה  post (22א, 22, 23, 23ב, 24, 25, 26, 27)
//   פרסום        publish (28, 29, 30)
//   שוטף         ongoing (31)
//   חידוש        renewal (34, 35)
// tests/client-open.test.mjs checks that every process sits in exactly one station.
export const STATIONS = [
  { key: 'join', title: 'הצטרפות', procs: ['p01', 'p02', 'p03', 'p11', 'p11b'] },
  { key: 'char', title: 'אפיון', procs: ['p04', 'p05', 'p05b', 'p06', 'p07', 'p07a', 'p07b', 'p08', 'p08b', 'p09', 'p10'] },
  { key: 'content', title: 'תוכן ואישור', procs: ['p12a', 'p12', 'p13', 'p14', 'p36'] },
  { key: 'shoot', title: 'יום צילום', procs: ['p15', 'p16', 'p17', 'p17b', 'p18', 'p18b', 'p19', 'p19b', 'p20', 'p21'] },
  { key: 'post', title: 'עריכה ובקרה', procs: ['p22a', 'p22', 'p23', 'p23b', 'p24', 'p25', 'p26', 'p27'] },
  { key: 'publish', title: 'פרסום', procs: ['p28', 'p29', 'p29b', 'p30'] },
  { key: 'ongoing', title: 'שוטף', procs: ['p31'] },
  { key: 'renewal', title: 'חידוש', procs: ['p34', 'p35'] },
];

export const PROCESSES = [
  {
    id: 'p01', num: '1', phase: 'onboarding', title: 'הכנת חוזה', owners: ['irit'],
    // 10 office minutes (the owner's decision of 3.10.2026; DEAL_MINUTES in deal-logic.js). v13: preparing
    // and sending left the protocol; the signature is left, with the same deadline as before.
    sla: 'עד 10 דקות עבודה מרגע קבלת פרטי העסקה מאיש המכירות',
    due: { from: 'deal', minutes: 10 },
    what: 'מכינים את החוזה בהתאם לחבילה ולתנאים שסגר איש המכירות, שולחים ללקוח ומוודאים שחתם בפועל במערכת.',
    items: [
      { key: 'p01.prepared', label: 'החוזה הוכן לפי החבילה והתנאים שסגר איש המכירות', retired: 13 },
      { key: 'p01.sent', label: 'החוזה נשלח ללקוח', retired: 13 },
      { key: 'p01.signed', label: 'הלקוח חתם בפועל על החוזה במערכת' },
    ],
  },
  {
    id: 'p02', num: '2', phase: 'onboarding', title: 'פתיחת קבוצת WhatsApp', owners: ['irit'], retired: 13,
    sla: 'עד 5 דקות מרגע קבלת פרטי הלקוח',
    due: { from: 'deal', minutes: 5 },
    what: 'פותחים קבוצת WhatsApp ללקוח. אחרי הפתיחה נשלחת הודעת היכרות מטעם ליאור ועירית.',
    items: [
      { key: 'p02.opened', label: 'הקבוצה נפתחה' },
      { key: 'p02.m.lior', label: 'ליאור בקבוצה' },
      { key: 'p02.m.irit', label: 'עירית בקבוצה' },
      { key: 'p02.m.ofir', label: 'אופיר בקבוצה' },
      { key: 'p02.m.ilai', label: 'עילאי בקבוצה' },
      { key: 'p02.m.client', label: 'הלקוח בקבוצה' },
      // v12: Irit's alone (it was Irit's and Lior's).
      { key: 'p02.intro', label: 'נשלחה הודעת היכרות מטעם ליאור ועירית', owners: ['irit'] },
      { key: 'p02.deal', label: 'ליאור בדק שאין בעסקה או בחבילה משהו חריג שדורש טיפול ניהולי', owners: ['lior'], retired: 12 },
      { key: 'p02.team', label: 'ליאור וידא שהלקוח יודע מי הגורמים שמטפלים בו', owners: ['lior'], retired: 12 },
    ],
  },
  {
    id: 'p03', num: '3', phase: 'onboarding', title: 'קביעת פגישת אפיון', owners: ['irit'],
    sla: 'עד 5 דקות מרגע שאיש המכירות שולח את פרטי הלקוח',
    due: { from: 'deal', minutes: 5 },
    what: 'בודקים את הזמינות של מבצע האפיון (אופיר או שיאל), ומתאמים עם הלקוח פגישה פיזית במועד המוקדם ביותר. עד 3 פגישות אפיון ביום; לכל פגישה משוריין חלון של שעתיים. פתיחת הקבוצה וקביעת האפיון נעשות במקביל.',
    ownerNote: 'מבצע האפיון הוא אופיר או שיאל. ליאור יוצא לאפיון רק כשהם לא יכולים ואין עובד אחר. מי שהיה אמור לצאת מודיע לו ומעביר שם, מועד, כתובת ושעה.',
    needs: ['characterizer', 'char_at'],
    items: [
      { key: 'p03.who', label: 'נקבע מי מבצע את האפיון (עמית, אופיר או שיאל, או ליאור כשהם לא יכולים)', retired: 13 },
      { key: 'p03.available', label: 'נבדקה זמינות מבצע האפיון', retired: 13 },
      { key: 'p03.scheduled', label: 'נקבעה פגישה פיזית במועד המוקדם ביותר, בחלון של שעתיים', requiresFields: ['characterizer', 'char_at'], setHere: { unless: 'p04', keep: ['char_at'] }, retired: 13 },
      { key: 'p03.calendar', label: 'הפגישה הוכנסה ליומן', retired: 13 },
      // v13: no checkbox. While the meeting has no date, Irit has this one line, and it closes by itself
      // when the date is set (`auto`: the system's; the gap of `setHere`, fieldGap in protocol-logic.js).
      { key: 'p03.date', label: 'לקבוע אפיון', optional: true, auto: true, requiresFields: ['char_at'], setHere: { unless: 'p04' } },
    ],
  },
  {
    id: 'p11', round: true, num: '11', phase: 'onboarding', title: 'קביעת יום צילום', owners: ['irit'],
    sla: 'מיד אחרי חתימת החוזה, במועד המוקדם ביותר; עד סוף יום העסקים שאחרי החתימה',
    // v6 (3.10.2026): right after the group is opened, not after the characterization.
    // v13 (9.11.2026): the group (2) left the protocol, so the clock starts at the contract's signing
    // (the anchor 'signed': p01.signed, else the deal; inside a round, the round's start).
    start: { from: 'signed' }, due: { from: 'signed', businessDays: 1 },
    what: 'קובעים את יום הצילום במועד המוקדם ביותר, ומכניסים אותו למערכת (״קביעת יום צילום״, ״לקבוע״ ביומן, או פגישה חדשה). מועד שנקבע במערכת הוא יום צילום סגור: אין אישורים לסמן.',
    needs: ['shoot_type', 'shoot_at'],
    items: [
      // A day without influencers (25.10.2026): nobody to check in the contract or to approve.
      { key: 'p11.influencers', label: 'נבדק בחוזה אילו משפיענים נרכשו', when: withInfluencers, retired: 13 },
      { key: 'p11.ok.client', label: 'הלקוח אישר את המועד', noBulk: true, retired: 13 },
      { key: 'p11.ok.influencers', label: 'המשפיענים אישרו', noBulk: true, when: withInfluencers, retired: 13 },
      { key: 'p11.ok.lior', label: 'ליאור (מנהל יום הצילום) אישר', noBulk: true, retired: 13 },
      { key: 'p11.ok.photographer', label: 'הצלם אישר', noBulk: true, variant: (c) => (isSolo(c) ? { label: `הצלם (${PHOTOGRAPHERS[crewOf(c)].name}) אישר` } : null), retired: 13 },
      // v8: no date, no closed shoot day: 11 stays on Irit's list with "קביעת יום צילום"
      // (the date is asked for until the shoot day is behind the client: 19).
      { key: 'p11.calendar', label: 'יום הצילום הוכנס ליומן של כולם', requiresFields: ['shoot_type', 'shoot_at'], setHere: { unless: 'p19', keep: ['shoot_at'] }, retired: 13 },
      // v13: no checkboxes. While the shoot has no date, Irit has this one line ("לקבוע ל<לקוח> יום צילום",
      // with "1 מתוך 2" when the package has more days: app/shoot-plan.js), closed by the date itself.
      { key: 'p11.date', label: 'לקבוע יום צילום', optional: true, auto: true, requiresFields: ['shoot_at'], setHere: { unless: 'p19' } },
    ],
  },
  {
    id: 'p11b', round: true, num: '11ב', phase: 'onboarding', title: 'יום צילום עם נטלי: מאפרת והסעה', owners: ['lior'], retired: 12,
    sla: 'מיד לאחר שנסגר תאריך יום הצילום עם נטלי',
    when: isStar, start: { from: 'p11' }, due: { from: 'p11' },
    what: 'יום צילום עם נטלי לא נחשב סגור עד שגם המאפרת וגם ההסעה סודרו.',
    items: [
      { key: 'p11b.makeup', label: 'מאפרת תואמה, מגיעה לבית של נטלי' },
      { key: 'p11b.ride', label: 'הסעה של נטלי לבית העסק וחזרה סודרה' },
    ],
  },
  {
    id: 'p04', num: '4', phase: 'onboarding', title: 'ביצוע פגישת אפיון', owners: characterizer,
    sla: 'עד שעתיים, עד "האפיון הסתיים". את הטופס ממלאים בפגישה, בלי שעון אחריה',
    // Two hours from the meeting until "the characterization ended" is marked (with its 4
    // short fields, decision 12). The form is filled in the meeting (the owner, 26.10.2026):
    // from the mark on, process 4 has no clock at all (`stopsAt`, clientState).
    start: { from: 'char' }, due: { from: 'char', hours: 2, stopsAt: 'p04.ended' },
    what: 'מגיעים פיזית לעסק ועוברים עם הלקוח על כל המידע הנדרש לעבודה. בסיום הפגישה האפיון נשמר במערכת.',
    items: [
      { key: 'p04.address', label: 'כתובת מלאה של העסק' },
      { key: 'p04.phone', label: 'מספר טלפון תקין' },
      { key: 'p04.services', label: 'שירותים ומוצרים' },
      { key: 'p04.audiences', label: 'קהלי יעד' },
      { key: 'p04.advantages', label: 'יתרונות העסק' },
      { key: 'p04.goals', label: 'מטרות השיווק' },
      { key: 'p04.offers', label: 'מבצעים ומחירים' },
      { key: 'p04.content', label: 'צרכים לתוכן' },
      { key: 'p04.graphics', label: 'צרכים לגרפיקה' },
      { key: 'p04.campaigns', label: 'צרכים לקמפיינים' },
      { key: 'p04.special', label: 'דגשים מיוחדים' },
      { key: 'p04.saved', label: 'האפיון נשמר במערכת בצורה מלאה וברורה' },
      { key: 'p04.followup', label: 'עירית וידאה שהאפיון התקיים ונשמר ושאין מידע שחסר להמשך (חוסר: לליאור)', owners: ['irit'], retired: 13 },
      { key: 'p04.tasks', label: 'עירית וידאה שנפתחו כל המשימות שצריכות להתחיל אחרי האפיון', owners: ['irit'], retired: 13 },
    ],
  },
  {
    id: 'p05', num: '5', phase: 'onboarding', title: 'לקיחת גישות לרשתות', owners: accessOwners,
    ownerNote: 'אנה ונדיה (מי שהלקוח אצלה, ואם אין, אנה): מקבלות מהלקוח את הגישות לכל הרשתות. אין רשתות: משימה להן לפתוח.',
    sla: 'מיד במהלך או מיד לאחר פגישת האפיון',
    start: { from: 'char' }, due: { from: 'charEnd' },
    what: 'מקבלים מהלקוח גישה לכל הרשתות הרלוונטיות ולוקחים גם את חומרי המותג.',
    rule: 'כל גישה תקינה נכנסת מיד לכספת הגישות במערכת. אין להשאיר גישות רק בוואטסאפ, בהודעות פרטיות או אצל אחד העובדים.',
    needs: ['characterizer', 'has_logo'],
    items: [
      // v14 (Ofir: "לאחד"): one mark for the characterizer. The seven below it are retired; the system
      // still writes some of them (the vault, the client's form, the characterization form's materials),
      // and when all of them are resolved this one is passed by them.
      { key: 'p05.got', label: 'התקבלו הגישות והחומרים', passedIf: { all: ['p05.access', 'p05.allnets', 'p05.logo', 'p05.colors', 'p05.photos', 'p05.videos'] } },
      { key: 'p05.access', label: 'התקבלה גישה לכל הרשתות הרלוונטיות', retired: 14 },
      { key: 'p05.vault', label: 'כל הגישות הוכנסו לכספת הגישות במערכת', owners: ['irit'], retired: 13 },
      // v8: one login saved is not "every network". The system does not hold the list of
      // the client's networks, so it asks: the card names what was saved (the note of
      // p05.access) and "אין עוד" closes it. The client's own form closes it by itself.
      { key: 'p05.allnets', label: 'אין ללקוח עוד רשתות שחסרה להן גישה', requires: ['p05.access'], noBulk: true, word: 'אין עוד', retired: 14 },
      { key: 'p05.logo', label: 'לוגו', retired: 14 },
      { key: 'p05.colors', label: 'צבעי מותג', retired: 14 },
      { key: 'p05.photos', label: 'תמונות', retired: 14 },
      { key: 'p05.videos', label: 'סרטונים קיימים', retired: 14 },
      { key: 'p05.menu', label: 'תפריט או מחירון', optional: true, retired: 14 },
      // v10: not ticked while the client's files hold no logo (app/mark-guards.js).
      { key: 'p05.newlogo', label: 'עילאי הכין לוגו חדש (אין ללקוח לוגו)', owners: ['ilai'], when: (c) => c.has_logo === false, guard: 'logoFile' },
    ],
  },
  {
    id: 'p05b', num: '5ב', phase: 'onboarding', title: 'קישור ללקוח למילוי פרטי הכניסה לרשתות', owners: ['irit'],
    sla: 'עד 30 דקות עבודה מסיום פגישת האפיון',
    // v8: only Irit sends it, and the client's logins depend on it. Done by itself when
    // the client filled the form (the database marks it; migration 20261022100000).
    start: { from: 'charEnd' }, due: { from: 'charEnd', minutes: 30 },
    link: 'access',
    what: 'שולחים ללקוח את הקישור לטופס שבו הוא ממלא בעצמו את פרטי הכניסה לרשתות שלו. הפרטים נכנסים ישר לכספת.',
    items: [
      { key: 'p05b.sent', label: 'לשלוח ללקוח קישור למילוי פרטי הכניסה לרשתות', noBulk: true },
    ],
  },
  {
    // The client's characterizer's, Amit or Ofir (pagesOwnerOf; Amit since 15.11.2026, as Noam from 1.11 until she left on 10.11.2026).
    // Before that the whole process was Ofir's (the owner, 28.10.2026: "להוריד מעילאי את כל עניין הגישות
    // לרשתות, זה צריך לעבור לאופיר"): checking every login, opening the networks the client has
    // not got, setting the pages up and Metricool (his since v11). Lior keeps the broken logins.
    // Ilai keeps his read of the vault: he still posts the graphics to the networks (7ב, 23ב).
    // Who owns an item needs no new protocol version (app/protocol-versions.js).
    // v16 (30.12.2026): Anna's and Nadia's, the accesses and the connections (withAccess).
    id: 'p06', num: '6', phase: 'onboarding', title: 'בדיקת הגישות וסידור הרשתות', owners: (c) => withAccess(c),
    sla: 'עד 30 דקות מרגע קבלת הגישות',
    // v14: from the access (the vault, the client's form) or the characterizer's one mark of 5, whichever came first.
    start: { from: 'item:p05.access|p05.got' }, due: { from: 'item:p05.access|p05.got', minutes: 30 },
    what: 'בודקים שכל שם משתמש וסיסמה עובדים. גישה לא תקינה: מתקשרים ללקוח ומאפסים או משחזרים איתו. אין עמודים: פותחים עמודים חדשים באותו חלון זמן.',
    items: [
      // v14 (Ofir: "לאחד"): one mark for the nine below it (retired); all of them done passes it.
      { key: 'p06.ok', label: 'הגישות נבדקו, הרשתות סודרו וחוברו ל־Metricool', passedIf: { all: ['p06.verified', 'p06.name', 'p06.bio', 'p06.details', 'p06.phone', 'p06.address', 'p06.look', 'p06.metricool'] } },
      { key: 'p06.verified', label: 'כל שמות המשתמש והסיסמאות נבדקו ועובדים', retired: 14 },
      { key: 'p06.recovered', label: 'גישות לא תקינות אופסו או שוחזרו עם הלקוח והוכנסו לכספת', owners: ['lior'], optional: true, retired: 12 },
      { key: 'p06.newpages', label: 'נפתחו רשתות חדשות (אם לא היו) והגישות הוכנסו לכספת', optional: true, retired: 14 },
      { key: 'p06.name', label: 'שם העמוד סודר', retired: 14 },
      { key: 'p06.bio', label: 'Bio נכתב או תוקן', retired: 14 },
      { key: 'p06.details', label: 'פרטי העסק עודכנו', retired: 14 },
      { key: 'p06.phone', label: 'הטלפון נבדק', retired: 14 },
      { key: 'p06.address', label: 'הכתובת נבדקה', retired: 14 },
      { key: 'p06.look', label: 'נראות העמוד סודרה', retired: 14 },
      // v11: Ofir's, right after he took the accesses (5); since 28.10.2026 the whole process was his, the characterizer's (Noam or Ofir) since 1.11.2026.
      { key: 'p06.metricool', label: 'כל הרשתות חוברו ל־Metricool', retired: 14 },
    ],
  },
  {
    id: 'p07', num: '7', phase: 'parallel', title: 'הכנת 9 גרפיקות ראשונות', owners: ['ilai'],
    sla: 'עד שעתיים לאחר האפיון',
    // v9: Ofir alone checks them, on the fast ladder, from the moment Ilai hands them over
    // (and again after each fix). Irit's sending keeps the two office hours the process
    // had (the written protocol gives it no time), now counted from Ofir's approval.
    start: { from: 'charEnd' },
    due: { from: 'charEnd', hours: 2, afterMark: [{ key: 'p07.made', fast: 'review', qa: 'p07' }, { key: 'p07.ofir', minutes: 120, office: true }] },
    what: 'עילאי מכין 9 גרפיקות לפי האפיון והשפה של העסק. אופיר בודק ומאשר; רק אחרי האישור שלו עירית שולחת אותן ללקוח לאישור. אם הלקוח לא מגיב תוך 10 דקות, עירית מתקשרת אליו.',
    items: [
      // noBulk on the marks that hand finished files on (7, 23, 24, 27): each is pressed
      // where the files are uploaded, never with "mark the whole process".
      { key: 'p07.made', label: '9 גרפיקות הוכנו לפי האפיון ושפת העסק', noBulk: true },
      ...[['spelling', 'כתיב'], ['phone', 'טלפון'], ['address', 'כתובת'], ['logo', 'לוגו'], ['details', 'פרטי העסק'], ['wording', 'ניסוחים'], ['design', 'עיצוב']]
        .map(([k, l]) => ({ key: `p07.r.${k}`, label: `אופיר בדק: ${l}`, owners: ['ofir'], requires: ['p07.made'] })),
      // v9: his approval, as 23 has (p23.ofir). Nothing is sent to the client before it.
      // `passedIf`: for every client, of whatever version (the owner wants one way of working), so
      // it is not a "new in the protocol" item. Where the graphics were already sent before
      // it existed, nobody is asked for it (clientState: withoutPassed).
      { key: 'p07.ofir', label: 'אופיר אישר את הגרפיקות (תיקון: משימה לעילאי)', owners: ['ofir'], passedIf: 'p07.sent', requires: ['p07.r.spelling', 'p07.r.phone', 'p07.r.address', 'p07.r.logo', 'p07.r.details', 'p07.r.wording', 'p07.r.design'] },
      { key: 'p07.sent', label: 'נשלחו ללקוח לאישור', owners: ['irit'], requires: ['p07.ofir'] },
      { key: 'p07.call', label: 'הלקוח לא הגיב תוך 10 דקות ועירית התקשרה', owners: ['irit'], optional: true, retired: 13 },
      { key: 'p07.approved', label: 'הלקוח אישר את הגרפיקות', owners: ['irit'], requires: ['p07.sent'], noBulk: true },
    ],
  },
  {
    id: 'p07a', num: '7א', phase: 'parallel', title: 'קישור ללקוח לדף הסטטוס', owners: ['irit'], retired: 13,
    sla: 'עד 30 דקות עבודה מרגע שאופיר אישר את 9 הגרפיקות',
    // v8: without this link the client cannot approve graphics, scripts or videos.
    // v9: it opens with Ofir's approval, when there is something to show the client.
    start: { from: 'item:p07.ofir' }, due: { from: 'item:p07.ofir', minutes: 30 },
    link: 'status',
    what: 'שולחים ללקוח את הקישור לדף הסטטוס שלו. שם הוא רואה איפה הדברים עומדים ומאשר גרפיקות, תסריטים וסרטונים.',
    items: [
      { key: 'p07a.sent', label: 'לשלוח ללקוח קישור לדף הסטטוס', noBulk: true },
    ],
  },
  {
    id: 'p07b', num: '7ב', phase: 'parallel', title: 'העלאת 9 הגרפיקות שאושרו לרשתות', owners: ['ilai'],
    sla: 'עד 30 דקות עבודה מאישור הלקוח',
    // v6: the client approved (the status page, or Irit marked "אושר"): Ilai posts them.
    start: { from: 'item:p07.approved' }, due: { from: 'item:p07.approved', minutes: 30 },
    what: 'הלקוח אישר את 9 הגרפיקות הראשונות. עילאי מעלה אותן לרשתות של הלקוח.',
    items: [
      { key: 'p07b.posted', label: '9 הגרפיקות שאושרו הועלו לרשתות' },
    ],
  },
  {
    // v14 (Ofir: "לאחד"): 8 and 8ב are one mark, here; 8ב left. The upload is part of the two hours.
    // v16 (30.12.2026): Amit's, page design only ("עיצוב עמודים" in the management table).
    id: 'p08', num: '8', phase: 'parallel', title: 'הכנת Highlights', owners: ['amit'],
    sla: 'עד שעתיים לאחר האפיון, במקביל לגרפיקות',
    start: { from: 'charEnd' }, due: { from: 'charEnd', hours: 2 },
    what: 'עמית מכינה עד 4 Highlights לפי העסק והמידע מפגישת האפיון, ומעלה אותם לעמודי הלקוח ברשתות.',
    items: [
      { key: 'p08.ok', label: 'ה־Highlights הוכנו והועלו לרשתות', passedIf: { all: ['p08.done', 'p08.saved', 'p08b.posted'] } },
      { key: 'p08.done', label: 'הוכנו עד 4 Highlights לפי השירותים, המוצרים ושפת העסק', retired: 14 },
      { key: 'p08.saved', label: 'ה־Highlights נשמרו במקום המסודר של הלקוח ומוכנים לעמוד', retired: 14 },
    ],
  },
  {
    id: 'p08b', num: '8ב', phase: 'parallel', title: 'העלאת ה־Highlights לרשתות', owners: ['amit'], retired: 14, // v16: the Highlights are Amit's (8)
    sla: 'עד 30 דקות עבודה מרגע שה־Highlights הוכנו',
    // v7: the Highlights are ready (process 8 complete: prepared and saved): Ofir uploaded them; since 1.11.2026 the characterizer (Noam or Ofir).
    start: { from: 'p08' }, due: { from: 'p08', minutes: 30 },
    what: 'אחרי שה־Highlights מוכנים, אופיר מעלה אותם לעמודי הלקוח ומסמן. חצי שעה מרגע שהוכנו.',
    items: [
      { key: 'p08b.posted', label: 'ה־Highlights הועלו לעמודי הלקוח ברשתות' },
    ],
  },
  {
    id: 'p09', num: '9', phase: 'parallel', title: 'פתיחת גאנט שנתי', owners: ['ilai'],
    // No clock (the owner, 11.11.2026: "שיקבל התראה בלי זמן"): Ilai hears when the characterization
    // ends, and the step waits for him without a deadline or "באיחור".
    sla: 'בלי זמן קצוב: עילאי מקבל התראה כשהאפיון מסתיים',
    start: { from: 'charEnd' },
    what: 'עילאי פותח את גאנט התוכן של הלקוח במערכת. בשלב זה מכינים רק את המבנה; הסרטונים נוספים אחרי העריכה.',
    items: [
      // v13: one item (the same key, so a gantt already opened stays done); its seven columns left.
      { key: 'p09.file', label: 'נפתח גאנט שנתי ללקוח במערכת' },
      ...[['name', 'שם הלקוח'], ['months', 'כל חודשי השנה'], ['num', 'מספר סרטון'], ['link', 'קישור לסרטון'], ['day', 'יום'], ['date', 'תאריך'], ['time', 'שעה']]
        .map(([k, l]) => ({ key: `p09.c.${k}`, label: `בגאנט: ${l}`, retired: 13 })),
    ],
  },
  {
    id: 'p10', num: '10', phase: 'parallel', title: 'סידור Meta ומנהל מודעות', owners: ['lior'], retired: 12,
    sla: 'עד שעתיים לאחר האפיון',
    start: { from: 'charEnd' }, due: { from: 'charEnd', hours: 2 },
    what: 'ליאור בודק שקיימת תשתית פרסום תקינה ב־Meta. אם אין, מקים ומסדר מנהל מודעות במלואו.',
    items: [
      ...[['business', 'חשבון עסקי'], ['ads', 'מנהל מודעות'], ['page', 'עמוד פייסבוק'], ['ig', 'אינסטגרם'], ['links', 'החיבורים הנדרשים לפרסום'], ['perms', 'הרשאות מתאימות']]
        .map(([k, l]) => ({ key: `p10.c.${k}`, label: `נבדק ותקין: ${l}` })),
      { key: 'p10.setup', label: 'הוקם וסודר מה שלא היה קיים', optional: true },
      { key: 'p10.ready', label: 'התשתית מוכנה לקמפיינים' },
    ],
  },
  {
    id: 'p12a', round: true, num: '12א', phase: 'prep', title: 'שיחת דגשים לתוכן', owners: ['lior'], retired: 12,
    sla: 'יום עסקים אחד לאחר פגישת האפיון',
    start: { from: 'charEnd' }, due: { from: 'char', businessDays: 1 },
    what: 'ליאור עובר לעומק על האפיון ומתקשר ללקוח לשיחת דגשים, כדי לדעת בדיוק אילו מסרים נכנסים לתוכן של יום הצילום.',
    items: [
      { key: 'p12a.read', label: 'האפיון נקרא לעומק' },
      { key: 'p12a.call', label: 'בוצעה שיחת דגשים עם הלקוח' },
      ...[['services', 'אילו שירותים הכי חשוב לקדם'], ['products', 'אילו מוצרים חשוב להציג'], ['messages', 'אילו מסרים חייבים להופיע'], ['dont', 'דברים שאסור להגיד'],
        ['offers', 'מבצעים ומחירים'], ['faq', 'שאלות נפוצות של לקוחות'], ['topics', 'נושאים שהלקוח רוצה בסרטונים'], ['objections', 'התנגדויות שחוזרות אצל לקוחות'],
        ['advantages', 'יתרונות מרכזיים של העסק'], ['focus', 'שירותים או מוצרים שצריך לתת להם יותר דגש']]
        .map(([k, l]) => ({ key: `p12a.t.${k}`, label: `נלקח מהלקוח: ${l}` })),
    ],
  },
  {
    id: 'p12', round: true, num: '12', phase: 'prep', title: 'כתיבת התסריטים ליום הצילום', owners: ['lior'],
    sla: 'עד סוף יום העסקים השני מפגישת האפיון, כדי שהזום ייכנס ביום השלישי',
    start: { from: 'charEnd' }, due: { from: 'char', businessDays: 2 }, // decision 14
    what: 'ליאור כותב את כל התסריטים בקובץ Google Docs אחד ומדביק את הקישור בכרטיס הלקוח (״קובץ התסריטים״). ברגע שהקישור נשמר, הפריט נסגר לבד.',
    guidance: {
      natali: 'יום עם נטלי: הפניות ברורות לצופה, ראיונות עם הלקוח, סרטוני הסברה, היכרות עם העסק והמקום, הצגת השירותים, מיני־סצנות ותוכן מקצועי ומדויק. מסודר, ברור ומניע לפעולה; פחות קומדיה מוגזמת.',
      dms: 'יום עם דניס, מישל וסמיון: סרטונים מצחיקים, רעיונות משוגעים, תוכן ויראלי, סצנות באנרגיה גבוהה וסיטואציות, וגם הסברה, היכרות וראיונות. גם תוכן מצחיק חייב להיות קשור לעסק ולמסר שהלקוח רוצה להעביר.',
    },
    items: [
      { key: 'p12.scripts', label: 'התסריטים הוכנו לפי החבילה (תסריט לכל סרטון), הדגשים והמשפיענים', requires: ['p12a.call'], retired: 12 },
      { key: 'p12.numbered', label: 'לכל סרטון מספר ברור, כדי לסמן אותו ביום הצילום', retired: 12 },
      { key: 'p12.docs', label: 'התסריטים מסודרים בעמוד התסריטים במערכת, לפי סדר הצילום', guard: 'scripts', retired: 12 },
      // v12: the one item. It closes by itself once the link is saved (app/lior-four.js; the database
      // too, 20261126100000_lior_four.sql); "סיימתי" without a saved link points at the field.
      // Not asked where the scripts were already on the scripts page before it existed (`passedIf`).
      { key: 'p12.link', label: 'הקישור לקובץ התסריטים (Google Docs) נשמר בכרטיס הלקוח', form: 'scriptsDoc', passedIf: 'p12.docs' },
    ],
  },
  {
    id: 'p13', round: true, num: '13', phase: 'prep', title: 'שיחת Zoom לאישור התוכן', owners: ['lior'],
    sla: 'ביום העסקים השלישי לאחר פגישת האפיון, ללא הגבלת משך עד שהלקוח מאשר',
    // v10: fixes that remained after the Zoom are a real item once Lior says so (the mark
    // p13.left, 'done': "נשארו תיקונים"; 'na': "אין תיקונים"), due at the end of the next
    // business day after he said it (Lior's written protocol, step 7).
    // v12: one item, done or not. The fixes after it (p13.left, p13.fixes) left with p13.approved.
    start: { from: 'p12' }, due: { from: 'char', businessDays: 3 },
    what: 'שיחת Zoom מוקלטת: עוברים על התסריטים, מסבירים את הרעיונות, מקבלים הערות ומשנים ניסוחים, עד שיש אישור ברור. הגרסה הסופית היא זו שבקובץ התסריטים.',
    rule: 'לא מגיעים ליום צילום עם תוכן שלא עבר אישור לקוח.',
    items: [
      { key: 'p13.zoom', label: 'התקיימה שיחת Zoom מוקלטת' },
      { key: 'p13.approved', label: 'הלקוח אישר את התסריטים', requires: ['p13.zoom'], noBulk: true, retired: 12 },
      { key: 'p13.fixes', label: 'תיקונים שנשארו אחרי הזום בוצעו ועודכנו בעמוד התסריטים (עד יום עסקים אחד)', optional: true, neededIf: 'p13.left', retired: 12 },
    ],
  },
  {
    id: 'p14', round: true, num: '14', phase: 'prep', title: 'Follow-up עד יום הצילום', owners: ['irit'],
    sla: 'עד יום הצילום',
    // v8: daily and light. One answer per client on every working day until the shoot
    // day: "הכול תקין", or which of the eight topics is stuck (then Lior is told). The
    // answer is the mark p14.day (note JSON, app/shoot-prep.js); it counts for its day.
    // The eight topics stay as they were (the system still closes a clear one by itself);
    // nobody ticks them one by one.
    // v13 (9.11.2026): the daily answer (p14.day) and six of its topics left; it is no longer asked
    // every day. Its two topics stay in the card, and the system closes each when it is clear. It has no
    // required item, so it holds its station until the shoot day (`until`; clientState), as the daily did.
    until: 'shoot',
    start: { from: 'charEnd' },
    what: 'שני נושאים עד יום הצילום: התסריטים ויום הצילום. המערכת סוגרת כל אחד מהם לבד כשהוא ברור.',
    items: [
      { key: 'p14.day', label: 'מעקב היום: הכול תקין, או מה תקוע', recurring: 'daily', retired: 13 },
      { key: 'p14.approvals', label: 'אישורי לקוח', optional: true, topic: true, retired: 13 },
      { key: 'p14.scripts', label: 'תסריטים', optional: true, topic: true },
      { key: 'p14.graphics', label: 'גרפיקות', optional: true, topic: true, retired: 13 },
      // Access is not the shoot day's (the owner, 5.11.2026): it stays in its own processes (5, 6).
      { key: 'p14.access', label: 'גישות', optional: true, topic: true, retired: 12 },
      { key: 'p14.shootday', label: 'יום צילום', optional: true, topic: true },
      { key: 'p14.team', label: 'משימות צוות', optional: true, topic: true, retired: 13 },
      { key: 'p14.missing', label: 'חוסרים מהלקוח', optional: true, topic: true, retired: 13 },
      { key: 'p14.delays', label: 'אין עיכוב מצד אחד העובדים (אם יש: מתועד ועודכן ליאור)', optional: true, topic: true, retired: 13 },
    ],
  },
  {
    // v12 (the owner, 3.11.2026): Lior's form before a shoot day, in the client card. Its id is 36
    // because the database's item keys take no letter past ב; it is shown as 11ג. The form writes
    // the shoot's own fields (shoot_at, the address, the shoot type, or the photographer of a day
    // without influencers; a round's entry for a round: app/lior-four.js preShootPatch) and closes
    // its one item when they are all there. No deadline: it is on Lior's list until it is filled,
    // and it is history once an editor was assigned (`passedIf`), as for a shoot that took place
    // before it existed (the migration's history).
    id: 'p36', round: true, num: '11ג', phase: 'prep', title: 'טופס מקדים ליום צילום', owners: ['lior'],
    sla: 'לפני יום הצילום',
    start: { from: 'charEnd' }, // after the characterization, as the scripts and the Zoom
    what: 'ממלאים בכרטיס הלקוח: תאריך ושעה, כתובת, מי מצלם (אלי, אלא אם נבחר אחר), ואם יש משפיענים: אילו. הפרטים נשמרים ביום הצילום של הלקוח.',
    items: [
      { key: 'p36.form', label: 'הטופס המקדים מולא: מועד, כתובת, צלם ומשפיענים', form: 'preShoot', passedIf: 'p22a.assigned' },
    ],
  },
  {
    id: 'p15', round: true, num: '15', phase: 'eve', title: 'תזכורת לצוות וללקוח', owners: ['lior'], retired: 12,
    ownerNote: 'ליאור שולח את התזכורות; עירית בודקת באותה שעה שזה בוצע, ומעדכנת את ליאור מיד אם יש בעיה.',
    sla: 'יום לפני הצילום, בסביבות 11:00',
    start: { from: 'shoot', prevBusinessDay: true, at: '00:00' }, due: { from: 'shoot', prevBusinessDay: true, at: '11:00' },
    what: 'שולחים תזכורת ומוודאים שלכולם יש שעה, כתובת, תוכן מאושר ופרטי יום הצילום. בנוסף, שיחת הסבר עם הלקוח על מהלך היום ומה להכין.',
    items: [
      { key: 'p15.influencers', label: 'נשלחה תזכורת למשפיענים', when: withInfluencers },
      { key: 'p15.client', label: 'נשלחה תזכורת ללקוח' },
      { key: 'p15.crew', label: 'נשלחה תזכורת לצוות יום הצילום' },
      ...[['time', 'שעה'], ['address', 'כתובת'], ['content', 'תוכן מאושר'], ['details', 'פרטי יום הצילום']]
        .map(([k, l]) => ({ key: `p15.d.${k}`, label: `לכולם יש: ${l}` })),
      { key: 'p15.explain', label: 'בוצעה שיחת הסבר עם הלקוח' },
      { key: 'p15.natali.makeup', label: 'המאפרת אישרה הגעה לבית של נטלי', owners: ['lior'], when: isStar },
      { key: 'p15.natali.ride', label: 'ההסעה של נטלי סגורה ומאושרת', owners: ['lior'], when: isStar },
      { key: 'p15.irit', label: 'עירית וידאה שהתזכורות נשלחו, שהלקוח זוכר ושאין משימה פתוחה שתפגע ביום הצילום', owners: ['irit'] },
    ],
  },
  {
    id: 'p16', round: true, num: '16', phase: 'eve', title: 'תדרוך הצלם והכנת יום הצילום', owners: ['lior'], retired: 12,
    sla: 'בערב שלפני יום הצילום',
    start: { from: 'shoot', prevBusinessDay: true, at: '00:00' }, due: { from: 'shoot', days: 0, at: '00:00' },
    items: [
      { key: 'p16.photographer', label: 'הצלם קיבל את פרטי יום הצילום' },
      { key: 'p16.plan', label: 'עברנו עם הצלם על תוכנית היום' },
      { key: 'p16.early', label: 'הצלם יודע להגיע שעה לפני המשפיענים', when: withInfluencers },
      { key: 'p16.drive', label: 'הכונן מוכן' },
      { key: 'p16.content', label: 'התסריטים הסופיים מוכנים ומאושרים' },
      { key: 'p16.open', label: 'אין משימה פתוחה שעלולה לעצור את יום הצילום' },
    ],
  },
  {
    id: 'p17', round: true, num: '17', phase: 'shoot', title: 'הגעה מוקדמת והכנת המקום', owners: ['lior'], retired: 12,
    ownerNote: 'ליאור והצלם. מנהל יום הצילום: ליאור בלבד.',
    sla: 'שעה לפני הגעת המשפיענים',
    start: { from: 'shoot', hours: -1 }, due: { from: 'shoot' },
    items: [
      { key: 'p17.handdrive', label: 'הכונן נמסר לצלם' },
      { key: 'p17.plan', label: 'עברנו על תוכנית היום' },
      { key: 'p17.place', label: 'העסק סודר' },
      { key: 'p17.client', label: 'הלקוח הוכן' },
      { key: 'p17.order', label: 'עברנו על סדר התסריטים' },
      { key: 'p17.zones', label: 'הוכנו אזורי צילום' },
      { key: 'p17.brief', label: 'הצלם תודרך' },
      { key: 'p17.broll', label: 'הצלם התחיל מיד לצלם B-Roll; כל ה־B-Roll המרכזי צולם עד הגעת המשפיענים', when: withInfluencers },
    ],
  },
  {
    id: 'p17b', round: true, num: '17ב', phase: 'shoot', title: 'הצלם: הגעה, ציוד ובי־רול לפני המשפיענים', owners: ['eli'], retired: 15,
    sla: 'שעה לפני הגעת המשפיענים',
    // Eli's steps only when he films the day (a day without influencers with Eliel: none).
    when: eliOnDay,
    start: { from: 'shoot', hours: -1 }, due: { from: 'shoot' },
    what: 'הצלם מגיע שעה לפני המשפיענים בעיקר כדי לסיים את כל הבי־רול של העסק לפני שהם מגיעים, כך שכשהם מגיעים מתחילים מיד בסרטונים. ההתארגנות מהירה, כדי להשאיר את רוב השעה לבי־רול.',
    rule: 'לא משאירים את הבי־רול הכללי של העסק לזמן שבו המשפיענים כבר במקום. בי־רול נקודתי שקשור למשפיען או לסצנה מסוימת אפשר להשלים במהלך היום.',
    items: [
      { key: 'p17b.arrived', label: 'הגעתי שעה לפני המשפיענים', variant: (c) => (isSolo(c) ? { label: 'הגעתי בשעת הצילום' } : null), retired: 13 },
      { key: 'p17b.drive', label: 'קיבלתי את הכונן מליאור (באחריותי עד סוף היום)' },
      { key: 'p17b.gear', label: 'נבדקו מצלמות, סוללות, כרטיסי זיכרון, מיקרופונים ותאורה' },
      { key: 'p17b.zones', label: 'עברתי עם ליאור על אזורי הצילום: זוויות, תאורה וסאונד, רקע נקי ובלי דברים מיותרים בפריים', retired: 13 },
      { key: 'p17b.broll', label: 'כל הבי־רול המרכזי של העסק צולם לפני הגעת המשפיענים: המקום, חזית ופנים, מוצרים, שירותים, עובדים, שילוט, אווירה ותהליכי עבודה', when: withInfluencers },
      { key: 'p17b.variety', label: 'הבי־רול מגוון: תקריבים וצילומים רחבים, זוויות ומוצרים שונים, מספיק אפשרויות לעורכים', retired: 13 },
    ],
  },
  {
    id: 'p18', round: true, num: '18', phase: 'shoot', title: 'ניהול יום הצילום והתסריטים', owners: ['lior'], retired: 12,
    sla: 'לאורך כל יום הצילום',
    start: { from: 'shoot' }, due: { from: 'shoot', days: 0, at: '23:59' },
    what: 'ליאור מנהל את סדר היום ומחזיק את התסריטים: מסביר מה מצלמים, שומר על המסר, מקדם את הצוות בזמן ופותר בעיות. כל סרטון שצולם מסומן במונה של יום הצילום במערכת.',
    rule: 'אסור לסיים יום צילום לפני שצולמה כל כמות הסרטונים שהלקוח צריך לקבל.',
    items: [
      { key: 'p18.order', label: 'עבדנו לפי סדר התסריטים וסימנו כל סרטון שצולם במונה של יום הצילום' },
      { key: 'p18.all', label: 'צולמה כל כמות הסרטונים שהלקוח צריך לקבל' },
    ],
  },
  {
    id: 'p18b', round: true, num: '18ב', phase: 'shoot', title: 'הצלם: צילום הסרטונים לפי הסדר', owners: ['eli'], retired: 15,
    sla: 'לאורך כל יום הצילום',
    when: eliOnDay,
    start: { from: 'shoot' }, due: { from: 'shoot', days: 0, at: '23:59' },
    what: 'ליאור מנהל את יום הצילום. הצלם עובד לפי סדר הסרטונים והתסריטים שליאור מגדיר, ובכל סרטון מוודא: תמונה חדה, פריים נכון, תאורה, סאונד ומיקרופון תקינים, בלי רעשי רקע חריגים, המצולם במקום הנכון והשוט מתאים לסוג הסרטון.',
    rule: 'אם יש תקלה, לא ממשיכים לסרטון הבא בלי לפתור אותה. לא מחכים לסוף היום כדי להבין איזה קובץ שייך לאיזה סרטון.',
    items: [
      { key: 'p18b.order', label: 'צילמתי לפי סדר התסריטים של ליאור' },
      { key: 'p18b.quality', label: 'בכל סרטון נבדקו חדות, פריים, תאורה, סאונד ומיקרופון' },
      { key: 'p18b.numbered', label: 'לכל חומר ברור לאיזה מספר סרטון הוא שייך; גרסאות של אותו סרטון שמורות יחד' },
    ],
  },
  {
    id: 'p19', round: true, num: '19', phase: 'shoot', title: 'סיום יום צילום', owners: ['lior'], retired: 12,
    sla: 'מיד בסיום הצילום ולפני שהצוות עוזב',
    start: { from: 'shoot' }, due: { from: 'shoot', days: 0, at: '23:59' },
    rule: 'ליאור לא עוזב יום צילום בלי הכונן, בלי סרטון המלצה ובלי בדיקה שכל החומרים בכונן.',
    items: [
      { key: 'p19.all', label: 'כל הסרטונים צולמו וסומנו' },
      // A day without influencers (25.10.2026): the testimonial can still be marked, and is not required.
      { key: 'p19.testimonial', label: 'צולם סרטון המלצה של הלקוח עם המשפיענים (חובה)', variant: (c) => (isSolo(c) ? { label: 'צולם סרטון המלצה של הלקוח (לא חובה ביום בלי משפיענים)', optional: true } : null) },
      { key: 'p19.drive', label: 'כל חומרי הצילום נמצאים בכונן, והכונן מסודר' },
      // With Eliel (no account), Lior's own confirmation is the whole handoff: "הכונן אצלי".
      { key: 'p19.took', label: 'הכונן חזר לליאור מהצלם', variant: (c) => (eliFilms(c) ? null : { label: 'הכונן אצל ליאור (הצלם אליאל, בלי חשבון במערכת)' }) },
    ],
  },
  {
    id: 'p19b', round: true, num: '19ב', phase: 'shoot', title: 'הצלם: יום הצילום', owners: ['eli'],
    sla: 'בלי זמן קצוב: אלי מסמן מתי שנוח לו',
    // v15 (the owner, 27.12.2026): two marks, and only the days from ELI_SIMPLE.from on.
    // No due (the owner, 27.12): the marks stay open, never late.
    when: eliNewDay,
    start: { from: 'shoot' },
    what: 'אלי מצלם את יום הצילום ומעלה את כל החומרים לתיקיית הדרייב של הלקוח. יום צילום שהוא לא נמצא בו: מסמן ״אני לא ביום הצילום הזה״, ועירית מקבלת הודעה.',
    items: [
      { key: 'p19b.shot', label: 'בוצע יום צילום', passedIf: [ELI_ABSENT] },
      { key: 'p19b.drive', label: 'חומרים הועלו לדרייב', passedIf: [ELI_ABSENT] },
      // Not a step: it says the day is not his, and the two above are then not asked (`passedIf`).
      { key: ELI_ABSENT, label: 'אלי לא ביום הצילום הזה', optional: true },
      // Until v15: the drive, sorted and handed to Lior on the spot. Their marks stay in the history.
      { key: 'p19b.folders', label: 'בכונן תיקיית בי־רול ותיקיית סרטונים, וכל סרטון במספר שלו לפי התסריטים', retired: 15 },
      { key: 'p19b.complete', label: 'כל הסרטונים וכל הבי־רול בכונן, בלי קבצים חסרים', retired: 13 },
      { key: 'p19b.opens', label: 'הקבצים נפתחים תקין והמספור תואם לסדר התסריטים', retired: 13 },
      { key: 'p19b.cards', label: 'לא נשאר חומר רק על כרטיסי הזיכרון; שום כרטיס לא פורמט לפני הבדיקה', retired: 13 },
      { key: 'p19b.checked', label: 'כל הסרטונים והבי־רול בכונן, נפתחים תקין, והמספור תואם לתסריטים', passedIf: ['p19b.complete', 'p19b.opens'], retired: 15 },
      { key: 'p19b.handed', label: 'מסרתי את הכונן לליאור, והוא אישר שקיבל', noBulk: true, retired: 15 },
      { key: 'p19b.notes', label: 'עדכנתי את ליאור על בעיה בסרטון או על גרסה או חומר שהעורך צריך לדעת עליהם', optional: true, retired: 13 },
    ],
  },
  {
    id: 'p20', round: true, num: '20', phase: 'shoot', title: 'ניהול יום צילום עם נטלי דדון', owners: ['lior'], retired: 12,
    sla: 'צילום בפועל עד 3 שעות',
    when: isStar, start: { from: 'shoot' }, due: { from: 'shoot', hours: 3 },
    what: 'יום ממוקד לפי התסריטים שאושרו: הפניות לצופה, ראיון עם הלקוח, הסברה, היכרות עם העסק והמקום, הצגת שירותים ומיני־סצנות. מסר ברור, מקצועי ומניע לפעולה, לא קומדיה מוגזמת.',
    items: [
      { key: 'p20.focus', label: 'הצילום התנהל לפי התסריטים המאושרים' },
      { key: 'p20.window', label: 'חלון שלוש השעות לא בוזבז על התארגנויות או נושאים לא קשורים' },
    ],
  },
  {
    id: 'p21', round: true, num: '21', phase: 'shoot', title: 'ניהול יום צילום עם דניס, מישל וסמיון', owners: ['lior'], retired: 12,
    sla: 'צילום בפועל כ־5 שעות, אחרי עד חצי שעה התארגנות',
    when: isDms, start: { from: 'shoot' }, due: { from: 'shoot', minutes: 330 },
    what: 'עם ההגעה: עד חצי שעה להתרענן, לאכול, להתארגן ולקבל תדרוך. רוב התוכן מצחיק, משוגע, אנרגטי וויראלי, ובנוסף הסברה, היכרות עם העסק והשירותים וראיונות עם הלקוח.',
    rule: 'בראיונות ליאור ממקד את דניס, מישל וסמיון בשאלה, במסר ובנושא שהוגדרו בתסריט. ראיון שמתפזר: עוצרים, ממקדים וחוזרים לשאלה.',
    items: [
      { key: 'p21.break', label: 'ניתנה עד חצי שעה להתארגנות ותדרוך, ואז התחלנו' },
      { key: 'p21.fun', label: 'צולם התוכן המצחיק, האנרגטי והוויראלי' },
      { key: 'p21.explain', label: 'צולמו סרטוני הסברה והיכרות עם העסק והשירותים' },
      { key: 'p21.interviews', label: 'צולמו ראיונות עם הלקוח, ממוקדים בשאלות ובמסרים שאושרו' },
    ],
  },
  {
    id: 'p22a', round: true, num: '22א', phase: 'post', title: 'העברה לעריכה ושיוך לעורך', owners: ['ofir'],
    sla: 'בלי זמן קצוב: בכל יום עבודה ב־12:00 אופיר מקבל כמה לקוחות מחכים לשיוך',
    // Ofir alone assigns (v9). No clock on the assignment since 30.10.2026 (the owner): he also
    // chooses the editing time in the dialog, and hears at 12:00 (the rule `assign12`).
    // v12: from the evening of the shoot day itself (it waited for Lior's closing of the day, 19, which left).
    start: { from: 'shoot', days: 0, at: '18:00' },
    what: 'אחרי יום הצילום אופיר בודק את עומס העורכים (מי פנוי, מי מחזיק הרבה לקוחות, אילו משימות פתוחות, מי יעמוד בזמן) ומשייך את הלקוח. מכאן מתחילה ספירת זמני העריכה.',
    needs: ['editor'],
    items: [
      { key: 'p22a.drive', label: 'ליאור החזיר את הכונן', owners: ['lior'], retired: 12 },
      { key: 'p22a.load', label: 'נבדק עומס העורכים: נדיה, יריב, אנה (וניראל, ביום צילום של נטלי)' },
      { key: 'p22a.assigned', label: 'הלקוח שויך לעורך והכונן הועבר אליו', requiresFields: ['editor'] },
      { key: 'p22a.irit', label: 'עירית וידאה שהלקוח הועבר לעורך, מי העורך, ומתי מתחילה ומסתיימת העריכה', owners: ['irit'], requires: ['p22a.assigned'] },
    ],
  },
  {
    id: 'p22', round: true, num: '22', phase: 'post', title: 'עריכת הסרטונים', owners: editorOf,
    ownerNote: 'העורך שאופיר שייך. בצילום של נטלי דדון ניראל מסומנת מראש.',
    sla: 'עד סוף יום העסקים השני מהשיוך: כל הסרטונים ערוכים, בדוקים ואצל אופיר',
    start: { from: 'item:p22a.assigned' }, due: { from: 'item:p22a.assigned', businessDays: 2 },
    what: 'עורכים לפי התסריטים ולפי מה שצולם, בלי לשנות את משמעות הסרטון. יוצרים גיוון בקצב, ב־B-Roll, במעברים, במבנה ובהצגת הטקסטים.',
    rule: 'חסר לוגו, מספר טלפון או חומר: מדווחים מיד לעירית, לליאור או לאופיר (״לא התקבל״ בשורה), לא מגלים בסוף העריכה. אופיר לא אמור למצוא טעויות בסיסיות.',
    items: [
      // v14: "התקבל הכונן" left (the editors: "מיותר"); the editing starts at the assignment (22א).
      { key: 'p22.received', label: 'התקבל הכונן; עודכן שהעריכה התחילה', retired: 14 },
      { key: 'p22.check.footage', label: 'כל חומרי הצילום קיימים' },
      { key: 'p22.check.scripts', label: 'התסריטים וסדר הסרטונים ברורים' },
      { key: 'p22.check.logo', label: 'יש לוגו תקין של העסק', retired: 14 },
      { key: 'p22.check.phone', label: 'יש מספר טלפון תקין של העסק', retired: 14 },
      { key: 'p22.edited', label: 'כל הסרטונים נערכו לפי התסריטים', retired: 14 },
      { key: 'p22.self.spelling', label: 'בדיקה עצמית: אין שגיאות כתיב בכתוביות, כותרות, שמות, טלפונים, מחירים וטקסטים' },
      { key: 'p22.self.broll', label: 'בדיקה עצמית: אותה תבנית B-Roll לא חוזרת ביותר מ־3 סרטונים', retired: 14 },
      { key: 'p22.self.closing', label: 'בדיקה עצמית: סגיר נקי — לוגו, "לפרטים נוספים התקשרו" ומספר הטלפון, בלי תוספות', retired: 14 },
      { key: 'p22.self.complete', label: 'בדיקה עצמית: כל כמות הסרטונים הושלמה ותואמת לתסריטים', retired: 14 },
      // v10: the five critical mistakes, before "מוכן לבדיקה". Not asked of an editing that was
      // already handed to Ofir before they existed (`passedIf`). v14: the editor keeps sound and
      // exposure; stable, angles and export left the editor's self-check (Ofir checks all five, 25).
      ...CRITICAL_MISTAKES.map(([k, , l]) => ({ key: `p22.self.${k}`, label: `בדיקה עצמית: ${l}`, passedIf: 'p24.notify', ...(EDITOR_MISTAKES_RETIRED.includes(k) ? { retired: 14 } : {}) })),
    ],
  },
  {
    id: 'p23', num: '23', phase: 'post', title: 'הכנת יתרת הגרפיקות', owners: ['ilai'],
    sla: 'עד יום עסקים אחד, במקביל לעריכת הסרטונים',
    // v8: each one's clock starts when the work reaches them. Irit's sending has no time
    // in the written protocol, so it keeps the business day the process had.
    // v9: Ofir's check is on the fast ladder (it was an office hour), as in 7.
    start: { from: 'shoot' },
    due: { from: 'shoot', businessDays: 1, afterMark: [{ key: 'p23.made', fast: 'review', qa: 'p23' }, { key: 'p23.ofir', businessDays: 1 }] },
    what: 'משלימים את כל הגרפיקות לפי החבילה (היתרה אחרי 9 הגרפיקות הראשונות). אופיר בודק; אחרי אישורו נשלחות ללקוח. אם הלקוח לא מגיב תוך 10 דקות, עירית מתקשרת.',
    items: [
      { key: 'p23.made', label: 'כל הגרפיקות לפי החבילה הושלמו (היתרה אחרי 9 הראשונות)', noBulk: true, guard: 'graphicsCount' },
      ...[['design', 'העיצוב מתאים לעסק'], ['errors', 'אין טעויות'], ['logo', 'הלוגו נכון'], ['contact', 'הטלפון והכתובת נכונים'],
        ['match', 'המידע תואם לאפיון'], ['pro', 'הגרפיקות ברמה מקצועית'], ['variety', 'אין חזרתיות מוגזמת בין הגרפיקות']]
        .map(([k, l]) => ({ key: `p23.q.${k}`, label: `אופיר בדק: ${l}`, owners: ['ofir'], requires: ['p23.made'] })),
      { key: 'p23.ofir', label: 'אופיר אישר את הגרפיקות (תיקון: משימה לעילאי)', owners: ['ofir'], requires: ['p23.q.design', 'p23.q.errors', 'p23.q.logo', 'p23.q.contact', 'p23.q.match', 'p23.q.pro', 'p23.q.variety'] },
      { key: 'p23.sent', label: 'נשלחו ללקוח', owners: ['irit'], requires: ['p23.ofir'] },
      { key: 'p23.call', label: 'הלקוח לא הגיב תוך 10 דקות ועירית התקשרה', owners: ['irit'], optional: true, retired: 13 },
      // v6: the client's approval, by Irit here or by the client on the status page (same key).
      { key: 'p23.approved', label: 'הלקוח אישר את יתרת הגרפיקות', owners: ['irit'], requires: ['p23.sent'], noBulk: true, optional: true },
    ],
  },
  {
    id: 'p23b', num: '23ב', phase: 'post', title: 'העלאת יתרת הגרפיקות שאושרו לרשתות', owners: ['ilai'],
    sla: 'עד 30 דקות עבודה מאישור הלקוח',
    start: { from: 'item:p23.approved' }, due: { from: 'item:p23.approved', minutes: 30 },
    what: 'הלקוח אישר את יתרת הגרפיקות. עילאי מעלה אותן לרשתות של הלקוח (או מתזמן אותן לפי הגאנט).',
    items: [
      { key: 'p23b.posted', label: 'יתרת הגרפיקות שאושרו הועלו לרשתות או תוזמנו' },
    ],
  },
  {
    id: 'p24', round: true, num: '24', phase: 'post', title: 'העלאה לדרייב והעברה לאופיר', owners: editorOf,
    sla: 'עד סוף יום העסקים השני מהשיוך ("מוכן לבדיקה")',
    start: { from: 'p22' }, due: { from: 'item:p22a.assigned', businessDays: 2 },
    items: [
      // The editor's since 3.11.2026 (was Ofir's, with a task opened at the assignment).
      { key: 'p24.folder', label: 'יש תיקייה מסודרת בדרייב עם שם הלקוח' },
      { key: 'p24.drive', label: 'כל הסרטונים הועלו לדרייב של הלקוח, וכל הקבצים נפתחים' },
      { key: 'p24.dropbox', label: 'התוכן הועלה ל־Dropbox (לפי הצורך)', optional: true, retired: 14 },
      { key: 'p24.notify', label: 'העורך עדכן את אופיר שהלקוח מוכן לבקרה', noBulk: true },
    ],
  },
  {
    id: 'p25', round: true, num: '25', phase: 'post', title: 'בקרת איכות על הסרטונים', owners: ['ofir'],
    sla: 'עד שעה מרגע שהעורך הודיע שהלקוח מוכן',
    start: { from: 'p24' }, due: { from: 'p24', hours: 1 },
    rule: 'רק לאחר אישור אופיר מותר לשלוח את הסרטונים ללקוח. בעיה: התיקון חוזר לעורך כמשימה במערכת.',
    items: [
      ...[['editing', 'העריכה ברמה טובה'], ['errors', 'אין טעויות'], ['clear', 'הסרטונים ברורים'], ['match', 'התוכן תואם למה שצולם'],
        ['pro', 'אין קטעים לא מקצועיים'], ['fit', 'הסרטונים מתאימים ללקוח']]
        .map(([k, l]) => ({ key: `p25.q.${k}`, label: `נבדק: ${l}` })),
      // v10: the five critical mistakes; one that fails goes back to the editor as a return
      // for fixes that names it. Not asked of videos Ofir approved before they existed.
      ...CRITICAL_MISTAKES.map(([k, , , l]) => ({ key: `p25.q.${k}`, label: `נבדק: ${l}`, passedIf: 'p25.approved', mistake: k })),
      { key: 'p25.approved', label: 'אופיר אישר: החומר מוכן לשליחה ללקוח', requires: ['p25.q.editing', 'p25.q.errors', 'p25.q.clear', 'p25.q.match', 'p25.q.pro', 'p25.q.fit', ...CRITICAL_MISTAKES.map(([k]) => `p25.q.${k}`)] },
    ],
  },
  {
    id: 'p26', round: true, num: '26', phase: 'post', title: 'שליחת הסרטונים ללקוח', owners: ['irit'],
    sla: 'מיד לאחר אישור אופיר',
    start: { from: 'p25' }, due: { from: 'p25' },
    items: [
      { key: 'p26.sent', label: 'הסרטונים נשלחו ללקוח לאישור', requires: ['p25.approved'] },
      { key: 'p26.call', label: 'הלקוח לא הגיב תוך 5 דקות ועירית התקשרה לוודא שראה', optional: true, retired: 13 },
    ],
  },
  {
    id: 'p27', round: true, num: '27', phase: 'post', title: 'תיקוני הלקוח וסגירת העריכה', owners: editorOf,
    sla: 'ביום העסקים הרביעי: כל תיקוני הלקוח סגורים והגרסאות הסופיות בדרייב של הלקוח',
    // v10: once the client's notes were recorded (p27.notes: Irit typed them, pressed "הלקוח
    // ביקש תיקון", or the client wrote them on the status page) the deadline is the fix's own,
    // from that moment: the same day when they came by 13:00, else the end of the next
    // business day (`fix`; fixDue in app/protocol-logic.js). Until then: day 4, as before.
    start: { from: 'p26' }, due: { from: 'item:p22a.assigned', businessDays: 4, afterMark: [{ key: 'p27.notes', fix: true }] },
    what: 'ללקוח סבב תיקונים אחד. עירית מקבלת את ההערות, מוודאת שהן ברורות ומתעדת; העורך מתקן, בודק מחדש ומחליף את הקבצים. בסוף הלקוח עובר לעילאי לתזמון ולגאנט.',
    items: [
      { key: 'p27.notes', label: 'הערות הלקוח התקבלו, ברורות ומתועדות', owners: ['irit'], optional: true, retired: 13 },
      // The owner, 10.11.2026: once the client approved the videos (p27.approved) the job left the
      // editor; neither is asked of them then (`passedIf`), and Ilai's "קיבלתי" waits for the approval.
      { key: 'p27.fixes', label: 'כל התיקונים בוצעו ונבדקו מחדש', optional: true, passedIf: 'p27.approved' },
      { key: 'p27.final', label: 'הגרסאות הסופיות בדרייב של הלקוח, בלי גרסאות ישנות שמבלבלות', noBulk: true, passedIf: 'p27.approved' },
      { key: 'p27.approved', label: 'הלקוח אישר את הסרטונים', owners: ['irit'], requires: ['p26.sent'], noBulk: true },
      { key: 'p27.toilai', label: 'עילאי קיבל את הגרסאות הסופיות לתזמון ולגאנט (״קיבלתי״)', owners: ['ilai'], requires: ['p27.final'] },
    ],
  },
  {
    id: 'p28', round: true, num: '28', phase: 'publish', title: 'תזמון שנתי', owners: ['ilai'],
    ownerNote: 'עילאי או מנהל הסושיאל.',
    sla: 'עד שעתיים מרגע שהתוכן מוכן ומאושר',
    start: { from: 'p27' }, due: { from: 'p27', hours: 2 },
    items: [
      { key: 'p28.scheduled', label: 'הסרטונים והגרפיקות תוזמנו מראש לפי הכמות והתדירות בחבילה', guard: 'scheduled', retired: 13 },
      // v13: closed by the system, once, when every content row of the client's Gantt is "תוזמן" or
      // "עלה" (Metricool's sync or Ilai's own mark): app/gantt-auto.js. Ilai has nothing to tick.
      { key: GANTT_READY, label: 'כל התכנים בגאנט תוזמנו (נסגר לבד)', auto: true, passedIf: ['p28.scheduled', 'p29.filled', 'p29.sent'] },
    ],
  },
  {
    id: 'p29', round: true, num: '29', phase: 'publish', title: 'מילוי הגאנט ושליחה ללקוח', owners: ['irit'], // v13: Ilai's full Gantt left (GANTT_READY)
    sla: 'במקביל לתזמון, בתוך אותן שעתיים',
    // v10: Irit's sending has its own clock, 30 office minutes from the moment Ilai marked
    // the Gantt full (the written protocol gives it no time; the same half hour as her
    // other sendings, 5ב and 7א).
    start: { from: 'p27' }, due: { from: 'p27', hours: 2, afterMark: [{ key: 'p29.filled', minutes: 30, office: true }, { key: GANTT_READY, minutes: 30, office: true }] }, // (p29.filled: before v13)
    what: 'על כל תוכן שמתוזמן מעדכנים בגאנט מספר סרטון, קישור, יום, תאריך ושעה, כך שהגאנט והתזמון תמיד תואמים.',
    items: [
      { key: 'p29.filled', label: 'הגאנט מלא ותואם לתזמון בפועל', owners: ['ilai'], guard: 'gantt', retired: 13 },
      // v13: Irit sends it once every content row of the Gantt is scheduled (GANTT_READY, closed by the system).
      { key: 'p29.sent', label: 'הגאנט הועבר ללקוח', owners: ['irit'], requires: [GANTT_READY] },
    ],
  },
  {
    id: 'p29b', round: true, num: '29ב', phase: 'publish', title: 'בדיקה סופית של כל העבודה', owners: ['ilai'], bulkWord: 'סימון הכול',
    sla: 'מיד לאחר סיום התזמון והגאנט; עד סוף יום העסקים שאחריו',
    // v10: the last step of Ilai's chain (his written protocol, step 10). It opens when the
    // Gantt is full and was sent to the client (29 complete); the end of the next business
    // day is a default, a one-line change.
    start: { from: 'p29' }, due: { from: 'p29', businessDays: 1 },
    what: 'לפני שעילאי מסיים את העבודה על הלקוח הוא עובר על 4 הסעיפים. רק אחרי שכולם בוצעו הוא מעדכן שהעבודה שלו על הלקוח הושלמה, ועירית מקבלת הודעה.',
    items: [
      ...FINAL_CHECK.map(([k, l, retired]) => ({ key: `p29b.c.${k}`, label: l, ...(retired ? { retired } : {}), ...(k === 'ganttok' ? { passedIf: ['p29b.c.gantt', 'p29b.c.match', 'p29b.done'] } : {}) })),
      { key: 'p29b.done', label: 'העבודה שלי על הלקוח הושלמה', requires: FINAL_CHECK.filter((x) => !x[2]).map(([k]) => `p29b.c.${k}`), noBulk: true, word: 'הושלמה' },
    ],
  },
  {
    // v16 (30.12.2026): the clients' campaigns are Anna's and Nadia's (withAccess).
    id: 'p30', round: true, num: '30', phase: 'publish', title: 'בניית הקמפיינים', owners: (c) => withAccess(c),
    sla: 'עד יום עסקים אחד מרגע קבלת הסרטונים המוכנים',
    start: { from: 'p25' }, due: { from: 'p25', businessDays: 1 },
    items: [
      { key: 'p30.picked', label: 'נבחרו הסרטונים המתאימים ביותר', retired: 12 },
      // v12: the one item, with the campaign's start date and daily budget on its note (`form`).
      { key: 'p30.live', label: 'הקמפיין עלה', form: 'campaign' },
    ],
  },
  {
    id: 'p31', num: '31', phase: 'ongoing', title: 'שיחת לקוח שבועית', owners: ['lior'], retired: 12,
    sla: 'פעם בשבוע, בימי רביעי או חמישי',
    recurring: 'weekly', start: { from: 'p30' },
    what: 'עוברים עם הלקוח על קמפיינים, לידים, תוצאות, סרטונים, תכנים שעלו, תכנים עתידיים, בעיות, דברים שצריך לשפר ובקשות חדשות. הכול מתועד בסיכום השיחה; כל משימה נפתחת עם אחראי ברור. לאורך התקופה ליאור בודק גם ביצועים, לידים, הודעות, עלויות, קריאייטיבים וצורך באופטימיזציה. עירית בודקת אחרי השיחה שלכל משימה יש אחראי.',
    items: [
      { key: 'p31.call', label: 'בוצעה שיחה שבועית ותועדה', recurring: 'weekly', guard: 'callSummary' },
    ],
  },
  {
    id: 'p34', num: '34', phase: 'renewal', title: 'חידוש חוזה', owners: ['lior'],
    sla: `מתחילים 60 יום לפני סיום החוזה; ${RENEWAL_DAYS} יום לסיים את הבדיקה ואת השיחה עם הלקוח`,
    // v10: a real deadline, RENEWAL_DAYS after the day it opens (it was the opening day itself,
    // so the renewal was "late" from its first evening).
    start: { from: 'contractEnd', days: -60 }, due: { from: 'contractEnd', days: RENEWAL_DAYS - 60, at: '18:00' },
    items: [
      { key: 'p34.state', label: 'נבדקו מצב הלקוח והתוצאות' },
      { key: 'p34.satisfaction', label: 'נבדקה שביעות רצון' },
      { key: 'p34.problems', label: 'זוהו בעיות' },
      { key: 'p34.talk', label: 'התחלנו לדבר עם הלקוח על המשך העבודה' },
      { key: 'p34.issues', label: 'טופלו נושאים שיכולים להשפיע על החידוש' },
    ],
  },
  {
    id: 'p35', num: '35', phase: 'renewal', title: 'סיום התקשרות', owners: ['lior'],
    sla: 'במועד סיום העבודה עם הלקוח',
    // v10: it opens on the morning of the contract's last day (it used to appear only once that
    // day had passed, already late: "סיום התקשרות" pressed on the day itself showed nothing).
    // And once Lior pressed "סיום התקשרות" on the ended contract (the mark p35.opened), the five
    // items are due at the end of the next business day: pressed a day after the end, the card
    // was born late.
    when: (c) => c.status === 'ending' || c.status === 'ended', start: { from: 'contractEnd', days: 0 },
    due: { from: 'contractEnd', afterMark: [{ key: 'p35.opened', businessDays: 1 }] },
    items: [
      { key: 'p35.campaigns', label: 'הקמפיינים נעצרו' },
      { key: 'p35.access', label: 'הוסרו גישות לפי הצורך (ונמחקו מכספת הגישות)' },
      { key: 'p35.connections', label: 'נסגרו חיבורים רלוונטיים' },
      { key: 'p35.drive', label: 'החומרים של הלקוח נשארים שמורים בדרייב' },
      { key: 'p35.system', label: 'המערכת עודכנה' },
    ],
  },
];

// Processes 32 and 33 are office-wide daily reviews, served by the control view.
// 33, the pass over the clients (pass.html), is Irit's since 26.10.2026 (the owner: she goes
// over the clients, checks that all is well, updates them and opens tasks for the team; it was
// Ofir's). It is a task, a ring and a lateness for her alone: the owners, Lior and Ofir may look
// at it, and are never asked for it (PASS_OWNER below; app/reminder-rules.js control33, thursday).
export const OFFICE_REVIEWS = [
  { num: '32', title: 'בקרה על ביצוע המשימות', owner: 'irit', sla: 'בכל יום עבודה, כולל הודעות יומיות ללקוחות' },
  { num: '33', title: 'בקרה על כל רשימת הלקוחות', owner: 'irit', sla: 'לפחות פעם ביומיים; ביום חמישי מעבר מלא עם סיכום מצב לכל לקוח' },
];
// Whose the pass over the clients (33) and its Thursday summaries are.
export const PASS_OWNER = OFFICE_REVIEWS.find((r) => r.num === '33').owner;
