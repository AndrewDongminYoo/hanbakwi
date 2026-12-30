import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerError,
  IMPRESSIONS,
  MAX_IMPRESSIONS,
  NOTE_LIMIT,
  provesNotSaved,
  relationOf,
  releaseAt,
  TOPICS,
  topicsFor,
} from "../src/index.ts";

const BROKEN = "답을 다시 확인해 주세요.";
const ids = IMPRESSIONS.map((i) => i.id);
const error = (over: Partial<Parameters<typeof answerError>[0]>) =>
  answerError({ choice: "yes", impressions: [], note: "", ...over });

test("at most 3 different impressions from the list", () => {
  assert.equal(error({ impressions: ids.slice(0, MAX_IMPRESSIONS) }), null);
  assert.equal(error({ impressions: ids.slice(0, 4) }), "첫인상은 3개까지 고를 수 있어요.");
  assert.equal(error({ impressions: ["unknown"] }), BROKEN);
  assert.equal(error({ impressions: ["humor", "humor"] }), BROKEN);
});

test("a note has up to 200 characters without the spaces around it", () => {
  assert.equal(error({ note: "🙂".repeat(NOTE_LIMIT) }), null);
  assert.equal(error({ note: "가".repeat(201) }), "메모는 200자까지 쓸 수 있어요.");
  assert.equal(error({ note: `  ${"가".repeat(NOTE_LIMIT)}\n ` }), null);
});

test("only a person whom the member met gets impressions and a note", () => {
  assert.equal(error({ choice: "neverMet" }), null);
  assert.equal(error({ choice: "neverMet", note: " \n" }), null);
  assert.equal(error({ choice: "neverMet", impressions: ["humor"] }), BROKEN);
  assert.equal(error({ choice: "neverMet", note: "메모" }), BROKEN);
  assert.equal(error({ choice: "no", impressions: ["humor"], note: "메모" }), null);
  for (const choice of ["", "maybe", "toString"]) assert.equal(error({ choice }), BROKEN);
});

test("only a refusal of the answer itself proves that nothing was saved", () => {
  for (const code of ["answerInput", "answersClosed", "connectionWrong", "stillTalking"])
    assert.equal(provesNotSaved(code), true, code);
  // "unknown" is a response without a readable body, and "badRequest" a body that broke on the way.
  for (const code of [
    "alreadyAnswered",
    "badRequest",
    "internal",
    "network",
    "notFound",
    "unknown",
  ])
    assert.equal(provesNotSaved(code), false, code);
});

test("the release is 10 minutes after the exit, or 1 hour after the end", () => {
  assert.equal(releaseAt(0, null), 3_600_000);
  assert.equal(releaseAt(0, 5), 600_005);
});

test("only yes counts as chosen, and neverMet removes the conversation", () => {
  const answers = ["yes", "no", "neverMet", null] as const;
  const seen = (mine: (typeof answers)[number]) => answers.map((a) => relationOf(mine, a));
  assert.deepEqual(seen("yes"), ["both", "me", "me", "me"]);
  assert.deepEqual(seen("no"), ["them", "none", "none", "none"]);
  assert.deepEqual(seen(null), ["them", "none", "none", "none"]);
  assert.deepEqual(seen("neverMet"), [null, null, null, null]);
});

test("4 rounds show each topic once, and then they repeat", () => {
  const shown = [1, 2, 3, 4].flatMap((round) => topicsFor(round));
  assert.deepEqual(shown, [...TOPICS]);
  assert.deepEqual([shown.length, new Set(shown).size], [12, 12]);
  assert.deepEqual(topicsFor(5), topicsFor(1));
});
