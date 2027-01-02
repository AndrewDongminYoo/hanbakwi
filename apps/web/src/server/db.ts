import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { JOB_GROUPS } from "@hanbakwi/domain";
import { seed } from "./seed.ts";

export type Db = DatabaseSync;

/** The schema has no migrations. Raise this number with every change to it. */
const SCHEMA_VERSION = 10;

/** The job groups of one gender, or null without a condition. */
const jobsColumn = (name: string) =>
  `${name} TEXT CHECK (${name} IS NULL OR (json_valid(${name}) AND json_type(${name}) = 'array' AND json_array_length(${name}) > 0))`;

/** A CHECK cannot read the elements of a list. */
function jobsTrigger(event: "INSERT" | "UPDATE"): string {
  const known = JOB_GROUPS.map((group) => `'${group}'`).join(",");
  const unknown = (name: string) =>
    `SELECT 1 FROM json_each(coalesce(NEW.${name}, '[]')) WHERE type <> 'text' OR value NOT IN (${known})`;
  return `CREATE TRIGGER known_jobs_${event.toLowerCase()} BEFORE ${event} ON schedules BEGIN
  SELECT RAISE(ABORT, 'unknown job group') WHERE EXISTS (${unknown("jobs_male")} UNION ALL ${unknown("jobs_female")});
END;`;
}

