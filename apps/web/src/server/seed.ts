import {
  CHECK_IN_OPENS_MS,
  DAY,
  HOUR,
  EDUCATIONS,
  GENDERS,
  JOB_GROUPS,
  kstDayNumber,
  kstTime,
  type Gender,
  type JobGroup,
  type PerGender,
  type ProgramId,
} from "@hanbakwi/domain";
import type { Db } from "./db.ts";

/** Everything here is fictional sample data. */

const PEOPLE_PER_GENDER = 40;

const ABOUT: Record<
  ProgramId,
  { about: string[]; includes: string; minutes: number; summary: string }
> = {
  classic: {
    about: [
      "둥근 테이블에 앉아 한 사람과 10분씩 이야기해요.",
      "프로필 카드를 먼저 읽고 시작해서 첫마디가 어렵지 않아요.",
      "모두와 한 번씩 이야기하면 한 바퀴가 끝나요.",
    ],
    includes: "음료 한 잔과 가벼운 간식",
    minutes: 120,
    summary: "한 사람과 10분씩, 모두와 한 번씩 이야기하는 기본 모임이에요.",
  },
  evening: {
    about: [
      "세 명씩 마주 앉아 저녁을 나눠 먹어요.",
      "30분마다 테이블을 옮겨요.",
      "일대일 대화가 부담스러운 분께 잘 맞아요.",
    ],
    includes: "나눠 먹는 저녁과 음료 한 잔",
    minutes: 150,
    summary: "세 명씩 한 식탁에 앉아 저녁을 먹으며 천천히 알아가요.",
  },
  restart: {
    about: ["결혼을 경험한 분들만 모여요.", "말하고 싶은 만큼만 이야기하도록 진행자가 도와요."],
    includes: "음료 한 잔과 가벼운 간식",
    minutes: 120,
    summary: "다시 시작하는 사람들끼리 편하게 만나는 자리예요.",
  },
  theme: {
    about: ["좋아하는 것이 같은 사람끼리 모여요.", "취향 질문지로 대화를 시작해요."],
    includes: "음료 한 잔과 취향 질문지",
    minutes: 120,
    summary: "같은 취향으로 대화를 시작하는 모임이에요.",
  },
};

type Slot = {
  /** Days from today and hour of the day. */
  at: [number, number];
  /** Seats still free for men and women. Defaults vary by position. */
  free?: [number, number];
  born?: [number, number];
};

