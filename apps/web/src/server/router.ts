import {
  ApiError,
  EDUCATIONS,
  FACTS,
  OFFER_MAX_PEOPLE,
  parseFilter,
  REJECT_TEXTS,
  UPLOAD_LIMIT,
  type AnswerInput,
  type Gender,
  type ConnectInput,
  type Fact,
  type Found,
  type IdentityInput,
  type RejectReason,
} from "@hanbakwi/domain";
import {
  ADMIN_COOKIE,
  ADMIN_HOURS,
  adminEnabled,
  adminLogin,
  adminLogout,
  isAdmin,
} from "./admin.ts";
import { deleteNote, sendAnswer } from "./answers.ts";
import {
  logout,
  requestCode,
  SESSION_COOKIE,
  SESSION_DAYS,
  userByToken,
  verifyCode,
  type User,
} from "./auth.ts";
import { checkIn, dayView } from "./check-in.ts";
import { connect, endConnection, markWrong } from "./connections.ts";
import {
  approve,
  listSubmissions,
  myChecks,
  openCopy,
  reject,
  sampleFile,
  sampleFileOfCode,
  saveFacts,
  submit,
  withdraw,
} from "./checks.ts";
import { acceptCupid, declineCupid, listCupids, sendCupid } from "./cupids.ts";
import type { Db } from "./db.ts";
import { sendOffers } from "./offers.ts";
import { loadProfile, profileCard, saveProfile } from "./profiles.ts";
import { createSendPush, type SendPush } from "./push.ts";
import { loadReport } from "./report.ts";
import * as service from "./service.ts";
import { confirmExit, startRounds, venueView } from "./venue.ts";

interface Context {
  adminToken: string | null;
  body: Record<string, unknown>;
  /** The body of a route in `FILE_ROUTE`. Empty for all others. */
  file: Uint8Array;
  /** For a change that must read the time inside its transaction. */
  clock: () => number;
  db: Db;
  now: number;
  params: string[];
  request: Request;
  sendPush: SendPush;
  token: string | null;
  url: URL;
  user: User | null;
}

type Handler = (c: Context) => unknown;

const bad = () => new ApiError(400, "badRequest", "요청 내용을 확인해 주세요.");
function text(value: unknown, max = 200): string {
  if (typeof value !== "string" || value.length > max) throw bad();
  return value;
}
function amount(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw bad();
  return value;
}
function texts(value: unknown, max = 20): string[] {
  if (!Array.isArray(value) || value.length > max) throw bad();
  return value.map((v) => text(v));
}
function genderOf(value: unknown): Gender {
  if (value !== "male" && value !== "female") throw bad();
  return value;
}
function identity(value: unknown): IdentityInput | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "object") throw bad();
  const v = value as Record<string, unknown>;
  return {
    birthDate: text(v.birthDate),
    gender: genderOf(v.gender),
    jobGroup: text(v.jobGroup),
    name: text(v.name),
  };
}
const quoteInput = (body: Record<string, unknown>) => ({
  couponId: body.couponId === null ? null : text(body.couponId),
  scheduleId: text(body.scheduleId),
  useCredit: body.useCredit === true,
});

function factOf(value: unknown): Fact {
  const fact = FACTS.find((f) => f === value);
  if (!fact) throw missing();
  return fact;
}
/** What the operator read in the document. The values are compared later. */
function foundOf(value: unknown): Found {
  const v = value as Record<string, unknown> | null | undefined;
  if (typeof v !== "object" || v === null) throw bad();
  if (v.fact === "marital" && typeof v.married === "boolean")
    return { fact: "marital", married: v.married };
  if (v.fact === "job") return { fact: "job", jobGroup: text(v.jobGroup), title: text(v.title) };
  const level = EDUCATIONS.find((e) => e === v.level);
  if (v.fact === "education" && level) return { fact: "education", level };
  throw bad();
}
function reasonOf(value: unknown): RejectReason {
  const reasons = Object.keys(REJECT_TEXTS) as RejectReason[];
  const reason = reasons.find((r) => r === value);
  if (!reason) throw bad();
  return reason;
}
/** A document must not stay in a cache. */
const image = (bytes: Uint8Array) =>
  new Response(new Uint8Array(bytes), {
    headers: {
      "cache-control": "no-store",
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
    },
  });

