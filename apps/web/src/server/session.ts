import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ADMIN_COOKIE, adminEnabled, isAdmin } from "./admin.ts";
import { SESSION_COOKIE, userByToken, type User } from "./auth.ts";
import { getDb } from "./db.ts";
import { settle } from "./service.ts";

/** Database, time and signed-in member for one page render. */
export async function pageContext() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const db = getDb();
  const now = Date.now();
  settle(db, now);
  return { db, now, user: userByToken(db, token, now) };
}

export async function memberContext(next: string) {
  const context = await pageContext();
  if (!context.user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return { ...context, user: context.user as User };
}

/** For the operator pages. They do not exist without a password. */
export async function adminContext() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!adminEnabled()) notFound();
  const db = getDb();
  const now = Date.now();
  settle(db, now);
  return { db, now, signedIn: isAdmin(db, token, now) };
}
