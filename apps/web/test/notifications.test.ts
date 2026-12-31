import assert from "node:assert/strict";
import { test } from "node:test";
import { notify } from "../src/server/service.ts";
import { app, START } from "./app.ts";

/** A new member, and what the app does with the notifications. */
async function member(a = app(), n = 1) {
  const token = await a.join(n);
  const { id } = await a.me(token);
  return {
    a,
    add: (createdAt = START) => notify(a.db, id, "알림", null, createdAt),
    /** The IDs in the list, newest first. */
    list: async () => (await a.me(token)).notifications.map((x) => x.id),
    see: async (lastId: number | undefined) => {
      const answer = await a.call("POST", "/notifications/seen", token, { lastId });
      assert.deepEqual([answer.status, answer.data], [200, { ok: true }]);
    },
    token,
    unread: async () => (await a.me(token)).unread,
  };
}

test("a notification is unread until the list is seen", async () => {
  const m = await member();
  assert.equal(await m.unread(), 0);
  m.add();
  m.add();
  assert.equal(await m.unread(), 2);
  await m.see((await m.list())[0]);
  assert.equal(await m.unread(), 0);
  m.add();
  assert.equal(await m.unread(), 1);
});

test("a notification that the list did not show stays unread", async () => {
  const m = await member();
  m.add();
  const [shown] = await m.list();
  m.add();
  await m.see(shown);
  assert.equal(await m.unread(), 1);
});

test("a late report never brings a notification back", async () => {
  const m = await member();
  m.add();
  m.add();
  const [newest, older] = await m.list();
  await m.see(newest);
  await m.see(older);
  assert.equal(await m.unread(), 0);
});

test("a notification with an earlier time is still new", async () => {
  const m = await member();
  m.add();
  await m.see((await m.list())[0]);
  m.add(START - 1000);
  assert.equal(await m.unread(), 1);
});

test("a wrong ID hides nothing that comes later", async () => {
  const m = await member();
  m.add();
  await m.see(Number.MAX_SAFE_INTEGER);
  assert.equal(await m.unread(), 0);
  m.add();
  assert.equal(await m.unread(), 1);

  const other = await member(m.a, 2);
  other.add();
  await m.see((await other.list())[0]);
  assert.deepEqual([await m.unread(), await other.unread()], [0, 1]);
  m.add();
  assert.deepEqual([await m.unread(), await other.unread()], [1, 1]);
});

test("the count covers more than the list", async () => {
  const m = await member();
  for (let i = 0; i < 31; i += 1) m.add();
  const shown = await m.list();
  assert.deepEqual([await m.unread(), shown.length], [31, 30]);
  await m.see(shown[0]);
  assert.equal(await m.unread(), 0);
});

test("the report needs a member and a number", async () => {
  const { a, token } = await member();
  const status = async (who: string | null, body: unknown) =>
    (await a.call("POST", "/notifications/seen", who, body)).status;
  assert.equal(await status(null, { lastId: 1 }), 401);
  assert.equal(await status(token, {}), 400);
  assert.equal(await status(token, { lastId: "1" }), 400);
});