function connectInput(body: Record<string, unknown>): ConnectInput {
  const target = body.target as Record<string, unknown> | null | undefined;
  if (typeof target !== "object" || target === null) throw bad();
  return {
    last: body.last === null ? null : text(body.last),
    round: amount(body.round),
    target:
      target.card === undefined ? { number: amount(target.number) } : { card: text(target.card) },
  };
}

/** `sendAnswer` checks the values. */
function answerInput(body: Record<string, unknown>): AnswerInput {
  return {
    choice: text(body.choice) as AnswerInput["choice"],
    impressions: texts(body.impressions) as AnswerInput["impressions"],
    note: text(body.note, LONG_TEXT_MAX),
  };
}

function member(c: Context): User {
  if (!c.user) throw new ApiError(401, "signInRequired", "로그인이 필요해요.");
  return c.user;
}
const missing = () => new ApiError(404, "notFound", "찾을 수 없는 주소예요.");
/** Without a password the operator routes do not exist. */
function requireAdminEnabled(): void {
  if (!adminEnabled()) throw missing();
}
function requireOperator(c: Context): void {
  if (!isAdmin(c.db, c.adminToken, c.now))
    throw new ApiError(401, "adminSignInRequired", "운영자 로그인이 필요해요.");
}
/** Only stops a huge body. The domain checks the real limits, which do not count UTF-16 units. */
const LONG_TEXT_MAX = 2000;
const id = (c: Context) => c.params[0] ?? "";
const done = { ok: true };

/** The only route whose body is a file and not JSON. */
const FILE_ROUTE = /^\/checks\/(\w+)\/file$/;

/** Counts while it reads, because the declared length can be missing or false. */
async function readFile(request: Request): Promise<Uint8Array> {
  const tooLarge = () =>
    new ApiError(413, "fileTooLarge", "파일이 너무 커요. 견본 파일을 골라 주세요.");
  if (Number(request.headers.get("content-length") ?? 0) > UPLOAD_LIMIT) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (;;) {
    const part = await reader?.read();
    if (!part || part.done) return Buffer.concat(chunks);
    size += part.value.length;
    if (size > UPLOAD_LIMIT) {
      await reader?.cancel();
      throw tooLarge();
    }
    chunks.push(part.value);
  }
}

