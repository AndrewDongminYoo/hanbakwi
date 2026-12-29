import assert from "node:assert/strict";
import { test } from "node:test";
import {
  confirmationDeadline,
  DAY,
  HOUR,
  kstDayNumber,
  kstTime,
  type OfferResult,
  type OrderView,
} from "@hanbakwi/domain";
import { listAtRisk, offerDraft } from "../src/server/offers.ts";
import { createSendPush, type PushMessage } from "../src/server/push.ts";
import { app, START } from "./app.ts";

const PASSWORD = "operator-password-1";
process.env.ADMIN_PASSWORD = PASSWORD;

type App = ReturnType<typeof app>;
type Refusal = OfferResult & { code: string };

const scheduleOf = (a: App, meetup: string) => {
  const found = listAtRisk(a.db, START).find((s) => s.meetupId === meetup);
  assert.ok(found, `${meetup} is not at risk`);
  return found;
};

async function consenting(a: App, n: number, gender: "female" | "male" = "female", born?: string) {
  const token = await a.join(n, gender, born);
  await a.call("PUT", "/ad-consent", token);
  return { id: (await a.me(token)).id, token };
}

function send(
  a: App,
  cookie: string | null,
  userIds: string[],
  over: Partial<{ gender: string; percent: number; scheduleId: string; text: string }> = {}
) {
  return a.call<Refusal>(
    "POST",
    "/admin/offers",
    null,
    {
      gender: "female",
      percent: 20,
      scheduleId: scheduleOf(a, "m17").id,
      text: "함께해요",
      userIds,
      ...over,
    },
    cookie ? { cookie } : {}
  );
}

const offerCount = (a: App) => a.db.prepare("SELECT count(*) AS n FROM offers").get()?.n;

test("without a password of 16 characters every operator route is 404", async () => {
  const a = app();
  try {
    for (const value of [undefined, "x".repeat(15)]) {
      if (value === undefined) delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = value;
      const login = await a.call("POST", "/admin/login", null, { password: value ?? "" });
      assert.equal(login.status, 404);
      assert.equal((await a.call("POST", "/admin/offers", null, {})).status, 404);
      assert.equal((await a.call("POST", "/admin/logout", null, {})).status, 404);
      // The body and its type must not tell that the routes exist.
      assert.equal((await a.call("POST", "/admin/login", null, {})).status, 404);
      const plain = { "content-type": "text/plain" };
      assert.equal((await a.call("POST", "/admin/offers", null, {}, plain)).status, 404);
    }
  } finally {
    process.env.ADMIN_PASSWORD = PASSWORD;
  }
});

test("operator session: separate cookie, 12 hours, checked on the route", async () => {
  const a = app();
  assert.equal((await a.call("POST", "/admin/login", null, { password: "wrong" })).status, 401);
  const login = await a.call("POST", "/admin/login", null, { password: PASSWORD });
  assert.deepEqual([login.status, login.data], [200, { ok: true }]);
  const header = login.headers.get("set-cookie") ?? "";
  for (const part of ["HttpOnly", "SameSite=Strict", "Max-Age=43200"])
    assert.ok(header.includes(part), part);
  const cookie = header.split(";")[0] ?? "";
  const { id, token } = await consenting(a, 1);
  assert.equal((await send(a, null, [id])).status, 401);
  assert.equal((await a.call("POST", "/admin/offers", token, {})).status, 401);
  assert.equal((await send(a, cookie, [id])).status, 200);
  a.clock.now = START + 12 * HOUR;
  assert.equal((await a.call("POST", "/admin/offers", null, {}, { cookie })).status, 401);
});

test("sign-out ends the operator session on the server", async () => {
  const a = app();
  const cookie = await a.operator(PASSWORD);
  await a.call("POST", "/admin/logout", null, {}, { cookie });
  assert.equal((await send(a, cookie, [])).status, 401);
});

test("a new password ends the sessions of the old one", async () => {
  const a = app();
  const cookie = await a.operator(PASSWORD);
  const { id } = await consenting(a, 1);
  try {
    process.env.ADMIN_PASSWORD = "operator-password-2";
    assert.equal((await send(a, cookie, [id])).status, 401);
  } finally {
    process.env.ADMIN_PASSWORD = PASSWORD;
  }
  assert.equal((await send(a, cookie, [id])).status, 200);
});

