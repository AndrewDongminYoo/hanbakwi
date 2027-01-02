import { fitsJobGroup, missingChecks, requiredFor, type Condition, type Fact } from "./checks.ts";
import { restrictionAt } from "./penalties.ts";
import { DAY, daysUntil, kstDayNumber, kstTime } from "./time.ts";
import {
  GENDERS,
  type Coupon,
  type Gender,
  type Penalty,
  type Schedule,
  type ScheduleState,
  type Viewer,
} from "./types.ts";

export const MIN_PER_GENDER = 6;
export const LOW_SEATS = 3;

export function seatsLeft(s: Schedule, gender: Gender): number {
  return Math.max(0, s.capacity[gender] - s.taken[gender]);
}

/** True while the schedule still accepts applications from anybody. */
export function isBookable(s: Schedule, now: number): boolean {
  return s.state !== "cancelled" && s.startsAt > now;
}

export function acceptsBirthYear(s: Schedule, viewer: Viewer): boolean {
  const range = s.birthYears[viewer.gender];
  return !range || (viewer.birthYear >= range[0] && viewer.birthYear <= range[1]);
}

export type BlockReason =
  | "age"
  | "alreadyApplied"
  | "cancelled"
  | "checkRequired"
  | "jobGroup"
  | "restricted"
  | "soldOut"
  | "started";

export const BLOCK_MESSAGES: Record<BlockReason, string> = {
  age: "이 일정의 참여 연령에 해당하지 않아요.",
  alreadyApplied: "이미 신청한 일정이에요.",
  cancelled: "취소된 일정이에요.",
  checkRequired: "필수 인증을 마치면 신청할 수 있어요.",
  jobGroup: "이 일정에 참여할 수 있는 직군이 아니에요.",
  restricted: "이용 제한 기간에는 신청할 수 없어요.",
  soldOut: "자리가 모두 찼어요. 대기 등록을 하면 빈자리가 났을 때 알려드려요.",
  started: "이미 시작한 일정이에요.",
};

/** As `BLOCK_MESSAGES`, with the job groups of the date. */
export function blockText(reason: BlockReason, s: Condition, gender: Gender): string {
  const groups = s.jobGroups[gender];
  return reason === "jobGroup" && groups
    ? `이 일정은 ${groups.join(", ")} 직군만 신청할 수 있어요.`
    : BLOCK_MESSAGES[reason];
}

export function blockReason(
  s: Schedule,
  viewer: Viewer,
  context: {
    alreadyApplied: boolean;
    checked: ReadonlySet<Fact>;
    now: number;
    penalties: readonly Penalty[];
  }
): BlockReason | null {
  if (s.state === "cancelled") return "cancelled";
  if (s.startsAt <= context.now) return "started";
  if (context.alreadyApplied) return "alreadyApplied";
  if (restrictionAt(context.penalties, context.now).active) return "restricted";
  if (!acceptsBirthYear(s, viewer)) return "age";
  // Before the checks, because a document would not help this member.
  if (!fitsJobGroup(s, viewer)) return "jobGroup";
  if (missingChecks(requiredFor(s, viewer.gender), context.checked).length > 0)
    return "checkRequired";
  if (seatsLeft(s, viewer.gender) === 0) return "soldOut";
  return null;
}

export const EARLY_BIRD_DAYS = 4;

/** The early-bird price ends exactly four days before the meetup starts. */
export function priceAt(
  terms: {
    earlyPrice: number | null;
    listPrice: number;
    salePrice: number | null;
    startsAt: number;
  },
  now: number
): number {
  if (terms.earlyPrice !== null && now < terms.startsAt - EARLY_BIRD_DAYS * DAY)
    return terms.earlyPrice;
  return terms.salePrice ?? terms.listPrice;
}

export interface Payment {
  /** Price before the coupon and credit. */
  price: number;
  couponDiscount: number;
  creditUsed: number;
  cash: number;
}

/** What a member pays at most with an offer. */
export function offerPrice(listPrice: number, percent: number): number {
  return listPrice - Math.floor((listPrice * percent) / 100);
}

function couponDiscountOf(coupon: Coupon, price: number, listPrice: number): number {
  if (coupon.scheduleId !== null) return Math.max(0, price - offerPrice(listPrice, coupon.percent));
  return Math.floor((price * coupon.percent) / 100);
}

export function quotePayment(
  price: number,
  coupon: Coupon | null,
  creditBalance: number,
  listPrice = price
): Payment {
  const couponDiscount = coupon ? couponDiscountOf(coupon, price, listPrice) : 0;
  const afterCoupon = price - couponDiscount;
  const creditUsed = Math.min(Math.max(0, creditBalance), afterCoupon);
  return { cash: afterCoupon - creditUsed, couponDiscount, creditUsed, price };
}

/** Percentage returned when a member cancels. Counted in Korean calendar days. */
export function refundPercent(startsAt: number, now: number): 0 | 50 | 70 | 100 {
  const days = daysUntil(startsAt, now);
  if (days >= 14) return 100;
  if (days >= 7) return 70;
  if (days >= 5) return 50;
  return 0;
}

export interface Refund {
  percent: number;
  cash: number;
  credit: number;
  restoresCoupon: boolean;
}

/**
 * Cash goes back as cash. In the full-refund window the coupon and credit are
 * restored as they were. In a partial window the same percentage of both is
 * returned as credit.
 */
export function quoteRefund(payment: Payment, percent: number): Refund {
  if (percent >= 100) {
    return {
      cash: payment.cash,
      credit: payment.creditUsed,
      percent: 100,
      restoresCoupon: payment.couponDiscount > 0,
    };
  }
  const share = (amount: number) => Math.floor((amount * percent) / 100);
  return {
    cash: share(payment.cash),
    credit: share(payment.creditUsed + payment.couponDiscount),
    percent,
    restoresCoupon: false,
  };
}

export const CHANGE_MIN_DAYS = 4;

export function canChange(startsAt: number, now: number): boolean {
  return daysUntil(startsAt, now) >= CHANGE_MIN_DAYS;
}

/** Changing to another meetup turns 90% of what was paid into credit. */
export function changeCredit(payment: Payment): number {
  return Math.floor(((payment.cash + payment.creditUsed) * 90) / 100);
}

/** 20:00 KST on the day before the meetup. */
export function confirmationDeadline(startsAt: number): number {
  return kstTime(kstDayNumber(startsAt) - 1, 20);
}

export function settledState(s: Schedule, now: number): ScheduleState {
  if (s.state !== "open" || now < confirmationDeadline(s.startsAt)) return s.state;
  return GENDERS.every((g) => s.taken[g] >= MIN_PER_GENDER) ? "confirmed" : "cancelled";
}

/** The attendee summary is refreshed once a day at 20:00 KST. */
export function rosterSnapshotAt(now: number): number {
  const today = kstTime(kstDayNumber(now), 20);
  return now >= today ? today : today - DAY;
}
