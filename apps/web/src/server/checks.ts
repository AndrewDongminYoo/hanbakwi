import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ApiError,
  approvalError,
  CHECK_REVIEW_MS,
  checkState,
  EDUCATIONS,
  FACT_NAMES,
  FACTS,
  JOB_GROUPS,
  meetupEnd,
  NOT_A_SAMPLE,
  REJECT_TEXTS,
  requiredFor,
  sampleOfCode,
  samplePath,
  SAMPLES,
  submissionEnd,
  type AdminCheck,
  type Education,
  type Fact,
  type Found,
  type Gender,
  type MyChecks,
  type RejectReason,
  type ShownFacts,
  type Submission,
} from "@hanbakwi/domain";
import type { User } from "./auth.ts";
import { DAY_SQL, type Day } from "./check-in.ts";
import { CONDITION_COLUMNS, toCondition, type ConditionRow } from "./condition.ts";
import { joinTransaction, transaction, type Db } from "./db.ts";
import { all, notify, one, run } from "./service.ts";

interface FactRow {
  education: Education | null;
  educationAt: number | null;
  jobAt: number | null;
  jobGroup: string;
  jobTitle: string | null;
  maritalAt: number | null;
}

function loadFacts(db: Db, userId: string): FactRow {
  const row = one<FactRow>(
    db,
    `SELECT job_group AS jobGroup, job_title AS jobTitle, education, job_checked_at AS jobAt,
      education_checked_at AS educationAt, marital_checked_at AS maritalAt FROM users WHERE id = ?`,
    userId
  );
  if (!row) throw new Error("The member does not exist.");
  return row;
}

const checkedAt = (row: FactRow, fact: Fact): number | null =>
  ({ education: row.educationAt, job: row.jobAt, marital: row.maritalAt })[fact];

export function checkedFacts(db: Db, userId: string): ReadonlySet<Fact> {
  const row = loadFacts(db, userId);
  return new Set(FACTS.filter((fact) => checkedAt(row, fact) !== null));
}

/** What other people see. It never has the exact job or anything about a submission. */
export function shownFacts(db: Db, userId: string): ShownFacts {
  const row = loadFacts(db, userId);
  return {
    education: row.education && { checked: row.educationAt !== null, level: row.education },
    jobChecked: row.jobAt !== null,
    jobGroup: row.jobGroup,
    maritalChecked: row.maritalAt !== null,
  };
}

/** The value that a document must prove. The marital status has none. */
const valueOf = (row: FactRow, fact: Fact): string | null =>
  ({ education: row.education, job: row.jobGroup, marital: null })[fact];

interface SubmissionRow extends Submission {
  id: string;
  reason: RejectReason | null;
}

export function myChecks(db: Db, user: User, now: number): MyChecks {
  const row = loadFacts(db, user.id);
  return {
    education: row.education,
    facts: FACTS.map((fact) => {
      const latest =
        one<SubmissionRow>(
          db,
          `SELECT id, sent_at AS sentAt, decided_at AS decidedAt, result, reason FROM submissions
          WHERE user_id = ? AND fact = ? AND outdated = 0 ORDER BY rowid DESC LIMIT 1`,
          user.id,
          fact
        ) ?? null;
      const at = checkedAt(row, fact);
      const state = checkState(
        { checkedAt: at, hasValue: valueOf(row, fact) !== null, latest },
        now
      );
      const open = state === "review" ? latest : null;
      return {
        checkedAt: at,
        endsAt: open && submissionEnd(open),
        fact,
        reason: state === "rejected" ? (latest?.reason ?? null) : null,
        state,
        submissionId: open?.id ?? null,
      };
    }),
    jobGroup: row.jobGroup,
    jobTitle: row.jobTitle,
  };
}

// --- Values ---------------------------------------------------------------

const requires = (r: ConditionRow, gender: Gender, fact: Fact) =>
  requiredFor(toCondition(r), gender).includes(fact);

/** A member who paid must not lose a check that the meetup needs. */
function refuseWhileInUse(db: Db, user: User, fact: Fact, now: number): void {
  const inUse = all<Day>(
    db,
    `${DAY_SQL} WHERE s.id IN (SELECT schedule_id FROM orders WHERE user_id = ? AND status = 'paid')`,
    user.id
  ).some((day) => now < meetupEnd(day) && requires(day, user.gender, fact));
  if (inUse)
    throw new ApiError(
      409,
      "factInUse",
      `신청한 모임에 ${FACT_NAMES[fact]} 인증이 필요해서, 모임이 끝날 때까지 바꿀 수 없어요.`
    );
}

