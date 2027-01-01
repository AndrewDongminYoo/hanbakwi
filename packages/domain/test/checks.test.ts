import assert from "node:assert/strict";
import { test } from "node:test";
import {
  approvalError,
  CHECK_REVIEW_MS,
  checkState,
  EDUCATIONS,
  FACTS,
  JOB_GROUPS,
  missingChecks,
  requiredChecksText,
  sampleCode,
  sampleOfCode,
  SAMPLES,
  type Found,
  type Submission,
} from "../src/index.ts";

const NOW = 1_800_000_000_000;
const open: Submission = { decidedAt: null, result: null, sentAt: NOW };
const state = (latest: Submission | null, over = {}, now = NOW) =>
  checkState({ checkedAt: null, hasValue: true, latest, ...over }, now);

test("the state of a check", () => {
  assert.equal(state(null), "entered");
  assert.equal(state(null, { hasValue: false }), "empty");
  assert.equal(state(open), "review");
  assert.equal(state({ decidedAt: NOW, result: "rejected", sentAt: NOW }), "rejected");
  assert.equal(state({ decidedAt: NOW, result: "ended", sentAt: NOW }), "ended");
  assert.equal(
    state({ decidedAt: NOW, result: "approved", sentAt: NOW }, { checkedAt: NOW }),
    "checked"
  );
});

test("a withdrawal goes back to the state before the submission", () => {
  const withdrawn: Submission = { decidedAt: NOW, result: "withdrawn", sentAt: NOW };
  assert.equal(state(withdrawn), "entered");
  assert.equal(state(withdrawn, { hasValue: false }), "empty");
});

test("a submission ends after exactly 7 days", () => {
  assert.equal(CHECK_REVIEW_MS, 7 * 86_400_000);
  assert.equal(state(open, {}, NOW + CHECK_REVIEW_MS - 1), "review");
  assert.equal(state(open, {}, NOW + CHECK_REVIEW_MS), "ended");
});

test("an approval needs the value of the member", () => {
  const job = (jobGroup: string, title = "간호사"): Found => ({ fact: "job", jobGroup, title });
  assert.equal(approvalError("의료·법률", job("의료·법률")), null);
  assert.match(approvalError("교육·연구", job("의료·법률")) ?? "", /달라요/);
  assert.match(approvalError("의료·법률", job("의료·법률", " ")) ?? "", /직업/);
  assert.match(approvalError("의료·법률", job("의료·법률", "가".repeat(31))) ?? "", /직업/);
  assert.equal(approvalError("대졸", { fact: "education", level: "대졸" }), null);
  assert.match(approvalError("대졸", { fact: "education", level: "고졸" }) ?? "", /달라요/);
  assert.equal(approvalError(null, { fact: "marital", married: false }), null);
  assert.match(approvalError(null, { fact: "marital", married: true }) ?? "", /혼인/);
});

test("missing checks keep the order of the list", () => {
  assert.deepEqual(missingChecks([], new Set()), []);
  assert.deepEqual(missingChecks(["marital"], new Set()), ["marital"]);
  assert.deepEqual(missingChecks(["marital", "job"], new Set(["marital"] as const)), ["job"]);
  assert.deepEqual(missingChecks(["marital", "job"], new Set(FACTS)), []);
});

test("a date without the marital status says so", () => {
  assert.equal(requiredChecksText(["marital", "job"]), "필수 인증: 혼인 여부, 직장");
  assert.match(requiredChecksText([]), /^참여자의 혼인 여부를 확인하지 않는/);
  assert.match(
    requiredChecksText(["job"]),
    /^필수 인증: 직장 · 참여자의 혼인 여부를 확인하지 않는/
  );
});

test("only the code of a sample is a sample", () => {
  const [first] = SAMPLES;
  assert.ok(first);
  assert.equal(sampleOfCode(sampleCode(first)), first);
  for (const code of ["hanbakwi-sample:other", first.id, "123456", "", "hanbakwi-sample:"])
    assert.equal(sampleOfCode(code), null, code);
});

test("the samples cover every value and have different files", () => {
  assert.equal(SAMPLES.length, JOB_GROUPS.length + EDUCATIONS.length + 3);
  for (const key of ["id", "md5", "sha256"] as const)
    assert.equal(new Set(SAMPLES.map((s) => s[key])).size, SAMPLES.length, key);
});
