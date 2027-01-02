import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrivalPenalty,
  birthBand,
  blockReason,
  canChange,
  cancelPenalty,
  changeCredit,
  DAY,
  EMPTY_FILTER,
  filterToQuery,
  formatDateTime,
  formatTime,
  HOUR,
  kstTime,
  mutualMatches,
  notificationsLabel,
  parseDayKey,
  parseFilter,
  penaltyDays,
  pickPhase,
  priceAt,
  quotePayment,
  quoteRefund,
  refundPercent,
  restrictionAt,
  rosterSnapshotAt,
  scheduleMatches,
  searchMeetups,
  settledState,
  tapDate,
  type Fact,
  type Meetup,
  type Schedule,
} from "../src/index.ts";

const TODAY = parseDayKey("2027-03-10") ?? 0;
const NOW = kstTime(TODAY, 12);

function schedule(over: Partial<Schedule> = {}): Schedule {
  return {
    birthYears: { female: null, male: [1990, 1996] },
    capacity: { female: 12, male: 12 },
    earlyUntil: null,
    id: "s1",
    listPrice: { female: 30000, male: 50000 },
    meetupId: "m1",
    price: { female: 30000, male: 50000 },
    jobGroups: { female: null, male: null },
    requiredChecks: ["marital"],
    startsAt: kstTime(TODAY + 10, 19),
    state: "open",
    taken: { female: 6, male: 6 },
    venue: "v",
    ...over,
  };
}
const meetup: Meetup = {
  about: [],
  durationMinutes: 120,
  id: "m1",
  includes: "",
  programId: "classic",
  regionId: "seongsu",
  summary: "",
  title: "성수 클래식",
};
const man = { birthYear: 1993, gender: "male", jobGroup: "IT·데이터" } as const;
const woman = { birthYear: 1993, gender: "female", jobGroup: "교육" } as const;

test("refund percentage changes at each calendar-day boundary", () => {
  const expected: Array<[number, number]> = [
    [14, 100],
    [13, 70],
    [7, 70],
    [6, 50],
    [5, 50],
    [4, 0],
    [3, 0],
    [0, 0],
  ];
  for (const [days, percent] of expected) {
    // Same answer at both ends of the day: the rule counts dates, not 24-hour blocks.
    assert.equal(
      refundPercent(kstTime(TODAY + days, 13), kstTime(TODAY, 0)),
      percent,
      `D-${days} 00:00`
    );
    assert.equal(
      refundPercent(kstTime(TODAY + days, 13), kstTime(TODAY, 23, 59)),
      percent,
      `D-${days} 23:59`
    );
  }
});

test("change is allowed until D-4 even though the refund is already 0%", () => {
  assert.equal(canChange(kstTime(TODAY + 4, 10), NOW), true);
  assert.equal(refundPercent(kstTime(TODAY + 4, 10), NOW), 0);
  assert.equal(canChange(kstTime(TODAY + 3, 23), NOW), false);
});

test("coupon and credit follow the refund rule", () => {
  const p = quotePayment(
    50000,
    { expiresAt: null, id: "c", label: "", percent: 10, scheduleId: null },
    15000
  );
  assert.deepEqual(p, { cash: 30000, couponDiscount: 5000, creditUsed: 15000, price: 50000 });
  assert.deepEqual(quoteRefund(p, 100), {
    cash: 30000,
    credit: 15000,
    percent: 100,
    restoresCoupon: true,
  });
  assert.deepEqual(quoteRefund(p, 70), {
    cash: 21000,
    credit: 14000,
    percent: 70,
    restoresCoupon: false,
  });
  assert.deepEqual(quoteRefund(p, 0), { cash: 0, credit: 0, percent: 0, restoresCoupon: false });
  assert.equal(changeCredit(p), 40500);
  assert.equal(quotePayment(30000, null, 90000).cash, 0);
});

test("cancel penalty depends on the day and the four-hour line", () => {
  const start = kstTime(TODAY, 19);
  assert.equal(cancelPenalty(start, kstTime(TODAY - 1, 23, 59)), null);
  assert.equal(cancelPenalty(start, kstTime(TODAY, 0)), "sameDayCancel");
  assert.equal(cancelPenalty(start, start - 4 * HOUR), "sameDayCancel");
  assert.equal(cancelPenalty(start, start - 4 * HOUR + 1), "lateCancel");
});

test("arrival more than five minutes after the start is late", () => {
  assert.equal(arrivalPenalty(NOW, NOW + 5 * 60_000), null);
  assert.equal(arrivalPenalty(NOW, NOW + 5 * 60_000 + 1), "late");
  assert.equal(arrivalPenalty(NOW, null), "noShow");
});

