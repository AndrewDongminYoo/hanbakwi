import {
  formatDateTime,
  formatWon,
  GENDER_NAMES,
  regionLabel,
  type MeetupCard as Card,
} from "@hanbakwi/domain";
import Link from "next/link";
import { BookmarkButton } from "./BookmarkButton";
import { TableArt } from "./TableArt";

export function MeetupCard({ bookmarked, card }: { bookmarked: boolean; card: Card }) {
  return (
    <article className="card">
      <div className="card-art">
        <TableArt id={card.id} />
        <div className="badges">
          <span className="badge">{formatDateTime(card.nextStartsAt)}</span>
          {card.soldOut.map((g) => (
            <span className="badge dark" key={g}>
              {GENDER_NAMES[g]} 마감
            </span>
          ))}
        </div>
        <BookmarkButton
          initial={bookmarked}
          key={String(bookmarked)}
          meetupId={card.id}
          title={card.title}
        />
      </div>
      <h3>
        <Link href={`/meetups/${card.id}`}>{card.title}</Link>
      </h3>
      <p className="muted">
        {regionLabel(card.regionId)}
        {card.scheduleCount > 1 && ` · 일정 ${card.scheduleCount}개`}
      </p>
      <p className="price">
        {card.price < card.listPrice && (
          <>
            <em>할인</em> <s>{formatWon(card.listPrice)}</s>{" "}
          </>
        )}
        <strong>{formatWon(card.price)}~</strong>
      </p>
    </article>
  );
}
