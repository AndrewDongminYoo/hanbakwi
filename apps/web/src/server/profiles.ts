import {
  ApiError,
  cleanProfile,
  profileError,
  toProfileCard,
  type Profile,
  type ProfileCard,
} from "@hanbakwi/domain";
import type { User } from "./auth.ts";
import { shownFacts } from "./checks.ts";
import type { Db } from "./db.ts";
import { one, run } from "./service.ts";

export function loadProfile(db: Db, userId: string): Profile {
  return (
    one<Profile>(
      db,
      "SELECT ideal_type AS idealType, introduction FROM profiles WHERE user_id = ?",
      userId
    ) ?? { idealType: "", introduction: "" }
  );
}

/** Two empty texts delete the profile. */
export function saveProfile(db: Db, user: User, input: Profile): Profile {
  const problem = profileError(input, user.name);
  if (problem) throw new ApiError(400, "profile", problem);
  const { idealType, introduction } = cleanProfile(input);
  if (!idealType && !introduction) run(db, "DELETE FROM profiles WHERE user_id = ?", user.id);
  else
    run(
      db,
      `INSERT INTO profiles (user_id, introduction, ideal_type) VALUES (?, ?, ?)
      ON CONFLICT (user_id) DO UPDATE SET introduction = excluded.introduction, ideal_type = excluded.ideal_type`,
      user.id,
      introduction,
      idealType
    );
  return { idealType, introduction };
}

/**
 * Only the member can open the card, because nobody can be connected yet. The
 * answer does not tell whether another member exists.
 */
export function profileCard(db: Db, viewer: User, memberId: string): ProfileCard {
  if (viewer.id !== memberId) throw new ApiError(404, "notFound", "프로필을 찾을 수 없어요.");
  return toProfileCard(
    { ...shownFacts(db, memberId), birthYear: viewer.birthYear },
    loadProfile(db, memberId)
  );
}
