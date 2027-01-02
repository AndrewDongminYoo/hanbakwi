import type { AnswerInput, ImpressionId, Relation } from "./answers.ts";
import type { BlockReason, Payment, Refund } from "./booking.ts";
import type { CheckState, Education, Fact, Found, RejectReason } from "./checks.ts";
import type { ReceivedState, SentState } from "./cupids.ts";
import type { PickPhase } from "./matching.ts";
import type { Restriction } from "./penalties.ts";
import type { Profile, ProfileCard, ShownFacts } from "./profile.ts";
import type { ReportGroup } from "./report.ts";
import type { MeetupCard } from "./search.ts";
import type { Coupon, Gender, Meetup, PerGender, Schedule, ScheduleState } from "./types.ts";

export interface Me extends ShownFacts {
  id: string;
  name: string;
  birthYear: number;
  gender: Gender;
  /** When the member agreed to advertising, or null. */
  adConsentAt: number | null;
  /**
   * Milliseconds until the app must block screen captures: 0 while a meetup is in progress, and
   * null without one.
   */
  captureBlockInMs: number | null;
  credit: number;
  coupons: Coupon[];
  inviteCode: string;
  inviteUsed: boolean;
  restriction: Restriction;
  notifications: Array<{
    id: number;
    text: string;
    meetupId: string | null;
    /** Set for an offer, which is valid for one date of the meetup. */
    scheduleId: string | null;
    createdAt: number;
  }>;
  /** All notifications that the member did not see, also those beyond the list. */
  unread: number;
}

export interface Review {
  id: string;
  meetupId: string;
  meetupTitle: string;
  author: string;
  rating: number;
  text: string;
  createdAt: number;
}

export interface ScheduleView {
  id: string;
  startsAt: number;
  state: ScheduleState;
  price: PerGender<number>;
  listPrice: PerGender<number>;
  birthYears: PerGender<readonly [number, number] | null>;
  /** Exact count when few seats remain, otherwise null. */
  lowSeats: PerGender<number | null>;
  /** Null for visitors who are not signed in. */
  block: BlockReason | null;
  waitlisted: boolean;
  earlyUntil: number | null;
  /** Who can take part, for both genders. */
  jobGroups: Schedule["jobGroups"];
  requiredChecks: readonly Fact[];
  /** The required checks that the member does not have. Empty for a visitor. */
  missingChecks: Fact[];
}

export interface MeetupDetail {
  meetup: Meetup;
  bookmarked: boolean;
  /** For the cards in `similar`. */
  bookmarkedIds: string[];
  schedules: ScheduleView[];
  reviews: Review[];
  similar: MeetupCard[];
}

export interface MeetupList {
  items: MeetupCard[];
  bookmarkedIds: string[];
}

export interface Home {
  thisWeek: MeetupCard[];
  nearby: MeetupCard[];
  themed: MeetupCard[];
  bookmarkedIds: string[];
}

export interface Recommendations {
  promo: MeetupCard[];
  closing: MeetupCard[];
  bookmarkedIds: string[];
}

export interface Roster {
  updatedAt: number;
  people: Array<{ gender: Gender; birthBand: string; jobChecked: boolean; jobGroup: string }>;
}

export type OrderStatus = "cancelled" | "changed" | "meetupCancelled" | "paid";

export interface OrderView {
  id: string;
  status: OrderStatus;
  scheduleId: string;
  meetupId: string;
  title: string;
  regionId: string;
  startsAt: number;
  scheduleState: ScheduleState;
  /** Shown only after the meetup is confirmed. */
  venue: string | null;
  payment: Payment;
  refunded: { cash: number; credit: number } | null;
  /** What happens if the member cancels or changes now. Null when it is not possible. */
  cancel: Refund | null;
  cancelWarning: string | null;
  changeCredit: number | null;
}

export interface WaitlistItem {
  scheduleId: string;
  meetupId: string;
  title: string;
  startsAt: number;
  seatOpen: boolean;
}

export interface MatchPerson {
  id: string;
  seat: number;
  birthBand: string;
  jobChecked: boolean;
  jobGroup: string;
  picked: boolean;
  /** Only for mutual matches. */
  contact: { name: string; phone: string } | null;
}

