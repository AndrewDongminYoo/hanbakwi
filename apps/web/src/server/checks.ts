import { FACTS, type Education, type Fact, type ShownFacts } from "@hanbakwi/domain";
import type { Db } from "./db.ts";
import { one } from "./service.ts";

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
