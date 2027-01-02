import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTO_RELEASE_MS,
  CONTACT_MS,
  RELEASE_MS,
  type AnswerInput,
  type MatchSession,
  type VenueView,
} from "@hanbakwi/domain";
import { listVenues } from "../src/server/venue.ts";
import { app, START } from "./app.ts";
import {
  anonymous,
  answer,
  code,
  END,
  idOf,
  meetup,
  MINUTE,
  NEVER,
  NOTE,
  PASSWORD,
  ready,
  ROUND,
  running,
  start,
  talked,
  venue,
  YES,
  type App,
  type Person,
  type Running,
} from "./meetup.ts";

const RELEASE = END + AUTO_RELEASE_MS;
/** From this time a confirmation could not make the release earlier. */
const TOO_LATE = RELEASE - RELEASE_MS;
const NO: AnswerInput = { choice: "no", impressions: [], note: "" };
const PATHS = ["/days/day", "/matches", "/me", "/orders"];
/** The name and the phone number of `join(n)`, as they are in JSON. */
const contactOf = (n: number) => ({
  name: `테스트${n}`,
  phone: `0101234${String(n).padStart(4, "0")}`,
});

const leave = (a: App, cookie: string, id = "day") =>
  a.call<VenueView & { code: string }>("POST", `/admin/venues/${id}/exit`, null, {}, { cookie });
const schedule = (a: App, id = "day") => ({
  ...a.db.prepare("SELECT left_at, revision FROM schedules WHERE id = ?").get(id),
});
const listed = (a: App, now: number) => listVenues(a.db, now).map((v) => v.scheduleId);
const resultsOf = async (r: Running, p: Person) => (await r.m.day(p.token)).results;
const sessionOf = async (a: App, token: string, id = "day") =>
  (await a.call<MatchSession[]>("GET", "/matches", token)).data.find((s) => s.scheduleId === id);
const announced = async (a: App, token: string) =>
  (await a.me(token)).notifications.filter((n) => n.text.includes("결과가 공개"));
async function everything(r: Running, p: Person, paths = PATHS): Promise<string> {
  const answers = [];
  for (const path of paths) answers.push((await r.a.call("GET", path, p.token)).data);
  return JSON.stringify(answers);
}
const has = (text: string, { name, phone }: { name: string; phone: string }) =>
  text.includes(`"${name}"`) || text.includes(phone);

/** The first man and the first woman talked, and each sent the given answer, or none. */
async function answeredBoth(man: AnswerInput | null, woman: AnswerInput | null) {
  const t = await talked();
  if (man) assert.equal((await answer(t.r, t.man, t.id, man)).status, 200);
  if (woman) assert.equal((await answer(t.r, t.woman, t.id, woman)).status, 200);
  return t;
}

test("the operator confirms from the end until 50 minutes after it", async () => {
  const r = await running();
  r.a.clock.now = END - 1;
  assert.equal((await venue(r.a, r.cookie)).data.exit, null);
  assert.deepEqual(code(await leave(r.a, r.cookie)), [409, "cannotConfirm"]);
  r.a.clock.now = END;
  assert.deepEqual((await venue(r.a, r.cookie)).data.exit, {
    canConfirm: true,
    confirmed: false,
    released: false,
    releaseAt: RELEASE,
  });
  const first = await leave(r.a, r.cookie);
  assert.deepEqual(
    [first.status, first.data.exit],
    [200, { canConfirm: false, confirmed: true, released: false, releaseAt: END + RELEASE_MS }]
  );

  const late = await running();
  late.a.clock.now = TOO_LATE - 1;
  assert.equal((await leave(late.a, late.cookie)).data.exit?.releaseAt, RELEASE - 1);

  const missed = await running();
  missed.a.clock.now = TOO_LATE;
  assert.deepEqual(code(await leave(missed.a, missed.cookie)), [409, "cannotConfirm"]);
  assert.deepEqual((await venue(missed.a, missed.cookie)).data.exit, {
    canConfirm: false,
    confirmed: false,
    released: false,
    releaseAt: RELEASE,
  });
});

