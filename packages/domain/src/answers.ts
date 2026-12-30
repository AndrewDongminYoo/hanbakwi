import { cleanText, profileLength } from "./profile.ts";
import { DAY } from "./time.ts";

/** All of them are positive, and none of them reveals the choice. The server stores the IDs. */
export const IMPRESSIONS = [
  { id: "comfortable", text: "대화가 편했어요" },
  { id: "listener", text: "이야기를 잘 들어줬어요" },
  { id: "humor", text: "유머가 있었어요" },
  { id: "considerate", text: "배려가 느껴졌어요" },
  { id: "taste", text: "취향이 잘 맞았어요" },
  { id: "bright", text: "밝고 활기찼어요" },
] as const;

export type ImpressionId = (typeof IMPRESSIONS)[number]["id"];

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

/** Tells the member why the answer cannot be sent. */
export function answerError(input: {
  choice: string;
  impressions: readonly string[];
  note: string;
}): string | null {
  const { choice, impressions, note } = input;
  const broken =
    !CHOICES.some((c) => c === choice) ||
    impressions.some((id) => !IMPRESSIONS.some((i) => i.id === id)) ||
    new Set(impressions).size !== impressions.length ||
    (choice === "neverMet" && (impressions.length > 0 || cleanText(note) !== ""));
  if (broken) return "답을 다시 확인해 주세요.";
  if (impressions.length > MAX_IMPRESSIONS)
    return `첫인상은 ${MAX_IMPRESSIONS}개까지 고를 수 있어요.`;
  if (profileLength(note) > NOTE_LIMIT) return `메모는 ${NOTE_LIMIT}자까지 쓸 수 있어요.`;
  return null;
}