const MEETUPS: Array<{
  region: string;
  program: ProgramId;
  title: string;
  price: [number, number];
  early?: number;
  sale?: number;
  slots: Slot[];
}> = [
  // Covers every refund boundary: D-3, 4, 5, 6, 7, 13 and 14.
  {
    early: 10000,
    price: [49000, 35000],
    program: "classic",
    region: "seongsu",
    slots: [
      { at: [3, 19] },
      { at: [4, 19] },
      { at: [5, 19], free: [1, 4] },
      { at: [6, 14] },
      { at: [7, 19], free: [0, 2] },
      { at: [13, 19] },
      { at: [14, 14] },
      { at: [21, 14] },
    ],
    title: "성수 한바퀴 클래식",
  },
  {
    price: [55000, 39000],
    program: "classic",
    region: "samseong",
    slots: [{ at: [1, 20], free: [2, 0] }, { at: [6, 19] }, { at: [12, 14] }],
    title: "삼성 한바퀴 클래식",
  },
  {
    price: [45000, 29000],
    program: "classic",
    region: "gwanghwamun",
    sale: 7000,
    slots: [{ at: [2, 20], free: [0, 3] }, { at: [9, 20] }, { at: [16, 20] }],
    title: "광화문 퇴근길 클래식",
  },
  {
    price: [45000, 33000],
    program: "classic",
    region: "jamsil",
    slots: [{ at: [2, 19], free: [3, 0] }, { at: [8, 19] }],
    title: "잠실 한바퀴 클래식",
  },
  {
    price: [39000, 29000],
    program: "theme",
    region: "hongdae",
    slots: [{ at: [4, 15], free: [2, 2] }, { at: [11, 15] }],
    title: "홍대 음악 취향 모임",
  },
  {
    early: 8000,
    price: [47000, 37000],
    program: "theme",
    region: "hannam",
    slots: [{ at: [5, 15] }, { at: [10, 15] }, { at: [18, 15] }],
    title: "한남 책 한 권 모임",
  },
  {
    price: [65000, 55000],
    program: "evening",
    region: "yeouido",
    slots: [{ at: [3, 19], free: [1, 1] }, { at: [10, 19] }],
    title: "여의도 저녁 식탁",
  },
  {
    price: [69000, 59000],
    program: "evening",
    region: "hannam",
    slots: [{ at: [6, 18] }, { at: [13, 18] }],
    title: "한남 저녁 식탁",
  },
  {
    price: [49000, 49000],
    program: "restart",
    region: "gwanggyo",
    slots: [
      { at: [5, 19], born: [1976, 1992] },
      { at: [19, 19], born: [1976, 1992] },
    ],
    title: "광교 다시, 한바퀴",
  },
  {
    price: [39000, 25000],
    program: "classic",
    region: "pangyo",
    slots: [{ at: [4, 20] }, { at: [11, 20], free: [0, 0] }],
    title: "판교 한바퀴 클래식",
  },
  {
    price: [35000, 19000],
    program: "classic",
    region: "ilsan",
    slots: [{ at: [7, 14] }, { at: [14, 14] }],
    title: "일산 주말 클래식",
  },
  {
    price: [35000, 19000],
    program: "classic",
    region: "juan",
    sale: 5000,
    slots: [{ at: [6, 16], free: [0, 4] }],
    title: "주안 한바퀴 클래식",
  },
  {
    price: [33000, 25000],
    program: "classic",
    region: "busan",
    slots: [{ at: [3, 15], free: [0, 3] }, { at: [10, 15] }],
    title: "부산 전포 클래식",
  },
  {
    price: [33000, 25000],
    program: "classic",
    region: "daegu",
    slots: [{ at: [6, 19] }, { at: [13, 19] }],
    title: "대구 한바퀴 클래식",
  },
  // Has too few people: cancelled with a full refund at 20:00 the day before.
  {
    price: [33000, 25000],
    program: "classic",
    region: "daejeon",
    slots: [{ at: [2, 14], free: [8, 7] }, { at: [9, 14] }],
    title: "대전 한바퀴 클래식",
  },
  {
    price: [29000, 19000],
    program: "theme",
    region: "chuncheon",
    slots: [{ at: [12, 14] }],
    title: "춘천 산책 취향 모임",
  },
  // At risk on the first day: too few women, then too few men.
  {
    price: [49000, 35000],
    program: "theme",
    region: "samseong",
    slots: [{ at: [4, 19], free: [3, 8] }],
    title: "삼성 와인 취향 모임",
  },
  {
    early: 10000,
    price: [49000, 35000],
    program: "theme",
    region: "gwanghwamun",
    slots: [{ at: [4, 20], born: [1970, 2007], free: [8, 3] }],
    title: "광화문 보드게임 모임",
  },
];

const FREE: Array<[number, number]> = [
  [5, 4],
  [3, 6],
  [6, 2],
  [4, 5],
];
const BORN: Array<[number, number]> = [
  [1990, 1996],
  [1994, 2000],
  [1987, 1993],
];
export const CAPACITY = 12;

const REVIEWS: Array<[number, string, number, string]> = [
  [0, "윤**", 5, "10분이 짧을 줄 알았는데 프로필 카드를 읽고 시작하니 바로 이야기가 됐어요."],
  [0, "서**", 4, "자리를 옮기는 안내가 깔끔했어요. 쉬는 시간이 조금 더 길면 좋겠어요."],
  [1, "문**", 5, "나이대가 비슷해서 대화가 편했어요."],
  [2, "하**", 5, "퇴근하고 바로 갈 수 있는 위치라 좋았어요."],
  [4, "노**", 5, "좋아하는 앨범 이야기로 시작하니 어색할 틈이 없었어요."],
  [5, "양**", 4, "책 이야기를 하다 보니 시간이 금방 갔어요."],
  [6, "배**", 5, "여럿이 같이 먹는 자리라 부담이 적었어요."],
  [12, "차**", 5, "멀리 가지 않아도 참여할 수 있어서 좋았어요."],
];

