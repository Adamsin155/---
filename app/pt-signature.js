// A cheap fingerprint of the management table's data (app/process-table-ui.js; docs/ops.md,
// section 172): the refresh every 30 seconds compares it and draws nothing when nothing changed.
// Pure, no DOM. Maps and Sets count by their entries; the hour is part of it (late days move by time).

const replacer = (_k, v) => (v instanceof Map ? { $map: [...v] } : v instanceof Set ? { $set: [...v] } : v);

// Two 32-bit hashes (FNV-1a and a multiply-xor) of the JSON, with its length.
export function signature(value) {
  const s = JSON.stringify(value, replacer) ?? 'undefined';
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${s.length.toString(36)}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

// The hour in Israel, as 'YYYY-MM-DDTHH'.
export function hourKey(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}`;
}

// What the table is computed from: the rows read, the step settings and the hour.
export const dataSignature = (data, settings = [], now = new Date()) => signature({ hour: hourKey(now), settings, data });
