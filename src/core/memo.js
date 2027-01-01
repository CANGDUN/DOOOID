// メモ帳との受け渡し。コピー用のテキストと、ひな形の書き出し、貼り付けたメモの読み取り
import { timeZoneOf } from './airports.js';
import {
  actualArrival,
  EVENTS,
  effectiveEvent,
  eventTimeZone,
  getEvent,
  isSignOnWithAnnouncement,
  resolveSchedule,
  SIGN_ON_WITH_ANNOUNCEMENT_LABEL,
  timeline,
  timeZoneAt,
} from './flight.js';
import {
  formatUtcOffset,
  fromLocalIso,
  HOUR,
  MINUTE,
  pad2,
  shiftDate,
  toHHMM,
  toLocalClock,
} from './time.js';

// ---- 書き出し

const compactDate = (date) => date.slice(2).replace(/-/g, '');

const withOffset = (t, timeZone) => `${toHHMM(t, timeZone)} (${formatUtcOffset(t, timeZone)})`;

function statusText(flight) {
  if (flight.st === 'div') return `Diverted to ${actualArrival(flight)}`;
  if (flight.st === 'rtn') return `Returned to ${flight.dep}`;
  return flight.st === 'cnl' ? 'Cancelled' : '';
}

function logText(flight, log) {
  const timeZone = timeZoneAt(flight, log.t);
  const isDepartureZone = timeZone === timeZoneOf(flight.dep);
  const time = isDepartureZone ? toHHMM(log.t, timeZone) : withOffset(log.t, timeZone);
  return `  ${time} ${log.s || 'メモ'}`;
}

/** イベント1行分。書かない項目は空 */
function eventText(flight, event) {
  const isCombined = isSignOnWithAnnouncement(flight);
  if (event.key === 'ann' && isCombined) return '';
  const label = event.key === 'sOn' && isCombined ? SIGN_ON_WITH_ANNOUNCEMENT_LABEL : event.label;

  const record = effectiveEvent(flight, event.key);
  if (!record) return event.key !== 'brd' && flight.st !== 'cnl' ? `${label} —` : '';

  const timeZone = eventTimeZone(flight, event);
  const time = event.arrival ? withOffset(record.t, timeZone) : toHHMM(record.t, timeZone);
  // 「RWY 34L」「Spot12」と書き分ける
  const detail =
    record.x && event.detail
      ? ` ${event.detail}${event.detail === 'RWY' ? ' ' : ''}${record.x}`
      : '';
  return `${label} ${time}${detail}${record.source === 'fr24' ? ' *' : ''}`;
}

