/**
 * All calendar rules use Korean time. Korea has no daylight saving time, so a
 * fixed offset gives the same result in Node, browsers and Hermes.
 */
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const KST_OFFSET = 9 * HOUR;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** Whole days since the epoch, counted on the Korean calendar. */
export function kstDayNumber(at: number): number {
  return Math.floor((at + KST_OFFSET) / DAY);
}

/** Epoch milliseconds of `hour`:`minute` KST on the given day number. */
export function kstTime(dayNumber: number, hour = 0, minute = 0): number {
  return dayNumber * DAY + hour * HOUR + minute * 60_000 - KST_OFFSET;
}

export function daysUntil(startsAt: number, now: number): number {
  return kstDayNumber(startsAt) - kstDayNumber(now);
}

export function kstParts(at: number) {
  const d = new Date(at + KST_OFFSET);
  return {
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    month: d.getUTCMonth() + 1,
    weekday: WEEKDAYS[d.getUTCDay()] ?? "",
    weekdayIndex: d.getUTCDay(),
    year: d.getUTCFullYear(),
  };
}

export function dayKey(at: number): string {
  return new Date(at + KST_OFFSET).toISOString().slice(0, 10);
}

/** Parses `YYYY-MM-DD`. Returns null for anything that is not a real date. */
export function parseDayKey(key: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const ms = Date.parse(`${key}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== key) return null;
  return ms / DAY;
}

function clock(hour: number, minute: number): string {
  const period = hour < 12 ? "오전" : hour < 18 ? "오후" : "저녁";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${period} ${h}시${minute ? ` ${minute}분` : ""}`;
}

export function formatDateTime(at: number): string {
  const p = kstParts(at);
  return `${p.month}월 ${p.day}일 (${p.weekday}) ${clock(p.hour, p.minute)}`;
}

/** For a time on a day that the screen already shows. */
export function formatTime(at: number): string {
  const p = kstParts(at);
  return clock(p.hour, p.minute);
}

export function formatDate(at: number): string {
  const p = kstParts(at);
  return `${p.month}월 ${p.day}일 (${p.weekday})`;
}

export function formatWon(amount: number): string {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}원`;
}

/** A moment on two clocks of the same device. */
export interface Moment {
  /** Nobody can change it, but it can stop while the device sleeps. */
  steady: number;
  /** It runs during a sleep, but somebody can change it. */
  wall: number;
}

/** The longer of the two times, so that a countdown is never too long. The next answer corrects it. */
export function elapsed(from: Moment, to: Moment): number {
  return Math.max(0, to.steady - from.steady, to.wall - from.wall);
}
