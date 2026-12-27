import { formatDateTime } from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/Empty";
import { listWaitlist } from "@/server/service";
import { memberContext } from "@/server/session";

export const metadata: Metadata = { title: "대기 등록" };

export default async function Page() {
  const { db, now, user } = await memberContext("/waitlist");
  const items = listWaitlist(db, user, now);
  return (
    <div className="narrow">
      <h1>대기 등록</h1>
      <p className="muted">
        자리가 나면 기다리는 분들께 함께 알려드려요. 먼저 결제한 분이 참여할 수 있어요.
      </p>
      {items.length === 0 && <Empty text="대기 등록한 모임이 없어요." />}
      {items.map((w) => (
        <article className="box" key={w.scheduleId}>
          <strong>{w.title}</strong>
          <p className="muted">{formatDateTime(w.startsAt)}</p>
          <p>
            {w.seatOpen ? "빈자리가 났어요." : "아직 자리가 없어요."}{" "}
            <Link className="link" href={`/meetups/${w.meetupId}`}>
              일정 보기
            </Link>
          </p>
        </article>
      ))}
    </div>
  );
}
