import type { MeetupCard as Card } from "@hanbakwi/domain";
import { MeetupCard } from "./MeetupCard";
import { Rail } from "./Rail";

export function CardRail({
  bookmarkedIds,
  cards,
  note,
  title,
}: {
  bookmarkedIds: string[];
  cards: Card[];
  note: string;
  title: string;
}) {
  if (cards.length === 0) return null;
  return (
    <Rail note={note} title={title}>
      {cards.map((card) => (
        <MeetupCard bookmarked={bookmarkedIds.includes(card.id)} card={card} key={card.id} />
      ))}
    </Rail>
  );
}