test("penalty ladders", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7].map((n) => penaltyDays("late", n)),
    [0, 0, 7, 14, 21, Infinity, Infinity]
  );
  assert.deepEqual(
    [1, 2, 3].map((n) => penaltyDays("sameDayCancel", n)),
    [0, 14, 14]
  );
  assert.deepEqual(
    [1, 2].map((n) => penaltyDays("lateCancel", n)),
    [14, 30]
  );
  assert.deepEqual(
    [1, 2].map((n) => penaltyDays("noShow", n)),
    [30, 90]
  );
});

test("kinds are counted separately and overlapping restrictions run in sequence", () => {
  const mixed = [
    { at: NOW, kind: "sameDayCancel" },
    { at: NOW, kind: "late" },
  ] as const;
  assert.equal(restrictionAt(mixed, NOW).active, false);
  const stacked = [
    { at: NOW - DAY, kind: "lateCancel" },
    { at: NOW, kind: "noShow" },
  ] as const;
  assert.equal(restrictionAt(stacked, NOW).until, NOW - DAY + 44 * DAY);
  const apart = [
    { at: NOW - 100 * DAY, kind: "lateCancel" },
    { at: NOW, kind: "noShow" },
  ] as const;
  assert.equal(restrictionAt(apart, NOW).until, NOW + 30 * DAY);
  assert.equal(restrictionAt([{ at: NOW - 14 * DAY, kind: "lateCancel" }], NOW).active, false);
  assert.equal(
    restrictionAt(
      Array.from({ length: 6 }, () => ({ at: NOW, kind: "late" as const })),
      NOW
    ).permanent,
    true
  );
});

test("a meetup is settled at 20:00 the day before", () => {
  const s = schedule({ startsAt: kstTime(TODAY + 1, 13) });
  assert.equal(settledState(s, kstTime(TODAY, 19, 59)), "open");
  assert.equal(settledState(s, kstTime(TODAY, 20)), "confirmed");
  assert.equal(
    settledState({ ...s, taken: { female: 5, male: 12 } }, kstTime(TODAY, 20)),
    "cancelled"
  );
});

test("block reasons", () => {
  const ctx = {
    alreadyApplied: false,
    checked: new Set<Fact>(["marital"]),
    now: NOW,
    penalties: [],
  };
  assert.equal(blockReason(schedule(), man, ctx), null);
  assert.equal(blockReason(schedule(), { ...man, birthYear: 1989 }, ctx), "age");
  assert.equal(blockReason(schedule(), { ...woman, birthYear: 1960 }, ctx), null);
  assert.equal(blockReason(schedule({ taken: { female: 0, male: 12 } }), man, ctx), "soldOut");
  assert.equal(blockReason(schedule({ taken: { female: 0, male: 12 } }), woman, ctx), null);
  assert.equal(blockReason(schedule({ startsAt: NOW }), man, ctx), "started");
  assert.equal(blockReason(schedule(), man, { ...ctx, alreadyApplied: true }), "alreadyApplied");
  assert.equal(
    blockReason(schedule(), man, { ...ctx, penalties: [{ at: NOW, kind: "noShow" }] }),
    "restricted"
  );
});

test("a required check comes before the seats, so the waitlist needs it too", () => {
  const ctx = { alreadyApplied: false, checked: new Set<Fact>(), now: NOW, penalties: [] };
  const full = { taken: { female: 0, male: 12 } };
  assert.equal(blockReason(schedule(), man, ctx), "checkRequired");
  assert.equal(blockReason(schedule(full), man, ctx), "checkRequired");
  assert.equal(blockReason(schedule(), { ...man, birthYear: 1989 }, ctx), "age");
  assert.equal(blockReason(schedule({ requiredChecks: [] }), man, ctx), null);
  const both = schedule({ requiredChecks: ["marital", "job"] });
  assert.equal(blockReason(both, man, { ...ctx, checked: new Set(["marital"]) }), "checkRequired");
  assert.equal(blockReason(both, man, { ...ctx, checked: new Set(["job", "marital"]) }), null);
});

