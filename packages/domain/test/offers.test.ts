import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bestCoupon,
  canSendAds,
  couponLabel,
  DAY,
  defaultOfferText,
  isAtRisk,
  isOfferPercent,
  kstTime,
  OFFER_TEXT_MAX,
  offerPrice,
  parseDayKey,
  pushExpiresAt,
  pushTarget,
  quotePayment,
  shortGenders,
  usableCoupons,
  type Coupon,
  type Schedule,
} from "../src/index.ts";

const TODAY = parseDayKey("2027-03-10") ?? 0;
const NOW = kstTime(TODAY, 12);

function schedule(over: Partial<Schedule> = {}): Schedule {
  return {
    birthYears: { female: null, male: null },
    capacity: { female: 12, male: 12 },
    earlyUntil: null,
    id: "s1",
    listPrice: { female: 35000, male: 49000 },
    meetupId: "m1",
    price: { female: 35000, male: 49000 },
    jobGroups: { female: null, male: null },
    requiredChecks: ["marital"],
    startsAt: kstTime(TODAY + 4, 19),
    state: "open",
    taken: { female: 5, male: 6 },
    venue: "v",
    ...over,
  };
}
const offer = (percent: number, over: Partial<Coupon> = {}): Coupon => ({
  expiresAt: NOW + 1,
  id: "offer",
  label: "",
  percent,
  scheduleId: "s1",
  ...over,
});
const normal: Coupon = { expiresAt: null, id: "normal", label: "", percent: 10, scheduleId: null };

test("at risk: 3 to 5 Korean days ahead, open, and short of one gender", () => {
  const at = (days: number) => schedule({ startsAt: kstTime(TODAY + days, 19) });
  assert.deepEqual(
    [2, 3, 4, 5, 6].map((d) => isAtRisk(at(d), NOW)),
    [false, true, true, true, false]
  );
  assert.equal(isAtRisk(schedule({ taken: { female: 6, male: 6 } }), NOW), false);
  assert.equal(isAtRisk(schedule({ state: "confirmed" }), NOW), false);
  assert.deepEqual(shortGenders(schedule()), ["female"]);
  assert.deepEqual(shortGenders(schedule({ taken: { female: 5, male: 5 } })), ["male", "female"]);
});

test("an offer applies to the list price and does not stack", () => {
  assert.equal(offerPrice(49000, 20), 39200);
  assert.equal(quotePayment(39000, offer(20), 0, 49000).couponDiscount, 0);
  assert.equal(quotePayment(39000, offer(30), 0, 49000).couponDiscount, 4700);
  assert.equal(quotePayment(39000, offer(30), 10000, 49000).cash, 24300);
});

test("advertising stops from 21:00 to 08:00 KST", () => {
  const send = (hour: number, minute = 0) => canSendAds(kstTime(TODAY, hour, minute));
  assert.deepEqual([send(7, 59), send(8), send(20, 59), send(21)], [false, true, true, false]);
});

test("the percentage is a whole number from 5 to 50", () => {
  assert.deepEqual([4, 5, 50, 51, 20.5, Number.NaN].map(isOfferPercent), [
    false,
    true,
    true,
    false,
    false,
    false,
  ]);
});

test("the default text names the meetup, the maximum price and the first-come rule", () => {
  const text = defaultOfferText({ maxPrice: 39200, startsAt: NOW, title: "광화문 모임" });
  assert.match(text, /광화문 모임/);
  assert.match(text, /39,200원 이하/);
  assert.match(text, /먼저 결제한 분/);
  assert.ok(text.length <= OFFER_TEXT_MAX);
});

test("an offer is usable for its own schedule until it expires", () => {
  const ids = (coupons: Coupon[], scheduleId = "s1", now = NOW) =>
    usableCoupons(coupons, scheduleId, now).map((c) => c.id);
  assert.deepEqual(ids([offer(20), normal]), ["offer", "normal"]);
  assert.deepEqual(ids([offer(20), normal], "s2"), ["normal"]);
  assert.deepEqual(ids([offer(20, { expiresAt: NOW }), normal]), ["normal"]);
});

test("the best coupon is the one that saves the most now", () => {
  assert.equal(bestCoupon([offer(20), normal], 39000, 49000)?.id, "normal");
  assert.equal(bestCoupon([normal, offer(30)], 39000, 49000)?.id, "offer");
  assert.equal(bestCoupon([offer(20)], 39000, 49000), null);
  assert.equal(bestCoupon([], 39000, 49000), null);
});

test("a coupon with an end shows it", () => {
  const label = (c: Coupon) => couponLabel({ ...c, label: "혜택" });
  assert.equal(label(normal), "혜택 10%");
  assert.equal(
    label(offer(20, { expiresAt: kstTime(TODAY, 20) })),
    "혜택 20% · 3월 10일 (수) 저녁 8시까지"
  );
});

test("a push opens a meetup only when it carries plain IDs", () => {
  assert.deepEqual(pushTarget({ meetupId: "m17", scheduleId: "s040" }), {
    meetupId: "m17",
    scheduleId: "s040",
  });
  for (const scheduleId of [undefined, 3, "../x"])
    assert.deepEqual(pushTarget({ meetupId: "m17", scheduleId }), {
      meetupId: "m17",
      scheduleId: null,
    });
  for (const data of [null, undefined, "m17", {}, { meetupId: 3 }, { meetupId: "../login" }])
    assert.equal(pushTarget(data), null);
});

test("a late push ends at 21:00 or at the end of the offer, whichever is first", () => {
  const nine = kstTime(TODAY, 21);
  assert.equal(pushExpiresAt(NOW, nine + DAY), nine);
  assert.equal(pushExpiresAt(NOW, kstTime(TODAY, 20)), kstTime(TODAY, 20));
});