test("only the operator confirms, and only for rounds that were started", async () => {
  const a = app();
  const cookie = await a.operator(PASSWORD);
  meetup(a, START);
  meetup(a, START, "m07", "evening");
  a.clock.now = START + 150 * MINUTE;
  for (const id of ["day", "evening"]) {
    const before = schedule(a, id);
    assert.deepEqual(code(await leave(a, cookie, id)), [409, "cannotConfirm"]);
    assert.deepEqual(schedule(a, id), before);
    assert.equal((await venue(a, cookie, id)).data.exit, null);
  }
  assert.equal((await leave(a, cookie, "nothing")).status, 404);

  const r = await running();
  r.a.clock.now = END;
  const before = schedule(r.a);
  assert.equal((await leave(r.a, "")).status, 401);
  assert.equal((await r.a.call("POST", "/admin/venues/day/exit", r.man(1).token)).status, 401);
  assert.deepEqual(schedule(r.a), before);
  delete process.env.ADMIN_PASSWORD;
  try {
    assert.equal((await leave(r.a, r.cookie)).status, 404);
  } finally {
    process.env.ADMIN_PASSWORD = PASSWORD;
  }
});

test("a second confirmation returns the first one, also after the release", async () => {
  const r = await running();
  r.a.clock.now = END + MINUTE;
  const revision = Number(schedule(r.a).revision);
  await leave(r.a, r.cookie);
  const saved = schedule(r.a);
  assert.deepEqual(saved, { left_at: END + MINUTE, revision: revision + 1 });
  for (const now of [END + 6 * MINUTE, END + 11 * MINUTE, RELEASE + MINUTE]) {
    r.a.clock.now = now;
    const again = await leave(r.a, r.cookie);
    assert.deepEqual([again.status, again.data.exit?.releaseAt], [200, END + 11 * MINUTE]);
    assert.deepEqual(schedule(r.a), saved);
  }
});

test("a confirmation moves the deadline, and answers stop at the exact release", async () => {
  const { id, man, r, woman } = await talked();
  const deadlines = async () => {
    const seen = [];
    for (const person of [man, woman]) {
      const { answers } = await r.m.day(person.token);
      seen.push([answers?.until, answers?.leftMs, answers?.confirmed]);
    }
    return seen;
  };
  r.a.clock.now = END + 5 * MINUTE;
  const open = [RELEASE, RELEASE - r.a.clock.now, false];
  assert.deepEqual(await deadlines(), [open, open]);
  await leave(r.a, r.cookie);
  const release = END + 15 * MINUTE;
  const confirmed = [release, RELEASE_MS, true];
  assert.deepEqual(await deadlines(), [confirmed, confirmed]);

  r.a.clock.now = release - 1;
  assert.equal((await venue(r.a, r.cookie)).data.exit?.released, false);
  assert.equal((await answer(r, man, id)).status, 200);
  r.a.clock.now = release;
  assert.equal((await venue(r.a, r.cookie)).data.exit?.released, true);
  assert.deepEqual(code(await answer(r, woman, id)), [409, "answersClosed"]);
  for (const person of [man, woman]) assert.equal((await r.m.day(person.token)).answers, null);
});

test("the list of the operator has a started meetup until its release", async () => {
  const r = await running();
  const onList = (now: number) => listed(r.a, now).includes("day");
  assert.deepEqual([onList(END), onList(RELEASE - 1), onList(RELEASE)], [true, true, false]);
  // The settlement marks the arrivals first and the results later.
  r.a.clock.now = END + MINUTE;
  await r.a.call("GET", "/home", null);
  assert.equal(onList(RELEASE - 1), true);
  await leave(r.a, r.cookie);
  const release = END + 11 * MINUTE;
  assert.deepEqual([onList(release - 1), onList(release)], [true, false]);
  r.a.clock.now = release;
  await r.a.call("GET", "/home", null);
  assert.equal(onList(release), false);

  const a = app();
  meetup(a, START, "m07", "evening");
  assert.equal(listed(a, START + 150 * MINUTE - 1).includes("evening"), true);
  assert.equal(listed(a, START + 150 * MINUTE).includes("evening"), false);
});