test("five wrong passwords pause the sign-in for 15 minutes", async () => {
  const a = app();
  const login = async (password: string) =>
    (await a.call("POST", "/admin/login", null, { password })).status;
  for (let i = 0; i < 5; i += 1) assert.equal(await login("wrong"), 401);
  assert.equal(await login(PASSWORD), 429);
  a.clock.now += 15 * 60_000;
  assert.equal(await login(PASSWORD), 200);
});

test("each recipient condition", async () => {
  const a = app();
  const women = scheduleOf(a, "m17");
  const draft = () => offerDraft(a.db, women.id, "female", a.clock.now);
  const has = (id: string) => draft().recipients.some((r) => r.id === id);
  const before = draft().withoutConsent;

  const silent = await a.join(1, "female");
  const silentId = (await a.me(silent)).id;
  assert.equal(has(silentId), false);
  assert.equal(draft().withoutConsent, before + 1);
  await a.call("PUT", "/ad-consent", silent);
  assert.equal(has(silentId), true);
  assert.equal(draft().withoutConsent, before);

  assert.equal(has((await consenting(a, 2, "male")).id), false);

  const newcomer = await consenting(a, 3);
  a.db
    .prepare("UPDATE schedules SET starts_at = ? WHERE id = ?")
    .run(START - HOUR, `demo-${newcomer.id}`);
  assert.equal(has(newcomer.id), false, "the meetup has started but not ended");
  a.db
    .prepare("UPDATE schedules SET starts_at = ? WHERE id = ?")
    .run(START - 2.5 * HOUR, `demo-${newcomer.id}`);
  assert.equal(has(newcomer.id), true, "an evening of 2.5 hours has just ended");

  const applied = await consenting(a, 4);
  await a.buy(applied.token, women.id);
  assert.equal(has(applied.id), false);

  // Only a paid order for a confirmed meetup counts as attendance.
  const absent = await consenting(a, 9);
  a.db.prepare("UPDATE orders SET status = 'cancelled' WHERE user_id = ?").run(absent.id);
  assert.equal(has(absent.id), false);
  const unconfirmed = await consenting(a, 10);
  a.db
    .prepare("UPDATE schedules SET state = 'cancelled' WHERE id = ?")
    .run(`demo-${unconfirmed.id}`);
  assert.equal(has(unconfirmed.id), false);

  const restricted = await consenting(a, 5);
  a.db
    .prepare("INSERT INTO penalties (user_id, kind, at) VALUES (?, 'noShow', ?)")
    .run(restricted.id, START - DAY);
  assert.equal(has(restricted.id), false);

  const offered = await consenting(a, 6);
  await send(a, await a.operator(PASSWORD), [offered.id]);
  assert.equal(has(offered.id), false);

  const men = scheduleOf(a, "m18");
  const old = await consenting(a, 7, "male", "1960-05-05");
  const young = await consenting(a, 8, "male", "1990-05-05");
  const ids = offerDraft(a.db, men.id, "male", START).recipients.map((r) => r.id);
  assert.deepEqual([ids.includes(old.id), ids.includes(young.id)], [false, true]);

  const attended = offerDraft(a.db, men.id, "male", START).recipients.map((r) => r.lastAttendedAt);
  assert.deepEqual(
    attended,
    [...attended].sort((x, y) => y - x)
  );
});

test("the list holds at-risk meetups, and those with an offer until the deadline", async () => {
  const a = app();
  const ids = () => listAtRisk(a.db, a.clock.now).map((s) => s.meetupId);
  assert.deepEqual(ids(), ["m17", "m18"]);
  const women = scheduleOf(a, "m17");
  assert.deepEqual([women.daysLeft, women.short, women.taken.female], [4, ["female"], 4]);
  const { id } = await consenting(a, 1);
  await send(a, await a.operator(PASSWORD), [id]);
  a.clock.now = START + 2 * DAY;
  assert.deepEqual(ids(), ["m17"]);
  a.clock.now = confirmationDeadline(women.startsAt) - 1;
  assert.deepEqual(ids(), ["m17"]);
  a.clock.now += 1;
  await a.call("GET", "/home", null);
  assert.deepEqual(ids(), []);
});

