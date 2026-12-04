// Philippine (Asia/Manila) calendar-date helpers.
//
// Business dates (delivery dates, report ranges, dashboard periods) are
// Philippine dates. `new Date().toISOString().slice(0, 10)` is the UTC date and
// is a day behind in Manila from 00:00 to 08:00, and `setMonth()` on the 29th to
// 31st rolls into the wrong month. These helpers work on plain "YYYY-MM-DD"
// strings with UTC arithmetic, so the browser's own timezone never matters.
// Every function that reads "now" accepts an optional `now` for testing.

const MANILA = "Asia/Manila";
const MANILA_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: MANILA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});

function manilaParts(now) {
  const parts = MANILA_PARTS.formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), hour: get("hour") };
}

const pad = (n) => String(n).padStart(2, "0");
const toYmd = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;

export function parseYmd(ymd) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd ?? ""));
  if (!match) throw new RangeError(`Invalid date: ${ymd}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

/** Today's date in Manila, as YYYY-MM-DD. */
export function manilaToday(now = new Date()) {
  return toYmd(manilaParts(now));
}

/** The current hour (0-23) in Manila. */
export function manilaHour(now = new Date()) {
  return manilaParts(now).hour;
}

/** YYYY-MM-DD plus a number of days (negative to subtract). */
export function addDays(ymd, days) {
  const { y, m, d } = parseYmd(ymd);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** YYYY-MM-DD plus months, clamped to the last day of the target month. */
export function addMonths(ymd, months) {
  const { y, m, d } = parseYmd(ymd);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return toYmd({ y: first.getUTCFullYear(), m: first.getUTCMonth() + 1, d: Math.min(d, lastDay) });
}

export function startOfMonth(ymd) {
  const { y, m } = parseYmd(ymd);
  return toYmd({ y, m, d: 1 });
}

export function startOfYear(ymd) {
  return `${parseYmd(ymd).y}-01-01`;
}

/** Monday of the ISO week containing the date. */
export function startOfWeekMonday(ymd) {
  const { y, m, d } = parseYmd(ymd);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(ymd, weekday === 0 ? -6 : 1 - weekday);
}

/** Whole days from `from` to `to` (inclusive range length is this + 1). */
export function daysBetween(from, to) {
  const a = parseYmd(from);
  const b = parseYmd(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
}

/** YYYY-MM for a date. */
export function monthKey(ymd) {
  return String(ymd).slice(0, 7);
}

/** The last `count` month keys ending with the current Manila month, oldest first. */
export function lastMonthKeys(count, now = new Date()) {
  const thisMonth = startOfMonth(manilaToday(now));
  return Array.from({ length: count }, (_, i) => monthKey(addMonths(thisMonth, i - (count - 1))));
}

/** Locale label for a date or month key, formatted in UTC so no timezone shifts it. */
export function formatYmd(ymdOrMonthKey, options, locale = "en-PH") {
  const text = String(ymdOrMonthKey);
  const full = text.length === 7 ? `${text}-01` : text;
  const { y, m, d } = parseYmd(full);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
}
