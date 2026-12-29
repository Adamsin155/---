// generated — edit app/ instead. Source: app/protocol-versions.js. Regenerate: node scripts/sync-functions.mjs
// Protocol versions per client (plan stage 5: "פריט חדש לא מסמן לקוחות קיימים
// כ'באיחור'"). Each client records the protocol version it started under
// (clients.protocol_version, stamped by the database at insert; see
// supabase/migrations/20260930190000_year.sql). For a client that started under an
// older version:
//  - items added in a later version are "חדש בפרוטוקול" (`fresh`): they stay in the
//    card and in the work lists as work to do, but they never make their process
//    late (clientState counts lateness only on the items the client started with);
//  - a deadline a later version made shorter never makes it late either: its due
//    date is the later of the one it started under and the current one;
//  - a process whose timing a later version replaced as a whole (`replace`: v6 moved
//    the shoot day to right after the group) keeps the start and due it started under.
//  - an item a version added for every client, whatever it started under (`always`: v9,
//    Ofir's approval of the first graphics), is an item like any other: it can be late.
//  - a process or an item a version took out of the protocol (`retired`: v12, Lior's work that
//    left; `retired: 12` on it in protocol.js) applies to no client at all, of any version.
// Nothing else changes for it: what needs what, who owns it and completion are as
// in the current protocol.
//
// PROTOCOL_HISTORY is also what the office reads as "מה השתנה" (year.html). When
// PROTOCOL_VERSION in protocol.js goes up: add its entry here with the item keys it
// added (`items`) and the due specs it changed (`due`: the spec before), and raise
// private.protocol_version_current() and the default of clients.protocol_version in
// a migration. tests/protocol-versions.test.mjs and tests/sql/year.test.mjs fail
// until they agree.
import { PROCESSES, PROTOCOL_VERSION } from './protocol.js';