export interface MatchSession {
  scheduleId: string;
  title: string;
  startsAt: number;
  endsAt: number;
  phase: PickPhase;
  /** The screen for the check-in and the rounds is useful, from 24 hours before the start. */
  dayOpen: boolean;
  checkedIn: boolean;
  /**
   * Only a program without rounds has picks. The others have a result that is open from the
   * release on, or none when nobody started the rounds.
   */
  result: "later" | "none" | "open" | "picks";
  submitted: boolean;
  people: MatchPerson[];
}

export interface OfferCounts {
  offered: number;
  /** Taken by the push service. This does not mean arrival. */
  accepted: number;
  failed: number;
  noDevice: number;
  /** Members who applied after the offer and still hold a paid order. */
  applied: number;
}

export interface AdminSchedule {
  id: string;
  meetupId: string;
  title: string;
  startsAt: number;
  daysLeft: number;
  /** When the meetup is confirmed or cancelled. Offers end at the same time. */
  deadline: number;
  taken: PerGender<number>;
  capacity: PerGender<number>;
  short: Gender[];
  offers: OfferCounts;
}

export interface OfferRecipient {
  id: string;
  name: string;
  birthBand: string;
  lastAttendedAt: number;
  hasDevice: boolean;
}

export interface OfferDraft {
  schedule: AdminSchedule;
  gender: Gender;
  recipients: OfferRecipient[];
  /** People left out only because they did not agree to advertising. */
  withoutConsent: number;
  freeSeats: number;
  listPrice: number;
  currentPrice: number;
  /** Price without the early bird. */
  regularPrice: number;
}

export interface OfferInput {
  scheduleId: string;
  gender: Gender;
  percent: number;
  text: string;
  userIds: string[];
}

export type OfferResult = Omit<OfferCounts, "applied"> & { skipped: number };

export interface IdentityInput {
  name: string;
  birthDate: string;
  gender: Gender;
  jobGroup: string;
}

export interface DayRound {
  current: number;
  total: number;
  remainingMs: number;
  /** Null for a person who joins in a later round. */
  table: number | null;
  /** Null in a rest: that number does not exist or has not arrived. */
  partner: number | null;
  nextTable: number | null;
}

export interface ConnectInput {
  /** The round on the screen when the member scanned or typed. */
  round: number;
  /** The newest connection of the member in that round, wrong ones included. */
  last: string | null;
  target: { card: string } | { number: number };
}

/** The facts of the member and their checks. Only the member gets this. */
export interface MyChecks {
  education: Education | null;
  facts: Array<{
    checkedAt: number | null;
    /** When an open submission ends without a decision. */
    endsAt: number | null;
    fact: Fact;
    /** Only after a rejection of the present value. */
    reason: RejectReason | null;
    state: CheckState;
    /** Only while it is open. */
    submissionId: string | null;
  }>;
  jobGroup: string;
  /** From the document, only with the mark. */
  jobTitle: string | null;
}

/** An open submission for the operator. Nothing in it names the member. */
export interface AdminCheck {
  fact: Fact;
  id: string;
  /** Of the last rejection of this value. */
  lastReason: RejectReason | null;
  /** The earlier rejections of this value. */
  rejections: number;
  sentAt: number;
  /** Null for the marital status. */
  value: string | null;
}