const ROUTES: Array<[method: string, pattern: RegExp, handler: Handler]> = [
  ["DELETE", /^\/ad-consent$/, (c) => (service.setAdConsent(c.db, member(c), false, c.now), done)],
  [
    "DELETE",
    /^\/bookmarks\/([\w-]+)$/,
    (c) => (service.setBookmark(c.db, member(c), id(c), false), done),
  ],
  ["DELETE", /^\/checks\/submissions\/([\w-]+)$/, (c) => withdraw(c.db, member(c), id(c), c.clock)],
  [
    "DELETE",
    /^\/days\/([\w-]+)\/notes\/([\w-]+)$/,
    (c) => deleteNote(c.db, member(c), id(c), c.params[1] ?? "", c.clock),
  ],
  [
    "DELETE",
    /^\/waitlist\/([\w-]+)$/,
    (c) => (service.setWaitlist(c.db, member(c), id(c), false, c.now), done),
  ],
  ["GET", /^\/admin\/checks$/, (c) => (requireOperator(c), listSubmissions(c.db, c.now))],
  [
    "GET",
    /^\/admin\/checks\/([\w-]+)\/file$/,
    (c) => (requireOperator(c), image(openCopy(c.db, null, id(c), c.clock()))),
  ],
  [
    "GET",
    /^\/admin\/venues\/([\w-]+)$/,
    (c) => (requireOperator(c), venueView(c.db, id(c), c.now)),
  ],
  ["GET", /^\/bookmarks$/, (c) => service.listBookmarks(c.db, member(c), c.now)],
  ["GET", /^\/checks$/, (c) => myChecks(c.db, member(c), c.now)],
  ["GET", /^\/checks\/files\/([\w-]+)$/, (c) => image(openCopy(c.db, member(c), id(c), c.clock()))],
  ["GET", /^\/cupids$/, (c) => listCupids(c.db, member(c), c.clock())],
  ["GET", /^\/days\/([\w-]+)$/, (c) => dayView(c.db, member(c), id(c), c.clock())],
  ["GET", /^\/days\/([\w-]+)\/report$/, (c) => loadReport(c.db, member(c), id(c), c.clock())],
  ["GET", /^\/home$/, (c) => service.home(c.db, c.user, c.now)],
  ["GET", /^\/matches$/, (c) => service.listMatches(c.db, member(c), c.now)],
  ["GET", /^\/me$/, (c) => (c.user ? service.me(c.db, c.user, c.now) : null)],
  [
    "GET",
    /^\/meetups$/,
    (c) => service.listMeetups(c.db, c.user, parseFilter(c.url.searchParams), c.now),
  ],
  ["GET", /^\/meetups\/([\w-]+)$/, (c) => service.meetupDetail(c.db, c.user, id(c), c.now)],
  ["GET", /^\/orders$/, (c) => service.listOrders(c.db, member(c), c.now)],
  ["GET", /^\/profile$/, (c) => loadProfile(c.db, member(c).id)],
  ["GET", /^\/profiles\/([\w-]+)$/, (c) => profileCard(c.db, member(c), id(c))],
  ["GET", /^\/recommendations$/, (c) => service.recommendations(c.db, c.user, c.now)],
  ["GET", /^\/report$/, (c) => loadReport(c.db, member(c), null, c.clock())],
  ["GET", /^\/reviews$/, (c) => service.listReviews(c.db)],
  [
    "GET",
    /^\/schedules\/([\w-]+)\/roster$/,
    (c) => (member(c), service.roster(c.db, id(c), c.now)),
  ],
  ["GET", /^\/waitlist$/, (c) => service.listWaitlist(c.db, member(c), c.now)],
  [
    "POST",
    /^\/admin\/checks\/([\w-]+)\/approve$/,
    (c) => (requireOperator(c), approve(c.db, id(c), foundOf(c.body.found), c.clock)),
  ],
  [
    "POST",
    /^\/admin\/checks\/([\w-]+)\/reject$/,
    (c) => {
      requireOperator(c);
      const found = c.body.found === null ? null : foundOf(c.body.found);
      return reject(c.db, id(c), reasonOf(c.body.reason), found, c.clock);
    },
  ],
  [
    "POST",
    /^\/admin\/login$/,
    (c) => ({ adminToken: adminLogin(c.db, text(c.body.password), c.now) }),
  ],
  ["POST", /^\/admin\/logout$/, (c) => (adminLogout(c.db, c.adminToken), done)],
  [
    "POST",
    /^\/admin\/offers$/,
    (c) => {
      requireOperator(c);
      return sendOffers(
        c.db,
        {
          gender: genderOf(c.body.gender),
          percent: amount(c.body.percent),
          scheduleId: text(c.body.scheduleId),
          text: text(c.body.text),
          userIds: texts(c.body.userIds, OFFER_MAX_PEOPLE),
        },
        c.now,
        c.sendPush
      );
    },
  ],
  [
    "POST",
    /^\/admin\/venues\/([\w-]+)\/exit$/,
    (c) => (requireOperator(c), confirmExit(c.db, id(c), c.clock)),
  ],
  [
    "POST",
    /^\/admin\/venues\/([\w-]+)\/start$/,
    (c) => (requireOperator(c), startRounds(c.db, id(c), c.clock)),
  ],
  ["POST", /^\/auth\/logout$/, (c) => (logout(c.db, c.token), done)],
  ["POST", /^\/auth\/request$/, (c) => requestCode(c.db, text(c.body.phone), c.now)],
  [
    "POST",
    /^\/auth\/verify$/,
    (c) =>
      verifyCode(
        c.db,
        { code: text(c.body.code), identity: identity(c.body.identity), phone: text(c.body.phone) },
        c.now
      ),
  ],
  [
    "POST",
    /^\/checks\/(\w+)\/code$/,
    (c) => submit(c.db, member(c), factOf(id(c)), sampleFileOfCode(text(c.body.code)), c.clock),
  ],
  ["POST", FILE_ROUTE, (c) => submit(c.db, member(c), factOf(id(c)), sampleFile(c.file), c.clock)],
  [
    "POST",
    /^\/cupids$/,
    (c) =>
      sendCupid(
        c.db,
        member(c),
        {
          connectionId: text(c.body.connectionId),
          expectedCash: amount(c.body.expectedCash),
          useCredit: c.body.useCredit === true,
        },
        c.clock
      ),
  ],
  ["POST", /^\/cupids\/([\w-]+)\/accept$/, (c) => acceptCupid(c.db, member(c), id(c), c.clock)],
  ["POST", /^\/cupids\/([\w-]+)\/decline$/, (c) => declineCupid(c.db, member(c), id(c), c.clock)],
  [
    "POST",
    /^\/days\/([\w-]+)\/check-in$/,
    (c) => checkIn(c.db, member(c), id(c), text(c.body.code), c.clock),
  ],
  [
    "POST",
    /^\/days\/([\w-]+)\/connections$/,
    (c) => connect(c.db, member(c), id(c), connectInput(c.body), c.clock),
  ],
  [
    "POST",
    /^\/days\/([\w-]+)\/connections\/([\w-]+)\/answer$/,
    (c) => sendAnswer(c.db, member(c), id(c), c.params[1] ?? "", answerInput(c.body), c.clock),
  ],
  [
    "POST",
    /^\/days\/([\w-]+)\/connections\/([\w-]+)\/end$/,
    (c) => endConnection(c.db, member(c), id(c), c.params[1] ?? "", c.clock),
  ],
  [
    "POST",
    /^\/days\/([\w-]+)\/connections\/([\w-]+)\/wrong$/,
    (c) => markWrong(c.db, member(c), id(c), c.params[1] ?? "", c.clock),
  ],
  [
    "POST",
    /^\/devices$/,
    (c) => (service.registerDevice(c.db, member(c), c.token ?? "", text(c.body.token)), done),
  ],
  [
    "POST",
    /^\/facts$/,
    (c) => {
      const { education, jobGroup } = c.body;
      return saveFacts(
        c.db,
        member(c),
        {
          ...(education !== undefined && {
            education: education === null ? null : text(education),
          }),
          ...(jobGroup !== undefined && { jobGroup: text(jobGroup) }),
        },
        c.clock
      );
    },
  ],
  ["POST", /^\/invite$/, (c) => (service.registerInvite(c.db, member(c), text(c.body.code)), done)],
  [
    "POST",
    /^\/matches\/([\w-]+)\/picks$/,
    (c) => service.submitPicks(c.db, member(c), id(c), texts(c.body.ids), c.now),
  ],
  [
    "POST",
    /^\/notifications\/seen$/,
    (c) => (service.seeNotifications(c.db, member(c), amount(c.body.lastId)), done),
  ],
  [
    "POST",
    /^\/orders$/,
    (c) =>
      service.createOrder(
        c.db,
        member(c),
        {
          ...quoteInput(c.body),
          consents: texts(c.body.consents),
          expectedCash: amount(c.body.expectedCash),
        },
        c.clock
      ),
  ],
  [
    "POST",
    /^\/orders\/([\w-]+)\/cancel$/,
    (c) =>
      service.cancelOrder(
        c.db,
        member(c),
        id(c),
        { cash: amount(c.body.cash), credit: amount(c.body.credit) },
        c.now
      ),
  ],
  [
    "POST",
    /^\/orders\/([\w-]+)\/change$/,
    (c) => service.changeOrder(c.db, member(c), id(c), { credit: amount(c.body.credit) }, c.now),
  ],
  [
    "POST",
    /^\/profile$/,
    (c) =>
      saveProfile(c.db, member(c), {
        idealType: text(c.body.idealType, LONG_TEXT_MAX),
        introduction: text(c.body.introduction, LONG_TEXT_MAX),
      }),
  ],
  ["POST", /^\/quote$/, (c) => service.quote(c.db, member(c), quoteInput(c.body), c.now)],
  ["PUT", /^\/ad-consent$/, (c) => (service.setAdConsent(c.db, member(c), true, c.now), done)],
  [
    "PUT",
    /^\/bookmarks\/([\w-]+)$/,
    (c) => (service.setBookmark(c.db, member(c), id(c), true), done),
  ],
  [
    "PUT",
    /^\/waitlist\/([\w-]+)$/,
    (c) => (service.setWaitlist(c.db, member(c), id(c), true, c.now), done),
  ],
];