test("all conditions must hold for the same schedule", () => {
  const early = schedule({
    id: "a",
    startsAt: kstTime(TODAY + 1, 19),
    taken: { female: 12, male: 11 },
  });
  const later = schedule({ id: "b", startsAt: kstTime(TODAY + 5, 19) });
  const day = { from: "2027-03-11", to: "2027-03-11" };
  const find = (over: object) =>
    searchMeetups([meetup], [early, later], { ...EMPTY_FILTER, ...over }, null, NOW);
  assert.equal(find({ dates: [day] }).length, 1);
  assert.equal(find({ party: 2 }).length, 1);
  assert.equal(find({ dates: [day], party: 2 }).length, 0);
  assert.equal(find({}).at(0)?.scheduleCount, 2);
});

test("two friends need two seats for their own gender", () => {
  const s = schedule({ taken: { female: 11, male: 2 } });
  assert.equal(scheduleMatches(s, { ...EMPTY_FILTER, party: 2 }, woman, NOW), false);
  assert.equal(scheduleMatches(s, { ...EMPTY_FILTER, party: 2 }, man, NOW), true);
});

test("card price ignores a gender that is sold out", () => {
  const s = schedule({ taken: { female: 12, male: 0 } });
  assert.equal(searchMeetups([meetup], [s], EMPTY_FILTER, null, NOW)[0]?.price, 50000);
});

test("filters survive a round trip and reject bad input", () => {
  const f = {
    ...EMPTY_FILTER,
    area: "metro" as const,
    bornFrom: 1990,
    dates: [{ from: "2027-03-11", to: "2027-03-13" }],
    party: 2 as const,
    query: "성수 & 밤",
  };
  assert.deepEqual(parseFilter(new URLSearchParams(filterToQuery(f))), f);
  const bad = parseFilter(
    new URLSearchParams("area=x&dates=2027-02-30,zz,2027-03-12~2027-03-10&region=mars&sort=1")
  );
  assert.deepEqual(bad, EMPTY_FILTER);
  const many = Array.from({ length: 12 }, (_, i) => `2027-03-${10 + i}`).join(",");
  assert.equal(parseFilter(new URLSearchParams({ dates: many })).dates.length, 8);
});

test("calendar taps", () => {
  const one = tapDate([], "2027-03-10", "day", null);
  assert.deepEqual(one.dates, [{ from: "2027-03-10", to: "2027-03-10" }]);
  assert.deepEqual(tapDate(one.dates, "2027-03-10", "day", null).dates, []);
  const start = tapDate(one.dates, "2027-03-15", "range", null);
  assert.equal(start.pendingFrom, "2027-03-15");
  assert.deepEqual(tapDate(start.dates, "2027-03-09", "range", start.pendingFrom).dates, [
    { from: "2027-03-09", to: "2027-03-15" },
  ]);
});

test("contact is shared only when both picked each other", () => {
  const picks = [
    { from: "me", to: "a" },
    { from: "me", to: "b" },
    { from: "a", to: "me" },
    { from: "c", to: "me" },
  ];
  assert.deepEqual(mutualMatches(picks, "me"), ["a"]);
});

test("pick window and roster snapshot", () => {
  assert.equal(pickPhase(NOW, NOW - 1), "upcoming");
  assert.equal(pickPhase(NOW, NOW), "open");
  assert.equal(pickPhase(NOW, NOW + DAY), "closed");
  assert.equal(rosterSnapshotAt(kstTime(TODAY, 19, 59)), kstTime(TODAY - 1, 20));
  assert.equal(rosterSnapshotAt(kstTime(TODAY, 20)), kstTime(TODAY, 20));
});

test("early-bird price ends exactly four days before the start", () => {
  const terms = { earlyPrice: 45000, listPrice: 55000, salePrice: null, startsAt: NOW + 4 * DAY };
  assert.equal(priceAt(terms, NOW - 1), 45000);
  assert.equal(priceAt(terms, NOW), 55000);
  assert.equal(priceAt({ ...terms, salePrice: 50000 }, NOW), 50000);
});

test("birth bands", () => {
  assert.deepEqual([1988, 1990, 1996, 2001].map(birthBand), [
    "80년대 후반",
    "90년대 초반",
    "90년대 중반",
    "00년대 초반",
  ]);
});

test("times are formatted in Korean time", () => {
  assert.equal(formatDateTime(kstTime(TODAY, 19, 30)), "3월 10일 (수) 저녁 7시 30분");
  assert.equal(formatDateTime(kstTime(TODAY, 0)), "3월 10일 (수) 오전 12시");
  assert.equal(formatTime(kstTime(TODAY, 19, 24)), "저녁 7시 24분");
});

test("the name of the bell tells how many notifications are unread", () => {
  assert.equal(notificationsLabel(0), "알림");
  assert.equal(notificationsLabel(3), "알림, 읽지 않은 알림 3개");
});
