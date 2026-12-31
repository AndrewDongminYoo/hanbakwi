import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { ApiError, createClient } from "../src/index.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

const aborted = (signal: AbortSignal | null | undefined) =>
  new Promise<never>((_, reject) => {
    signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

test("a request of the meetup day fails when the network is silent", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const client = createClient({ baseUrl: "http://test" });
  const body = (signal: AbortSignal | null | undefined) =>
    ({ json: () => aborted(signal), ok: true, status: 200 }) as unknown as Response;
  for (const answer of [
    (init?: RequestInit) => aborted(init?.signal),
    async (init?: RequestInit) => body(init?.signal),
  ]) {
    globalThis.fetch = (_, init) => answer(init);
    for (const request of [
      () => client.day("s"),
      () => client.checkIn("s", "123456"),
      () => client.venue("s"),
      () => client.startRounds("s"),
      () => client.me(true),
      () => client.seeNotifications(1),
    ]) {
      const result = request().then(
        () => null,
        (e: unknown) => e
      );
      await new Promise((resolve) => setImmediate(resolve));
      mock.timers.tick(8000);
      const error = await result;
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, "network");
    }
  }
});

test("a slow answer about the member is no error after a change", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const client = createClient({ baseUrl: "http://test" });
  globalThis.fetch = (_, init) =>
    Promise.race([
      aborted(init?.signal),
      new Promise<Response>((resolve) => {
        setTimeout(() => resolve(new Response("null")), 10_000);
      }),
    ]);
  const result = client.me().then(
    (me) => me,
    (e: unknown) => e
  );
  mock.timers.tick(8000);
  await new Promise((resolve) => setImmediate(resolve));
  mock.timers.tick(2000);
  assert.equal(await result, null);
});

test("an answer without a readable body is a network error, but null is a valid answer", async () => {
  const client = createClient({ baseUrl: "http://test" });
  const answer = (body: string, status = 200) => {
    globalThis.fetch = async () => new Response(body, { status });
  };
  const code = (request: Promise<unknown>) =>
    request.then(
      () => null,
      (e: unknown) => (e instanceof ApiError ? e.code : e)
    );
  answer("<html>");
  assert.equal(await code(client.venue("s")), "network");
  answer("");
  assert.equal(await code(client.day("s")), "network");
  answer("<html>", 502);
  assert.equal(await code(client.day("s")), "unknown");
  answer("null");
  assert.equal(await client.me(), null);
});

test("a refusal because the session is over is told to the app, and no other one", async () => {
  const told: Array<string | null> = [];
  const client = createClient({
    baseUrl: "http://test",
    getToken: () => "old",
    onSignedOut: (token) => told.push(token),
  });
  for (const [status, expected] of [
    [401, ["old"]],
    [404, ["old"]],
    [500, ["old"]],
    [401, ["old", "old"]],
  ] as const) {
    globalThis.fetch = async () => new Response("{}", { status });
    await assert.rejects(client.day("s"), ApiError);
    assert.deepEqual(told, expected);
  }
  // The body of the refusal never arrives.
  globalThis.fetch = async () =>
    ({ json: () => new Promise(() => {}), ok: false, status: 401 }) as unknown as Response;
  void client.me();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(told.length, 3);
});
