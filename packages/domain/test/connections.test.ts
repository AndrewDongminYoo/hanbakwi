import assert from "node:assert/strict";
import { test } from "node:test";
import { checkInText, connectionEnd, parsePersonText, personText, ROUND_MS } from "../src/index.ts";

test("only a personal code is read", () => {
  const value = "0123456789abcdef".repeat(2);
  assert.equal(parsePersonText(personText(value)), value);
  for (const other of [
    checkInText("s1", "012345"),
    personText(value.slice(1)),
    `${personText(value)} `,
    value,
  ])
    assert.equal(parsePersonText(other), null, other);
});

test("a connection ends with its round or earlier", () => {
  assert.equal(connectionEnd({ endedAt: null, round: 2 }, 1000), 1000 + 2 * ROUND_MS);
  assert.equal(connectionEnd({ endedAt: 5000, round: 2 }, 1000), 5000);
});
