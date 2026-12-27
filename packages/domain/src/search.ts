import { acceptsBirthYear, isBookable, LOW_SEATS, seatsLeft } from "./booking.ts";
import { PROGRAMS, programName, REGIONS, regionById, regionLabel, type Area } from "./catalog.ts";
import { kstDayNumber, parseDayKey } from "./time.ts";
import {
  GENDERS,
  type Gender,
  type Meetup,
  type ProgramId,
  type Schedule,
  type Viewer,
} from "./types.ts";

export const MAX_DATE_PICKS = 8;

export type Sort = "price" | "priceDesc" | "soon";

/** Inclusive `YYYY-MM-DD` bounds. A single day has equal bounds. */
export interface DatePick {
  from: string;
  to: string;
}

export interface Filter {
  area: Area | null;
  regionId: string | null;
  dates: DatePick[];
  party: 1 | 2;
  programId: ProgramId | null;
  query: string;
  /** Birth-year bounds for male attendees. */
  bornFrom: number | null;
  bornTo: number | null;
  promo: boolean;
  closing: boolean;
  myAge: boolean;
  sort: Sort;
}

export const EMPTY_FILTER: Filter = {
  area: null,
  bornFrom: null,
  bornTo: null,
  closing: false,
  dates: [],
  myAge: false,
  party: 1,
  programId: null,
  promo: false,
  query: "",
  regionId: null,
  sort: "soon",
};

type Params = Pick<URLSearchParams, "get">;

export function parseFilter(params: Params): Filter {
  const area = params.get("area");
  const regionId = params.get("region");
  const programId = params.get("program");
  const sort = params.get("sort");
  const year = (key: string) => {
    const raw = params.get(key);
    return raw && /^\d{4}$/.test(raw) ? Number(raw) : null;
  };
  return {
    area: area === "metro" || area === "other" ? area : null,
    bornFrom: year("bornFrom"),
    bornTo: year("bornTo"),
    closing: params.get("closing") === "1",
    dates: parseDates(params.get("dates")),
    myAge: params.get("myAge") === "1",
    party: params.get("party") === "2" ? 2 : 1,
    programId: PROGRAMS.find((p) => p.id === programId)?.id ?? null,
    promo: params.get("promo") === "1",
    query: (params.get("q") ?? "").trim().slice(0, 50),
    regionId: REGIONS.some((r) => r.id === regionId) ? regionId : null,
    sort: sort === "price" || sort === "priceDesc" ? sort : "soon",
  };
}

function parseDates(raw: string | null): DatePick[] {
  const picks: DatePick[] = [];
  for (const token of (raw ?? "").split(",")) {
    const [from = "", to = from] = token.split("~");
    const start = parseDayKey(from);
    const end = parseDayKey(to);
    if (start !== null && end !== null && start <= end) picks.push({ from, to });
    if (picks.length === MAX_DATE_PICKS) break;
  }
  return picks;
}