export const PROTOCOL_HISTORY = [
  {
    version: 1, date: '2026-09-29', title: 'הפרוטוקול הראשון במערכת',
    changes: ['35 התהליכים של הפרוטוקול הכללי, פריט אחרי פריט, עם אחראי ומועד לכל אחד.'],
  },
  {
    version: 2, date: '2026-09-29', since: '2026-09-29T13:27:55Z', title: 'מיזוג הפרוטוקולים של העובדים',
    changes: [
      'נוספו שיחת הדגשים (12א) ושיוך העורך (22א).',
      'בדיקות מפורטות: קבלת הכונן ובדיקה עצמית של העורך, בקרת האיכות של אופיר על הסרטונים ועל הגרפיקות.',
      'זמני העריכה נספרים משיוך העורך: 3 ימי עסקים, וסגירת התיקונים ביום הרביעי.',
      'נוספו בדיקות לעירית (מעקב אחרי האפיון, יום לפני הצילום, שיוך העורך) ולליאור (עסקה חריגה, Meta, חידוש).',
    ],
    items: [
      'p02.deal', 'p02.team', 'p03.available', 'p03.calendar', 'p04.followup', 'p04.tasks', 'p05.vault', 'p08.saved',
      'p10.c.business', 'p10.c.ads', 'p10.c.page', 'p10.c.ig', 'p10.c.links', 'p10.c.perms',
      'p12a.read', 'p12a.call', 'p12a.t.services', 'p12a.t.products', 'p12a.t.messages', 'p12a.t.dont', 'p12a.t.offers',
      'p12a.t.faq', 'p12a.t.topics', 'p12a.t.objections', 'p12a.t.advantages', 'p12a.t.focus',
      'p12.numbered', 'p14.delays', 'p15.irit', 'p16.plan', 'p16.early', 'p16.open', 'p17.handdrive', 'p17.plan', 'p19.all',
      'p22a.drive', 'p22a.load', 'p22a.assigned', 'p22a.irit',
      'p22.received', 'p22.check.footage', 'p22.check.scripts', 'p22.check.logo', 'p22.check.phone',
      'p22.self.spelling', 'p22.self.broll', 'p22.self.closing', 'p22.self.complete',
      'p23.q.design', 'p23.q.errors', 'p23.q.logo', 'p23.q.contact', 'p23.q.match', 'p23.q.pro', 'p23.q.variety',
      'p25.q.editing', 'p25.q.errors', 'p25.q.clear', 'p25.q.match', 'p25.q.pro', 'p25.q.fit',
      'p27.notes', 'p27.final', 'p27.toilai', 'p34.state', 'p34.problems', 'p35.drive', 'p35.system',
    ],
    // The due dates before version 2.
    due: {
      p22: { from: 'shoot', businessDays: 5 },
      p24: { from: 'p22' },
      p27: { from: 'p26', businessDays: 1 },
    },
  },
  {
    version: 3, date: '2026-09-29', since: '2026-09-29T14:04:17Z', title: 'שיראל הוסרה מהפרוטוקול',
    changes: ['העבודה של שיראל עברה לליאור (החלטה 33), והכספת נפתחה לניראל בלקוחות שלה.'],
  },
  {
    version: 4, date: '2026-09-29', since: '2026-09-29T16:00:54Z', title: 'הפרוטוקול של הצלם',
    changes: ['נוספו התהליכים של אלי ביום הצילום: הגעה ובי־רול (17ב), צילום לפי הסדר (18ב) וסידור הכונן ומסירה (19ב).'],
    items: [
      'p17b.arrived', 'p17b.drive', 'p17b.gear', 'p17b.zones', 'p17b.broll', 'p17b.variety',
      'p18b.order', 'p18b.quality', 'p18b.numbered',
      'p19b.folders', 'p19b.complete', 'p19b.opens', 'p19b.cards', 'p19b.handed', 'p19b.notes',
    ],
  },
  {
    version: 5, date: '2026-09-30', title: 'זרימות המשרד והאפיון',
    changes: [
      '"האפיון הסתיים" מפעיל את השעונים, ושאר טופס האפיון תוך 60 דקות (החלטה 12).',
      'התסריטים עד סוף יום העסקים השני, והזום ביום השלישי (החלטה 14).',
      '"הגאנט מלא" מודיע לעירית לבד; הפריט "עודכנה עירית" הוסר מתהליך 29.',
      '"קיבלתי" של עילאי על הגרסאות הסופיות סוגר את העריכה.',
    ],
    // The due dates before version 5.
    due: {
      p04: { from: 'char', hours: 2 },
      p12: { from: 'char', businessDays: 3 },
    },
  },
  {
    version: 6, date: '2026-10-03', title: 'יום הצילום מיד אחרי פתיחת הקבוצה, העלאת גרפיקות שאושרו',
    changes: [
      'יום הצילום (11, ו־11ב של נטלי) נקבע מיד אחרי פתיחת קבוצת ה־WhatsApp, עד סוף יום העסקים הבא, ועבר לתחנת ההצטרפות.',
      'נוספו 7ב ו־23ב: עילאי מעלה לרשתות את הגרפיקות שהלקוח אישר, תוך 30 דקות עבודה.',
      'אישור הלקוח על יתרת הגרפיקות (23) הוא עכשיו גם פריט שעירית יכולה לסמן.',
    ],
    items: ['p07b.posted', 'p23.approved', 'p23b.posted'],
    // A new way of working, not a shorter deadline: a client that started before keeps
    // the whole old timing of 11 (start and due).
    replace: {
      p11: { start: { from: 'charEnd' }, due: { from: 'char', businessDays: 3 } },
    },
  },
  {
    version: 7, date: '2026-10-06', title: 'העלאת ה־Highlights לרשתות',
    changes: ['נוסף 8ב: אחרי שה־Highlights מוכנים, אופיר מעלה אותם לעמודי הלקוח ומסמן, תוך 30 דקות עבודה.'],
    items: ['p08b.posted'],
  },
  {
    version: 8, date: '2026-10-08', title: 'אחרי הסימולציה המלאה: קישורים ללקוח, בדיקה עם שעון משלה, מעקב יומי לפני צילום',
    changes: [
      'נוספו 5ב ו־7א: עירית שולחת ללקוח את הקישור לטופס פרטי הכניסה (אחרי האפיון) ואת הקישור לדף הסטטוס (כש־9 הגרפיקות מוכנות). בכרטיס יש "העתקת הקישור".',
      'תהליך 5 לא נסגר על רשת אחת: נשאלים אם יש עוד רשתות, ו"אין עוד" סוגר.',
      'בדיקה נספרת מהרגע שהעבודה הגיעה: הבדיקה של עירית על 9 הגרפיקות (שעתיים עבודה), הבדיקה של אופיר על היתרה (שעת עבודה) והשליחה של עירית (יום עסקים).',
      'בדיקת 9 הגרפיקות היא של עירית בלבד; ליאור רואה אותה רק כשהיא מאחרת.',
      'תהליך 14 הוא מעקב יומי קל: תשובה אחת לכל לקוח בכל יום עבודה עד יום הצילום.',
      'תהליך 11 נשאר פתוח עד שיש תאריך ליום הצילום.',
      'סוף יום עסקים הוא 18:00 בכל מקום (13:00 בערב חג).',
    ],
    items: ['p05.allnets', 'p05b.sent', 'p07a.sent', 'p14.day'],
    // The due dates before version 8 (a client that started before keeps the later of the two).
    due: {
      p07: { from: 'charEnd', hours: 2 },
      p23: { from: 'shoot', businessDays: 1 },
      p34: { from: 'contractEnd', days: -60, at: '23:59' },
    },
  },
  {
    version: 9, date: '2026-10-10', title: 'אופיר לבדו בודק את הגרפיקות ומשייך עורך, עם סולם מהיר',
    changes: [
      'בדיקת הגרפיקות היא של אופיר בלבד: 9 הראשונות (7) והיתרה (23). נוסף "אופיר אישר את הגרפיקות" בתהליך 7; עירית שולחת ללקוח רק אחרי האישור שלו, והקישור לדף הסטטוס (7א) נפתח אז.',
      'טעות ב־9 הגרפיקות חוזרת לעילאי כהחזרה לתיקון, כמו ביתרה.',
      'שיוך העורך (22א) הוא של אופיר בלבד. המערכת כבר לא משייכת לבד: היא מציעה עורך לפי העומס, ואופיר מחליט.',
      'סולם מהיר לשני הדברים: 10 דקות מהרגע שהעבודה הגיעה לאופיר, עוד 5 דקות באיחור, ואז הודעה לליאור; אחר כך תזכורת לאופיר כל 10 דקות. נספר ומצלצל בימי עבודה עד 21:00.',
    ],
    // Nothing here is gated by the version: the owner wants one way of working, so who
    // owns what, Ofir's approval of the first graphics (p07.ofir), the ladders and their
    // minutes hold for every client. So no `items` (the approval is not "חדש בפרוטוקול" for
    // anybody: it is asked of every client that has not sent its graphics yet, and never of
    // one that has; `passedIf` in app/protocol.js) and no `due` (nobody keeps the hour the
    // check had before). The new item is recorded as `always`: added in this version, for
    // every client.
    always: ['p07.ofir'],
  },
  {
    version: 10, date: '2026-10-10', title: 'אחרי הבדיקה מול הפרוטוקולים הכתובים: חמש הטעויות של העריכה, הבדיקה הסופית של עילאי, ושעונים שהיו חסרים',
    changes: [
      'חמש הטעויות הקריטיות של העריכה (סאונד, חשיפה, ייצוב, כל הזוויות, הגדרות ייצוא) הן חמישה סימונים בבדיקה העצמית של העורך וחמישה בבקרת האיכות של אופיר.',
      'נוסף 29ב: הבדיקה הסופית של עילאי (13 סעיפים) ו"העבודה שלי על הלקוח הושלמה", שמודיעה לעירית.',
      'לשליחת הגאנט ללקוח יש שעון משלה: 30 דקות עבודה מהרגע שעילאי סימן שהגאנט מלא.',
      'לחידוש החוזה (34) יש יעד: 14 יום מהיום שבו הוא נפתח.',
      'תיקונים שנשארו אחרי הזום (13) הם פריט עם יעד, יום עסקים אחד, מהרגע שליאור מסמן שנשארו.',
      'הסולם המהיר של אופיר ממתין כשהוא בפגישת אפיון.',
      '"הלקוח ביקש תיקון" נרשם גם כשהבקשה הגיעה בוואטסאפ, ולקוח שלא עונה מוזכר לעירית בכל בוקר.',
    ],
    // New required items: "חדש בפרוטוקול" for a client that started before (work, never late).
    // A client that is already past the step is not asked at all: `passedIf` on the editor's
    // and Ofir's checks (app/protocol.js), and for 29ב the history the migration writes for
    // every client whose Gantt was already sent (20261024100000_audit_gaps_v10.sql).
    items: [
      'p22.self.sound', 'p22.self.exposure', 'p22.self.stable', 'p22.self.angles', 'p22.self.export',
      'p25.q.sound', 'p25.q.exposure', 'p25.q.stable', 'p25.q.angles', 'p25.q.export',
      'p29b.c.nets', 'p29b.c.access', 'p29b.c.metricool', 'p29b.c.look', 'p29b.c.logo', 'p29b.c.graphics', 'p29b.c.gfiles',
      'p29b.c.vfiles', 'p29b.c.vsched', 'p29b.c.gsched', 'p29b.c.gantt', 'p29b.c.match', 'p29b.c.updated', 'p29b.done',
    ],
    // The due dates before version 10 (a client that started before keeps the later of the two).
    due: {
      p13: { from: 'char', businessDays: 3 },
      p27: { from: 'item:p22a.assigned', businessDays: 4 },
      p29: { from: 'p27', hours: 2 },
      p34: { from: 'contractEnd', days: -60, at: '18:00' },
    },
  },
  {
    version: 11, date: '2026-10-21', title: 'אופיר מחבר ל־Metricool, ״ממתין ללקוח״ מזכיר כל שעה, עריכה ביומיים ושני עורכים ללקוח',
    changes: [
      'החיבור של הלקוח ל־Metricool עבר מעילאי לאופיר: כשאופיר לוקח את הגישות לרשתות (5), הוא גם מחבר את הלקוח ל־Metricool (הסעיף ״כל הרשתות חוברו ל־Metricool״, 30 דקות מקבלת הגישות). עילאי רואה את מצב החיבור בגאנט ובבדיקה הסופית.',
      'תהליך שסומן ״ממתין ללקוח״ מזכיר למי שסימן אותו בכל שעה, בשעות העבודה, עד שמסירים את הסימון. התזכורת לעובד בלבד, לא ללקוח.',
      'מהרגע שאופיר משייך עורך יש לו 2 ימי עסקים עד "מוכן לבדיקה" (היו 3). אחרי זה העריכה באיחור. שיוך שנעשה קודם נשאר עם 3.',
      'אופיר יכול להוסיף עורך/ת נוסף/ת ולחלק ביניהם את הסרטונים; לשניהם אותו מועד.',
    ],
    // No item is added (Metricool: the same item with another owner, for every client, as v9).
    // The due dates before version 11 (a client that started before keeps the later of the two).
    due: {
      p22: { from: 'item:p22a.assigned', businessDays: 3 },
      p24: { from: 'item:p22a.assigned', businessDays: 3 },
    },
  },
  {
    version: 12, date: '2026-11-03', title: 'העבודה של ליאור: ארבעה דברים בלבד',
    changes: [
      'הקמפיין (30): פריט אחד, ״הקמפיין עלה״, עם תאריך ההתחלה והתקציב היומי (₪).',
      'נוסף 11ג: טופס מקדים ליום צילום בכרטיס הלקוח (מועד, כתובת, מי מצלם, משפיענים). הוא כותב לפרטי יום הצילום, והפריט נסגר כשהטופס מלא.',
      'התסריטים (12): קישור אחד לקובץ Google Docs עם כל התסריטים. כשהקישור נשמר בכרטיס, הפריט נסגר לבד. עמוד התסריטים נשאר למי שמשתמש בו, ושום דבר לא מחכה לו.',
      'הזום (13): פריט אחד, בוצע או לא.',
      'ירדו מליאור, ולא עברו לאף אחד: הפריטים שלו ב־2, 6 ו־10, 11ב, 12א, 31, כל יום הצילום (15–21) ו״ליאור החזיר את הכונן״ ב־22א. גם התזכורות והאיחורים שלהם. 22א נפתח בערב של יום הצילום.',
    ],
    // The owner wants it for the current clients too, so nothing here is gated by the version:
    // the new items are asked of every client (`always`, as in v9), unless the client is already
    // past them (`passedIf` in app/protocol.js, and the history 20261126100000_lior_four.sql
    // writes); what left is `retired` in app/protocol.js and applies to nobody. No `due` either.
    always: ['p36.form', 'p12.link'],
    retired: [
      'p02.deal', 'p02.team', 'p06.recovered', 'p10', 'p11b', 'p12a', 'p12.scripts', 'p12.numbered', 'p12.docs',
      'p13.approved', 'p13.fixes', 'p14.access', 'p15', 'p16', 'p17', 'p18', 'p19', 'p20', 'p21', 'p22a.drive', 'p30.picked', 'p31',
    ],
  },
  {
    version: 13, date: '2026-11-09', title: 'מה שהצוות סימן ״מיותר״ ירד',
    changes: [
      'ירדו הפריטים שעירית, עילאי ואלי סימנו ״מיותר״, וגם ההתראות, האיחורים ושורות הסיכום שלהם. גם אצל לקוחות שכבר באמצע.',
      'קבוצת ה־WhatsApp (2) ירדה כולה. קביעת יום הצילום נספרת מחתימת החוזה.',
      'קביעת אפיון (3) וקביעת יום צילום (11): בלי וי. לעירית שורה אחת, ״לקבוע אפיון ל…״ / ״לקבוע ל… יום צילום״, שנסגרת לבד כשהמועד נקבע במערכת. בחבילה עם כמה ימי צילום: ״יום צילום 1 מתוך 2״, והיום הבא נפתח ב־1 לחודש שאחרי היום הקודם.',
      'המעקב היומי (14) כבר לא נשאל כל יום. נשארו שני הנושאים: תסריטים ויום צילום.',
      'הקישור לדף הסטטוס (7א) ירד כמשימה; הקישור עצמו נשאר בכרטיס הלקוח.',
      'עילאי: הגאנט השנתי (9) הוא פריט אחד. הבדיקה הסופית (29ב) היא 4 סעיפים. התזמון (28) והגאנט המלא נסגרים לבד כשכל התכנים בגאנט ״תוזמן״, ועירית מקבלת ״לשלוח גאנט״.',
      'אלי: שתי בדיקות הכונן הן אחת, וירדו חמישה פריטים.',
    ],
    // For every client, of every version (the owner: the same way of working for all), as v12.
    always: ['p03.date', 'p11.date', 'p19b.checked', 'p28.auto', 'p29b.c.ganttok'],
    retired: [
      'p01.prepared', 'p01.sent', 'p02', 'p03.who', 'p03.available', 'p03.scheduled', 'p03.calendar',
      'p11.influencers', 'p11.ok.client', 'p11.ok.influencers', 'p11.ok.lior', 'p11.ok.photographer', 'p11.calendar',
      'p04.followup', 'p04.tasks', 'p05.vault', 'p07.call', 'p07a', 'p23.call', 'p26.call', 'p27.notes',
      'p14.day', 'p14.approvals', 'p14.graphics', 'p14.team', 'p14.missing', 'p14.delays',
      'p17b.arrived', 'p17b.zones', 'p17b.variety', 'p19b.complete', 'p19b.opens', 'p19b.cards', 'p19b.notes',
      'p09.c.name', 'p09.c.months', 'p09.c.num', 'p09.c.link', 'p09.c.day', 'p09.c.date', 'p09.c.time',
      'p29b.c.nets', 'p29b.c.access', 'p29b.c.metricool', 'p29b.c.look', 'p29b.c.logo', 'p29b.c.graphics', 'p29b.c.gfiles', 'p29b.c.vfiles',
      'p29b.c.gantt', 'p29b.c.match', 'p28.scheduled', 'p29.filled',
    ],
  },
  {
    version: 14, date: '2026-11-10', title: 'סדר בסימונים: העורכים, וסימון אחד לכל תהליך של מבצע האפיון',
    changes: [
      'ירדו הסימונים שהעורכים (נדיה, יריב, אנה וניראל) סימנו ״מיותר״, וגם התזכורות והאיחורים שלהם. גם אצל לקוחות שכבר באמצע.',
      'העריכה (22) מתחילה בשיוך: אין יותר ״קיבלתי את הכונן והתחלתי״, ואין תזכורת ״עוד לא התחלת״.',
      'נשארו בעריכה: כל חומרי הצילום קיימים, התסריטים ברורים, אין שגיאות כתיב, סאונד וחשיפה. ״מוכן לבדיקה״ שואל רק אותם, ואת הדרייב.',
      'ירדו: לוגו וטלפון תקינים, ״נערכו לפי התסריטים״, תבנית הבי־רול, הסגיר, כל כמות הסרטונים, ייצוב, זוויות והגדרות ייצוא (אופיר עדיין בודק את חמש הטעויות), וההעלאה ל־Dropbox.',
      'מבצע האפיון (אופיר, שיאל): סימון אחד לכל תהליך. 5: ״התקבלו הגישות והחומרים״. 6: ״הגישות נבדקו, הרשתות סודרו וחוברו ל־Metricool״. 8 ו־8ב: ״ה־Highlights הוכנו והועלו לרשתות״ (8ב ירד). טופס האפיון (4) לא השתנה.',
      'לקוח שכל הסימונים הישנים של תהליך כזה כבר סומנו: התהליך נחשב גמור.',
    ],
    // The characterizer's merged marks are for every client (as v12 and v13); old marks pass them (`passedIf: { all }`).
    always: ['p05.got', 'p06.ok', 'p08.ok'],
    // For every client, of every version, as v12 and v13.
    retired: [
      'p22.received', 'p22.check.logo', 'p22.check.phone', 'p22.edited', 'p22.self.broll', 'p22.self.closing', 'p22.self.complete',
      'p22.self.stable', 'p22.self.angles', 'p22.self.export', 'p24.dropbox',
      'p05.access', 'p05.allnets', 'p05.logo', 'p05.colors', 'p05.photos', 'p05.videos', 'p05.menu',
      'p06.verified', 'p06.newpages', 'p06.name', 'p06.bio', 'p06.details', 'p06.phone', 'p06.address', 'p06.look', 'p06.metricool',
      'p08.done', 'p08.saved', 'p08b',
    ],
  },
  {
    version: 15, date: '2026-12-27', title: 'אלי: שני סימונים לכל יום צילום',
    changes: [
      'לכל יום צילום של אלי שני סימונים בלבד: ״בוצע יום צילום״ ו״חומרים הועלו לדרייב״, בלי זמן קצוב: לא נספרים כאיחור.',
      'יום צילום שאלי לא נמצא בו: ״אני לא ביום הצילום הזה״. ההתראות של היום הזה מפסיקות להגיע אליו, ועירית מקבלת הודעה.',
      'ירדו: התדריך בערב שלפני (״קיבלתי״, ״קראתי את התסריטים״ ותווית הכונן), ההגעה והציוד (17ב), הצילום לפי הסדר (18ב), ״הבי־רול גמור?״, סידור הכונן והמסירה לליאור (19ב הישן). גם התזכורות והאיחורים שלהם.',
      'ימי הצילום שלפני 27.12.2026 לא נספרים יותר באיחור אצל אלי.',
      'בעמוד ״ימי הצילום שלי״: לכל יום קישור לתיקיית הדרייב של הלקוח.',
    ],
    // For every client of every version (as v12–v14), only the shoot days from ELI_SIMPLE.from on
    // (app/protocol.js eliNewDay); the old days have no 19ב at all.
    always: ['p19b.shot', 'p19b.drive', 'p19b.absent'],
    retired: ['p17b', 'p18b', 'p19b.folders', 'p19b.checked', 'p19b.handed'],
  },
  {
    version: 16, date: '2026-12-30', title: 'אחראי לכל שלב: מי עושה מה',
    changes: [
      'אפיון (4): אופיר. עמית כבר לא מבצעת אפיונים; לקוח שהיה רשום אצלה עובר לאופיר. האפיונים של שיאל וליאור נשארים אצלם.',
      'גישות וחיבורים (5, 6 וחיבור ל־Metricool) וקמפיינים של לקוחות (30): אנה ונדיה. מי שהלקוח אצלה בעריכה אחראית, ואם אין, אנה; השנייה שותפה ויכולה לקחת.',
      'עמית: עיצוב עמודים בלבד, ה־Highlights (8).',
      'יריב אחראי שהעריכה יוצאת בזמן: בתזכורת הבוקר שלו כל העריכה שבאיחור, של כל העורכים.',
      'קביעת ימי צילום (11) נשארת אצל עירית.',
    ],
    // Only owners moved: no item was added or retired, so nothing here is gated by the version.
  },
];

