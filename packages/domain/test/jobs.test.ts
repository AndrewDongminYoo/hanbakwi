import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blockReason,
  blockText,
  fitsJobGroup,
  JOB_EXAMPLES,
  JOB_GROUPS,
  jobConditionText,
  requiredChecksText,
  requiredFor,
  SAMPLES,
  type Condition,
  type Fact,
  type JobGroup,
  type Schedule,
} from "../src/index.ts";

const NOW = 1_800_000_000_000;
const DOCTORS: JobGroup[] = ["의료·보건", "법률·세무·회계"];
const condition = (
  male: JobGroup[] | null,
  female: JobGroup[] | null = null,
  requiredChecks: Fact[] = ["marital"]
): Condition => ({ jobGroups: { female, male }, requiredChecks });
const man = (jobGroup: string) => ({ birthYear: 1993, gender: "male", jobGroup }) as const;
const woman = (jobGroup: string) => ({ birthYear: 1993, gender: "female", jobGroup }) as const;

test("the job groups have their order, examples and a sample each", () => {
  assert.deepEqual(JOB_GROUPS, [
    "의료·보건",
    "법률·세무·회계",
    "공무원·공공기관",
    "교육",
    "연구",
    "금융·보험",
    "IT·데이터",
    "엔지니어·제조·건설",
    "기획·마케팅",
    "경영·사무",
    "디자인·콘텐츠",
    "영업·유통",
    "서비스·자영업",
    "기타",
  ]);
  assert.deepEqual(Object.keys(JOB_EXAMPLES), [...JOB_GROUPS]);
  assert.equal(SAMPLES.filter((s) => s.id.startsWith("job-")).length, JOB_GROUPS.length);
});

test("only the gender with a condition needs the job", () => {
  assert.deepEqual(requiredFor(condition(null), "male"), ["marital"]);
  assert.deepEqual(requiredFor(condition(DOCTORS), "male"), ["marital", "job"]);
  assert.deepEqual(requiredFor(condition(DOCTORS), "female"), ["marital"]);
  assert.deepEqual(requiredFor(condition(DOCTORS, null, ["job", "marital"]), "male"), [
    "job",
    "marital",
  ]);
  assert.equal(fitsJobGroup(condition(DOCTORS), man("의료·보건")), true);
  assert.equal(fitsJobGroup(condition(DOCTORS), man("교육")), false);
  assert.equal(fitsJobGroup(condition(DOCTORS), woman("교육")), true);
});

test("the reason about the job group comes after the age and before the checks", () => {
  const schedule: Schedule = {
    ...condition(DOCTORS),
    birthYears: { female: null, male: [1990, 1996] },
    capacity: { female: 12, male: 12 },
    earlyUntil: null,
    id: "s",
    listPrice: { female: 1, male: 1 },
    meetupId: "m",
    price: { female: 1, male: 1 },
    startsAt: NOW + 1,
    state: "open",
    taken: { female: 0, male: 0 },
    venue: "",
  };
  const reason = (viewer: Parameters<typeof blockReason>[1], checks: Fact[], over = {}) =>
    blockReason({ ...schedule, ...over }, viewer, {
      alreadyApplied: false,
      checked: new Set(checks),
      now: NOW,
      penalties: [],
    });
  assert.equal(reason(man("의료·보건"), ["marital", "job"]), null);
  assert.equal(reason(man("의료·보건"), ["marital"]), "checkRequired");
  assert.equal(reason(man("교육"), ["marital", "job"]), "jobGroup");
  assert.equal(reason(man("교육"), []), "jobGroup");
  assert.equal(reason({ ...man("교육"), birthYear: 1980 }, []), "age");
  assert.equal(reason(man("교육"), [], { taken: { female: 0, male: 12 } }), "jobGroup");
  assert.equal(reason(woman("교육"), ["marital"]), null);
});

test("the texts name who the condition is for", () => {
  assert.equal(jobConditionText(condition(null)), null);
  assert.equal(
    jobConditionText(condition(DOCTORS)),
    "남 의료·보건, 법률·세무·회계 · 여 직군 제한 없음"
  );
  assert.equal(
    jobConditionText(condition(["교육"], ["공무원·공공기관", "교육"])),
    "남 교육 · 여 공무원·공공기관, 교육"
  );
  assert.equal(
    blockText("jobGroup", condition(DOCTORS), "male"),
    "이 일정은 의료·보건, 법률·세무·회계 직군만 신청할 수 있어요."
  );
  assert.match(blockText("age", condition(DOCTORS), "male"), /연령/);

  const text = (c: Condition) =>
    (["male", "female", null] as const).map((g) => requiredChecksText(c, g));
  const both = "필수 인증: 혼인 여부, 직장";
  assert.deepEqual(text(condition(null)), Array(3).fill("필수 인증: 혼인 여부"));
  assert.deepEqual(text(condition(DOCTORS)), [
    both,
    "필수 인증: 혼인 여부",
    "필수 인증: 혼인 여부, 직장(남)",
  ]);
  assert.deepEqual(text(condition(null, DOCTORS))[2], "필수 인증: 혼인 여부, 직장(여)");
  assert.deepEqual(text(condition(DOCTORS, DOCTORS)), [both, both, both]);
  assert.match(
    requiredChecksText(condition(null, null, []), null),
    /^참여자의 혼인 여부를 확인하지 않는/
  );
  assert.match(
    requiredChecksText(condition(DOCTORS, null, []), "male"),
    /^필수 인증: 직장 · 참여자의 혼인 여부를 확인하지 않는/
  );
});