test("a confirmation changes no check-in, no penalty and no expiry of a note", async () => {
  const { id, man, r } = await talked();
  await answer(r, man, id);
  const absent = await r.m.member(40);
  r.a.clock.now = END;
  const facts = () => [
    r.a.db.prepare("SELECT user_id, kind, at FROM penalties").all(),
    r.a.db.prepare("SELECT expires_at FROM notes").all(),
  ];
  await r.a.call("GET", "/home", null);
  const before = facts();
  assert.deepEqual(
    before.map((rows) => rows.length),
    [1, 1]
  );
  await leave(r.a, r.cookie);
  assert.deepEqual(code(await r.m.enter(absent.token)), [409, "checkInClosed"]);
  assert.equal((await venue(r.a, r.cookie)).data.code, null);
  assert.equal((await sessionOf(r.a, man.token))?.endsAt, END);
  assert.deepEqual(facts(), before);
});

test("a mutual choice gives both the contact at the release, and not before it", async () => {
  for (const confirm of [false, true]) {
    const { id, man, r, woman } = await answeredBoth(YES, {
      ...YES,
      impressions: ["taste", "humor"],
    });
    r.a.clock.now = END;
    if (confirm) await leave(r.a, r.cookie);
    const release = confirm ? END + RELEASE_MS : RELEASE;
    r.a.clock.now = release - 1;
    for (const person of [man, woman]) assert.equal(await resultsOf(r, person), null);
    r.a.clock.now = release;
    const person = {
      birthBand: "90년대 초반",
      cupid: null,
      id,
      jobChecked: false,
      jobGroup: "IT·데이터",
      metAt: START,
      number: 1,
      relation: "both",
      round: 1,
    };
    const open = { contactsOpen: true, contactsUntil: release + CONTACT_MS };
    assert.deepEqual(await resultsOf(r, man), {
      ...open,
      // In the order of the list, not in the order in which they were sent.
      people: [{ ...person, contact: contactOf(20), impressions: ["humor", "taste"] }],
    });
    assert.deepEqual(await resultsOf(r, woman), {
      ...open,
      people: [{ ...person, contact: contactOf(1), impressions: ["humor"] }],
    });
  }
});

test("the contact ends exactly 24 hours after the release, and the rest stays", async () => {
  const { man, r } = await answeredBoth(YES, YES);
  r.a.clock.now = RELEASE + CONTACT_MS - 1;
  const last = await resultsOf(r, man);
  assert.deepEqual([last?.contactsOpen, last?.people[0]?.contact], [true, contactOf(20)]);
  r.a.clock.now += 1;
  const after = await r.m.day(man.token);
  assert.deepEqual(
    [after.results?.contactsOpen, after.results?.people],
    [false, last?.people.map((p) => ({ ...p, contact: null, cupid: "possible" }))]
  );
  assert.equal(after.notes[0]?.text, NOTE);
  assert.ok(!has(JSON.stringify(after), contactOf(20)));
});

test("a one-sided choice is shown to both, without a contact", async () => {
  const { man, r, woman } = await answeredBoth(YES, { ...NO, impressions: ["listener"] });
  r.a.clock.now = RELEASE;
  const seen = async (person: Person) =>
    (await resultsOf(r, person))?.people.map((p) => [p.relation, p.impressions, p.contact]);
  assert.deepEqual(await seen(man), [["me", ["listener"], null]]);
  assert.deepEqual(await seen(woman), [["them", ["humor"], null]]);
});

test("no, never met and no answer look the same to the other person", async () => {
  const views = [];
  for (const other of [NO, NEVER, null]) {
    const { man, r } = await answeredBoth(YES, other);
    r.a.clock.now = RELEASE;
    const day = await r.m.day(man.token);
    assert.deepEqual(
      day.results?.people.map((p) => [p.relation, p.impressions]),
      [["me", []]]
    );
    views.push(anonymous(day));
  }
  assert.equal(new Set(views).size, 1);
});

test("a person who never met the other one does not learn about their answer", async () => {
  const views = [];
  for (const other of [YES, null]) {
    const { id, r, woman } = await answeredBoth(other, NEVER);
    r.a.clock.now = RELEASE;
    const day = await r.m.day(woman.token);
    assert.deepEqual([day.results?.people, day.sent], [[], [{ id, number: 1, round: 1 }]]);
    views.push(anonymous(day));
  }
  assert.equal(views[0], views[1]);
});