test("a second send reaches new people only, also after the 3-day limit", async () => {
  const a = app();
  const women = scheduleOf(a, "m17").id;
  const [first, second] = [await consenting(a, 1), await consenting(a, 2)];
  const input = { scheduleId: women };
  await send(a, await a.operator(PASSWORD), [first.id], input);
  a.clock.now = START + 2 * DAY;
  const cookie = await a.operator(PASSWORD);
  const again = await send(a, cookie, [first.id, second.id], input);
  assert.deepEqual([again.data.offered, again.data.skipped], [1, 1]);
});

test("a repeated send creates each offer once", async () => {
  const a = app();
  const cookie = await a.operator(PASSWORD);
  const members = [await consenting(a, 1), await consenting(a, 2), await consenting(a, 3)];
  const ids = members.map((m) => m.id);
  const results = await Promise.all([
    send(a, cookie, ids),
    send(a, cookie, [...ids, ids[0] ?? ""]),
  ]);
  assert.equal(
    results.reduce((n, r) => n + r.data.offered, 0),
    3
  );
  assert.equal(
    results.reduce((n, r) => n + r.data.skipped, 0),
    3
  );
  for (const m of members) {
    const me = await a.me(m.token);
    assert.equal(me.coupons.filter((c) => c.scheduleId !== null).length, 1);
    assert.equal(me.notifications.length, 1);
    assert.match(me.notifications[0]?.text ?? "", /^\(광고\) 함께해요[^]*혜택 알림 받기/);
    assert.equal(me.notifications[0]?.meetupId, "m17");
  }
});

test("a send that breaks a rule is refused and creates nothing", async () => {
  const a = app();
  const { id } = await consenting(a, 1);
  const cookie = await a.operator(PASSWORD);
  const refused = async (over: Parameters<typeof send>[3], ids = [id]) => {
    const r = await send(a, cookie, ids, over);
    return [r.status, r.data.code];
  };
  assert.deepEqual(await refused({ percent: 4 }), [400, "percent"]);
  assert.deepEqual(await refused({ percent: 51 }), [400, "percent"]);
  assert.deepEqual(await refused({ text: "  " }), [400, "offerText"]);
  assert.deepEqual(await refused({ text: "가".repeat(201) }), [400, "badRequest"]);
  assert.deepEqual(await refused({ gender: "other" }), [400, "badRequest"]);
  assert.deepEqual(await refused({ gender: "female", scheduleId: scheduleOf(a, "m18").id }), [
    409,
    "notShort",
  ]);
  const far = a.db.prepare("SELECT id FROM schedules WHERE meetup_id = 'm16'").get();
  assert.deepEqual(await refused({ scheduleId: String(far?.id) }), [409, "notAtRisk"]);
  assert.deepEqual(await refused({ scheduleId: "nothing" }), [404, "notFound"]);

  const women = scheduleOf(a, "m17").id;
  a.db.prepare("UPDATE schedules SET sale_female = 28000 WHERE id = ?").run(women);
  assert.deepEqual(await refused({ percent: 20 }), [409, "noDiscount"]);
  a.db.prepare("UPDATE schedules SET sale_female = NULL WHERE id = ?").run(women);

  for (const [hour, minute] of [
    [21, 0],
    [7, 59],
  ] as const) {
    const day = kstDayNumber(START) + (hour < 12 ? 1 : 0);
    a.clock.now = kstTime(day, hour, minute);
    const late = await a.operator(PASSWORD);
    const r = await send(a, late, [id]);
    assert.deepEqual([r.status, r.data.code], [409, "adHours"]);
  }
  assert.equal(offerCount(a), 0);
});

