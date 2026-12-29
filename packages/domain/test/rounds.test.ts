import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkInOpen,
  checkInText,
  elapsed,
  firstRound,
  formatLeft,
  hasRounds,
  HOUR,
  kstTime,
  meetupEnd,
  parseCheckInText,
  partnerNumber,
  ROUND_MS,
  roundAt,
  tableOf,
} from "../src/index.ts";

const START = kstTime(20_000, 19);
const MINUTE = 60_000;

test("only the evening program has no rounds", () => {
  assert.deepEqual(
    (["classic", "evening", "restart", "theme"] as const).map((p) => hasRounds(p)),
    [true, false, true, true]
  );
});

test("the end follows the operator's start, except for the evening program", () => {
  const classic = { durationMinutes: 120, programId: "classic", startsAt: START } as const;
  const later = START + 7 * MINUTE;
  assert.equal(meetupEnd({ ...classic, rounds: null, startedAt: null }), START + 2 * HOUR);
  assert.equal(meetupEnd({ ...classic, rounds: 6, startedAt: later }), later + HOUR);
  assert.equal(meetupEnd({ ...classic, rounds: 12, startedAt: later }), later + 2 * HOUR);
  const evening = { durationMinutes: 150, programId: "evening", startsAt: START } as const;
  assert.equal(meetupEnd({ ...evening, rounds: null, startedAt: null }), START + 2.5 * HOUR);
});

test("check-in opens 30 minutes before the start and closes at the end", () => {
  const end = START + HOUR;
  const open = (now: number) => checkInOpen(START, end, now);
  assert.deepEqual([START - 30 * MINUTE - 1, START - 30 * MINUTE, end - 1, end].map(open), [
    false,
    true,
    true,
    false,
  ]);
});

test("a round ends when the next one starts", () => {
  const at = (ms: number) => roundAt(START, 3, START + ms);
  assert.equal(at(-1), null);
  assert.deepEqual(at(0), { endsAt: START + ROUND_MS, round: 1 });
  assert.equal(at(ROUND_MS - 1)?.round, 1);
  assert.deepEqual(at(ROUND_MS), { endsAt: START + 2 * ROUND_MS, round: 2 });
  assert.equal(at(3 * ROUND_MS - 1)?.round, 3);
  assert.equal(at(3 * ROUND_MS), null);
});

test("a person joins the first round that starts at or after the check-in", () => {
  assert.deepEqual(
    [-MINUTE, 0, 1, ROUND_MS, ROUND_MS + 1].map((ms) => firstRound(START + ms, START)),
    [1, 1, 2, 2, 3]
  );
});

test("3 men and 2 women sit as in the design", () => {
  const men = [1, 2, 3].map((r) => [1, 2, 3].map((m) => tableOf("male", m, r, 3)));
  assert.deepEqual(men, [
    [1, 2, 3],
    [2, 3, 1],
    [3, 1, 2],
  ]);
  assert.deepEqual(
    [1, 2, 3].map((r) => tableOf("female", 2, r, 3)),
    [2, 2, 2]
  );
  assert.equal(partnerNumber("female", 1, 2, 3), 3);
  assert.equal(partnerNumber("male", 3, 1, 3), 3);
});

test("each pair meets exactly once, and the plan agrees from both sides", () => {
  for (const [men, women] of [
    [6, 6],
    [7, 6],
    [6, 7],
    [12, 12],
    [1, 5],
  ] as const) {
    const rounds = Math.max(men, women);
    const met: string[] = [];
    for (let r = 1; r <= rounds; r += 1) {
      const tables = new Set<number>();
      for (let m = 1; m <= men; m += 1) {
        const table = tableOf("male", m, r, rounds);
        assert.ok(table >= 1 && table <= rounds);
        tables.add(table);
        const woman = partnerNumber("male", m, r, rounds);
        assert.equal(tableOf("female", woman, r, rounds), table);
        assert.equal(partnerNumber("female", woman, r, rounds), m);
        if (woman <= women) met.push(`${m}-${woman}`);
      }
      assert.equal(tables.size, men);
    }
    assert.equal(met.length, men * women);
    assert.equal(new Set(met).size, men * women);
  }
});

test("the time left is rounded up to a second and never negative", () => {
  assert.deepEqual([ROUND_MS, 65_001, 5000, 1, 0, -5].map(formatLeft), [
    "10:00",
    "1:06",
    "0:05",
    "0:01",
    "0:00",
    "0:00",
  ]);
});

test("elapsed time covers a sleep and a changed clock", () => {
  const from = { steady: 100, wall: 5000 };
  assert.equal(elapsed(from, { steady: 400, wall: 5300 }), 300);
  assert.equal(elapsed(from, { steady: 110, wall: 65_000 }), 60_000);
  assert.equal(elapsed(from, { steady: 400, wall: 1000 }), 300);
  assert.equal(elapsed(from, { steady: 50, wall: 4000 }), 0);
});

test("only our own check-in text is read", () => {
  assert.deepEqual(parseCheckInText(checkInText("demo-1a", "012345")), {
    code: "012345",
    scheduleId: "demo-1a",
  });
  for (const other of [
    "https://example.com",
    "hanbakwi:person:s1:012345",
    "hanbakwi:check-in:s1:12345",
    "hanbakwi:check-in:s1:012345 ",
    "hanbakwi:check-in::012345",
  ])
    assert.equal(parseCheckInText(other), null, other);
});