test("only the answers to a connection that is not wrong count", async () => {
  const { id, man, r, woman } = await answeredBoth(YES, YES);
  assert.equal((await r.act(woman, id, "wrong")).status, 200);
  const marked = await answeredBoth(YES, YES);
  await marked.r.act(marked.woman, marked.id, "wrong");
  marked.r.a.clock.now = RELEASE;
  for (const person of [marked.man, marked.woman])
    assert.deepEqual((await resultsOf(marked.r, person))?.people, []);

  r.a.clock.now = START + ROUND;
  const again = await r.connect(man, { number: 1 });
  assert.equal(again.status, 200, JSON.stringify(again.data));
  const second = idOf(again.data);
  r.a.clock.now = START + 2 * ROUND;
  await answer(r, man, second, NO);
  await answer(r, woman, second, { ...YES, impressions: [] });
  r.a.clock.now = RELEASE;
  const seen = async (person: Person) =>
    (await resultsOf(r, person))?.people.map((p) => [p.id, p.round, p.relation, p.impressions]);
  assert.deepEqual(await seen(man), [[second, 2, "them", []]]);
  assert.deepEqual(await seen(woman), [[second, 2, "me", []]]);
});

test("names and phone numbers appear only for the two people, after the release", async () => {
  const { man, r, woman } = await answeredBoth(YES, YES);
  const absent = await r.m.member(40);
  const pairs = [
    [man, contactOf(20)],
    [woman, contactOf(1)],
  ] as const;
  const outside = async () => {
    for (const person of [r.man(2), r.woman(2), absent]) {
      const text = await everything(r, person);
      assert.ok(!has(text, contactOf(1)) && !has(text, contactOf(20)));
    }
    const screen = JSON.stringify((await venue(r.a, r.cookie)).data);
    assert.ok(!has(screen, contactOf(1)) && !has(screen, contactOf(20)));
  };
  for (const now of [START + MINUTE, END, RELEASE - 1]) {
    r.a.clock.now = now;
    for (const [person, partner] of pairs) assert.ok(!has(await everything(r, person), partner));
    await outside();
  }
  r.a.clock.now = RELEASE;
  for (const [person, partner] of pairs) {
    assert.ok(has(await everything(r, person, ["/days/day"]), partner));
    assert.ok(!has(await everything(r, person, ["/matches", "/me", "/orders"]), partner));
  }
  await outside();
  assert.equal(await resultsOf(r, absent), null);
  assert.deepEqual((await resultsOf(r, r.man(2)))?.people, []);
});

test("notes and profiles are never in the results, and impressions only for the receiver", async () => {
  const profile = { idealType: "차분한 이상형", introduction: "산책하는 자기소개" };
  const r = await running();
  const [man, woman] = [r.man(1), r.woman(1)];
  await r.a.call("POST", "/profile", man.token, profile);
  const connected = await r.connect(woman, { number: 1 });
  assert.deepEqual(connected.data.connection?.profile.introduction, profile.introduction);
  const id = idOf(connected.data);
  await r.act(man, id, "end");
  await answer(r, man, id);
  await answer(r, woman, id, NO);
  const secrets = [NOTE, profile.idealType, profile.introduction];
  for (const now of [START + MINUTE, RELEASE - 1, RELEASE, RELEASE + CONTACT_MS]) {
    r.a.clock.now = now;
    for (const person of [woman, r.man(2), r.woman(2)]) {
      const text = await everything(r, person);
      for (const secret of secrets) assert.ok(!text.includes(secret), secret);
      assert.equal(text.includes("humor"), person === woman && now >= RELEASE);
    }
    assert.ok(!(await everything(r, man)).includes("humor"));
    const screen = JSON.stringify((await venue(r.a, r.cookie)).data);
    for (const secret of [...secrets, "humor"]) assert.ok(!screen.includes(secret), secret);
  }
});

