import { cleanText, profileLength } from "./profile.ts";
import { DAY } from "./time.ts";
import type { Gender } from "./types.ts";

export const IMPRESSION_GROUPS = [
  { id: "look", name: "첫인상" },
  { id: "charm", name: "매력" },
] as const;

export type ImpressionGroup = (typeof IMPRESSION_GROUPS)[number]["id"];

/**
 * All of them are positive, and none of them reveals the choice. `about` is the gender of the
 * person who receives the phrase. `now` is only for the answer form. The server stores the IDs.
 */
export const IMPRESSIONS = [
  { about: "both", group: "look", id: "looks", now: "인상이 좋아요", text: "인상이 좋았어요" },
  {
    about: "male",
    group: "look",
    id: "coolSmile",
    now: "웃는 모습이 멋져요",
    text: "웃는 모습이 멋졌어요",
  },
  {
    about: "female",
    group: "look",
    id: "prettySmile",
    now: "웃는 모습이 예뻐요",
    text: "웃는 모습이 예뻤어요",
  },
  { about: "both", group: "look", id: "style", now: "스타일이 좋아요", text: "스타일이 좋았어요" },
  { about: "both", group: "look", id: "voice", now: "목소리가 좋아요", text: "목소리가 좋았어요" },
  { about: "both", group: "look", id: "mood", now: "분위기가 좋아요", text: "분위기가 좋았어요" },
  { about: "male", group: "look", id: "neat", now: "단정해요", text: "단정했어요" },
  { about: "female", group: "look", id: "elegant", now: "단아해요", text: "단아했어요" },
  { about: "male", group: "look", id: "handsome", now: "훈훈해요", text: "훈훈했어요" },
  { about: "female", group: "look", id: "lovely", now: "사랑스러워요", text: "사랑스러웠어요" },
  { about: "male", group: "look", id: "dependable", now: "듬직해 보여요", text: "듬직해 보였어요" },
  {
    about: "female",
    group: "look",
    id: "polished",
    now: "세련된 느낌이에요",
    text: "세련된 느낌이었어요",
  },
  {
    about: "male",
    group: "look",
    id: "relaxed",
    now: "여유로워 보여요",
    text: "여유로워 보였어요",
  },
  {
    about: "female",
    group: "look",
    id: "expression",
    now: "표정이 다정해요",
    text: "표정이 다정했어요",
  },
  {
    about: "both",
    group: "charm",
    id: "comfortable",
    now: "대화가 편해요",
    text: "대화가 편했어요",
  },
  {
    about: "both",
    group: "charm",
    id: "listener",
    now: "이야기를 잘 들어줘요",
    text: "이야기를 잘 들어줬어요",
  },
  { about: "both", group: "charm", id: "humor", now: "유머가 있어요", text: "유머가 있었어요" },
  {
    about: "both",
    group: "charm",
    id: "considerate",
    now: "배려가 느껴져요",
    text: "배려가 느껴졌어요",
  },
  {
    about: "both",
    group: "charm",
    id: "taste",
    now: "취향이 잘 맞아요",
    text: "취향이 잘 맞았어요",
  },
  { about: "both", group: "charm", id: "bright", now: "밝고 활기차요", text: "밝고 활기찼어요" },
  {
    about: "both",
    group: "charm",
    id: "passion",
    now: "자기 일에 열정이 있어요",
    text: "자기 일에 열정이 있었어요",
  },
  { about: "male", group: "charm", id: "manners", now: "매너가 좋아요", text: "매너가 좋았어요" },
  {
    about: "female",
    group: "charm",
    id: "reactions",
    now: "리액션이 좋아요",
    text: "리액션이 좋았어요",
  },
  { about: "male", group: "charm", id: "trust", now: "믿음직해요", text: "믿음직했어요" },
  { about: "female", group: "charm", id: "sense", now: "센스가 있어요", text: "센스가 있었어요" },
] as const satisfies ReadonlyArray<{
  about: Gender | "both";
  group: ImpressionGroup;
  id: string;
  now: string;
  text: string;
}>;

export type ImpressionId = (typeof IMPRESSIONS)[number]["id"];

/** The phrases that somebody can give to a person of this gender. */
export const impressionsAbout = (gender: Gender, group: ImpressionGroup) =>
  IMPRESSIONS.filter((i) => i.group === group && (i.about === "both" || i.about === gender));

/** For each group. */
export const MAX_IMPRESSIONS = 3;
/** In code points, so that an emoji does not count as two characters. */
export const NOTE_LIMIT = 200;
/** How long a note is kept after the end of the meetup. */
export const NOTE_KEEP_MS = 30 * DAY;
/** The time between the confirmation that everybody left and the release. */
export const RELEASE_MS = 10 * 60_000;
/** The time between the end of the meetup and the release when nobody confirms. */
export const AUTO_RELEASE_MS = 60 * 60_000;
/** How long the contact of a mutual choice is shown after the release. */
export const CONTACT_MS = DAY;

const CHOICES = ["neverMet", "no", "yes"] as const;
export type Choice = (typeof CHOICES)[number];

export interface AnswerInput {
  choice: Choice;
  impressions: ImpressionId[];
  note: string;
}

/** From this time results can be shown, so nobody can answer any more. */
export const releaseAt = (endsAt: number, leftAt: number | null): number =>
  leftAt === null ? endsAt + AUTO_RELEASE_MS : leftAt + RELEASE_MS;

/** Who chose whom, seen by one of the two people. */
export type Relation = "both" | "me" | "none" | "them";

/**
 * No answer looks the same as "no", and nobody learns that the other person
 * answered "neverMet". Null: the member did not have this conversation.
 */
export function relationOf(mine: Choice | null, theirs: Choice | null): Relation | null {
  if (mine === "neverMet") return null;
  if (mine === "yes") return theirs === "yes" ? "both" : "me";
  return theirs === "yes" ? "them" : "none";
}

/**
 * The server sends these codes only after it looked for an earlier answer, or
 * because the input itself can never be saved. So the member has no answer.
 */
const NOT_SAVED = ["answerInput", "answersClosed", "connectionWrong", "stillTalking"] as const;
export type AnswerRefusal = "alreadyAnswered" | (typeof NOT_SAVED)[number];

/** Every other code can hide an answer that an earlier try saved. */
export const provesNotSaved = (code: string): boolean => NOT_SAVED.some((c) => c === code);

/** Tells the member why the answer cannot be sent. `about` is the gender of the other person. */
export function answerError(
  input: { choice: string; impressions: readonly string[]; note: string },
  about: Gender
): string | null {
  const { choice, impressions, note } = input;
  const groups = IMPRESSION_GROUPS.map(({ id, name }) => {
    const allowed = impressionsAbout(about, id);
    return { count: impressions.filter((i) => allowed.some((a) => a.id === i)).length, name };
  });
  const broken =
    !CHOICES.some((c) => c === choice) ||
    groups.reduce((sum, g) => sum + g.count, 0) !== impressions.length ||
    new Set(impressions).size !== impressions.length ||
    (choice === "neverMet" && (impressions.length > 0 || cleanText(note) !== ""));
  if (broken) return "답을 다시 확인해 주세요.";
  const full = groups.find((g) => g.count > MAX_IMPRESSIONS);
  if (full) return `${full.name}은 ${MAX_IMPRESSIONS}개까지 고를 수 있어요.`;
  if (profileLength(note) > NOTE_LIMIT) return `메모는 ${NOTE_LIMIT}자까지 쓸 수 있어요.`;
  return null;
}