const SCHEMA = `
CREATE TABLE users (
  id TEXT PRIMARY KEY, phone TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  birth_year INTEGER NOT NULL, gender TEXT NOT NULL CHECK (gender IN ('male','female')),
  job_group TEXT NOT NULL, invite_code TEXT NOT NULL UNIQUE, invited_by TEXT REFERENCES users(id),
  invite_rewarded INTEGER NOT NULL DEFAULT 0, npc INTEGER NOT NULL DEFAULT 0,
  ad_consent_at INTEGER, seen_notification INTEGER NOT NULL DEFAULT 0,
  education TEXT, job_title TEXT,
  job_checked_at INTEGER, education_checked_at INTEGER, marital_checked_at INTEGER,
  CHECK (education IS NOT NULL OR education_checked_at IS NULL),
  CHECK ((job_title IS NULL) = (job_checked_at IS NULL))
);
CREATE TABLE profiles (user_id TEXT PRIMARY KEY REFERENCES users(id), introduction TEXT NOT NULL, ideal_type TEXT NOT NULL);
CREATE TABLE login_codes (phone TEXT PRIMARY KEY, code TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE meetups (
  id TEXT PRIMARY KEY, program_id TEXT NOT NULL, region_id TEXT NOT NULL, title TEXT NOT NULL,
  summary TEXT NOT NULL, about TEXT NOT NULL, includes TEXT NOT NULL, duration_minutes INTEGER NOT NULL
);
CREATE TABLE schedules (
  id TEXT PRIMARY KEY, meetup_id TEXT NOT NULL REFERENCES meetups(id), starts_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open', venue TEXT NOT NULL,
  list_male INTEGER NOT NULL, list_female INTEGER NOT NULL,
  sale_male INTEGER, sale_female INTEGER, early_male INTEGER, early_female INTEGER,
  cap_male INTEGER NOT NULL, cap_female INTEGER NOT NULL,
  born_male_from INTEGER, born_male_to INTEGER, born_female_from INTEGER, born_female_to INTEGER,
  check_in_secret TEXT NOT NULL DEFAULT (lower(hex(randomblob(32)))),
  started_at INTEGER, rounds INTEGER, arrivals_settled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0, left_at INTEGER, results_announced INTEGER NOT NULL DEFAULT 0,
  required_checks TEXT NOT NULL DEFAULT '["marital"]' CHECK (json_valid(required_checks)),
  ${jobsColumn("jobs_male")}, ${jobsColumn("jobs_female")}
);
${jobsTrigger("INSERT")}
${jobsTrigger("UPDATE")}
CREATE INDEX schedules_start ON schedules (starts_at);
CREATE TABLE orders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), schedule_id TEXT NOT NULL REFERENCES schedules(id),
  status TEXT NOT NULL DEFAULT 'paid', price INTEGER NOT NULL, coupon_discount INTEGER NOT NULL,
  credit_used INTEGER NOT NULL, cash INTEGER NOT NULL, refund_cash INTEGER, refund_credit INTEGER, created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX one_active_order ON orders (user_id, schedule_id) WHERE status = 'paid';
CREATE INDEX orders_schedule ON orders (schedule_id, status);
CREATE TABLE coupons (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), label TEXT NOT NULL, percent INTEGER NOT NULL, order_id TEXT REFERENCES orders(id), earned_by_order TEXT REFERENCES orders(id), revoked INTEGER NOT NULL DEFAULT 0, schedule_id TEXT REFERENCES schedules(id), expires_at INTEGER);
CREATE TABLE credits (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), amount INTEGER NOT NULL, order_id TEXT REFERENCES orders(id), cupid_id TEXT REFERENCES cupids(id), created_at INTEGER NOT NULL, CHECK (order_id IS NULL OR cupid_id IS NULL));
CREATE UNIQUE INDEX one_cupid_refund ON credits (cupid_id) WHERE amount > 0;
CREATE TABLE penalties (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE bookmarks (user_id TEXT NOT NULL REFERENCES users(id), meetup_id TEXT NOT NULL REFERENCES meetups(id), PRIMARY KEY (user_id, meetup_id));
CREATE TABLE waitlist (user_id TEXT NOT NULL REFERENCES users(id), schedule_id TEXT NOT NULL REFERENCES schedules(id), PRIMARY KEY (user_id, schedule_id));
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), text TEXT NOT NULL, meetup_id TEXT, schedule_id TEXT, created_at INTEGER NOT NULL);
CREATE INDEX notifications_member ON notifications (user_id, id);
CREATE TABLE offers (
  id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL REFERENCES schedules(id), user_id TEXT NOT NULL REFERENCES users(id),
  coupon_id TEXT NOT NULL REFERENCES coupons(id), created_at INTEGER NOT NULL,
  push TEXT NOT NULL CHECK (push IN ('accepted','failed','none')), UNIQUE (schedule_id, user_id)
);
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE
);
CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE admin_failures (at INTEGER NOT NULL);
CREATE TABLE check_ins (
  schedule_id TEXT NOT NULL REFERENCES schedules(id), user_id TEXT NOT NULL REFERENCES users(id),
  gender TEXT NOT NULL, at INTEGER NOT NULL, number INTEGER,
  card TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))), revision INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (schedule_id, user_id), UNIQUE (schedule_id, gender, number), UNIQUE (schedule_id, user_id, gender)
);
CREATE TABLE connections (
  id TEXT NOT NULL PRIMARY KEY, schedule_id TEXT NOT NULL REFERENCES schedules(id), round INTEGER NOT NULL,
  man_id TEXT NOT NULL, man TEXT NOT NULL DEFAULT 'male' CHECK (man = 'male'),
  woman_id TEXT NOT NULL, woman TEXT NOT NULL DEFAULT 'female' CHECK (woman = 'female'),
  made_by TEXT NOT NULL REFERENCES users(id), method TEXT NOT NULL CHECK (method IN ('number','scan')),
  at INTEGER NOT NULL, ended_at INTEGER, wrong_at INTEGER,
  man_ended INTEGER NOT NULL DEFAULT 0, woman_ended INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (schedule_id, man_id, man) REFERENCES check_ins (schedule_id, user_id, gender),
  FOREIGN KEY (schedule_id, woman_id, woman) REFERENCES check_ins (schedule_id, user_id, gender)
);
CREATE INDEX connections_round ON connections (schedule_id, round);
CREATE UNIQUE INDEX connection_of_pair ON connections (schedule_id, man_id, woman_id) WHERE wrong_at IS NULL;
CREATE UNIQUE INDEX connection_of_man ON connections (schedule_id, round, man_id) WHERE wrong_at IS NULL;
CREATE UNIQUE INDEX connection_of_woman ON connections (schedule_id, round, woman_id) WHERE wrong_at IS NULL;
CREATE TABLE answers (
  connection_id TEXT NOT NULL REFERENCES connections(id), author_id TEXT NOT NULL REFERENCES users(id),
  choice TEXT NOT NULL CHECK (choice IN ('neverMet','no','yes')), impressions TEXT NOT NULL,
  PRIMARY KEY (connection_id, author_id)
);
CREATE TABLE notes (
  connection_id TEXT NOT NULL REFERENCES connections(id), author_id TEXT NOT NULL REFERENCES users(id),
  text TEXT NOT NULL, expires_at INTEGER NOT NULL,
  PRIMARY KEY (connection_id, author_id)
);
CREATE INDEX notes_expiry ON notes (expires_at);
CREATE TABLE cupids (
  id TEXT NOT NULL PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES connections(id),
  sender_id TEXT NOT NULL REFERENCES users(id), receiver_id TEXT NOT NULL REFERENCES users(id),
  price INTEGER NOT NULL, credit_used INTEGER NOT NULL, cash INTEGER NOT NULL,
  sent_at INTEGER NOT NULL, declined_at INTEGER, accepted_at INTEGER, returned_at INTEGER,
  UNIQUE (connection_id, sender_id),
  CHECK (sender_id != receiver_id), CHECK (credit_used + cash = price),
  CHECK (accepted_at IS NULL OR returned_at IS NULL)
);
CREATE INDEX cupids_receiver ON cupids (receiver_id);
CREATE INDEX cupids_due ON cupids (sent_at) WHERE accepted_at IS NULL AND returned_at IS NULL;
CREATE TABLE submissions (
  id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  fact TEXT NOT NULL CHECK (fact IN ('education','job','marital')), value TEXT,
  copy BLOB, sent_at INTEGER NOT NULL,
  result TEXT CHECK (result IN ('approved','ended','rejected','withdrawn')),
  reason TEXT CHECK (reason IN ('married','mismatch','unreadable','wrongType')), decided_at INTEGER,
  outdated INTEGER NOT NULL DEFAULT 0,
  CHECK ((result IS NULL) = (copy IS NOT NULL)), CHECK ((result IS NULL) = (decided_at IS NULL)),
  CHECK ((reason IS NOT NULL) = (result IS 'rejected'))
);
CREATE UNIQUE INDEX one_open_submission ON submissions (user_id, fact) WHERE result IS NULL;
CREATE INDEX submissions_member ON submissions (user_id, fact);
CREATE TABLE check_in_failures (schedule_id TEXT NOT NULL REFERENCES schedules(id), user_id TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL);
CREATE INDEX check_in_failures_member ON check_in_failures (schedule_id, user_id, at);
CREATE TABLE picks (schedule_id TEXT NOT NULL REFERENCES schedules(id), from_user TEXT NOT NULL REFERENCES users(id), to_user TEXT NOT NULL REFERENCES users(id), PRIMARY KEY (schedule_id, from_user, to_user));
CREATE TABLE pick_submissions (schedule_id TEXT NOT NULL REFERENCES schedules(id), user_id TEXT NOT NULL REFERENCES users(id), PRIMARY KEY (schedule_id, user_id));
CREATE TABLE reviews (id TEXT PRIMARY KEY, meetup_id TEXT NOT NULL REFERENCES meetups(id), author TEXT NOT NULL, rating INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
`;

export function openDb(path: string, now: number): Db {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  transaction(db, () => {
    const ready = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'users'").get();
    if (ready) {
      const row = db.prepare("SELECT user_version AS version FROM pragma_user_version").get();
      if (row?.version === SCHEMA_VERSION) return;
      throw new Error(
        `The sample database ${path} has an old format. Stop the server and run: pnpm --filter @hanbakwi/web reset-data`
      );
    }
    db.exec(SCHEMA);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    seed(db, now);
  });
  return db;
}

export function transaction<T>(db: Db, run: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Joins a transaction that is already open, and opens one otherwise. */
export const joinTransaction = <T>(db: Db, run: () => T): T =>
  db.isTransaction ? run() : transaction(db, run);

const holder = globalThis as typeof globalThis & { hanbakwiDb?: Db };

/** One connection per process. It survives hot reloads through `globalThis`. */
export function getDb(): Db {
  if (!holder.hanbakwiDb) {
    const dir = join(process.cwd(), ".data");
    mkdirSync(dir, { recursive: true });
    holder.hanbakwiDb = openDb(join(dir, "hanbakwi.db"), Date.now());
  }
  return holder.hanbakwiDb;
}
