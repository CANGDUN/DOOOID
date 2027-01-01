// 時刻の変換と書式。時刻はUTCのミリ秒で持ち、表示するときに現地時刻へ変換する

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const pad2 = (n) => String(n).padStart(2, '0');

const formatters = new Map();

function formatterFor(timeZone) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function localParts(t, timeZone) {
  const parts = formatterFor(timeZone).formatToParts(t);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

/** その時刻でのUTCとの差（ミリ秒） */
function offsetMs(t, timeZone) {
  const p = localParts(t, timeZone);
  const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return localAsUtc - Math.floor(t / 1000) * 1000;
}

/** 現地時刻の「YYYY-MM-DDTHH:MM」 */
export function toLocalIso(t, timeZone) {
  const p = localParts(t, timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** 現地時刻の「HH:MM」（time入力欄の形） */
export const toLocalClock = (t, timeZone) => toLocalIso(t, timeZone).slice(11);

/** 現地時刻の「HHMM」（画面とテキストの表記） */
export const toHHMM = (t, timeZone) => toLocalClock(t, timeZone).replace(':', '');

/** 現地時刻の「YYYY-MM-DDTHH:MM」をUTCミリ秒にする */
export function fromLocalIso(localIso, timeZone) {
  const asUtc = Date.parse(`${localIso.slice(0, 16)}:00Z`);
  // 夏時間の切り替わりをまたぐことがあるので、仮の時刻での差を使って求め直す
  const guess = asUtc - offsetMs(asUtc, timeZone);
  return asUtc - offsetMs(guess, timeZone);
}

/** 「UTC+9」「UTC+5:30」の形 */
export function formatUtcOffset(t, timeZone) {
  const minutes = Math.round(offsetMs(t, timeZone) / MINUTE);
  const abs = Math.abs(minutes);
  const rest = abs % 60 ? `:${pad2(abs % 60)}` : '';
  return `UTC${minutes < 0 ? '-' : '+'}${Math.floor(abs / 60)}${rest}`;
}

/** 「YYYY-MM-DD」を days 日ずらす */
export const shiftDate = (date, days) =>
  new Date(Date.parse(`${date}T00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** 秒を切り捨てた時刻どうしの差（分）。どちらかがなければ null */
export const minutesBetween = (from, to) =>
  from == null || to == null ? null : Math.floor(to / MINUTE) - Math.floor(from / MINUTE);

const sign = (n) => (n < 0 ? '-' : '');

/** 1時間未満でも h:mm。Block Time と Flight Time に使う */
export function formatClock(minutes) {
  if (minutes == null) return '—';
  const abs = Math.abs(minutes);
  return `${sign(minutes)}${Math.floor(abs / 60)}:${pad2(abs % 60)}`;
}

/** 1時間未満は「N分」、それ以上は h:mm。地上走行、遅延、差分に使う */
export function formatDuration(minutes) {
  if (minutes == null) return '—';
  const abs = Math.abs(minutes);
  return abs >= 60 ? formatClock(minutes) : `${sign(minutes)}${abs}分`;
}