function readToken(request: Request): string | null {
  const bearer = request.headers.get("authorization")?.match(/^Bearer ([\w-]+)$/)?.[1];
  if (bearer) return bearer;
  return readCookie(request, SESSION_COOKIE);
}

function readCookie(request: Request, name: string): string | null {
  return request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${name}=([\\w-]+)`))?.[1] ?? null;
}

/** The pages and the API have different prefixes, so the path covers both. */
function adminCookie(token: string, maxAge: number, secure: boolean): string {
  return `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function sessionCookie(token: string, maxAge: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

const sendWithExpo = createSendPush(fetch);

export async function handle(
  request: Request,
  db: Db,
  clock: () => number,
  sendPush: SendPush = sendWithExpo
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, "");
  try {
    // Before the body is read, so that no answer tells that the routes exist.
    if (path.startsWith("/admin/")) requireAdminEnabled();
    for (const [method, pattern, handler] of ROUTES) {
      const match = method === request.method ? pattern.exec(path) : null;
      if (!match) continue;
      let body: Record<string, unknown> = {};
      let file: Uint8Array = new Uint8Array();
      if (pattern === FILE_ROUTE) {
        // Browsers cannot send this type across sites without a CORS check.
        if (!request.headers.get("content-type")?.startsWith("application/octet-stream"))
          throw new ApiError(415, "contentType", "요청 형식을 확인해 주세요.");
        // A visitor must not make the server read a file.
        if (!userByToken(db, readToken(request), clock()))
          throw new ApiError(401, "signInRequired", "로그인이 필요해요.");
        file = await readFile(request);
      } else if (method === "POST") {
        // Browsers cannot send this type across sites without a CORS check.
        if (!request.headers.get("content-type")?.startsWith("application/json"))
          throw new ApiError(415, "contentType", "요청 형식을 확인해 주세요.");
        const parsed: unknown = await request.json().catch(() => null);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw bad();
        body = parsed as Record<string, unknown>;
      }
      // After the body, because a slow body must not pass a time limit.
      const now = clock();
      service.settle(db, now);
      const token = readToken(request);
      const context: Context = {
        adminToken: readCookie(request, ADMIN_COOKIE),
        body,
        clock,
        db,
        file,
        now,
        params: match.slice(1),
        request,
        sendPush,
        token,
        url,
        user: userByToken(db, token, now),
      };
      const result = await handler(context);
      if (result instanceof Response) return result;
      const headers = new Headers({ "cache-control": "no-store" });
      const secure = url.protocol === "https:";
      if (path === "/admin/login") {
        const { adminToken } = result as { adminToken: string };
        headers.append("set-cookie", adminCookie(adminToken, ADMIN_HOURS * 3600, secure));
        return Response.json(done, { headers });
      }
      if (path === "/admin/logout") headers.append("set-cookie", adminCookie("", 0, secure));
      if (path === "/auth/logout") headers.append("set-cookie", sessionCookie("", 0, secure));
      if (path === "/auth/verify") {
        const login = result as ReturnType<typeof verifyCode>;
        // Native apps keep the token. Browsers only ever get an HttpOnly cookie.
        if (login.token && request.headers.get("x-client") !== "native") {
          headers.append("set-cookie", sessionCookie(login.token, SESSION_DAYS * 86_400, secure));
          return Response.json({ ...login, token: null }, { headers });
        }
      }
      return Response.json(result, { headers });
    }
    throw missing();
  } catch (error) {
    if (error instanceof ApiError)
      return Response.json({ code: error.code, message: error.message }, { status: error.status });
    console.error(error);
    return Response.json(
      { code: "internal", message: "문제가 생겼어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 }
    );
  }
}