test("an offer that helps only after the early bird is allowed", async () => {
  const a = app();
  const { id, token } = await consenting(a, 1, "male");
  const men = scheduleOf(a, "m18");
  const draft = offerDraft(a.db, men.id, "male", START);
  assert.deepEqual(
    [draft.currentPrice, draft.regularPrice, draft.listPrice],
    [39000, 49000, 49000]
  );
  const r = await send(a, await a.operator(PASSWORD), [id], { gender: "male", scheduleId: men.id });
  assert.equal(r.data.offered, 1);
  assert.equal((await a.me(token)).coupons.length, 2);
});

test("more than 20 people can get an offer in one send", async () => {
  const a = app();
  const ids: string[] = [];
  for (let n = 1; n <= 25; n += 1) ids.push((await consenting(a, n)).id);
  assert.equal((await send(a, await a.operator(PASSWORD), ids)).data.offered, 25);
});

test("counts tell accepted, failed, no device and applications apart", async () => {
  const a = app();
  const members = [await consenting(a, 1), await consenting(a, 2), await consenting(a, 3)];
  for (const [i, m] of members.slice(0, 2).entries())
    await a.call("POST", "/devices", m.token, { token: `ExpoPushToken[device-${i}]` });
  a.push.answer = (m) => (m.to.includes("device-0") ? "accepted" : "unregistered");
  const cookie = await a.operator(PASSWORD);
  const ids = members.map((m) => m.id);
  const result = (await send(a, cookie, ids)).data;
  assert.deepEqual(result, { accepted: 1, failed: 1, noDevice: 1, offered: 3, skipped: 0 });
  const sent = a.push.sent.find((m) => m.to.includes("device-0"));
  assert.deepEqual(sent, {
    body: "함께해요\n수신 거부: 마이 > 혜택 알림 받기",
    channelId: "offers",
    data: { meetupId: "m17", scheduleId: scheduleOf(a, "m17").id },
    expiration: kstTime(kstDayNumber(START), 21) / 1000,
    priority: "high",
    title: "(광고) 한바퀴",
    to: "ExpoPushToken[device-0]",
  });
  const tokens = a.db.prepare("SELECT token FROM push_tokens").all();
  assert.deepEqual(
    tokens.map((t) => t.token),
    ["ExpoPushToken[device-0]"],
    "an unregistered device is deleted"
  );
  const women = scheduleOf(a, "m17");
  assert.deepEqual(women.offers, { accepted: 1, applied: 0, failed: 1, noDevice: 1, offered: 3 });
  const buyer = members[2];
  assert.ok(buyer);
  const order = (await a.buy(buyer.token, women.id)).data;
  assert.equal(scheduleOf(a, "m17").offers.applied, 1);
  const current = (await a.call<OrderView[]>("GET", "/orders", buyer.token)).data[0];
  await a.call("POST", `/orders/${order.id}/cancel`, buyer.token, current?.cancel);
  assert.equal(scheduleOf(a, "m17").offers.applied, 0);
});

test("an offer names its own schedule and lowers the price of that one only", async () => {
  const a = app();
  const { id, token } = await consenting(a, 1);
  const target = await a.onDay(token, 5, "m01");
  const other = (await a.schedules("m01", token)).find((s) => s.block === null);
  assert.ok(other && other.id !== target.id, "another date of the same meetup comes first");
  a.db
    .prepare(
      `DELETE FROM orders WHERE schedule_id = ?1 AND id IN (SELECT o.id FROM orders o
      JOIN users u ON u.id = o.user_id WHERE o.schedule_id = ?1 AND u.gender = 'female' LIMIT 4)`
    )
    .run(target.id);
  const input = { percent: 40, scheduleId: target.id };
  assert.equal((await send(a, await a.operator(PASSWORD), [id], input)).data.offered, 1);
  const me = await a.me(token);
  assert.equal(me.notifications[0]?.scheduleId, target.id);
  const couponId = me.coupons.find((c) => c.scheduleId === target.id)?.id;
  assert.ok(couponId);
  const wrong = await a.call<{ code: string }>("POST", "/quote", token, {
    couponId,
    scheduleId: other.id,
    useCredit: false,
  });
  assert.deepEqual([wrong.status, wrong.data.code], [409, "coupon"]);
  const order = await a.buy(token, target.id, { couponId });
  assert.deepEqual([order.status, order.data.payment.cash], [200, 21000]);
});

