import Link from "next/link";
import { CardRail } from "@/components/CardRail";
import { TableArt } from "@/components/TableArt";
import { home } from "@/server/service";
import { pageContext } from "@/server/session";

export default async function Page() {
  const { db, now, user } = await pageContext();
  const data = home(db, user, now);
  return (
    <>
      <section className="hero">
        <TableArt id="hero-3" />
        <div>
          <h1>
            한 테이블에서,
            <br />
            모두와 한 번씩.
          </h1>
          <p>한 사람과 10분씩 이야기하고 자리를 옮겨요. 한 바퀴를 돌면 오늘의 모두를 만나요.</p>
          <div className="row">
            <Link className="button" href="/meetups">
              모임 보기
            </Link>
            {!user && (
              <Link className="button light" href="/login">
                첫 모임 10% 할인받기
              </Link>
            )}
          </div>
        </div>
      </section>
      <CardRail
        bookmarkedIds={data.bookmarkedIds}
        cards={data.thisWeek}
        note="7일 안에 열리는 서울 모임"
        title="이번 주, 서울에서"
      />
      <CardRail
        bookmarkedIds={data.bookmarkedIds}
        cards={data.nearby}
        note="경기·인천부터 부산까지"
        title="우리 동네에서"
      />
      <CardRail
        bookmarkedIds={data.bookmarkedIds}
        cards={data.themed}
        note="취향과 식탁으로 고르기"
        title="조금 다른 한 바퀴"
      />
      <section className="steps">
        <h2>처음이라면</h2>
        <ol>
          <li>
            <strong>일정을 골라요</strong>
            <p>내 나이에 맞는 일정과 참여자 구성을 먼저 확인해요.</p>
          </li>
          <li>
            <strong>전날 저녁 8시에 확정돼요</strong>
            <p>남녀 각각 6명이 모이지 않으면 전액 돌려드려요.</p>
          </li>
          <li>
            <strong>연결하면 서로를 알 수 있어요</strong>
            <p>앱으로 체크인하고 상대와 연결하면, 이야기하는 동안 서로의 프로필을 볼 수 있어요.</p>
          </li>
        </ol>
      </section>
    </>
  );
}
