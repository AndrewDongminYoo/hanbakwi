import type { Metadata } from "next";
import { Empty } from "@/components/Empty";
import { MeetupCard } from "@/components/MeetupCard";
import { listBookmarks } from "@/server/service";
import { memberContext } from "@/server/session";

export const metadata: Metadata = { title: "찜한 모임" };

export default async function Page() {
  const { db, now, user } = await memberContext("/bookmarks");
  const { items } = listBookmarks(db, user, now);
  return (
    <>
      <h1>찜한 모임</h1>
      {items.length === 0 && <Empty text="찜한 모임이 없어요." />}
      <div className="grid">
        {items.map((card) => (
          <MeetupCard bookmarked card={card} key={card.id} />
        ))}
      </div>
    </>
  );
}
