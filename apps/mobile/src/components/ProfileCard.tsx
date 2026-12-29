import type { ProfileCard as Card } from "@hanbakwi/domain";
import { Box, T } from "./ui";

/** Shows a member the way another person sees them. */
export function ProfileCard({ card }: { card: Card }) {
  return (
    <Box>
      <T tone="muted">
        {card.birthBand} · {card.jobGroup}
      </T>
      <T tone="strong">자기소개</T>
      {card.introduction ? <T>{card.introduction}</T> : <T tone="muted">아직 쓰지 않았어요.</T>}
      <T tone="strong">이상형</T>
      {card.idealType ? <T>{card.idealType}</T> : <T tone="muted">아직 쓰지 않았어요.</T>}
    </Box>
  );
}
