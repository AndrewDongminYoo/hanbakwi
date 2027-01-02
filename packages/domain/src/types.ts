import type { Fact } from "./checks.ts";
import type { JobGroup } from "./content.ts";

export type Gender = "female" | "male";
export type PerGender<T> = Record<Gender, T>;
export const GENDERS: readonly Gender[] = ["male", "female"];
export const oppositeGender = (gender: Gender): Gender => (gender === "male" ? "female" : "male");

export type ProgramId = "classic" | "evening" | "restart" | "theme";

export interface Meetup {
  id: string;
  programId: ProgramId;
  regionId: string;
  title: string;
  summary: string;
  about: string[];
  includes: string;
  durationMinutes: number;
}

export type ScheduleState = "cancelled" | "confirmed" | "open";

export interface Schedule {
  id: string;
  meetupId: string;
  startsAt: number;
  state: ScheduleState;
  venue: string;
  /** Price charged now, in KRW. */
  price: PerGender<number>;
  /** Price before promotion. Equal to `price` when there is no promotion. */
  listPrice: PerGender<number>;
  capacity: PerGender<number>;
  taken: PerGender<number>;
  /** Inclusive [oldest, youngest] birth years, or null when there is no limit. */
  birthYears: PerGender<readonly [number, number] | null>;
  /** End of the early-bird price, or null when it does not apply. */
  earlyUntil: number | null;
  /** Who can take part. Null when a gender has no condition. */
  jobGroups: PerGender<readonly JobGroup[] | null>;
  /** What everybody must have checked. A condition also needs the job: see `requiredFor`. */
  requiredChecks: readonly Fact[];
}

export interface Viewer {
  gender: Gender;
  birthYear: number;
  /** As the member entered it. */
  jobGroup: string;
}

export interface Coupon {
  id: string;
  label: string;
  percent: number;
  /** Set for an offer: it works for this schedule only, and it does not stack. */
  scheduleId: string | null;
  expiresAt: number | null;
}

export type PenaltyKind = "late" | "lateCancel" | "noShow" | "sameDayCancel";

export interface Penalty {
  kind: PenaltyKind;
  at: number;
}