/** The day of a meetup for one member. */
export interface DayView {
  scheduleId: string;
  title: string;
  venue: string | null;
  startsAt: number;
  opensAt: number;
  endsAt: number;
  hasRounds: boolean;
  phase: "checkIn" | "early" | "ended" | "notStarted" | "round" | "waiting";
  gender: Gender;
  checkedInAt: number | null;
  late: boolean;
  /** Null before the check-in, and in a program without rounds. */
  number: number | null;
  firstRound: number | null;
  round: DayRound | null;
  /** The time of the server for this answer. */
  at: number;
  /**
   * The conversations of the member that are over, by round. Null while nobody can answer:
   * before the start and the check-in, and from the release on.
   */
  answers: {
    /** The operator confirmed that everybody left, so `until` does not change any more. */
    confirmed: boolean;
    leftMs: number;
    /** The release. */
    until: number;
    /** `answered` is only about the member. Nothing tells whether the other person answered. */
    talks: Array<{ answered: boolean; id: string; number: number; round: number }>;
  } | null;
  /** Only the own ones, by round. The ID is the one of the connection. */
  notes: Array<{ id: string; number: number; round: number; text: string }>;
  /**
   * The conversations that the member answered, by round, without those marked as wrong. They stay
   * after the release, so that the member learns that an answer arrived whose response was lost.
   */
  sent: Array<{ id: string; number: number; round: number }>;
  /**
   * Null before the release, without a start, in a program without rounds, and for a member who
   * did not check in.
   */
  results: {
    contactsOpen: boolean;
    /** The release + 24 hours. */
    contactsUntil: number;
    /** The conversations of the member, by round. The ID is the one of the connection. */
    people: Array<{
      birthBand: string;
      /** Only for a mutual choice while `contactsOpen`. */
      contact: Contact | null;
      cupid: CupidAction;
      id: string;
      /** What the other person gave to the member. */
      impressions: ImpressionId[];
      jobChecked: boolean;
      jobGroup: string;
      metAt: number;
      number: number;
      relation: Relation;
      round: number;
    }>;
  } | null;
  /** Grows with every change of this day that the member can see. */
  revision: number;
  /** The value of the own QR code. */
  card: string | null;
  /** Null when the member cannot connect now. */
  connect: { canType: boolean; last: string | null } | null;
  /** Only while it is not over. */
  connection: {
    id: string;
    byMe: boolean;
    method: "number" | "scan";
    number: number;
    profile: ProfileCard;
  } | null;
  /** The connection of this round that somebody ended early. */
  ended: { id: string; number: number } | null;
}

/** The other person of a Cupid, as in the results. */
export interface CupidPerson {
  birthBand: string;
  jobChecked: boolean;
  jobGroup: string;
  metAt: number;
  number: number;
  /** Of the meetup. */
  title: string;
}

export interface Contact {
  name: string;
  phone: string;
}

export interface SentCupid {
  /** Only for 7 days after an accept. */
  contact: Contact | null;
  id: string;
  /** Until the deadline, or until the contact ends. 0 when nothing is running. */
  leftMs: number;
  person: CupidPerson;
  price: number;
  state: SentState;
  /** The deadline, or the end of the contact after an accept. */
  until: number;
}

export interface ReceivedCupid extends Omit<SentCupid, "state"> {
  /** The profile with the facts that belong to it, only before an accept. */
  profile: (Pick<ShownFacts, "education" | "maritalChecked"> & Profile) | null;
  /** One that is over without an accept is not in the list. */
  state: Exclude<ReceivedState, "over">;
}

/** Newest first. */
export interface Cupids {
  /** The time of the server for this answer. */
  at: number;
  received: ReceivedCupid[];
  sent: SentCupid[];
}

export interface CupidInput {
  connectionId: string;
  /** The amount on the screen. The server refuses another one. */
  expectedCash: number;
  useCredit: boolean;
}

/** What the member can do about a person in the results, or what happened already. */
export type CupidAction = SentState | "possible" | "received" | null;

/** What other people said about the member. It has only numbers, and nothing about one person. */
export interface ImpressionReport {
  conversations: number;
  /** The conversations with at least one impression. */
  givers: number;
  groups: ReportGroup[];
  /** Null for all meetups. */
  meetup: { startsAt: number; title: string } | null;
  /** The number of meetups in this report. */
  meetups: number;
}

export interface VenueItem {
  scheduleId: string;
  startsAt: number;
  title: string;
}

