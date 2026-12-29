import type { Gender, ProgramId } from "./types.ts";

const MINUTE = 60_000;
export const ROUND_MS = 10 * MINUTE;
export const CHECK_IN_OPENS_MS = 30 * MINUTE;
/** How long one check-in code is shown. */
export const CODE_MS = 30_000;

/** In the evening program three people face three people, so nobody has a single partner. */
export const hasRounds = (programId: ProgramId): boolean => programId !== "evening";

/** Without a start by the operator, the scheduled end applies. */
export function meetupEnd(m: {
  durationMinutes: number;
  programId: ProgramId;
  rounds: number | null;
  startedAt: number | null;
  startsAt: number;
}): number {
  if (hasRounds(m.programId) && m.startedAt !== null && m.rounds !== null)
    return m.startedAt + m.rounds * ROUND_MS;
  return m.startsAt + m.durationMinutes * MINUTE;
}

export function checkInOpen(startsAt: number, endsAt: number, now: number): boolean {
  return now >= startsAt - CHECK_IN_OPENS_MS && now < endsAt;
}

/** The current round, or null before the first and after the last one. */
export function roundAt(
  startedAt: number,
  rounds: number,
  now: number
): { endsAt: number; round: number } | null {
  const round = Math.floor((now - startedAt) / ROUND_MS) + 1;
  if (round < 1 || round > rounds) return null;
  return { endsAt: startedAt + round * ROUND_MS, round };
}

/** A person who arrives during a round waits for the next one. */
export function firstRound(checkedInAt: number, startedAt: number): number {
  return Math.max(1, Math.ceil((checkedInAt - startedAt) / ROUND_MS) + 1);
}

/** Women stay at the table with their number. Men move to the next table in each round. */
export function tableOf(gender: Gender, number: number, round: number, rounds: number): number {
  return gender === "female" ? number : ((number + round - 2) % rounds) + 1;
}

/** The number that belongs to the same table. That person may not exist. */
export function partnerNumber(
  gender: Gender,
  number: number,
  round: number,
  rounds: number
): number {
  if (gender === "male") return tableOf(gender, number, round, rounds);
  return ((((number - round) % rounds) + rounds) % rounds) + 1;
}

const CHECK_IN_TEXT = /^hanbakwi:check-in:([\w-]+):(\d{6})$/;

/** The content of the QR code at the venue. It is not a link, so other camera apps do nothing with it. */
export const checkInText = (scheduleId: string, code: string): string =>
  `hanbakwi:check-in:${scheduleId}:${code}`;

export function parseCheckInText(text: string): { code: string; scheduleId: string } | null {
  const [, scheduleId, code] = CHECK_IN_TEXT.exec(text) ?? [];
  return scheduleId && code ? { code, scheduleId } : null;
}