const CLEAR_MARK = {
  education: "education_checked_at = NULL",
  job: "job_checked_at = NULL, job_title = NULL",
};

function changeValue(
  db: Db,
  user: User,
  fact: "education" | "job",
  value: string | null,
  now: number
): void {
  refuseWhileInUse(db, user, fact, now);
  const column = fact === "job" ? "job_group" : "education";
  run(db, `UPDATE users SET ${column} = ?, ${CLEAR_MARK[fact]} WHERE id = ?`, value, user.id);
  run(
    db,
    `UPDATE submissions SET result = 'withdrawn', copy = NULL, decided_at = ?
    WHERE user_id = ? AND fact = ? AND result IS NULL`,
    now,
    user.id,
    fact
  );
  // An old reason must not come back when the member returns to an old value.
  run(db, "UPDATE submissions SET outdated = 1 WHERE user_id = ? AND fact = ?", user.id, fact);
  for (const w of all<ConditionRow & { id: string }>(
    db,
    `SELECT s.id, ${CONDITION_COLUMNS} FROM waitlist w
    JOIN schedules s ON s.id = w.schedule_id WHERE w.user_id = ?`,
    user.id
  ))
    if (requires(w, user.gender, fact))
      run(db, "DELETE FROM waitlist WHERE user_id = ? AND schedule_id = ?", user.id, w.id);
}

/** Changes only what the request names, because an old screen can show an old value. */
export function saveFacts(
  db: Db,
  user: User,
  input: { education?: string | null; jobGroup?: string },
  clock: () => number
): MyChecks {
  const { education, jobGroup } = input;
  if (jobGroup !== undefined && !JOB_GROUPS.some((j) => j === jobGroup))
    throw new ApiError(400, "jobGroup", "직군을 골라 주세요.");
  if (typeof education === "string" && !EDUCATIONS.some((e) => e === education))
    throw new ApiError(400, "education", "학력을 골라 주세요.");
  return transaction(db, () => {
    const now = clock();
    endSubmissions(db, now);
    const row = loadFacts(db, user.id);
    if (jobGroup !== undefined && row.jobGroup !== jobGroup)
      changeValue(db, user, "job", jobGroup, now);
    if (education !== undefined && row.education !== education)
      changeValue(db, user, "education", education, now);
    return myChecks(db, user, now);
  });
}

// --- Submission -----------------------------------------------------------

const notSample = () => new ApiError(400, "notSample", NOT_A_SAMPLE);

/** Only a sample leaves this function. Nothing else may be stored or logged. */
export function sampleFile(bytes: Uint8Array): Uint8Array {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (!SAMPLES.some((s) => s.sha256 === sha256)) throw notSample();
  return bytes;
}

/** The file of a printed sample. A photo never reaches the server. */
export function sampleFileOfCode(code: string): Uint8Array {
  const sample = sampleOfCode(code);
  if (!sample) throw notSample();
  return readFileSync(join(process.cwd(), "public", samplePath(sample)));
}

export function submit(
  db: Db,
  user: User,
  fact: Fact,
  copy: Uint8Array,
  clock: () => number
): MyChecks {
  return transaction(db, () => {
    const now = clock();
    endSubmissions(db, now);
    const row = loadFacts(db, user.id);
    if (checkedAt(row, fact) !== null)
      throw new ApiError(409, "checked", "이미 인증을 마친 항목이에요.");
    const value = valueOf(row, fact);
    if (value === null && fact !== "marital")
      throw new ApiError(409, "noValue", `${FACT_NAMES[fact]}을 먼저 입력해 주세요.`);
    // The index allows one open submission, so a repeated request keeps the first one.
    db.prepare(
      `INSERT INTO submissions (id, user_id, fact, value, copy, sent_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT DO NOTHING`
    ).run(randomUUID(), user.id, fact, value, copy, now);
    return myChecks(db, user, now);
  });
}

/** Names the submission, because a late request must not close a newer one. */
export function withdraw(db: Db, user: User, id: string, clock: () => number): MyChecks {
  return transaction(db, () => {
    const now = clock();
    endSubmissions(db, now);
    run(
      db,
      `UPDATE submissions SET result = 'withdrawn', copy = NULL, decided_at = ?
      WHERE id = ? AND user_id = ? AND result IS NULL`,
      now,
      id,
      user.id
    );
    return myChecks(db, user, now);
  });
}

/** Null is the operator, who can read every open document. */
export function openCopy(db: Db, user: User | null, id: string, now: number): Uint8Array {
  const row = one<{ copy: Uint8Array; sentAt: number; userId: string }>(
    db,
    "SELECT copy, sent_at AS sentAt, user_id AS userId FROM submissions WHERE id = ? AND result IS NULL",
    id
  );
  if (!row || now >= submissionEnd(row) || (user && user.id !== row.userId))
    throw new ApiError(404, "notFound", "서류를 찾을 수 없어요.");
  return row.copy;
}

