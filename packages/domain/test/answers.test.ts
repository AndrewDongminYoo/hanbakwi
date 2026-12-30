import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answerError,
  IMPRESSION_GROUPS,
  IMPRESSIONS,
  impressionsAbout,
  MAX_IMPRESSIONS,
  NOTE_LIMIT,
  provesNotSaved,
  relationOf,
  releaseAt,
  TOPICS,
  topicsFor,
  type Gender,
} from "../src/index.ts";

const BROKEN = "답을 다시 확인해 주세요.";
const error = (over: Partial<Parameters<typeof answerError>[0]>, about: Gender = "female") =>
  answerError({ choice: "yes", impressions: [], note: "", ...over }, about);

test("each gender has 9 phrases in each group", () => {
  const seen = new Set<string>();
  for (const gender of ["female", "male"] as const)
    for (const { id: group } of IMPRESSION_GROUPS) {
      const list = impressionsAbout(gender, group);
      assert.equal(list.length, 9);
      for (const i of list) {
        assert.ok(i.group === group && i.about !== (gender === "male" ? "female" : "male"));
        seen.add(i.id);
      }
    }
  assert.deepEqual([IMPRESSIONS.length, seen.size], [25, 25]);
  for (const i of IMPRESSIONS) assert.notEqual(i.now, i.text);
});

test("a phrase must be in the list of the other person", () => {
  assert.equal(error({ impressions: ["coolSmile"] }, "female"), BROKEN);
  assert.equal(error({ impressions: ["coolSmile"] }, "male"), null);
  assert.equal(error({ impressions: ["prettySmile"] }, "male"), BROKEN);
  assert.equal(error({ impressions: ["prettySmile"] }, "female"), null);
  for (const about of ["female", "male"] as const)
    assert.equal(error({ impressions: ["looks"] }, about), null);
});

test("at most 3 different impressions of each group", () => {
  const [looks, charms] = IMPRESSION_GROUPS.map(({ id }) =>
    impressionsAbout("female", id).map((i) => i.id)
  );
  assert.ok(looks && charms);
  const pick = (look: number, charm: number) => ({
    impressions: [...charms.slice(0, charm), ...looks.slice(0, look)],
  });
  assert.equal(error(pick(0, 0)), null);
  assert.equal(error(pick(MAX_IMPRESSIONS, MAX_IMPRESSIONS)), null);
  assert.equal(error(pick(4, 3)), "첫인상은 3개까지 고를 수 있어요.");
  assert.equal(error(pick(3, 4)), "매력은 3개까지 고를 수 있어요.");
  assert.equal(error(pick(4, 4)), "첫인상은 3개까지 고를 수 있어요.");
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
