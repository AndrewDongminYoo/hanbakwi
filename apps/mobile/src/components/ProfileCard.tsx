import {
  CHECKED,
  checkMark,
  DEMO_CHECK_NOTE,
  jobLabel,
  MARITAL_UNKNOWN,
  NOT_MARRIED,
  type ProfileCard as Card,
} from "@hanbakwi/domain";
import { Box, T } from "./ui";

/** Shows a member the way another person sees them. */
export function ProfileCard({ card }: { card: Card }) {
  return (
    <Box>
      <T tone="muted">
        {card.birthBand} · {jobLabel(card)}
      </T>
      {card.education && (
        <T tone="muted">
          {card.education.level} ({checkMark(card.education.checked)})
        </T>
      )}
      <T tone={card.maritalChecked ? "muted" : "warn"}>
        {card.maritalChecked ? `${NOT_MARRIED} (${CHECKED})` : MARITAL_UNKNOWN}
      </T>
      <T tone="muted">{DEMO_CHECK_NOTE}</T>
      <T tone="strong">자기소개</T>
      {card.introduction ? <T>{card.introduction}</T> : <T tone="muted">아직 쓰지 않았어요.</T>}
      <T tone="strong">이상형</T>
      {card.idealType ? <T>{card.idealType}</T> : <T tone="muted">아직 쓰지 않았어요.</T>}
    </Box>
  );
}
