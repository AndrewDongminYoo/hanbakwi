import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ApiError, HOUR } from "@hanbakwi/domain";
import type { Db } from "./db.ts";

/**
 * Anybody can sign in as any member of the demo, so the operator does not use a
 * member account. There is one password and no default for it.
 */
export const ADMIN_COOKIE = "hanbakwi_admin";
export const ADMIN_HOURS = 12;
const MIN_PASSWORD = 16;
const MAX_FAILURES = 5;
const FAILURE_WINDOW = HOUR / 4;

let warned = false;

/** The password, or null when the operator pages are off. */
function configuredPassword(): string | null {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return null;
  if (password.length >= MIN_PASSWORD) return password;
  if (!warned) {
    warned = true;
    console.warn(`ADMIN_PASSWORD needs at least ${MIN_PASSWORD} characters. /admin stays off.`);
  }
  return null;
}

export const adminEnabled = () => configuredPassword() !== null;

/** Keyed by the password, so a new password ends every session. */
const sessionHash = (token: string, password: string) =>
  createHmac("sha256", password).update(token).digest("hex");
const digest = (value: string) => createHash("sha256").update(value).digest();

/** Returns the token of a new operator session. */
export function adminLogin(db: Db, password: string, now: number): string {
  const expected = configuredPassword();
  if (expected === null) throw new ApiError(404, "notFound", "찾을 수 없는 주소예요.");
  db.prepare("DELETE FROM admin_failures WHERE at <= ?").run(now - FAILURE_WINDOW);
  const failures = db.prepare("SELECT count(*) AS n FROM admin_failures").get()?.n;
  if (Number(failures) >= MAX_FAILURES)
    throw new ApiError(429, "tooManyAttempts", "잠시 후 다시 시도해 주세요.");
  if (!timingSafeEqual(digest(password), digest(expected))) {
    db.prepare("INSERT INTO admin_failures VALUES (?)").run(now);
    throw new ApiError(401, "adminPassword", "비밀번호가 맞지 않아요.");
  }
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now);
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO admin_sessions VALUES (?, ?)").run(
    sessionHash(token, expected),
    now + ADMIN_HOURS * HOUR
  );
  return token;
}

export function isAdmin(db: Db, token: string | null | undefined, now: number): boolean {
  const password = configuredPassword();
  if (!token || password === null) return false;
  return (
    db
      .prepare("SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?")
      .get(sessionHash(token, password), now) !== undefined
  );
}

export function adminLogout(db: Db, token: string | null): void {
  const password = configuredPassword();
  if (token && password !== null)
    db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(sessionHash(token, password));
}