/** コピー用のテキスト。そのまま parseMemo で読み戻せる */
export function flightToText(flight) {
  const operatedBy = flight.op ? ` (op. ${flight.op})` : '';
  const aircraft = [
    flight.reg && `REG ${flight.reg}`,
    flight.type && `TYPE ${flight.type}`,
    flight.seat && `SEAT ${flight.seat}`,
  ].filter(Boolean);
  const usesFr24 = EVENTS.some(({ key }) => effectiveEvent(flight, key)?.source === 'fr24');

  return [
    `${compactDate(flight.date)} ${flight.no}${operatedBy} ${flight.dep}-${flight.arr}`,
    statusText(flight),
    aircraft.join(' / '),
    flight.std != null && `STD ${withOffset(flight.std, timeZoneOf(flight.dep))}`,
    flight.sta != null && `STA ${withOffset(flight.sta, timeZoneOf(flight.arr))}`,
    ...timeline(flight).map(({ log, event }) =>
      log ? logText(flight, log) : eventText(flight, event),
    ),
    flight.why && `Delay: ${flight.why}`,
    flight.note,
    usesFr24 && '* Flightradar24',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 離陸前にメモ帳へ写しておくひな形 */
export function memoTemplate(flight) {
  const schedule = (t, airport) => (t != null ? toHHMM(t, timeZoneOf(airport)) : '');
  const eventLine = (event) => {
    const record = flight.man?.[event.key];
    const time = record?.t != null ? toHHMM(record.t, eventTimeZone(flight, event)) : '';
    const detail = event.detail ? ` ${event.detail}${record?.x ? ` ${record.x}` : ''}` : '';
    return `${event.label} ${time}${detail}`;
  };
  return [
    `${compactDate(flight.date)} ${flight.no} ${flight.dep}-${flight.arr}`,
    `REG ${flight.reg || ''}`,
    `STD ${schedule(flight.std, flight.dep)}`,
    `STA ${schedule(flight.sta, flight.arr)}`,
    ...EVENTS.map(eventLine),
    `Delay: ${flight.why || ''}`,
  ].join('\n');
}

// ---- 読み取り

// イベントの行。昔の書き方（Pushback、DEP、Signs Off など）も受け付ける
const EVENT_PATTERNS = [
  ['brd', /^boarding/i],
  ['door', /^doors? close/i],
  ['off', /^(off-?\s?block|push\s?back)/i],
  ['taxi', /^taxi(?!\s*(out|in))/i],
  ['to', /^(take\s?-?off|dep\b)/i],
  ['sOff', /^(seat\s?belt )?signs? off/i],
  ['sOn', /^(seat\s?belt )?signs? on/i],
  ['ann', /(landing announcement|prepare for landing|remain seated)/i],
  ['ldg', /^(landing(?!\s*ann)|ldg\b)/i],
  ['on', /^(on-?\s?block|spot in)/i],
  ['open', /^doors? open/i],
];

const HEADER_PATTERN =
  /^(\d\d)(\d\d)(\d\d)\s+([A-Z0-9]{2}\s?\d{1,4}[A-Z]?)(?:\s*\(op\.\s*(\w+)\))?\s+([A-Z]{3})\s*[-–→]\s*([A-Z]{3})$/i;
const SCHEDULE_PATTERN = /^(STD|STA)\b(.*)$/i;
const AIRCRAFT_LINE_PATTERN = /^(REG|TYPE|SEAT(?!\s*belt))\b/i;
const AIRCRAFT_FIELD_PATTERN = /^(REG|TYPE|SEAT)\s+(.+)$/i;
const REGISTRATION_PATTERN = /^[A-Z]{1,2}-?[A-Z0-9]{3,5}$/;
const DELAY_PATTERN = /^delay\s*:?\s*(.*)$/i;
const LOG_PATTERN =
  /^((?:[01]?\d|2[0-3]):[0-5]\d|(?:[01]\d|2[0-3])[0-5]\d)(?!\d)\s*(\((?:UTC)?[+-][\d:]+\))?\s*(.+)$/;
const TIME_PATTERN =
  /(?:^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?!\d)|(?:^|[^\d:])([01]\d|2[0-3])([0-5]\d)(?!\d)/;
const DETAIL_PATTERN = /\b(?:RWY|spot|stand)\s*([A-Z0-9]+)/i;
const LATE_REASON_PATTERN = /due to ([^)]+)/i;
// 時刻のないイベント行がこれより長ければ、読み落としとして知らせる
const MAX_EMPTY_EVENT_LINE_LENGTH = 34;

/** 行の中の最初の時刻。{ clock: 'HH:MM', rest: その後ろの文字列 } */
function findTime(line) {
  const match = line.match(TIME_PATTERN);
  if (!match) return null;
  return {
    clock: `${pad2(match[1] || match[3])}:${match[2] || match[4]}`,
    rest: line.slice(match.index + match[0].length),
  };
}

/** 行に当てはまるイベント。「Prepare for landing / Remain seated」のように / で並べてもよい */
function findEventKeys(line) {
  const parts = line.split(/\s+\/\s+/);
  return EVENT_PATTERNS.filter(([, pattern]) => parts.some((part) => pattern.test(part))).map(
    ([key]) => key,
  );
}

/** メモを1行ずつ読み、項目ごとに分ける。時刻はまだ「HH:MM」のまま */
function readMemoLines(text) {
  const memo = {
    header: {},
    clocks: {},
    details: {},
    logs: [],
    skipped: [],
    unread: [],
    reason: '',
  };
  let isArrivalSide = false;

  const readHeader = (line) => {
    const match = line.match(HEADER_PATTERN);
    if (!match) return false;
    const [, yy, mm, dd, no, op, dep, arr] = match;
    Object.assign(memo.header, {
      date: `20${yy}-${mm}-${dd}`,
      no: no.replace(/\s/g, '').toUpperCase(),
      dep: dep.toUpperCase(),
      arr: arr.toUpperCase(),
    });
    if (op) memo.header.op = op.toUpperCase();
    return true;
  };

  const readSchedule = (line) => {
    const match = line.match(SCHEDULE_PATTERN);
    if (!match) return false;
    const time = findTime(match[2]);
    if (time) memo.header[match[1].toLowerCase()] = time.clock;
    return true;
  };

  const readAircraft = (line) => {
    if (AIRCRAFT_LINE_PATTERN.test(line)) {
      for (const part of line.split(/\s+\/\s+/)) {
        const match = part.match(AIRCRAFT_FIELD_PATTERN);
        if (match) memo.header[match[1].toLowerCase()] = match[2].trim();
      }
      return true;
    }
    if (REGISTRATION_PATTERN.test(line) && /\d|-/.test(line)) {
      memo.header.reg = line;
      return true;
    }
    return false;
  };

  const readDelay = (line) => {
    const match = line.match(DELAY_PATTERN);
    if (!match) return false;
    memo.reason = match[1] || memo.reason;
    return true;
  };

  const readLog = (line) => {
    const match = line.match(LOG_PATTERN);
    if (!match) return false;
    const [, time, offset, content] = match;
    const digits = time.replace(':', '').padStart(4, '0');
    memo.logs.push({
      clock: `${digits.slice(0, 2)}:${digits.slice(2)}`,
      s: content,
      arrival: isArrivalSide || Boolean(offset),
    });
    return true;
  };

  /** 時刻のないイベントの行。「—」なら記録しなかった項目。ほかの内容がありそうなら読み取れない行とする */
  const readEmptyEvent = (line, keys) => {
    if (/[—–-]\s*$/.test(line)) {
      memo.skipped.push(...keys);
      return true;
    }
    return line.replace(/spot|rwy/gi, '').length <= MAX_EMPTY_EVENT_LINE_LENGTH;
  };

  const readEvent = (line) => {
    const keys = findEventKeys(line);
    if (!keys.length) return false;
    if (/\*\s*$/.test(line)) return true; // FR24の値は手入力として読み戻さない
    const time = findTime(line);
    if (!time) return readEmptyEvent(line, keys);

    for (const key of keys) memo.clocks[key] = time.clock;
    isArrivalSide ||= keys.some((key) => getEvent(key).arrival);
    const detail = time.rest.match(DETAIL_PATTERN);
    if (detail) memo.details[keys[0]] = detail[1].toUpperCase();
    const reason = time.rest.match(LATE_REASON_PATTERN);
    if (reason) memo.reason = reason[1].trim();
    return true;
  };

  const isFootnote = (line) => /^\* Flightradar24$/.test(line);

  // 先に当てはまったものとして読む
  const readers = [
    readHeader,
    readSchedule,
    readAircraft,
    readDelay,
    readLog,
    isFootnote,
    readEvent,
  ];
  for (const rawLine of text.normalize('NFKC').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line && !readers.some((read) => read(line))) memo.unread.push(line);
  }
  return memo;
}