test("a signed-out phone and an expired session get no push", async () => {
  const a = app();
  const [out, expired] = [await consenting(a, 1), await consenting(a, 2)];
  await a.call("POST", "/devices", out.token, { token: "ExpoPushToken[out]" });
  await a.call("POST", "/devices", expired.token, { token: "ExpoPushToken[expired]" });
  await a.call("POST", "/auth/logout", out.token);
  a.db.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?").run(START, expired.id);
  const r = (await send(a, await a.operator(PASSWORD), [out.id, expired.id])).data;
  assert.deepEqual([r.offered, r.noDevice, a.push.sent.length], [2, 2, 0]);
});

test("no phone number is part of the operator data", async () => {
  const a = app();
  await consenting(a, 1);
  const data = JSON.stringify([
    listAtRisk(a.db, START),
    offerDraft(a.db, scheduleOf(a, "m17").id, "female", START),
  ]);
  assert.doesNotMatch(data, /010\d{8}/);
});

const message = (n: number): PushMessage => ({
  body: "b",
  channelId: "offers",
  data: { meetupId: "m17", scheduleId: "s040" },
  expiration: 0,
  priority: "high",
  title: "t",
  to: `ExpoPushToken[${n}]`,
});
const messages = Array.from({ length: 101 }, (_, n) => message(n));

test("push: 100 messages per request, and a failed request fails only its own", async () => {
  const broken: Array<() => Promise<Response>> = [
    () => Promise.reject(new Error("network")),
    async () => new Response("{}", { status: 500 }),
    async () => new Response("<html>"),
    async () => Response.json({ data: [] }),
    async () => Response.json(null),
  ];
  for (const second of broken) {
    const sizes: number[] = [];
    const sendPush = createSendPush(async (_url, init) => {
      const batch = JSON.parse(String(init?.body)) as PushMessage[];
      sizes.push(batch.length);
      if (sizes.length === 2) return second();
      return Response.json({ data: batch.map((_, id) => ({ id, status: "ok" })) });
    });
    const results = await sendPush(messages);
    assert.deepEqual(sizes, [100, 1]);
    assert.equal(results.filter((r) => r === "accepted").length, 100);
    assert.equal(results[100], "failed");
  }
});

test("push: one token of another project does not fail the others", async () => {
  const foreign = 37;
  let requests = 0;
  const sendPush = createSendPush(async (_url, init) => {
    requests += 1;
    const batch = JSON.parse(String(init?.body)) as PushMessage[];
    if (batch.length > 1 && batch.some((m) => m.to === message(foreign).to))
      return Response.json(
        { errors: [{ code: "PUSH_TOO_MANY_EXPERIENCE_IDS", message: "" }] },
        { status: 400 }
      );
    return Response.json({
      data: batch.map((m) =>
        m.to === message(foreign).to
          ? { details: { error: "InvalidCredentials" }, status: "error" }
          : { id: "1", status: "ok" }
      ),
    });
  });
  const results = await sendPush(messages.slice(0, 100));
  assert.deepEqual(
    results.flatMap((r, i) => (r === "accepted" ? [] : [i])),
    [foreign]
  );
  assert.ok(requests < 20, `${requests} requests`);
});

test("push: tickets map to results in order, and the reasons are logged", async (t) => {
  const log = t.mock.method(console, "error", () => undefined);
  const sendPush = createSendPush(async () =>
    Response.json({
      data: [
        { id: "1", status: "ok" },
        { details: { error: "DeviceNotRegistered" }, message: "", status: "error" },
        { details: { error: "MessageTooBig" }, message: "", status: "error" },
      ],
    })
  );
  assert.deepEqual(await sendPush(messages.slice(0, 3)), ["accepted", "unregistered", "failed"]);
  assert.deepEqual(log.mock.calls[0]?.arguments, [
    "Push refused:",
    "DeviceNotRegistered, MessageTooBig",
  ]);
  assert.deepEqual(await sendPush([]), []);
});