test("everybody with a conversation gets one equal notification with the time of the release", async () => {
  const { man, r, woman } = await answeredBoth(YES, YES);
  // The second pair has no match, and the third one only a wrong connection.
  await r.connect(r.man(2), { number: 2 });
  const wrong = idOf((await r.connect(r.man(3), { number: 3 })).data);
  await r.act(r.man(3), wrong, "wrong");
  r.a.clock.now = RELEASE - 1;
  assert.deepEqual(await announced(r.a, man.token), []);
  r.a.clock.now = RELEASE + 5 * MINUTE;
  for (let i = 0; i < 2; i += 1)
    for (const person of [man, woman, r.man(2), r.woman(2)])
      assert.deepEqual(
        (await announced(r.a, person.token)).map((n) => [n.text, n.createdAt, n.meetupId]),
        [
          [
            "성수 한바퀴 클래식 모임의 결과가 공개됐어요. 앱의 매칭에서 확인해 주세요.",
            RELEASE,
            null,
          ],
        ]
      );
  for (const person of [r.man(3), r.woman(3)])
    assert.deepEqual(await announced(r.a, person.token), []);
  assert.equal(r.a.push.sent.length, 0);

  const early = await answeredBoth(null, NEVER);
  early.r.a.clock.now = END;
  await leave(early.r.a, early.r.cookie);
  early.r.a.clock.now = END + 2 * RELEASE_MS;
  for (const person of [early.man, early.woman])
    assert.deepEqual(
      (await announced(early.r.a, person.token)).map((n) => n.createdAt),
      [END + RELEASE_MS]
    );
  // They checked in, but nobody connected to them.
  for (const person of [early.r.man(2), early.r.man(3), early.r.woman(2), early.r.woman(3)])
    assert.deepEqual(await announced(early.r.a, person.token), []);
});

test("a meetup without rounds or without a start announces and shows no results", async () => {
  const a = app();
  const [day, evening] = [meetup(a, START), meetup(a, START, "m07", "evening")];
  const { token } = await day.member(1);
  evening.book((await a.me(token)).id);
  for (const m of [day, evening]) assert.equal((await m.enter(token)).status, 200);
  a.clock.now = START + 5 * 60 * MINUTE;
  assert.deepEqual(await announced(a, token), []);
  for (const m of [day, evening]) assert.equal((await m.day(token)).results, null);
  assert.equal((await sessionOf(a, token))?.result, "none");
  assert.equal((await sessionOf(a, token, "evening"))?.result, "picks");
});

test("one tester alone sees a mutual choice and a one-sided one", async () => {
  const s = await ready();
  for (const number of [1, 2]) {
    const id = idOf((await s.connect(number)).data);
    s.a.clock.now += ROUND;
    const sent = await s.a.call("POST", `/days/ready/connections/${id}/answer`, s.token, YES);
    assert.equal(sent.status, 200);
  }
  s.a.clock.now = (await s.day()).answers?.until ?? 0;
  const people = (await s.day()).results?.people;
  assert.deepEqual(
    people?.map((p) => [p.number, p.relation, p.impressions, p.contact !== null]),
    [
      [1, "both", ["looks", "comfortable"], true],
      [2, "me", [], false],
    ]
  );
  assert.match(people?.[0]?.contact?.name ?? "", /^샘플 \d+$/);
  assert.equal((await announced(s.a, s.token)).length, 1);
  const samples = s.a.db
    .prepare("SELECT 1 FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.npc = 1")
    .all();
  assert.deepEqual(samples, []);
});

test("the matches say when the results are open and whether the member came", async () => {
  const r = await running();
  const absent = await r.m.member(40);
  const seen = async (person: Person) => {
    const session = await sessionOf(r.a, person.token);
    return [session?.result, session?.checkedIn];
  };
  for (const [now, result] of [
    [START, "later"],
    [RELEASE - 1, "later"],
    [RELEASE, "open"],
  ] as const) {
    r.a.clock.now = now;
    assert.deepEqual(await seen(r.man(1)), [result, true]);
    assert.deepEqual(await seen(absent), [result, false]);
  }
  const early = await running();
  early.a.clock.now = END;
  await leave(early.a, early.cookie);
  early.a.clock.now = END + RELEASE_MS;
  assert.equal((await sessionOf(early.a, early.man(1).token))?.result, "open");
});

test("a late first start keeps the release bound to the last round", async () => {
  const a = app();
  const m = meetup(a, START);
  const [man, woman] = [await m.member(1), await m.member(2, "female")];
  await m.enter(man.token);
  await m.enter(woman.token);
  const cookie = await a.operator(PASSWORD);
  a.clock.now = START + 30 * MINUTE;
  await start(a, cookie);
  a.clock.now = START + 40 * MINUTE;
  assert.equal((await venue(a, cookie)).data.exit?.releaseAt, START + 100 * MINUTE);
});