export const LATEST = PROTOCOL_HISTORY.at(-1).version;
const RETIRED_KEYS = new Set(PROTOCOL_HISTORY.flatMap((v) => v.retired || []));

const SINCE = new Map();
for (const v of PROTOCOL_HISTORY) for (const k of v.items || []) SINCE.set(k, v.version);
// The version an item key (a round's too: `r2.p12a.read`) was added in; 1 for the first protocol.
export const itemSince = (key) => SINCE.get(String(key).replace(/^r\d+\./, '')) || 1;

// The database stamps the version from version 5 on (migration 20260930190000). Before
// it, every row read 1 (the column's old default); the migration sets those rows by
// when they were opened against `since` (when each version reached the main branch),
// never above 4. versionOf reads an unstamped row the same way, so the screens agree
// before and after the migration.
export const STAMPED_FROM = 5;
export function versionAt(createdAt) {
  const t = new Date(createdAt).getTime();
  if (!Number.isFinite(t)) return 1;
  let v = 1;
  for (const x of PROTOCOL_HISTORY) if (x.since && x.version < STAMPED_FROM && t >= Date.parse(x.since)) v = x.version;
  return v;
}

// The version a client started under. A client without one (not loaded) is read as
// the current version: nothing changes for it.
export function versionOf(client) {
  const v = Number(client?.protocol_version);
  if (!Number.isInteger(v) || v < 1 || v > PROTOCOL_VERSION) return PROTOCOL_VERSION;
  return v === 1 && client.created_at ? versionAt(client.created_at) : v;
}
export const isOlderClient = (client) => versionOf(client) < PROTOCOL_VERSION;
// The editing days to "מוכן לבדיקה" (22, 24): 2 business days from the assignment since
// version 11 (the owner, 21.10.2026); a client that started before keeps its 3.
export const editingDaysOf = (client) => (versionOf(client) >= 11 ? 2 : 3);