/** 入力先の便にない項目だけを、メモの1行目や機体の情報で補う */
function fillMissingFields(flight, header) {
  const base = { ...flight };
  for (const [key, value] of Object.entries(header)) {
    if (key === 'std' || key === 'sta') continue;
    if (base[key] == null || base[key] === '') base[key] = value;
  }
  return base;
}

/** 便に予定時刻があればそれを使い、なければメモのSTD・STAから求める */
function resolveMemoSchedule(header, flight, base, date) {
  const { dep, arr } = base;
  const fromMemo = resolveSchedule(date, header.std, header.sta, dep, arr);
  const std = flight?.std ?? fromMemo[0];
  let sta = flight?.sta ?? fromMemo[1];
  if (flight?.std != null && flight.sta == null && !header.std && header.sta) {
    const stdClock = toLocalClock(std, timeZoneOf(dep));
    sta = resolveSchedule(date, stdClock, header.sta, dep, arr)[1];
  }
  return { std, sta, memoStd: fromMemo[0] };
}

/**
 * メモ帳のテキストを読む。flight は入力先の便（新しい便なら省く）。
 * 返すのは { header, base, events, logs, skipped, reason, unread }
 */
export function parseMemo(text, flight) {
  const memo = readMemoLines(text);
  const base = fillMissingFields(flight, memo.header);
  if (!base.date || !base.dep || !base.arr) {
    throw Error('1行目に「260401 XX5678 HND-CTS」の形で、日付・便名・区間を入れてください。');
  }
  const { date } = base;
  if (Number.isNaN(Date.parse(date))) throw Error('日付を読み取れませんでした。');

  const depZone = timeZoneOf(base.dep);
  const arrZone = timeZoneOf(actualArrival(base));
  const { std, sta, memoStd } = resolveMemoSchedule(memo.header, flight, base, date);

  // 日付は書かれていないので、earliest より後になる最初の日を選ぶ
  const resolveClock = (clock, arrival, earliest) => {
    for (let days = -1; days < 4; days++) {
      const t = fromLocalIso(`${shiftDate(date, days)}T${clock}`, arrival ? arrZone : depZone);
      if (t >= earliest) return t;
    }
    return null;
  };

  const earliest = std != null ? std - 3 * HOUR : fromLocalIso(`${date}T00:00`, depZone);
  const events = {};
  let previous = earliest;
  for (const { key, arrival } of EVENTS) {
    if (!memo.clocks[key]) continue;
    const t = resolveClock(memo.clocks[key], arrival, previous);
    if (t == null) continue;
    events[key] = { t };
    if (memo.details[key]) events[key].x = memo.details[key];
    previous = t - 5 * MINUTE; // 前後が少し入れ替わっていても翌日にしない
  }
  const logs = memo.logs
    .map(({ clock, s, arrival }) => ({ t: resolveClock(clock, arrival, earliest), s }))
    .filter(({ t }) => t != null);

  return {
    header: { ...memo.header, std: memoStd, sta },
    base,
    events,
    logs,
    skipped: memo.skipped.filter((key) => !memo.clocks[key]),
    reason: memo.reason,
    unread: memo.unread,
  };
}
