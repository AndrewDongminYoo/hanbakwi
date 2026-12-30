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
export const RELEASE_MS = 10 * 60_000;

const CHOICES = ["neverMet", "no", "yes"] as const;
export type Choice = (typeof CHOICES)[number];

export interface AnswerInput {
  choice: Choice;
  impressions: ImpressionId[];
  note: string;
}

/** From this time results can be shown, so nobody can answer any more. */
export const releaseAt = (endsAt: number): number => endsAt + RELEASE_MS;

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
