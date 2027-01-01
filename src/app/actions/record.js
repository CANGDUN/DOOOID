// 機内での記録
import { EVENTS, eventTime, eventTimeZone, getEvent } from '../../core/flight.js';
import { toHHMM } from '../../core/time.js';
import { openLogDialog, openTimeDialog, TEMPORARY_SIGN_TEXT } from '../dialogs.js';
import { changeFlight, unskip } from '../flight-edit.js';
import { isActive } from '../flight-progress.js';
import { createId } from '../flight-store.js';
import { currentFlight } from '../state.js';

const DOUBLE_TAP_MS = 700;
const VIBRATION_MS = 30;
let lastTapTime = 0;

/** 続けて押されたときに、次の項目まで記録してしまうのを防ぐ。受け付けなければ null */
function acceptTap() {
  const now = Date.now();
  if (now - lastTapTime < DOUBLE_TAP_MS) return null;
  lastTapTime = now;
  return now;
}

const vibrate = () => navigator.vibrate?.(VIBRATION_MS);

const addLogs = (flight, ...logs) => {
  flight.log ||= [];
  flight.log.push(...logs.map((log) => ({ id: createId(), ...log })));
};

export const recordActions = {
  record({ key }) {
    const t = acceptTap();
    if (t == null) return;
    vibrate();
    const flight = currentFlight();
    const event = EVENTS.find((e) => e.key === key);
    changeFlight(
      flight,
      (f) => {
        f.man ||= {};
        f.man[key] = { ...f.man[key], t };
      },
      `${event.label} ${toHHMM(t, eventTimeZone(flight, event))}`,
    );
  },

  recordSignOnWithAnnouncement() {
    const t = acceptTap();
    if (t == null) return;
    vibrate();
    changeFlight(
      currentFlight(),
      (f) => {
        f.man ||= {};
        for (const key of ['sOn', 'ann']) f.man[key] = { ...f.man[key], t };
      },
      '点灯とアナウンスを同時刻で記録',
    );
  },

  /** 揺れなどの一時的な点灯だったとき。点灯と消灯をメモに移し、次の点灯を待つ */
  recordSignOffAgain() {
    const t = acceptTap();
    if (t == null) return;
    changeFlight(
      currentFlight(),
      (f) => {
        addLogs(
          f,
          { t: f.man.sOn.t, k: 'sOn', s: TEMPORARY_SIGN_TEXT.sOn },
          { t, k: 'sOff', s: TEMPORARY_SIGN_TEXT.sOff },
        );
        delete f.man.sOn;
        unskip(f, 'sOn');
      },
      '一時点灯としてメモに残しました',
    );
  },

  copyAnnouncementTime() {
    changeFlight(
      currentFlight(),
      (f) => {
        f.man.sOn = { ...f.man.sOn, t: f.man.ann.t };
        unskip(f, 'sOn');
      },
      '同じ時刻にしました',
    );
  },

  skipEvent({ key }) {
    changeFlight(
      currentFlight(),
      (f) => {
        f.skip = [...(f.skip || []), key];
      },
      `${getEvent(key).label}を飛ばしました`,
    );
  },

  editTime: ({ key }) => openTimeDialog(key),
  editLog: ({ id }) => openLogDialog(id),

  addLog() {
    const flight = currentFlight();
    const now = Date.now();
    const t = isActive(flight) ? now : (eventTime(flight, 'off') ?? flight.std ?? now);
    const log = { id: createId(), t, s: '' };
    changeFlight(flight, (f) => {
      f.log ||= [];
      f.log.push(log);
    });
    openLogDialog(log.id, { isNew: true });
  },
};
