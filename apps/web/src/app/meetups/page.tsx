import { parseFilter } from "@hanbakwi/domain";
import type { Metadata } from "next";
import { FilterBar } from "@/components/FilterBar";
import { MeetupCard } from "@/components/MeetupCard";
import { listMeetups } from "@/server/service";
import { pageContext } from "@/server/session";

export const metadata: Metadata = { title: "모임" };

export default async function Page({ searchParams }: PageProps<"/meetups">) {
  const raw = await searchParams;
  const filter = parseFilter({
    get: (key) => {
      const v = raw[key];
      return typeof v === "string" ? v : null;
    },
  });
  const { db, now, user } = await pageContext();
  const { bookmarkedIds, items } = listMeetups(db, user, filter, now);
  return (
    <>
      <h1 className="sr-only">모임</h1>
      <FilterBar filter={filter} now={now} signedIn={user !== null} total={items.length} />
      {items.length === 0 && (
        <p className="empty">조건에 맞는 모임이 없어요. 날짜나 지역을 넓혀 보세요.</p>
      )}
      <div className="grid">
        {items.map((card) => (
          <MeetupCard bookmarked={bookmarkedIds.includes(card.id)} card={card} key={card.id} />
        ))}
      </div>
    </>
  );
}