// The timing a later version replaced as a whole ({ start, due }) for base process
// `id`, as the client started under it (null: not replaced since).
export function timingStartedUnder(id, version) {
  for (const v of PROTOCOL_HISTORY) {
    if (v.version > version && v.replace?.[id]) return v.replace[id];
  }
  return null;
}

// The due spec a client started under for base process `id` (null: unchanged since).
export function dueStartedUnder(id, version) {
  for (const v of PROTOCOL_HISTORY) {
    if (v.version > version && v.due?.[id]) return v.due[id];
  }
  return null;
}

const ROUND_IDS = new Set(PROCESSES.filter((p) => p.round).map((p) => p.id));
// A due spec as it reads inside shoot round n (as applicableProcesses shifts them).
function shiftSpec(spec, n) {
  if (!spec || !n) return spec;
  if (ROUND_IDS.has(spec.from)) return { ...spec, from: `r${n}-${spec.from}` };
  const item = /^item:(p\d+[a-z]?)\./.exec(spec.from);
  if (item && ROUND_IDS.has(item[1])) return { ...spec, from: `item:r${n}.${spec.from.slice(5)}` };
  return spec;
}

// The client's processes (applicableProcesses) with what it started under: items
// added later marked `fresh` (the version that added them), and `dueBefore` where a
// later version changed the deadline. Unchanged for a client on the current version.
export function adjustForVersion(procs, client) {
  const v = versionOf(client);
  if (v >= PROTOCOL_VERSION) return procs;
  return procs.map((p) => {
    const round = Number(/^r(\d+)-/.exec(p.id)?.[1] || 0);
    const base = p.id.replace(/^r\d+-/, '');
    const before = dueStartedUnder(base, v);
    const timing = timingStartedUnder(base, v);
    let fresh = false;
    const items = p.items.map((i) => {
      // v13: an item that replaces retired ones (named in its `passedIf`) is as new to the client as they were.
      const replaced = i.passedIf ? [].concat(i.passedIf).filter((k) => RETIRED_KEYS.has(k)) : [];
      const since = replaced.length ? Math.max(itemSince(i.key), Math.min(...replaced.map(itemSince))) : itemSince(i.key);
      if (since <= v) return i;
      fresh = true;
      return { ...i, fresh: since };
    });
    if (!fresh && !before && !timing) return p;
    return {
      ...p, items,
      ...(before ? { dueBefore: shiftSpec(before, round) } : {}),
      ...(timing ? { start: shiftSpec(timing.start, round), due: shiftSpec(timing.due, round), timingBefore: true } : {}),
    };
  });
}

// The later of two deadlines (null when neither is known).
export const laterDue = (a, b) => (a && b ? (a > b ? a : b) : a || b || null);

// Words for a fresh item (the card's tag).
export const freshText = (since) => `חדש בפרוטוקול (גרסה ${since}) · לא נספר באיחור`;
