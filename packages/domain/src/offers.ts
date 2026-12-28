import { MIN_PER_GENDER, quotePayment } from "./booking.ts";
import { daysUntil, formatDateTime, formatWon, kstDayNumber, kstParts, kstTime } from "./time.ts";
import { GENDERS, type Coupon, type Gender, type Schedule } from "./types.ts";

/** Korean calendar days before the start, both inclusive. */
const AT_RISK_DAYS = { max: 5, min: 3 };
/** No advertising from 21:00 to 08:00 KST. */
const AD_HOURS = { from: 8, until: 21 };
export const OFFER_PERCENT = { initial: 20, max: 50, min: 5 };
export const OFFER_TEXT_MAX = 200;
/** People in one send. */
export const OFFER_MAX_PEOPLE = 500;

export function shortGenders(s: Schedule): Gender[] {
  return GENDERS.filter((g) => s.taken[g] < MIN_PER_GENDER);
}

/** True while the operator can still save a meetup that would be cancelled as it stands. */
export function isAtRisk(s: Schedule, now: number): boolean {
  const days = daysUntil(s.startsAt, now);
  return (
    s.state === "open" &&
    days >= AT_RISK_DAYS.min &&
    days <= AT_RISK_DAYS.max &&
    shortGenders(s).length > 0
  );
}

export function isOfferPercent(value: number): boolean {
  return Number.isInteger(value) && value >= OFFER_PERCENT.min && value <= OFFER_PERCENT.max;
}

export function canSendAds(now: number): boolean {
  const { hour } = kstParts(now);
  return hour >= AD_HOURS.from && hour < AD_HOURS.until;
}

/** The price is a maximum, because the early-bird price may be lower while it lasts. */
export function defaultOfferText(input: {
  maxPrice: number;
  startsAt: number;
  title: string;
}): string {
  return `${input.title}, ${formatDateTime(input.startsAt)} 모임에 ${formatWon(input.maxPrice)} 이하로 참여할 수 있어요. 전날 저녁 8시까지 쓸 수 있고, 자리는 먼저 결제한 분께 드려요.`;
}

export function usableCoupons(
  coupons: readonly Coupon[],
  scheduleId: string,
  now: number
): Coupon[] {
  return coupons.filter(
    (c) =>
      (c.scheduleId === null || c.scheduleId === scheduleId) &&
      (c.expiresAt === null || c.expiresAt > now)
  );
}

/** The coupon that saves the most, or null when none lowers the price. */
export function bestCoupon(
  coupons: readonly Coupon[],
  price: number,
  listPrice: number
): Coupon | null {
  let best: Coupon | null = null;
  let most = 0;
  for (const c of coupons) {
    const { couponDiscount } = quotePayment(price, c, 0, listPrice);
    if (couponDiscount > most) [best, most] = [c, couponDiscount];
  }
  return best;
}

export function couponLabel(c: Coupon): string {
  const end = c.expiresAt === null ? "" : ` · ${formatDateTime(c.expiresAt)}까지`;
  return `${c.label} ${c.percent}%${end}`;
}

/** When a push that was not delivered yet must be dropped: no advertising at night or after the end. */
export function pushExpiresAt(now: number, deadline: number): number {
  return Math.min(deadline, kstTime(kstDayNumber(now), AD_HOURS.until));
}

const plainId = (value: unknown) =>
  typeof value === "string" && /^[\w-]+$/.test(value) ? value : null;

/** What to open for a tapped push, or null when the data is not ours. */
export function pushTarget(data: unknown): { meetupId: string; scheduleId: string | null } | null {
  if (typeof data !== "object" || data === null) return null;
  const { meetupId, scheduleId } = data as Record<string, unknown>;
  const id = plainId(meetupId);
  return id === null ? null : { meetupId: id, scheduleId: plainId(scheduleId) };
}
