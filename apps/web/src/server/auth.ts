import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import {
  ApiError,
  DAY,
  JOB_GROUPS,
  kstParts,
  parseDayKey,
  type Gender,
  type IdentityInput,
} from "@hanbakwi/domain";
import { transaction, type Db } from "./db.ts";
import { addDemoSession } from "./seed.ts";

export const SESSION_COOKIE = "hanbakwi_session";
export const SESSION_DAYS = 30;
const CODE_TTL = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const MIN_AGE = 19;

export interface User {
  id: string;
  name: string;
  phone: string;
  birthYear: number;
  gender: Gender;
  jobGroup: string;
  inviteCode: string;
  invitedBy: string | null;
}

const USER_COLUMNS = `id, name, phone, birth_year AS birthYear, gender, job_group AS jobGroup,
  invite_code AS inviteCode, invited_by AS invitedBy`;

/**
 * There is no SMS or identity provider. The login code is returned to the
 * caller, so anybody can sign in as anybody. Every server refuses to start a
 * login unless it is explicitly run as a demo.
 */
function requireDemo(): void {
  if (process.env.DEMO_AUTH !== "1") {
    throw new ApiError(503, "authUnavailable", "로그인을 준비하고 있어요.");
  }
}

export const hash = (token: string) => createHash("sha256").update(token).digest("hex");

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!/^010\d{8}$/.test(digits))
    throw new ApiError(400, "phone", "휴대폰 번호 11자리를 확인해 주세요.");
  return digits;
}

export function requestCode(db: Db, rawPhone: string, now: number): { demoCode: string } {
  requireDemo();
  const phone = normalizePhone(rawPhone);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  db.prepare(
    `INSERT INTO login_codes (phone, code, expires_at) VALUES (?, ?, ?)
    ON CONFLICT (phone) DO UPDATE SET code = excluded.code, expires_at = excluded.expires_at, attempts = 0`
  ).run(phone, code, now + CODE_TTL);
  return { demoCode: code };
}

export function verifyCode(
  db: Db,
  input: { code: string; identity: IdentityInput | null; phone: string },
  now: number
): { needsSignup: boolean; token: string | null } {
  requireDemo();
  const phone = normalizePhone(input.phone);
  const row = db
    .prepare("SELECT code, expires_at AS expiresAt, attempts FROM login_codes WHERE phone = ?")
    .get(phone) as { attempts: number; code: string; expiresAt: number } | undefined;
  if (!row || row.expiresAt <= now || row.attempts >= MAX_ATTEMPTS) {
    throw new ApiError(400, "codeExpired", "인증번호를 다시 받아 주세요.");
  }
  const given = Buffer.from(input.code.padEnd(6).slice(0, 6));
  if (
    input.code.length !== 6 ||
    !timingSafeEqual(Buffer.from(row.code), Buffer.from(given.toString("ascii")))
  ) {
    // Outside a transaction on purpose: the failed attempt must be kept.
    db.prepare("UPDATE login_codes SET attempts = attempts + 1 WHERE phone = ?").run(phone);
    throw new ApiError(400, "codeMismatch", "인증번호가 맞지 않아요.");
  }
  return transaction(db, () => {
    const existing = db.prepare("SELECT id, npc FROM users WHERE phone = ?").get(phone) as
      { id: string; npc: number } | undefined;
    if (existing?.npc) throw new ApiError(400, "phone", "샘플 번호로는 로그인할 수 없어요.");
    let userId = existing?.id;
    if (!userId) {
      if (!input.identity) return { needsSignup: true, token: null };
      userId = createUser(db, phone, input.identity, now);
    }
    db.prepare("DELETE FROM login_codes WHERE phone = ?").run(phone);
    const token = randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(
      hash(token),
      userId,
      now + SESSION_DAYS * DAY
    );
    return { needsSignup: false, token };
  });
}

function createUser(db: Db, phone: string, identity: IdentityInput, now: number): string {
  const name = identity.name.trim();
  if (!name || name.length > 20) throw new ApiError(400, "name", "이름을 확인해 주세요.");
  if (identity.gender !== "male" && identity.gender !== "female")
    throw new ApiError(400, "gender", "성별을 골라 주세요.");
  if (!JOB_GROUPS.some((j) => j === identity.jobGroup))
    throw new ApiError(400, "jobGroup", "직군을 골라 주세요.");
  if (parseDayKey(identity.birthDate) === null)
    throw new ApiError(400, "birthDate", "생년월일을 확인해 주세요.");
  const [year = 0, month = 0, day = 0] = identity.birthDate.split("-").map(Number);
  const today = kstParts(now);
  const hadBirthday = today.month > month || (today.month === month && today.day >= day);
  const age = today.year - year - (hadBirthday ? 0 : 1);
  if (age < MIN_AGE || age > 100) throw new ApiError(400, "age", "만 19세부터 가입할 수 있어요.");
  const id = randomUUID();
  const inviteCode = randomBytes(5).toString("hex").toUpperCase();
  db.prepare(
    "INSERT INTO users (id, phone, name, birth_year, gender, job_group, invite_code) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(id, phone, name, year, identity.gender, identity.jobGroup, inviteCode);
  db.prepare(
    "INSERT INTO coupons (id, user_id, label, percent) VALUES (?, ?, '첫 모임 할인', 10)"
  ).run(randomUUID(), id);
  addDemoSession(db, { gender: identity.gender, id }, now);
  return id;
}

export function userByToken(db: Db, token: string | null | undefined, now: number): User | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = (SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?)`
    )
    .get(hash(token), now);
  return (row as unknown as User | undefined) ?? null;
}

export function logout(db: Db, token: string | null): void {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
}
