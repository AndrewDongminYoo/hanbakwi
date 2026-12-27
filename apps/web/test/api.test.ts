import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CONSENTS,
  DAY,
  HOUR,
  kstDayNumber,
  kstTime,
  parseDayKey,
  type Home,
  type MatchSession,
  type Me,
  type MeetupDetail,
  type MeetupList,
  type OrderView,
  type Payment,
  type Roster,
  type ScheduleView,
} from "@hanbakwi/domain";
import type { User } from "../src/server/auth.ts";
import { openDb } from "../src/server/db.ts";
import { handle } from "../src/server/router.ts";
import * as service from "../src/server/service.ts";

const START = kstTime(parseDayKey("2027-03-10") ?? 0, 12);
const consents = CONSENTS.map((c) => c.id);

function app() {
  const db = openDb(":memory:", START);
  const clock = { now: START };
  async function call<T>(
    method: string,
    path: string,
    token: string | null,
    body?: unknown
  ): Promise<{ data: T; headers: Headers; status: number }> {
    const headers: Record<string, string> = { "x-client": "native" };
    if (token) headers.authorization = `Bearer ${token}`;
    if (method === "POST") headers["content-type"] = "application/json";
    const request = new Request(`http://test/api${path}`, {
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
      headers,
      method,
    });
    const response = await handle(request, db, clock.now);
    return {
      data: (await response.json()) as T,
      headers: response.headers,
      status: response.status,
    };
  }
  async function join(n: number, gender: "female" | "male" = "male", birthDate = "1993-05-05") {
    const phone = `0101234${String(n).padStart(4, "0")}`;
    const code = (await call<{ demoCode: string }>("POST", "/auth/request", null, { phone })).data
      .demoCode;
    const identity = { birthDate, gender, jobGroup: "개발·데이터", name: `테스트${n}` };
    const login = await call<{ token: string }>("POST", "/auth/verify", null, {
      code,
      identity,
      phone,
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    return login.data.token;
  }
  async function schedules(meetup: string, token: string | null) {
    return (await call<MeetupDetail>("GET", `/meetups/${meetup}`, token)).data.schedules;
  }
  async function onDay(token: string | null, days: number, meetup = "m01"): Promise<ScheduleView> {
    const found = (await schedules(meetup, token)).find(
      (s) => kstDayNumber(s.startsAt) - kstDayNumber(START) === days
    );
    assert.ok(found, `no schedule at D-${days}`);
    return found;
  }
  async function buy(
    token: string,
    scheduleId: string,
    over: { couponId?: string; useCredit?: boolean } = {}
  ) {
    const input = {
      couponId: over.couponId ?? null,
      scheduleId,
      useCredit: over.useCredit ?? false,
    };
    const quote = await call<Payment>("POST", "/quote", token, input);
    return call<OrderView & { code: string }>("POST", "/orders", token, {
      ...input,
      consents,
      expectedCash: quote.data.cash,
    });
  }
  const me = async (token: string) => (await call<Me>("GET", "/me", token)).data;
  return { buy, call, clock, db, join, me, onDay, schedules };
}

test("visitors can browse but cannot see the roster or apply", async () => {
  const a = app();
  const home = (await a.call<Home>("GET", "/home", null)).data;
  assert.ok(home.thisWeek.length > 0 && home.nearby.length > 0 && home.themed.length > 0);
  const s = await a.onDay(null, 14);
  assert.equal((await a.call("GET", `/schedules/${s.id}/roster`, null)).status, 401);
  assert.equal((await a.call("POST", "/orders", null)).status, 401);
});

test("the server rejects every schedule that the member cannot book", async () => {
  const a = app();
  const full = await a.onDay(null, 7);
  const token = await a.join(1, "male", `${full.birthYears.male?.[0]}-05-05`);
  assert.equal((await a.onDay(token, 7)).block, "soldOut");
  const refused = await a.buy(token, full.id);
  assert.deepEqual([refused.status, refused.data.code], [409, "soldOut"]);
  const old = await a.join(2, "male", "1970-01-01");
  const s = await a.onDay(old, 14);
  assert.equal((await a.buy(old, s.id)).data.code, "age");
  const ok = (await a.schedules("m01", token)).find((x) => x.block === null);
  assert.ok(ok);
  assert.equal((await a.buy(token, ok.id)).status, 200);
  assert.equal((await a.buy(token, ok.id)).data.code, "alreadyApplied");
});

test("consents and the displayed price are checked", async () => {
  const a = app();
  const token = await a.join(1);
  const s = (await a.schedules("m01", token)).find((x) => x.block === null && x.earlyUntil);
  assert.ok(s);
  const input = { couponId: null, scheduleId: s.id, useCredit: false };
  assert.equal(
    (
      await a.call<{ code: string }>("POST", "/orders", token, {
        ...input,
        consents: ["refund"],
        expectedCash: s.price.male,
      })
    ).data.code,
    "consent"
  );
  assert.equal(s.price.male, s.listPrice.male - 10000);
  a.clock.now = s.earlyUntil ?? 0;
  const stale = await a.call<{ code: string }>("POST", "/orders", token, {
    ...input,
    consents,
    expectedCash: s.price.male,
  });
  assert.deepEqual([stale.status, stale.data.code], [409, "priceChanged"]);
});

test("the last seat goes to one person, and a cancellation tells the waiting member", async () => {
  const a = app();
  const s = await a.onDay(null, 5);
  assert.equal(s.lowSeats.male, 1);
  const range = s.birthYears.male ?? [1990, 1990];
  const born = `${range[0]}-05-05`;
  const [first, second] = [await a.join(1, "male", born), await a.join(2, "male", born)];
  assert.equal(
    (await a.call<{ code: string }>("PUT", `/waitlist/${s.id}`, second)).data.code,
    "seatOpen"
  );
  const results = await Promise.all([a.buy(first, s.id), a.buy(second, s.id)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const [winner, loser] = results[0]?.status === 200 ? [first, second] : [second, first];
  assert.equal((await a.call("PUT", `/waitlist/${s.id}`, loser)).status, 200);
  const order = results.find((r) => r.status === 200)?.data;
  assert.ok(order?.cancel);
  assert.equal(order.cancel.percent, 50);
  const cancelled = await a.call<OrderView>(
    "POST",
    `/orders/${order.id}/cancel`,
    winner,
    order.cancel
  );
  assert.equal(cancelled.data.status, "cancelled");
  assert.match((await a.me(loser)).notifications[0]?.text ?? "", /빈자리/);
  // Waiting never books by itself.
  assert.equal(
    (await a.call<OrderView[]>("GET", "/orders", loser)).data.filter((o) => o.scheduleId === s.id)
      .length,
    0
  );
});

test("full refund restores the coupon, partial refund becomes credit", async () => {
  const a = app();
  const token = await a.join(1, "female");
  const coupon = (await a.me(token)).coupons[0];
  assert.ok(coupon);
  const far = (await a.buy(token, (await a.onDay(token, 14)).id, { couponId: coupon.id })).data;
  assert.equal(far.payment.couponDiscount, Math.floor(far.payment.price / 10));
  assert.equal((await a.me(token)).coupons.length, 0);
  assert.equal(
    (
      await a.call<{ code: string }>("POST", `/orders/${far.id}/cancel`, token, {
        cash: 1,
        credit: 0,
      })
    ).data.code,
    "refundChanged"
  );
  await a.call("POST", `/orders/${far.id}/cancel`, token, far.cancel);
  assert.equal((await a.me(token)).coupons.length, 1);
  const near = (await a.buy(token, (await a.onDay(token, 7)).id, { couponId: coupon.id })).data;
  assert.equal(near.cancel?.percent, 70);
  await a.call("POST", `/orders/${near.id}/cancel`, token, near.cancel);
  const after = await a.me(token);
  assert.deepEqual(
    [after.coupons.length, after.credit],
    [0, Math.floor(near.payment.couponDiscount * 0.7)]
  );
  assert.equal(
    (await a.call<{ code: string }>("POST", `/orders/${near.id}/cancel`, token, near.cancel)).data
      .code,
    "notActive"
  );
});

test("change gives 90% credit at D-4 and is closed at D-3", async () => {
  const a = app();
  const token = await a.join(1, "female");
  const four = (await a.buy(token, (await a.onDay(token, 4)).id)).data;
  assert.deepEqual([four.cancel?.percent, four.changeCredit], [0, four.payment.cash * 0.9]);
  await a.call("POST", `/orders/${four.id}/change`, token, { credit: four.changeCredit });
  assert.equal((await a.me(token)).credit, four.changeCredit);
  const three = (await a.buy(token, (await a.onDay(token, 3)).id, { useCredit: true })).data;
  assert.equal(three.payment.creditUsed, four.changeCredit);
  assert.equal((await a.me(token)).credit, 0);
  assert.equal(three.changeCredit, null);
  assert.equal(
    (await a.call<{ code: string }>("POST", `/orders/${three.id}/change`, token, { credit: 0 }))
      .data.code,
    "changeClosed"
  );
});

test("cancelling within four hours restricts new applications", async () => {
  const a = app();
  const token = await a.join(1, "female");
  const s = await a.onDay(token, 3);
  const order = (await a.buy(token, s.id)).data;
  a.clock.now = s.startsAt - 3 * HOUR;
  const current = (await a.call<OrderView[]>("GET", "/orders", token)).data.find(
    (o) => o.id === order.id
  );
  assert.match(current?.cancelWarning ?? "", /14일/);
  await a.call("POST", `/orders/${order.id}/cancel`, token, current?.cancel);
  assert.equal((await a.me(token)).restriction.until, a.clock.now + 14 * DAY);
  assert.equal((await a.buy(token, (await a.onDay(token, 13)).id)).data.code, "restricted");
});

test("settlement confirms full meetups and refunds small ones", async () => {
  const a = app();
  const token = await a.join(1, "female");
  const coupon = (await a.me(token)).coupons[0];
  const small = await a.onDay(token, 2, "m15");
  const order = (await a.buy(token, small.id, { couponId: coupon?.id })).data;
  a.clock.now = kstTime(kstDayNumber(small.startsAt) - 1, 20) - 1;
  assert.equal((await a.call<OrderView[]>("GET", "/orders", token)).data[0]?.status, "paid");
  a.clock.now += 1;
  const settled = (await a.call<OrderView[]>("GET", "/orders", token)).data.find(
    (o) => o.id === order.id
  );
  assert.deepEqual(
    [settled?.status, settled?.refunded],
    ["meetupCancelled", { cash: order.payment.cash, credit: 0 }]
  );
  const after = await a.me(token);
  assert.equal(after.coupons.length, 1);
  assert.equal(after.notifications.length, 1);
  const list = (await a.call<MeetupDetail>("GET", "/meetups/m15", token)).data.schedules;
  assert.ok(!list.some((s) => s.id === small.id));
  const full = await a.onDay(token, 2, "m04");
  assert.equal(full.state, "confirmed");
});

test("the venue is hidden until the meetup is confirmed", async () => {
  const a = app();
  const token = await a.join(1, "female");
  const s = await a.onDay(token, 3);
  assert.equal((await a.buy(token, s.id)).data.venue, null);
  a.clock.now = s.startsAt - DAY + 2 * HOUR;
  assert.ok((await a.call<OrderView[]>("GET", "/orders", token)).data[0]?.venue);
});

test("roster shows bands only and excludes applications after the last update", async () => {
  const a = app();
  const token = await a.join(1, "female");
  const s = await a.onDay(token, 14);
  const before = (await a.call<Roster>("GET", `/schedules/${s.id}/roster`, token)).data;
  await a.buy(token, s.id);
  assert.equal(
    (await a.call<Roster>("GET", `/schedules/${s.id}/roster`, token)).data.people.length,
    before.people.length
  );
  a.clock.now += 9 * HOUR;
  const after = (await a.call<Roster>("GET", `/schedules/${s.id}/roster`, token)).data;
  assert.equal(after.people.length, before.people.length + 1);
  assert.deepEqual(Object.keys(after.people[0] ?? {}).sort(), ["birthBand", "gender", "jobGroup"]);
});

test("contacts are shared only between people who picked each other", async () => {
  const a = app();
  const token = await a.join(1);
  const session = (await a.call<MatchSession[]>("GET", "/matches", token)).data[0];
  assert.ok(session && session.phase === "open");
  assert.ok(session.people.every((p) => p.contact === null));
  const [none, liked] = [session.people[0], session.people[1]];
  assert.ok(none && liked);
  const path = `/matches/${session.scheduleId}/picks`;
  assert.equal(
    (
      await a.call<{ code: string }>("POST", path, token, {
        ids: session.people.slice(0, 4).map((p) => p.id),
      })
    ).data.code,
    "tooMany"
  );
  const result = (await a.call<MatchSession>("POST", path, token, { ids: [none.id, liked.id] }))
    .data;
  assert.deepEqual(
    result.people.filter((p) => p.contact).map((p) => p.id),
    [liked.id]
  );
  // Somebody else picked the member, but the member did not pick them back: nothing is revealed.
  assert.equal(result.people[4]?.contact, null);
  assert.equal(
    (await a.call<{ code: string }>("POST", path, token, { ids: [] })).data.code,
    "alreadyPicked"
  );
  assert.equal((await a.call("POST", path, await a.join(2), { ids: [] })).status, 404);
});

test("invite coupons: friend at once, inviter after the first payment only", async () => {
  const a = app();
  const [inviter, friend] = [await a.join(1), await a.join(2, "female")];
  const code = (await a.me(inviter)).inviteCode;
  assert.equal((await a.call("POST", "/invite", inviter, { code })).status, 400);
  assert.equal((await a.call("POST", "/invite", friend, { code })).status, 200);
  assert.equal((await a.call("POST", "/invite", friend, { code })).status, 409);
  assert.deepEqual(
    [(await a.me(friend)).coupons.length, (await a.me(inviter)).coupons.length],
    [2, 1]
  );
  await a.buy(friend, (await a.onDay(friend, 14)).id);
  await a.buy(friend, (await a.onDay(friend, 13)).id);
  assert.equal((await a.me(inviter)).coupons.length, 2);
});

test("members cannot touch the orders of others", async () => {
  const a = app();
  const [owner, other] = [await a.join(1, "female"), await a.join(2, "female")];
  const order = (await a.buy(owner, (await a.onDay(owner, 14)).id)).data;
  assert.equal(
    (await a.call("POST", `/orders/${order.id}/cancel`, other, order.cancel)).status,
    404
  );
});

test("login codes expire after five wrong attempts, and minors cannot join", async () => {
  const a = app();
  const phone = "01099998888";
  const { demoCode } = (
    await a.call<{ demoCode: string }>("POST", "/auth/request", null, { phone })
  ).data;
  const wrong = demoCode === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i += 1) await a.call("POST", "/auth/verify", null, { code: wrong, phone });
  assert.equal(
    (await a.call<{ code: string }>("POST", "/auth/verify", null, { code: demoCode, phone })).data
      .code,
    "codeExpired"
  );
  const again = (await a.call<{ demoCode: string }>("POST", "/auth/request", null, { phone })).data
    .demoCode;
  const identity = {
    birthDate: "2008-03-11",
    gender: "male",
    jobGroup: "개발·데이터",
    name: "미성년",
  };
  assert.equal(
    (await a.call<{ code: string }>("POST", "/auth/verify", null, { code: again, identity, phone }))
      .data.code,
    "age"
  );
});

test("browsers get an HttpOnly cookie and never see the token", async () => {
  const db = openDb(":memory:", START);
  const post = (path: string, body: object) =>
    handle(
      new Request(`http://test/api${path}`, {
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
      db,
      START
    );
  const { demoCode } = (await (await post("/auth/request", { phone: "01099998888" })).json()) as {
    demoCode: string;
  };
  const identity = { birthDate: "1993-03-11", gender: "male", jobGroup: "개발·데이터", name: "웹" };
  const response = await post("/auth/verify", { code: demoCode, identity, phone: "01099998888" });
  assert.deepEqual(await response.json(), { needsSignup: false, token: null });
  assert.match(response.headers.get("set-cookie") ?? "", /HttpOnly; SameSite=Lax/);
});

test("filters reach the search", async () => {
  const a = app();
  const list = async (q: string) =>
    (await a.call<MeetupList>("GET", `/meetups?${q}`, null)).data.items;
  assert.ok(
    (await list("area=other")).every((m) =>
      ["busan", "chuncheon", "daegu", "daejeon"].includes(m.regionId)
    )
  );
  const prices = (await list("sort=price")).map((m) => m.price);
  assert.deepEqual(
    prices,
    [...prices].sort((x, y) => x - y)
  );
  assert.equal((await list("q=%EC%84%B1%EC%88%98")).length, 1);
});

test("page data holds plain objects only, as React requires for client components", () => {
  const db = openDb(":memory:", START);
  const row = db
    .prepare(
      "SELECT id, name, phone, gender, birth_year AS birthYear, job_group AS jobGroup, invite_code AS inviteCode, invited_by AS invitedBy FROM users WHERE id = 'npc-male-0'"
    )
    .get();
  const user = { ...row } as unknown as User;
  db.exec(
    "INSERT INTO coupons (id, user_id, label, percent) VALUES ('c', 'npc-male-0', 'x', 10); INSERT INTO notifications (user_id, text, created_at) VALUES ('npc-male-0', 'x', 0);"
  );
  const check = (value: unknown): void => {
    if (typeof value !== "object" || value === null) return;
    if (!Array.isArray(value))
      assert.equal(Object.getPrototypeOf(value), Object.prototype, JSON.stringify(value));
    Object.values(value).forEach(check);
  };
  check([
    service.meetupDetail(db, user, "m01", START),
    service.me(db, user, START),
    service.listOrders(db, user, START),
    service.listMatches(db, user, START),
    service.home(db, user, START),
  ]);
});

test("bookmarks use the member's own price and keep meetups that are sold out for them", async () => {
  const a = app();
  const token = await a.join(1, "male");
  for (const id of ["m01", "m12"]) await a.call("PUT", `/bookmarks/${id}`, token);
  const { items } = (await a.call<MeetupList>("GET", "/bookmarks", token)).data;
  const listed = (await a.call<MeetupList>("GET", "/meetups", token)).data.items;
  assert.equal(items.find((m) => m.id === "m01")?.price, listed.find((m) => m.id === "m01")?.price);
  assert.ok(!listed.some((m) => m.id === "m12"), "sold out for men, so not in the search");
  assert.deepEqual(
    [items.find((m) => m.id === "m12")?.price, items.find((m) => m.id === "m12")?.soldOut],
    [30000, ["male"]]
  );
  assert.ok(
    (await a.call<MeetupDetail>("GET", "/meetups/m02", token)).data.bookmarkedIds.includes("m01")
  );
});

test("a full refund of the friend's first order takes back the unused inviter coupon", async () => {
  const a = app();
  const [inviter, friend] = [await a.join(1), await a.join(2, "female")];
  await a.call("POST", "/invite", friend, { code: (await a.me(inviter)).inviteCode });
  const s = await a.onDay(friend, 14);
  for (let i = 0; i < 2; i += 1) {
    const order = (await a.buy(friend, s.id)).data;
    assert.equal((await a.me(inviter)).coupons.length, 2);
    await a.call("POST", `/orders/${order.id}/cancel`, friend, order.cancel);
    assert.equal((await a.me(inviter)).coupons.length, 1);
  }
});

test("login is refused unless the demo mode is switched on", async () => {
  const saved = process.env.DEMO_AUTH;
  delete process.env.DEMO_AUTH;
  try {
    assert.equal(
      (await app().call("POST", "/auth/request", null, { phone: "01099998888" })).status,
      503
    );
  } finally {
    process.env.DEMO_AUTH = saved;
  }
});

test("a used inviter coupon does not come back after the friend's order was fully refunded", async () => {
  const a = app();
  const [inviter, friend] = [await a.join(1, "female"), await a.join(2, "female")];
  await a.call("POST", "/invite", friend, { code: (await a.me(inviter)).inviteCode });
  const s = await a.onDay(friend, 14);
  const earning = (await a.buy(friend, s.id)).data;
  const reward = (await a.me(inviter)).coupons.find((c) => c.percent === 20);
  const spent = (await a.buy(inviter, s.id, { couponId: reward?.id })).data;
  assert.equal(spent.cancel?.restoresCoupon, true);
  await a.call("POST", `/orders/${earning.id}/cancel`, friend, earning.cancel);
  const now = (await a.call<OrderView[]>("GET", "/orders", inviter)).data.find(
    (o) => o.id === spent.id
  );
  assert.equal(now?.cancel?.restoresCoupon, false);
  assert.equal(
    (await a.call("POST", `/orders/${spent.id}/cancel`, inviter, now?.cancel)).status,
    200
  );
  assert.deepEqual(
    (await a.me(inviter)).coupons.map((c) => c.percent),
    [10]
  );
});

test("a revoked inviter coupon is not turned into credit by a partial refund", async () => {
  const a = app();
  const [inviter, friend] = [await a.join(1, "female"), await a.join(2, "female")];
  await a.call("POST", "/invite", friend, { code: (await a.me(inviter)).inviteCode });
  const earning = (await a.buy(friend, (await a.onDay(friend, 14)).id)).data;
  const reward = (await a.me(inviter)).coupons.find((c) => c.percent === 20);
  const spent = (await a.buy(inviter, (await a.onDay(inviter, 7)).id, { couponId: reward?.id }))
    .data;
  assert.ok((spent.cancel?.credit ?? 0) > 0);
  await a.call("POST", `/orders/${earning.id}/cancel`, friend, earning.cancel);
  const now = (await a.call<OrderView[]>("GET", "/orders", inviter)).data.find(
    (o) => o.id === spent.id
  );
  assert.deepEqual([now?.cancel?.cash, now?.cancel?.credit], [spent.cancel?.cash, 0]);
  assert.equal(
    (await a.call("POST", `/orders/${spent.id}/cancel`, inviter, now?.cancel)).status,
    200
  );
  assert.equal((await a.me(inviter)).credit, 0);
});

test("settling a meetup with both the friend and the inviter does not bring the reward back", async () => {
  const a = app();
  const [inviter, friend] = [await a.join(1, "female"), await a.join(2, "female")];
  await a.call("POST", "/invite", friend, { code: (await a.me(inviter)).inviteCode });
  const small = await a.onDay(friend, 2, "m15");
  await a.buy(friend, small.id);
  const reward = (await a.me(inviter)).coupons.find((c) => c.percent === 20);
  assert.equal((await a.buy(inviter, small.id, { couponId: reward?.id })).status, 200);
  a.clock.now = kstTime(kstDayNumber(small.startsAt) - 1, 20);
  const after = await a.me(inviter);
  assert.equal(
    (await a.call<OrderView[]>("GET", "/orders", inviter)).data.find(
      (o) => o.scheduleId === small.id
    )?.status,
    "meetupCancelled"
  );
  assert.deepEqual(
    after.coupons.map((c) => c.percent),
    [10]
  );
});
