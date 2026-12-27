import type { Metadata } from "next";
import { ReviewCard } from "@/components/ReviewCard";
import { listReviews } from "@/server/service";
import { pageContext } from "@/server/session";

export const metadata: Metadata = { title: "모임 후기" };

export default async function Page() {
  const { db } = await pageContext();
  return (
    <>
      <h1>모임 후기</h1>
      <p className="muted">데모를 위해 만든 예시 후기예요.</p>
      <div className="reviews">
        {listReviews(db).map((r) => (
          <ReviewCard key={r.id} review={r} />
        ))}
      </div>
    </>
  );
}