const ADD_PERSON = `INSERT INTO users (id, phone, name, birth_year, gender, job_group, invite_code, npc,
      marital_checked_at, job_checked_at, job_title, education, education_checked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`;

export const personId = (gender: Gender, index: number) =>
  `npc-${gender}-${index % PEOPLE_PER_GENDER}`;

export function seed(db: Db, now: number): void {
  const today = kstDayNumber(now);
  const addUser = db.prepare(ADD_PERSON);
  for (const [g, gender] of (["male", "female"] as const).entries()) {
    for (let i = 0; i < PEOPLE_PER_GENDER; i += 1) {
      const n = g * PEOPLE_PER_GENDER + i;
      addUser.run(
        personId(gender, i),
        `0100000${String(n).padStart(4, "0")}`,
        `샘플 ${n + 1}`,
        1987 + ((i * 7) % 14),
        gender,
        JOB_GROUPS[(i * 3 + g) % JOB_GROUPS.length] ?? JOB_GROUPS[0],
        `NPC${n}`,
        // A fixed rule, so that one tester sees both marks.
        now,
        i % 2 === 0 ? now : null,
        i % 2 === 0 ? "샘플 직업" : null,
        i % 2 === 0 ? (EDUCATIONS[(i / 2) % EDUCATIONS.length] ?? null) : null,
        i % 4 === 0 ? now : null
      );
    }
  }
  const addMeetup = db.prepare("INSERT INTO meetups VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  const addSchedule =
    db.prepare(`INSERT INTO schedules (id, meetup_id, starts_at, venue, list_male, list_female,
    sale_male, sale_female, early_male, early_female, cap_male, cap_female, born_male_from, born_male_to)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  let serial = 0;
  MEETUPS.forEach((m, mi) => {
    const id = `m${String(mi + 1).padStart(2, "0")}`;
    const text = ABOUT[m.program];
    addMeetup.run(
      id,
      m.program,
      m.region,
      m.title,
      text.summary,
      JSON.stringify(text.about),
      text.includes,
      text.minutes
    );
    m.slots.forEach((slot, si) => {
      serial += 1;
      const scheduleId = `s${String(serial).padStart(3, "0")}`;
      const [men, women] = m.price;
      const off = (by: number | undefined, price: number) => (by ? price - by : null);
      const born = slot.born ?? BORN[(mi + si) % BORN.length] ?? [1990, 1996];
      addSchedule.run(
        scheduleId,
        id,
        kstTime(today + slot.at[0], slot.at[1]),
        `${m.title} 샘플 장소`,
        men,
        women,
        off(m.sale, men),
        off(m.sale, women),
        off(m.early, men),
        off(m.early, women),
        CAPACITY,
        CAPACITY,
        born[0],
        born[1]
      );
      const [freeMen, freeWomen] = slot.free ?? FREE[(mi + si) % FREE.length] ?? [4, 4];
      fillSeats(db, scheduleId, "male", CAPACITY - freeMen, serial * 5, now);
      fillSeats(db, scheduleId, "female", CAPACITY - freeWomen, serial * 5, now);
    });
  });
  addPastSchedule(db, today, now);
  addReadySchedule(db, now);
  addJobMeetups(db, today, now);
  const addReview = db.prepare("INSERT INTO reviews VALUES (?, ?, ?, ?, ?, ?)");
  REVIEWS.forEach(([mi, author, rating, text], i) => {
    addReview.run(
      `r${i}`,
      `m${String(mi + 1).padStart(2, "0")}`,
      author,
      rating,
      text,
      now - (i * 6 + 3) * DAY
    );
  });
}

/** People who attended before. Two out of three agreed to advertising. */
function addPastSchedule(db: Db, today: number, now: number): void {
  db.prepare(
    `INSERT INTO schedules (id, meetup_id, starts_at, state, venue, list_male, list_female, cap_male, cap_female)
    VALUES ('past', 'm01', ?, 'confirmed', '성수 샘플 장소', 49000, 35000, ?, ?)`
  ).run(kstTime(today - 7, 19), CAPACITY, CAPACITY);
  const consent = db.prepare("UPDATE users SET ad_consent_at = ? WHERE id = ?");
  for (const gender of ["male", "female"] as const) {
    fillSeats(db, "past", gender, 10, 0, now - 7 * DAY);
    for (let i = 0; i < PEOPLE_PER_GENDER; i += 1)
      if (i % 3 !== 2) consent.run(now - 30 * DAY, personId(gender, i));
  }
}

const READY_OFFSET = 20;
/** Introduction and ideal type of the sample people whom a tester can connect to. */
const READY_PROFILES: Record<Gender, Array<[string, string]>> = {
  female: [
    [
      "주말마다 한강에서 자전거를 타요. 요즘은 사워도우 빵을 굽는 재미에 빠졌어요.",
      "이야기를 끝까지 들어주는 분",
    ],
    ["보드게임과 추리 소설을 좋아해요. 새로운 동네를 걷는 것도 좋아해요.", "함께 웃을 수 있는 분"],
  ],
  male: [
    ["퇴근하고 수영을 해요. 여행을 가면 그 동네 서점에 꼭 들러요.", "자기 일을 좋아하는 분"],
    ["기타를 조금 치고 캠핑을 자주 가요. 아침형 인간이에요.", "편하게 대화할 수 있는 분"],
  ],
};

/**
 * A small meetup that starts in 30 minutes, so that the day of a meetup can be
 * tried at once. It is confirmed directly, because it has fewer than 6 people,
 * and it needs no check, so that nobody has to review a document first.
 */
function addReadySchedule(db: Db, now: number): void {
  const text = ABOUT.classic;
  db.prepare("INSERT INTO meetups VALUES ('m19', 'classic', 'hongdae', ?, ?, ?, ?, ?)").run(
    "홍대 바로 시작 클래식",
    text.summary,
    JSON.stringify(text.about),
    text.includes,
    text.minutes
  );
  db.prepare(
    `INSERT INTO schedules (id, meetup_id, starts_at, state, venue, list_male, list_female, cap_male, cap_female, required_checks)
    VALUES ('ready', 'm19', ?, 'confirmed', '홍대 바로 시작 클래식 샘플 장소', 29000, 19000, ?, ?, '[]')`
  ).run(now + CHECK_IN_OPENS_MS, CAPACITY, CAPACITY);
  const addProfile = db.prepare("INSERT INTO profiles VALUES (?, ?, ?)");
  for (const [gender, profiles] of Object.entries(READY_PROFILES) as Array<
    [Gender, Array<[string, string]>]
  >) {
    fillSeats(db, "ready", gender, profiles.length, READY_OFFSET, now);
    profiles.forEach(([introduction, idealType], i) => {
      addProfile.run(personId(gender, READY_OFFSET + i), introduction, idealType);
    });
  }
}

const JOB_MEETUPS: Array<{
  about: string[];
  /** Days from today. */
  day: number;
  id: string;
  jobs: PerGender<readonly JobGroup[] | null>;
  regionId: string;
  summary: string;
  title: string;
}> = [
  {
    about: [
      "남성은 의료·보건과 법률·세무·회계 직군에서 직장 인증을 마친 분만 참여해요.",
      "여성은 직군 제한 없이 참여할 수 있어요.",
      "일이 바쁜 분들이 편하게 쉬어 갈 수 있게 천천히 진행해요.",
    ],
    day: 8,
    id: "m20",
    jobs: { female: null, male: ["의료·보건", "법률·세무·회계"] },
    regionId: "samseong",
    summary: "직장을 서류로 확인한 의료·법률 전문직 남성과 만나는 모임이에요.",
    title: "삼성 의료·법률 전문직 모임",
  },
  {
    about: [
      "남녀 모두 공무원·공공기관과 교육 직군에서 직장 인증을 마친 분만 참여해요.",
      "비슷한 하루를 보내는 사람끼리 일과 방학, 휴가 이야기로 시작해요.",
    ],
    day: 9,
    id: "m21",
    jobs: { female: ["공무원·공공기관", "교육"], male: ["공무원·공공기관", "교육"] },
    regionId: "gwanghwamun",
    summary: "직장을 서류로 확인한 공무원과 교사가 만나는 모임이에요.",
    title: "광화문 공무원·교사 모임",
  },
];
const JOB_PEOPLE = 8;

/**
 * Two dates with a condition. They have their own people, because only about
 * three of the others are in one job group.
 */
function addJobMeetups(db: Db, today: number, now: number): void {
  const addUser = db.prepare(ADD_PERSON);
  let serial = PEOPLE_PER_GENDER * 2;
  for (const { about, day, id, jobs, regionId, summary, title } of JOB_MEETUPS) {
    db.prepare("INSERT INTO meetups VALUES (?, 'theme', ?, ?, ?, ?, ?, 120)").run(
      id,
      regionId,
      title,
      summary,
      JSON.stringify(about),
      "음료 한 잔과 가벼운 간식"
    );
    const list = (gender: Gender) => jobs[gender] && JSON.stringify(jobs[gender]);
    db.prepare(
      `INSERT INTO schedules (id, meetup_id, starts_at, venue, list_male, list_female, cap_male, cap_female, jobs_male, jobs_female)
      VALUES (?, ?, ?, ?, 59000, 45000, ?, ?, ?, ?)`
    ).run(
      `${id}-date`,
      id,
      kstTime(today + day, 19),
      `${title} 샘플 장소`,
      CAPACITY,
      CAPACITY,
      list("male"),
      list("female")
    );
    for (const gender of GENDERS) {
      const groups = jobs[gender];
      if (!groups) {
        fillSeats(db, `${id}-date`, gender, JOB_PEOPLE, 0, now);
        continue;
      }
      for (let i = 0; i < JOB_PEOPLE; i += 1) {
        const person = `npc-job-${gender}-${serial}`;
        addUser.run(
          person,
          `0100000${String(serial).padStart(4, "0")}`,
          `샘플 ${serial + 1}`,
          1987 + ((i * 3) % 12),
          gender,
          groups[i % groups.length] ?? "기타",
          `NPC${serial}`,
          now,
          now,
          "샘플 직업",
          null,
          null
        );
        addOrder(db, `${id}-${gender}-${i}`, person, `${id}-date`, now);
        serial += 1;
      }
    }
  }
}

function addOrder(db: Db, id: string, userId: string, scheduleId: string, now: number): void {
  db.prepare(
    "INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at) VALUES (?, ?, ?, 0, 0, 0, 0, ?)"
  ).run(id, userId, scheduleId, now - 2 * DAY);
}

function fillSeats(
  db: Db,
  scheduleId: string,
  gender: Gender,
  count: number,
  offset: number,
  now: number
): void {
  for (let i = 0; i < count; i += 1)
    addOrder(db, `${scheduleId}-${gender}-${i}`, personId(gender, offset + i), scheduleId, now);
}

/**
 * Gives a new demo member one evening meetup that ended an hour ago, so that
 * picking and mutual matches can be tried immediately. Two people already picked them.
 */
export function addDemoSession(db: Db, user: { gender: Gender; id: string }, now: number): void {
  const scheduleId = `demo-${user.id}`;
  db.prepare(
    `INSERT INTO schedules (id, meetup_id, starts_at, state, venue, list_male, list_female, cap_male, cap_female, arrivals_settled, required_checks)
    VALUES (?, 'm07', ?, 'confirmed', '여의도 샘플 장소', 0, 0, ?, ?, 1, '[]')`
  ).run(scheduleId, now - 3.5 * HOUR, CAPACITY, CAPACITY);
  const other: Gender = user.gender === "male" ? "female" : "male";
  fillSeats(db, scheduleId, other, 6, 0, now);
  fillSeats(db, scheduleId, user.gender, 5, 0, now);
  db.prepare(
    "INSERT INTO orders (id, user_id, schedule_id, price, coupon_discount, credit_used, cash, created_at) VALUES (?, ?, ?, 0, 0, 0, 0, ?)"
  ).run(`order-${scheduleId}`, user.id, scheduleId, now - 2 * DAY);
  const pick = db.prepare("INSERT INTO picks VALUES (?, ?, ?)");
  pick.run(scheduleId, personId(other, 1), user.id);
  pick.run(scheduleId, personId(other, 4), user.id);
}
