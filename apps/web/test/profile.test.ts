import assert from "node:assert/strict";
import { test } from "node:test";
import { toProfileCard, type MatchSession, type Profile, type ProfileCard } from "@hanbakwi/domain";
import { app } from "./app.ts";

const EMPTY = { idealType: "", introduction: "" };
const FIRST = { idealType: "산책을 좋아하는 분", introduction: "주말마다 빵을 구워요." };

test("a member writes, edits and deletes the profile", async () => {
  const a = app();
  const token = await a.join(1);
  const read = async () => (await a.call<Profile>("GET", "/profile", token)).data;
  assert.deepEqual(await read(), EMPTY);
  const saved = await a.call<Profile>("POST", "/profile", token, {
    ...FIRST,
    introduction: `  ${FIRST.introduction}\n`,
  });
  assert.deepEqual([saved.status, saved.data], [200, FIRST]);
  assert.deepEqual(await read(), FIRST);
  await a.call("POST", "/profile", token, { ...FIRST, idealType: "" });
  assert.deepEqual(await read(), { ...FIRST, idealType: "" });
  await a.call("POST", "/profile", token, { idealType: " ", introduction: "\n" });
  assert.deepEqual(await read(), EMPTY);
  const { id } = await a.me(token);
  assert.equal(a.db.prepare("SELECT 1 FROM profiles WHERE user_id = ?").get(id), undefined);
});

test("a visitor has no profile", async () => {
  const a = app();
  for (const [method, path] of [
    ["GET", "/profile"],
    ["POST", "/profile"],
    ["GET", "/profiles/anybody"],
  ] as const)
    assert.equal((await a.call(method, path, null)).status, 401, `${method} ${path}`);
});

test("a refused profile keeps the saved one", async () => {
  const a = app();
  const token = await a.join(1);
  await a.call("POST", "/profile", token, FIRST);
  for (const [body, code] of [
    [{ ...FIRST, introduction: "가".repeat(301) }, "profile"],
    [{ ...FIRST, introduction: "가".repeat(5000) }, "badRequest"],
    [{ ...FIRST, idealType: "010 1234 5678" }, "profile"],
    [{ ...FIRST, idealType: 5 }, "badRequest"],
    [{ introduction: "하나만" }, "badRequest"],
  ] as const) {
    const answer = await a.call<{ code: string }>("POST", "/profile", token, body);
    assert.deepEqual([answer.status, answer.data.code], [400, code]);
  }
  assert.deepEqual((await a.call<Profile>("GET", "/profile", token)).data, FIRST);
});

test("300 emoji fit", async () => {
  const a = app();
  const token = await a.join(1);
  const introduction = "😀".repeat(300);
  const saved = await a.call<Profile>("POST", "/profile", token, { idealType: "", introduction });
  assert.deepEqual([saved.status, saved.data.introduction], [200, introduction]);
});

test("a member sees the own card, and nobody else can read it", async () => {
  const a = app();
  const [owner, other] = [await a.join(1), await a.join(2, "female")];
  await a.call("POST", "/profile", owner, FIRST);
  const me = await a.me(owner);
  const own = await a.call<ProfileCard>("GET", `/profiles/${me.id}`, owner);
  assert.deepEqual([own.status, own.data], [200, toProfileCard(me, FIRST)]);

  const refused = await a.call("GET", `/profiles/${me.id}`, other);
  const unknown = await a.call("GET", "/profiles/nobody", other);
  assert.equal(refused.status, 404);
  assert.deepEqual([refused.status, refused.data], [unknown.status, unknown.data]);
});

test("people of the same ended meetup get no profile text", async () => {
  const a = app();
  const [owner, other] = [await a.join(1), await a.join(2, "female")];
  await a.call("POST", "/profile", owner, FIRST);
  const { id } = await a.me(owner);
  const session = (await a.call<MatchSession[]>("GET", "/matches", other)).data[0];
  assert.ok(session);
  a.db
    .prepare(
      `INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at)
      VALUES ('shared', ?, ?, 0, 0, 0, 0, 0)`
    )
    .run(id, session.scheduleId);
  const matches = await a.call<MatchSession[]>("GET", "/matches", other);
  assert.ok(matches.data[0]?.people.some((p) => p.id === id));
  const answers = [
    matches,
    await a.call("GET", "/me", other),
    await a.call("GET", `/schedules/${session.scheduleId}/roster`, other),
  ];
  for (const { data } of answers)
    for (const text of Object.values(FIRST)) assert.ok(!JSON.stringify(data).includes(text));
  assert.equal((await a.call("GET", `/profiles/${id}`, other)).status, 404);
});
