import { DAY, HOUR, kstDayNumber } from "./time.ts";
import type { Penalty, PenaltyKind } from "./types.ts";

/** Restriction in days for the nth event of a kind. The last entry repeats. */
const LADDER: Record<PenaltyKind, readonly number[]> = {
  late: [0, 0, 7, 14, 21, Number.POSITIVE_INFINITY],
  lateCancel: [14, 30],
  noShow: [30, 90],
  sameDayCancel: [0, 14],
};

export const LATE_AFTER_MINUTES = 5;

export function penaltyDays(kind: PenaltyKind, count: number): number {
  const ladder = LADDER[kind];
  return ladder[Math.min(count, ladder.length) - 1] ?? 0;
}

/** Penalty for cancelling at `now`, or null when it happens before the day of the meetup. */
export function cancelPenalty(startsAt: number, now: number): PenaltyKind | null {
  if (kstDayNumber(now) < kstDayNumber(startsAt)) return null;
  return startsAt - now >= 4 * HOUR ? "sameDayCancel" : "lateCancel";
}

export function arrivalPenalty(startsAt: number, arrivedAt: number | null): PenaltyKind | null {
  if (arrivedAt === null) return "noShow";
  return arrivedAt - startsAt > LATE_AFTER_MINUTES * 60_000 ? "late" : null;
}

export interface Restriction {
  active: boolean;
  permanent: boolean;
  until: number | null;
}

/**
 * Each kind is counted separately. When restrictions overlap, the next one
 * starts where the previous one ends.
 */
export function restrictionAt(penalties: readonly Penalty[], now: number): Restriction {
  const counts: Record<PenaltyKind, number> = {
    late: 0,
    lateCancel: 0,
    noShow: 0,
    sameDayCancel: 0,
  };
  let until = 0;
  for (const p of [...penalties].sort((a, b) => a.at - b.at)) {
    if (p.at > now) break;
    counts[p.kind] += 1;
    const days = penaltyDays(p.kind, counts[p.kind]);
    if (days === Number.POSITIVE_INFINITY) return { active: true, permanent: true, until: null };
    if (days > 0) until = Math.max(until, p.at) + days * DAY;
  }
  return until > now
    ? { active: true, permanent: false, until }
    : { active: false, permanent: false, until: null };
}
