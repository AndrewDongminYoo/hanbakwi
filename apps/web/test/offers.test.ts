import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { confirmationDeadline, DAY, kstDayNumber, type Payment } from "@hanbakwi/domain";
import { openDb } from "../src/server/db.ts";
import { app, START } from "./app.ts";

type App = ReturnType<typeof app>;

/** Gives the member an offer for the schedule, as a send from the operator page does. */
async function giveOffer(a: App, token: string, scheduleId: string, percent: number) {
  const { id } = await a.me(token);
  const row = a.db.prepare("SELECT starts_at AS at FROM schedules WHERE id = ?").get(scheduleId);
  a.db
    .prepare(
      "INSERT INTO coupons (id, user_id, label, percent, schedule_id, expires_at) VALUES ('offer', ?, '혜택', ?, ?, ?)"
    )
    .run(id, percent, scheduleId, confirmationDeadline(Number(row?.at)));
}

test("an old database file names the reset command and is kept", () => {
  const dir = mkdtempSync(join(tmpdir(), "hanbakwi-"));
  const path = join(dir, "old.db");
  try {
    const old = new DatabaseSync(path);
    old.exec("CREATE TABLE users (id TEXT PRIMARY KEY)");
    old.close();
    assert.throws(() => openDb(path, START), /reset-data/);
    assert.ok(existsSync(path));
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

test("a database file opens again after it was created", () => {
  const dir = mkdtempSync(join(tmpdir(), "hanbakwi-"));
  try {
    openDb(join(dir, "new.db"), START).close();
    openDb(join(dir, "new.db"), START).close();
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

test("sample data has one at-risk meetup per gender", () => {
  const { db } = app();
  const taken = db
    .prepare(
      `SELECT s.meetup_id AS meetup, s.starts_at AS at,
      sum(u.gender = 'male') AS men, sum(u.gender = 'female') AS women
      FROM schedules s JOIN orders o ON o.schedule_id = s.id JOIN users u ON u.id = o.user_id
      WHERE s.meetup_id IN ('m17', 'm18') GROUP BY s.id ORDER BY s.starts_at`
    )
    .all();
  assert.deepEqual(
    taken.map((r) => [r.meetup, kstDayNumber(Number(r.at)) - kstDayNumber(START), r.men, r.women]),
    [
      ["m17", 4, 9, 4],
      ["m18", 4, 4, 9],
    ]
  );
});

test("consent is off at first and can be withdrawn", async () => {
  const a = app();
  const token = await a.join(1);
  assert.equal((await a.me(token)).adConsentAt, null);
  assert.equal((await a.call("PUT", "/ad-consent", token)).status, 200);
  assert.equal((await a.me(token)).adConsentAt, START);
  await a.call("DELETE", "/ad-consent", token);
  assert.equal((await a.me(token)).adConsentAt, null);
  assert.equal((await a.call("PUT", "/ad-consent", null)).status, 401);
});

test("a push token follows the installation and its session", async () => {
  const a = app();
  const [first, second] = [await a.join(1), await a.join(2)];
  const device = { token: "ExponentPushToken[abc-123]" };
  const owners = () =>
    a.db
      .prepare("SELECT user_id AS id FROM push_tokens")
      .all()
      .map((r) => r.id);
  assert.equal((await a.call("POST", "/devices", null, device)).status, 401);
  assert.equal((await a.call("POST", "/devices", first, { token: "abc" })).status, 400);
  assert.equal((await a.call("POST", "/devices", first, device)).status, 200);
  assert.equal((await a.call("POST", "/devices", second, device)).status, 200);
  assert.deepEqual(owners(), [(await a.me(second)).id]);
  // A session is one installation, so a new token replaces the old one.
  await a.call("POST", "/devices", second, { token: "ExponentPushToken[new-456]" });
  assert.deepEqual(owners(), [(await a.me(second)).id]);
  await a.call("POST", "/devices", first, device);
  assert.equal(owners().length, 2);
  await a.call("POST", "/auth/logout", first);
  assert.deepEqual(owners(), [(await a.me(second)).id]);
  await a.call("POST", "/auth/logout", second);
  assert.deepEqual(owners(), []);
});

test("an offer works for one schedule until its deadline", async () => {
  const a = app();
  const token = await a.join(1);
  const s = await a.onDay(token, 4, "m18");
  assert.deepEqual([s.listPrice.male, s.price.male], [49000, 39000]);
  await giveOffer(a, token, s.id, 30);
  const quote = (scheduleId: string) =>
    a.call<Payment & { code: string }>("POST", "/quote", token, {
      couponId: "offer",
      scheduleId,
      useCredit: false,
    });
  assert.equal((await quote(s.id)).data.couponDiscount, 4700);
  const other = await a.onDay(token, 14);
  assert.deepEqual(
    [(await quote(other.id)).status, (await quote(other.id)).data.code],
    [409, "coupon"]
  );
  assert.ok((await a.me(token)).coupons.some((c) => c.id === "offer" && c.scheduleId === s.id));
  a.clock.now = confirmationDeadline(s.startsAt);
  assert.ok(!(await a.me(token)).coupons.some((c) => c.id === "offer"));
  assert.equal((await quote(s.id)).data.code, "coupon");
});

test("an offer without a discount is not consumed, and one with a discount is", async () => {
  const a = app();
  for (const [n, percent, discount, left] of [
    [1, 20, 0, true],
    [2, 30, 4700, false],
  ] as const) {
    const token = await a.join(n);
    const s = await a.onDay(token, 4, "m18");
    await giveOffer(a, token, s.id, percent);
    const order = await a.buy(token, s.id, { couponId: "offer" });
    assert.deepEqual([order.status, order.data.payment.couponDiscount], [200, discount]);
    assert.equal(
      (await a.me(token)).coupons.some((c) => c.id === "offer"),
      left
    );
    a.db.prepare("DELETE FROM coupons WHERE id = 'offer'").run();
  }
  assert.ok(a.clock.now < START + DAY);
});
