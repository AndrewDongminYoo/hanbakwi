import type { Condition, Fact, JobGroup } from "@hanbakwi/domain";

// Imports nothing from the server, because other files use `CONDITION_COLUMNS` while they load.

/** The columns of a date as they are in the database, each a list as JSON. */
export interface ConditionRow {
  jobsFemale: string | null;
  jobsMale: string | null;
  requiredChecks: string;
}

export const CONDITION_COLUMNS =
  "s.jobs_female AS jobsFemale, s.jobs_male AS jobsMale, s.required_checks AS requiredChecks";

const groupsOf = (list: string | null) => (list === null ? null : (JSON.parse(list) as JobGroup[]));
export const toCondition = (r: ConditionRow): Condition => ({
  jobGroups: { female: groupsOf(r.jobsFemale), male: groupsOf(r.jobsMale) },
  requiredChecks: JSON.parse(r.requiredChecks) as Fact[],
});
