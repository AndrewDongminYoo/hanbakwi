import { DAY } from "./time.ts";
import type { Gender, Schedule, Viewer } from "./types.ts";

/** What a member can prove with a document. */
export type Fact = "education" | "job" | "marital";
export const FACTS: readonly Fact[] = ["marital", "job", "education"];
export const FACT_NAMES: Record<Fact, string> = {
  education: "학력",
  job: "직장",
  marital: "혼인 여부",
};

export const EDUCATIONS = ["고졸", "전문대졸", "대졸", "대학원졸"] as const;
export type Education = (typeof EDUCATIONS)[number];

/** The operator has this long to decide. Then the document is deleted. */
export const CHECK_REVIEW_MS = 7 * DAY;
export const UPLOAD_LIMIT = 1024 * 1024;
export const JOB_TITLE_MAX = 30;

export type RejectReason = "married" | "mismatch" | "unreadable" | "wrongType";
export const REJECT_TEXTS: Record<RejectReason, string> = {
  married: "서류에서 혼인 상태로 확인되어 모임에 참여할 수 없어요.",
  mismatch: "입력한 내용과 서류의 내용이 달라요.",
  unreadable: "서류의 내용을 읽을 수 없어요.",
  wrongType: "이 항목을 확인할 수 있는 서류가 아니에요.",
};

export const CHECKED = "인증 완료";
export const SELF_ENTERED = "본인 입력";
export const NOT_MARRIED = "혼인 상태 아님";
/** The same text before a submission, during a review and after every rejection. */
export const MARITAL_UNKNOWN = "혼인 여부 미확인";
export const NOT_A_SAMPLE = "견본 파일만 낼 수 있어요. 실제 서류는 올리지 마세요.";

/** Stands near the marks of other people. */
export const DEMO_CHECK_NOTE = "데모라서 인증은 견본 서류로만 확인했어요.";

export const checkMark = (checked: boolean) => (checked ? CHECKED : SELF_ENTERED);

/** The job group of a person with its mark, in one line. */
export const jobLabel = (p: { jobChecked: boolean; jobGroup: string }) =>
  `${p.jobGroup} (${checkMark(p.jobChecked)})`;

export type CheckState = "checked" | "empty" | "ended" | "entered" | "rejected" | "review";
export type SubmissionResult = "approved" | "ended" | "rejected" | "withdrawn";
export interface Submission {
  decidedAt: number | null;
  /** Null while it is open. */
  result: SubmissionResult | null;
  sentAt: number;
}

export const submissionEnd = (s: Pick<Submission, "sentAt">) => s.sentAt + CHECK_REVIEW_MS;

/** `latest` is the newest submission since the value was last changed. */
export function checkState(
  input: { checkedAt: number | null; hasValue: boolean; latest: Submission | null },
  now: number
): CheckState {
  if (input.checkedAt !== null) return "checked";
  const { latest } = input;
  if (latest?.result === null) return now < submissionEnd(latest) ? "review" : "ended";
  if (latest?.result === "rejected" || latest?.result === "ended") return latest.result;
  return input.hasValue ? "entered" : "empty";
}

/** What the operator read in the document. */
export type Found =
  | { fact: "education"; level: Education }
  | { fact: "job"; jobGroup: string; title: string }
  | { fact: "marital"; married: boolean };

/** Tells the operator why the document does not prove the value of the member. */
export function approvalError(value: string | null, found: Found): string | null {
  if (found.fact === "marital")
    return found.married ? "혼인 상태로 나온 서류는 승인할 수 없어요." : null;
  if (found.fact === "job") {
    const length = [...found.title.trim()].length;
    if (length === 0 || length > JOB_TITLE_MAX)
      return `서류에 나온 직업을 ${JOB_TITLE_MAX}자 안으로 적어 주세요.`;
  }
  return value === (found.fact === "job" ? found.jobGroup : found.level)
    ? null
    : "회원이 입력한 내용과 서류의 내용이 달라요. 승인할 수 없어요.";
}

export const missingChecks = (required: readonly Fact[], checked: ReadonlySet<Fact>): Fact[] =>
  required.filter((fact) => !checked.has(fact));

/** The part of a date that decides who can take part. */
export type Condition = Pick<Schedule, "jobGroups" | "requiredChecks">;

/** A condition about the job group also needs the check of the job, only for its gender. */
export function requiredFor(s: Condition, gender: Gender): Fact[] {
  const needsJob = s.jobGroups[gender] !== null && !s.requiredChecks.includes("job");
  return needsJob ? [...s.requiredChecks, "job"] : [...s.requiredChecks];
}

/** Only compares the entered group. Whether it was checked is a question of `requiredFor`. */
export const fitsJobGroup = (s: Condition, viewer: Pick<Viewer, "gender" | "jobGroup">): boolean =>
  s.jobGroups[viewer.gender]?.some((group) => group === viewer.jobGroup) ?? true;

/** For both genders, because a member also wants to know whom they meet. */
export function jobConditionText({ jobGroups }: Condition): string | null {
  if (!jobGroups.male && !jobGroups.female) return null;
  const part = (gender: Gender) => jobGroups[gender]?.join(", ") ?? "직군 제한 없음";
  return `남 ${part("male")} · 여 ${part("female")}`;
}

/** What a date asks of its members, for the page of the meetup. Null is a visitor. */
export function requiredChecksText(s: Condition, gender: Gender | null): string {
  const names = gender
    ? factNames(requiredFor(s, gender))
    : FACTS.flatMap((fact) => {
        const [male, female] = (["male", "female"] as const).map((g) =>
          requiredFor(s, g).includes(fact)
        );
        if (!male && !female) return [];
        return `${FACT_NAMES[fact]}${male && female ? "" : male ? "(남)" : "(여)"}`;
      }).join(", ");
  // Nobody may expect the usual check.
  const warning = s.requiredChecks.includes("marital")
    ? null
    : "참여자의 혼인 여부를 확인하지 않는 일정이에요.";
  return [names && `필수 인증: ${names}`, warning].filter(Boolean).join(" · ");
}

export const factNames = (facts: readonly Fact[]) => facts.map((f) => FACT_NAMES[f]).join(", ");
