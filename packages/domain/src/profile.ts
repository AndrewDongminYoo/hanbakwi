import type { Education } from "./checks.ts";
import { birthBand } from "./labels.ts";

export interface Profile {
  idealType: string;
  introduction: string;
}

/** The facts that others see, with their marks. */
export interface ShownFacts {
  /** Null when the member entered nothing. */
  education: { checked: boolean; level: Education } | null;
  jobChecked: boolean;
  jobGroup: string;
  maritalChecked: boolean;
}

/** What another person sees. It never contains the name or a contact. */
export interface ProfileCard extends Profile, ShownFacts {
  birthBand: string;
}

/** In code points, so that an emoji does not count as two characters. */
export const PROFILE_LIMITS = { idealType: 100, introduction: 300 } as const;

const PARTS = [
  ["introduction", "자기소개는"],
  ["idealType", "이상형은"],
] as const;

/** Any run of separators becomes one space first. Unicode classes repeated inside one pattern take about 0.4 s to compile. */
const SEPARATORS = /[^\p{L}\p{N}]+/gu;
/** People split 010 numbers in many ways. The older prefixes need the usual groups, because dates look like them. */
const MOBILE_NUMBER =
  /(?<!\d)(?:8 ?2 ?(?:0 ?)?|0 ?)1 ?(?:0(?: ?\d){8}|[16-9] ?\d{3,4} ?\d{4})(?!\d)/;
/** A shorter name is often part of a normal word. */
const MIN_NAME = 3;

export const cleanText = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(/\n\s*\n/g, "\n\n")
    .trim();
const squash = (text: string) => text.normalize("NFKC").replace(/\s/g, "").toLowerCase();

export function cleanProfile({ idealType, introduction }: Profile): Profile {
  return { idealType: cleanText(idealType), introduction: cleanText(introduction) };
}

export const profileLength = (text: string) => [...cleanText(text)].length;

/**
 * Tells the member why the profile cannot be saved. The check for a contact
 * stops mistakes. It does not stop a person who tries to avoid it.
 */
export function profileError(input: Profile, name: string): string | null {
  const profile = cleanProfile(input);
  const ownName = squash(name);
  for (const [part, label] of PARTS) {
    const text = profile[part];
    const limit = PROFILE_LIMITS[part];
    if (profileLength(text) > limit) return `${label} ${limit}자까지 쓸 수 있어요.`;
    if (MOBILE_NUMBER.test(text.normalize("NFKC").replace(SEPARATORS, " ")))
      return "휴대폰 번호는 쓸 수 없어요. 연락처는 서로 고르거나 큐피드가 이어진 경우에만 공개돼요.";
    if ([...ownName].length >= MIN_NAME && squash(text).includes(ownName))
      return "내 이름은 쓸 수 없어요. 이름은 서로 고르거나 큐피드가 이어진 경우에만 공개돼요.";
  }
  return null;
}

export function toProfileCard(
  member: ShownFacts & { birthYear: number },
  { idealType, introduction }: Profile
): ProfileCard {
  return {
    birthBand: birthBand(member.birthYear),
    education: member.education,
    idealType,
    introduction,
    jobChecked: member.jobChecked,
    jobGroup: member.jobGroup,
    maritalChecked: member.maritalChecked,
  };
}
