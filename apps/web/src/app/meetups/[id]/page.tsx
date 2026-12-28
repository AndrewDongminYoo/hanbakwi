import { ApiError, CONSENTS, programName, regionLabel } from "@hanbakwi/domain";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { BookmarkButton } from "@/components/BookmarkButton";
import { CardRail } from "@/components/CardRail";
import { ReviewCard } from "@/components/ReviewCard";
import { SchedulePanel } from "@/components/SchedulePanel";
import { TableArt } from "@/components/TableArt";
import { me, meetupDetail } from "@/server/service";
import { pageContext } from "@/server/session";

const load = cache(async (id: string) => {
  const { db, now, user } = await pageContext();
  try {
    return { detail: meetupDetail(db, user, id, now), member: user ? me(db, user, now) : null };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
});

export async function generateMetadata({ params }: PageProps<"/meetups/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).detail.meetup.title };
}

export default async function Page({ params, searchParams }: PageProps<"/meetups/[id]">) {
  const { schedule } = await searchParams;
  const initialId = typeof schedule === "string" ? schedule : undefined;
  const { detail, member } = await load((await params).id);
  const { meetup, reviews } = detail;
  return (
    <>
      <div className="detail">
        <div>
          <TableArt className="detail-art" id={meetup.id} />
          <div className="detail-title">
            <div>
              <p className="muted">
                {programName(meetup.programId)} · {regionLabel(meetup.regionId)}
              </p>
              <h1>{meetup.title}</h1>
              <p>{meetup.summary}</p>
            </div>
            <BookmarkButton
              initial={detail.bookmarked}
              key={String(detail.bookmarked)}
              meetupId={meetup.id}
              title={meetup.title}
            />
          </div>
          <dl className="facts">
            <dt>진행 시간</dt>
            <dd>약 {meetup.durationMinutes}분</dd>
            <dt>포함 사항</dt>
            <dd>{meetup.includes}</dd>
          </dl>
          <nav aria-label="상세 메뉴" className="anchors">
            <a href="#about">모임 소개</a>
            <a href="#reviews">후기</a>
            <a href="#rules">필수 동의사항</a>
          </nav>
          <section id="about">
            <h2>모임 소개</h2>
            {meetup.about.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </section>
          <section id="reviews">
            <h2>후기</h2>
            {reviews.length === 0 ? (
              <p className="muted">아직 후기가 없어요.</p>
            ) : (
              <div className="reviews">
                {reviews.map((r) => (
                  <ReviewCard key={r.id} review={r} />
                ))}
              </div>
            )}
          </section>
          <section id="rules">
            <h2>필수 동의사항</h2>
            {CONSENTS.map((c) => (
              <div key={c.id}>
                <h3>{c.title}</h3>
                <ul>
                  {c.body.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
          <a className="button jump" href="#schedules">
            일정 고르기
          </a>
        </div>
        <SchedulePanel
          detail={detail}
          initialId={initialId}
          key={`${meetup.id} ${initialId}`}
          me={member}
        />
      </div>
      <CardRail
        bookmarkedIds={detail.bookmarkedIds}
        cards={detail.similar}
        note="같은 지역에서 열려요"
        title="비슷한 모임"
      />
    </>
  );
}
