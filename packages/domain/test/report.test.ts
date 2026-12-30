import assert from "node:assert/strict";
import { test } from "node:test";
import { impressionReport, impressionsAbout, ringParts, type ImpressionId } from "../src/index.ts";

/** `count` conversations with the same impressions. */
const times = (count: number, ...ids: ImpressionId[]) => Array.from({ length: count }, () => ids);
const rows = (received: ImpressionId[][]) =>
  impressionReport(received).groups.map((g) =>
    g.items.map((i) => [i.id, i.count, i.percent, i.top])
  );

test("the percentage is the part of the conversations with this phrase", () => {
  const received = [...times(3, "style", "looks"), ...times(2, "looks"), ...times(4, "humor")];
  assert.deepEqual(rows(received), [
    [
      ["looks", 5, 56, true],
      ["style", 3, 33, false],
    ],
    [["humor", 4, 44, true]],
  ]);
  assert.deepEqual(rows([...times(29, "looks"), ...times(171)]), [[["looks", 29, 15, true]], []]);
});

test("phrases with the same count keep the order of the list, and each one is on top", () => {
  assert.deepEqual(rows([["voice"], ["looks"], ["looks", "voice"], ["style"]]), [
    [
      ["looks", 2, 50, true],
      ["voice", 2, 50, true],
      ["style", 1, 25, false],
    ],
    [],
  ]);
  const all = impressionsAbout("female", "look").map((i) => i.id);
  const [look] = impressionReport([all.slice(0, 3), all.slice(3, 6), all.slice(6)]).groups;
  assert.deepEqual(
    look?.items.map((i) => [i.id, i.top]),
    all.map((id) => [id, true])
  );
});

test("a conversation without impressions counts, but not as a giver", () => {
  const empty = [
    { id: "look", items: [] },
    { id: "charm", items: [] },
  ];
  assert.deepEqual(impressionReport([]), { conversations: 0, givers: 0, groups: empty });
  assert.deepEqual(impressionReport([[], []]), { conversations: 2, givers: 0, groups: empty });
  const report = impressionReport([["looks"], []]);
  assert.deepEqual([report.conversations, report.givers], [2, 1]);
  assert.equal(report.groups[0]?.items[0]?.percent, 50);
});

test("the parts of the ring close the circle", () => {
  const angles = (counts: number[]) => ringParts(counts).map((p) => [p.from, p.to]);
  assert.deepEqual(angles([1]), [[0, 360]]);
  assert.deepEqual(angles([2, 1, 1]), [
    [0, 180],
    [180, 270],
    [270, 360],
  ]);
  assert.equal(angles([1, 1, 1]).at(-1)?.[1], 360);
  assert.deepEqual(angles([]), []);
});
