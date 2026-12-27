import type { Review } from "@hanbakwi/domain";

export function ReviewCard({ review }: { review: Review }) {
  return (
    <article className="review">
      <p aria-label={`5점 만점에 ${review.rating}점`} className="accent">
        {"★".repeat(review.rating)}
        {"☆".repeat(5 - review.rating)}
      </p>
      <p>{review.text}</p>
      <p className="muted">
        {review.author} · {review.meetupTitle}
      </p>
    </article>
  );
}