/** What the operator shows at the venue. Guests can see it. */
export interface VenueView extends VenueItem {
  endsAt: number;
  ended: boolean;
  hasRounds: boolean;
  /** Null while the check-in is closed. */
  code: string | null;
  codeEndsInMs: number;
  present: PerGender<number>;
  paid: PerGender<number>;
  canStart: boolean;
  startedAt: number | null;
  /** What a start at this moment gives. Null after the start and in a program without rounds. */
  plan: { endsAt: number; rounds: number } | null;
  round: { current: number; remainingMs: number; total: number } | null;
  /** Only after the last round. The server decides, because the clock at the venue can be wrong. */
  exit: { canConfirm: boolean; confirmed: boolean; released: boolean; releaseAt: number } | null;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** A silent network must not stop the screens that ask for the state again and again. */
const DAY_TIMEOUT = 8000;

export interface ClientOptions {
  baseUrl: string;
  /** Bearer token for clients without cookies. */
  getToken?: () => string | null;
  /** Called with the token of a request that the server refused because its session is over. */
  onSignedOut?: (token: string | null) => void;
}

export function createClient({ baseUrl, getToken, onSignedOut }: ClientOptions) {
  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
    timeoutMs?: number
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (getToken) headers["x-client"] = "native";
    const token = getToken?.();
    if (token) headers.authorization = `Bearer ${token}`;
    const abort = new AbortController();
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => abort.abort(), timeoutMs);
    let response: Response;
    let data;
    try {
      response = await fetch(`${baseUrl}/api${path}`, {
        body: body === undefined ? undefined : JSON.stringify(body),
        headers,
        method,
        signal: abort.signal,
      });
      // Before the body, which can be slow or lost.
      if (response.status === 401) onSignedOut?.(token ?? null);
      data = await response.json().catch((error: unknown) => {
        // A lost or broken body must not look like the answer `null`.
        if (response.ok) throw error;
        return null;
      });
    } catch {
      throw new ApiError(0, "network", "서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new ApiError(
        response.status,
        data?.code ?? "unknown",
        data?.message ?? "요청을 처리하지 못했어요."
      );
    }
    return data as T;
  }
  type Ok = { ok: true };
  return {
    acceptCupid: (id: string) => call<Cupids>("POST", `/cupids/${id}/accept`, {}, DAY_TIMEOUT),
    adminChecks: () => call<AdminCheck[]>("GET", "/admin/checks"),
    adminLogin: (password: string) => call<Ok>("POST", "/admin/login", { password }),
    adminLogout: () => call<Ok>("POST", "/admin/logout", {}),
    approveCheck: (id: string, found: Found) =>
      call<AdminCheck[]>("POST", `/admin/checks/${id}/approve`, { found }),
    bookmark: (meetupId: string, on: boolean) =>
      call<Ok>(on ? "PUT" : "DELETE", `/bookmarks/${meetupId}`),
    bookmarks: () => call<MeetupList>("GET", "/bookmarks"),
    cancelOrder: (id: string, expected: { cash: number; credit: number }) =>
      call<OrderView>("POST", `/orders/${id}/cancel`, expected),
    changeOrder: (id: string, expected: { credit: number }) =>
      call<OrderView>("POST", `/orders/${id}/change`, expected),
    checkIn: (scheduleId: string, code: string) =>
      call<DayView>("POST", `/days/${scheduleId}/check-in`, { code }, DAY_TIMEOUT),
    checks: () => call<MyChecks>("GET", "/checks"),
    confirmExit: (scheduleId: string) =>
      call<VenueView>("POST", `/admin/venues/${scheduleId}/exit`, {}, DAY_TIMEOUT),
    connect: (scheduleId: string, input: ConnectInput) =>
      call<DayView>("POST", `/days/${scheduleId}/connections`, input, DAY_TIMEOUT),
    createOrder: (input: {
      scheduleId: string;
      couponId: string | null;
      useCredit: boolean;
      consents: string[];
      expectedCash: number;
    }) => call<OrderView>("POST", "/orders", input),
    cupids: () => call<Cupids>("GET", "/cupids", undefined, DAY_TIMEOUT),
    day: (scheduleId: string) =>
      call<DayView>("GET", `/days/${scheduleId}`, undefined, DAY_TIMEOUT),
    declineCupid: (id: string) => call<Cupids>("POST", `/cupids/${id}/decline`, {}, DAY_TIMEOUT),
    deleteNote: (scheduleId: string, connectionId: string) =>
      call<DayView>("DELETE", `/days/${scheduleId}/notes/${connectionId}`, undefined, DAY_TIMEOUT),
    endConnection: (scheduleId: string, id: string) =>
      call<DayView>("POST", `/days/${scheduleId}/connections/${id}/end`, {}, DAY_TIMEOUT),
    home: () => call<Home>("GET", "/home"),
    logout: () => call<Ok>("POST", "/auth/logout", {}),
    markWrong: (scheduleId: string, id: string) =>
      call<DayView>("POST", `/days/${scheduleId}/connections/${id}/wrong`, {}, DAY_TIMEOUT),
    matches: () => call<MatchSession[]>("GET", "/matches"),
    /**
     * Only a repeated load has a time limit. After a completed change, such as a sign-in with a
     * code that works once, a slow answer must not look like a failure of the change.
     */
    me: (repeated = false) =>
      call<Me | null>("GET", "/me", undefined, repeated ? DAY_TIMEOUT : undefined),
    meetup: (id: string) => call<MeetupDetail>("GET", `/meetups/${id}`),
    meetups: (query: string) => call<MeetupList>("GET", `/meetups${query ? `?${query}` : ""}`),
    orders: () => call<OrderView[]>("GET", "/orders"),
    profile: () => call<Profile>("GET", "/profile"),
    quote: (input: { scheduleId: string; couponId: string | null; useCredit: boolean }) =>
      call<Payment>("POST", "/quote", input),
    recommendations: () => call<Recommendations>("GET", "/recommendations"),
    /** Null is the report about all meetups. */
    report: (scheduleId: string | null) =>
      call<ImpressionReport>("GET", scheduleId === null ? "/report" : `/days/${scheduleId}/report`),
    rejectCheck: (id: string, reason: RejectReason, found: Found | null) =>
      call<AdminCheck[]>("POST", `/admin/checks/${id}/reject`, { found, reason }),
    requestCode: (phone: string) => call<{ demoCode: string }>("POST", "/auth/request", { phone }),
    registerDevice: (token: string) => call<Ok>("POST", "/devices", { token }),
    registerInvite: (code: string) => call<Ok>("POST", "/invite", { code }),
    reviews: () => call<Review[]>("GET", "/reviews"),
    roster: (scheduleId: string) => call<Roster>("GET", `/schedules/${scheduleId}/roster`),
    /** Only the named values change. */
    saveFacts: (input: { education?: Education | null; jobGroup?: string }) =>
      call<MyChecks>("POST", "/facts", input),
    saveProfile: (input: Profile) => call<Profile>("POST", "/profile", input),
    /** `lastId` is the newest notification that the member saw. */
    seeNotifications: (lastId: number) =>
      call<Ok>("POST", "/notifications/seen", { lastId }, DAY_TIMEOUT),
    sendAnswer: (scheduleId: string, connectionId: string, input: AnswerInput) =>
      call<DayView>(
        "POST",
        `/days/${scheduleId}/connections/${connectionId}/answer`,
        input,
        DAY_TIMEOUT
      ),
    sendCupid: (input: CupidInput) => call<Cupids>("POST", "/cupids", input, DAY_TIMEOUT),
    sendOffers: (input: OfferInput) => call<OfferResult>("POST", "/admin/offers", input),
    setAdConsent: (on: boolean) => call<Ok>(on ? "PUT" : "DELETE", "/ad-consent"),
    startRounds: (scheduleId: string) =>
      call<VenueView>("POST", `/admin/venues/${scheduleId}/start`, {}, DAY_TIMEOUT),
    submitCode: (fact: Fact, code: string) =>
      call<MyChecks>("POST", `/checks/${fact}/code`, { code }),
    submitPicks: (scheduleId: string, ids: string[]) =>
      call<MatchSession>("POST", `/matches/${scheduleId}/picks`, { ids }),
    venue: (scheduleId: string) =>
      call<VenueView>("GET", `/admin/venues/${scheduleId}`, undefined, DAY_TIMEOUT),
    verify: (phone: string, code: string, identity?: IdentityInput) =>
      call<{ needsSignup: boolean; token: string | null }>("POST", "/auth/verify", {
        code,
        identity,
        phone,
      }),
    withdrawCheck: (id: string) => call<MyChecks>("DELETE", `/checks/submissions/${id}`),
    waitlist: () => call<WaitlistItem[]>("GET", "/waitlist"),
    waitlistToggle: (scheduleId: string, on: boolean) =>
      call<Ok>(on ? "PUT" : "DELETE", `/waitlist/${scheduleId}`),
  };
}

export type Client = ReturnType<typeof createClient>;
