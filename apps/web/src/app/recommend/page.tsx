import type { Metadata } from "next";
import Link from "next/link";
import { CardRail } from "@/components/CardRail";
import { Empty } from "@/components/Empty";
import { recommendations } from "@/server/service";
import { pageContext } from "@/server/session";

export const metadata: Metadata = { title: "추천" };

export default async function Page() {
  const { db, now, user } = await pageContext();
  const data = recommendations(db, user, now);
  return (
    <>
      <h1>추천</h1>
      <p className="muted">
        할인 중이거나 곧 마감되는 모임이에요.{user && " 내가 신청할 수 있는 일정만 모았어요."}
      </p>
      <div className="shortcuts">
        <Link href="/bookmarks">
          <strong>찜한 모임</strong>
          <span className="muted">관심 있어 저장한 모임</span>
        </Link>
        <Link href="/waitlist">
          <strong>대기 등록</strong>
          <span className="muted">자리가 나면 알려드려요</span>
        </Link>
      </div>
      {data.promo.length + data.closing.length === 0 && (
        <Empty text="지금은 추천할 모임이 없어요." />
      )}
      <CardRail
        bookmarkedIds={data.bookmarkedIds}
        cards={data.promo}
        note="지금 신청하면 더 저렴해요"
        title="할인 중"
      />
      <CardRail
        bookmarkedIds={data.bookmarkedIds}
        cards={data.closing}
        note="3자리 이하로 남았어요"
        title="마감 임박"
      />
    </>
  );
}