/** Looks first, so that a request without a due submission writes nothing. */
export function endSubmissions(db: Db, now: number): void {
  const due = () =>
    all<{ fact: Fact; id: string; sentAt: number; userId: string }>(
      db,
      `SELECT id, fact, sent_at AS sentAt, user_id AS userId FROM submissions
      WHERE result IS NULL AND sent_at <= ?`,
      now - CHECK_REVIEW_MS
    );
  if (due().length === 0) return;
  joinTransaction(db, () => {
    for (const s of due()) {
      const at = submissionEnd(s);
      run(
        db,
        "UPDATE submissions SET result = 'ended', copy = NULL, decided_at = ? WHERE id = ?",
        at,
        s.id
      );
      notify(
        db,
        s.userId,
        `${FACT_NAMES[s.fact]} 서류를 7일 안에 확인하지 못해서 지웠어요. 앱에서 다시 제출해 주세요.`,
        null,
        at
      );
    }
  });
}

// --- Review ---------------------------------------------------------------

export function listSubmissions(db: Db, now: number): AdminCheck[] {
  return all<AdminCheck>(
    db,
    `SELECT s.id, s.fact, s.value, s.sent_at AS sentAt,
      (SELECT count(*) FROM submissions r WHERE r.user_id = s.user_id AND r.fact = s.fact
        AND r.value IS s.value AND r.result = 'rejected') AS rejections,
      (SELECT r.reason FROM submissions r WHERE r.user_id = s.user_id AND r.fact = s.fact
        AND r.value IS s.value AND r.result = 'rejected' ORDER BY r.rowid DESC LIMIT 1) AS lastReason
    FROM submissions s WHERE s.result IS NULL AND s.sent_at > ? ORDER BY s.sent_at, s.rowid`,
    now - CHECK_REVIEW_MS
  );
}

const badFound = () => new ApiError(400, "badRequest", "서류에서 확인한 내용을 입력해 주세요.");

/** An old page of the operator can name a submission that is not open any more. */
function openSubmission(db: Db, id: string, found: Found | null, now: number) {
  endSubmissions(db, now);
  const row = one<{ fact: Fact; userId: string; value: string | null }>(
    db,
    "SELECT fact, value, user_id AS userId FROM submissions WHERE id = ? AND result IS NULL",
    id
  );
  if (!row)
    throw new ApiError(
      409,
      "decided",
      "이미 처리되었거나 회원이 취소한 서류예요. 목록을 확인해 주세요."
    );
  if (found && found.fact !== row.fact) throw badFound();
  return row;
}

export function approve(db: Db, id: string, found: Found, clock: () => number): AdminCheck[] {
  return transaction(db, () => {
    const now = clock();
    const { fact, userId, value } = openSubmission(db, id, found, now);
    const problem = approvalError(value, found);
    if (problem) throw new ApiError(409, "notProved", problem);
    run(
      db,
      "UPDATE submissions SET result = 'approved', copy = NULL, decided_at = ? WHERE id = ?",
      now,
      id
    );
    if (found.fact === "job")
      run(
        db,
        "UPDATE users SET job_checked_at = ?, job_title = ? WHERE id = ?",
        now,
        found.title.trim(),
        userId
      );
    else run(db, `UPDATE users SET ${found.fact}_checked_at = ? WHERE id = ?`, now, userId);
    notify(db, userId, `${FACT_NAMES[fact]} 인증을 마쳤어요. 제출한 서류는 지웠어요.`, null, now);
    return listSubmissions(db, now);
  });
}

export function reject(
  db: Db,
  id: string,
  reason: RejectReason,
  found: Found | null,
  clock: () => number
): AdminCheck[] {
  return transaction(db, () => {
    const now = clock();
    const { fact, userId } = openSubmission(db, id, found, now);
    const married = found?.fact === "marital" && found.married;
    if (married !== (reason === "married")) throw badFound();
    run(
      db,
      "UPDATE submissions SET result = 'rejected', reason = ?, copy = NULL, decided_at = ? WHERE id = ?",
      reason,
      now,
      id
    );
    notify(
      db,
      userId,
      `${FACT_NAMES[fact]} 인증이 반려됐어요. ${REJECT_TEXTS[reason]} 서류는 지웠고, 앱에서 다시 제출할 수 있어요.`,
      null,
      now
    );
    return listSubmissions(db, now);
  });
}