export function filterToQuery(f: Filter): string {
  const pairs: Array<[string, string]> = [];
  if (f.area) pairs.push(["area", f.area]);
  if (f.bornFrom) pairs.push(["bornFrom", String(f.bornFrom)]);
  if (f.bornTo) pairs.push(["bornTo", String(f.bornTo)]);
  if (f.closing) pairs.push(["closing", "1"]);
  if (f.dates.length) {
    pairs.push([
      "dates",
      f.dates.map((d) => (d.from === d.to ? d.from : `${d.from}~${d.to}`)).join(","),
    ]);
  }
  if (f.myAge) pairs.push(["myAge", "1"]);
  if (f.party === 2) pairs.push(["party", "2"]);
  if (f.programId) pairs.push(["program", f.programId]);
  if (f.promo) pairs.push(["promo", "1"]);
  if (f.query) pairs.push(["q", f.query]);
  if (f.regionId) pairs.push(["region", f.regionId]);
  if (f.sort !== "soon") pairs.push(["sort", f.sort]);
  return pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

/**
 * Applies a tap on a calendar day. In range mode the first tap returns
 * `pendingFrom` and the second tap closes the range.
 */
export function tapDate(
  dates: readonly DatePick[],
  day: string,
  mode: "day" | "range",
  pendingFrom: string | null
): { dates: DatePick[]; pendingFrom: string | null } {
  const covering = dates.filter((d) => d.from <= day && day <= d.to);
  if (!pendingFrom && covering.length) {
    return { dates: dates.filter((d) => !covering.includes(d)), pendingFrom: null };
  }
  if (dates.length >= MAX_DATE_PICKS) return { dates: [...dates], pendingFrom: null };
  if (mode === "range" && !pendingFrom) return { dates: [...dates], pendingFrom: day };
  const start = mode === "range" && pendingFrom ? pendingFrom : day;
  const [from, to] = start <= day ? [start, day] : [day, start];
  const kept = dates.filter((d) => d.to < from || d.from > to);
  const next = [...kept, { from, to }].sort((a, b) => a.from.localeCompare(b.from));
  return { dates: next, pendingFrom: null };
}

function gendersFor(viewer: Viewer | null): readonly Gender[] {
  return viewer ? [viewer.gender] : GENDERS;
}

export function isPromo(s: Schedule, viewer: Viewer | null): boolean {
  return gendersFor(viewer).some((g) => s.price[g] < s.listPrice[g] && seatsLeft(s, g) > 0);
}

export function isClosingSoon(s: Schedule, viewer: Viewer | null): boolean {
  return gendersFor(viewer).some((g) => {
    const left = seatsLeft(s, g);
    return left > 0 && left <= LOW_SEATS;
  });
}

/** Every condition must hold for this one schedule. */
export function scheduleMatches(
  s: Schedule,
  f: Filter,
  viewer: Viewer | null,
  now: number
): boolean {
  if (!isBookable(s, now)) return false;
  if (!gendersFor(viewer).some((g) => seatsLeft(s, g) >= f.party)) return false;
  if (f.dates.length) {
    const day = kstDayNumber(s.startsAt);
    const inside = f.dates.some((d) => {
      const from = parseDayKey(d.from);
      const to = parseDayKey(d.to);
      return from !== null && to !== null && day >= from && day <= to;
    });
    if (!inside) return false;
  }
  const men = s.birthYears.male;
  if (men && f.bornFrom !== null && men[1] < f.bornFrom) return false;
  if (men && f.bornTo !== null && men[0] > f.bornTo) return false;
  if (f.promo && !isPromo(s, viewer)) return false;
  if (f.closing && !isClosingSoon(s, viewer)) return false;
  if (f.myAge && viewer && !acceptsBirthYear(s, viewer)) return false;
  return true;
}

function meetupMatches(m: Meetup, f: Filter): boolean {
  if (f.programId && m.programId !== f.programId) return false;
  if (f.regionId && m.regionId !== f.regionId) return false;
  if (f.area && regionById(m.regionId)?.area !== f.area) return false;
  if (!f.query) return true;
  const text = [m.title, m.summary, programName(m.programId), regionLabel(m.regionId)]
    .join(" ")
    .toLowerCase();
  return f.query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export interface MeetupCard {
  id: string;
  title: string;
  programId: ProgramId;
  regionId: string;
  nextStartsAt: number;
  scheduleCount: number;
  soldOut: Gender[];
  /** Lowest price somebody can still book, for the viewer's gender when known. Sold-out seats count only when nothing is left. */
  price: number;
  listPrice: number;
}

export function toCard(
  m: Meetup,
  schedules: readonly Schedule[],
  viewer: Viewer | null
): MeetupCard | null {
  const sorted = [...schedules].sort((a, b) => a.startsAt - b.startsAt);
  const next = sorted[0];
  if (!next) return null;
  const offers = sorted.flatMap((s) =>
    gendersFor(viewer).map((g) => ({
      list: s.listPrice[g],
      open: seatsLeft(s, g) > 0,
      price: s.price[g],
    }))
  );
  const best = offers.sort((a, b) => Number(b.open) - Number(a.open) || a.price - b.price)[0];
  if (!best) return null;
  return {
    id: m.id,
    listPrice: best.list,
    nextStartsAt: next.startsAt,
    price: best.price,
    programId: m.programId,
    regionId: m.regionId,
    scheduleCount: sorted.length,
    soldOut: GENDERS.filter((g) => seatsLeft(next, g) === 0),
    title: m.title,
  };
}

export function searchMeetups(
  meetups: readonly Meetup[],
  schedules: readonly Schedule[],
  f: Filter,
  viewer: Viewer | null,
  now: number
): MeetupCard[] {
  const cards: MeetupCard[] = [];
  for (const m of meetups) {
    if (!meetupMatches(m, f)) continue;
    const matching = schedules.filter(
      (s) => s.meetupId === m.id && scheduleMatches(s, f, viewer, now)
    );
    const card = toCard(m, matching, viewer);
    if (card) cards.push(card);
  }
  const bySoon = (a: MeetupCard, b: MeetupCard) =>
    a.nextStartsAt - b.nextStartsAt || a.id.localeCompare(b.id);
  return cards.sort((a, b) => {
    if (f.sort === "price") return a.price - b.price || bySoon(a, b);
    if (f.sort === "priceDesc") return b.price - a.price || bySoon(a, b);
    return bySoon(a, b);
  });
}
