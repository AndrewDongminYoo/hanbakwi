import {
  checkMark,
  couponLabel,
  formatDate,
  formatDateTime,
  formatWon,
  GENDER_NAMES,
} from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { AdConsent, InviteForm, LogoutButton } from "@/components/MyActions";
import { me } from "@/server/service";
import { memberContext } from "@/server/session";

export const metadata: Metadata = { title: "마이" };

export default async function Page() {
  const { db, now, user } = await memberContext("/mypage");
  const my = me(db, user, now);
  return (
    <div className="narrow">
      <h1>{my.name}님</h1>
      <p className="muted">
        {my.birthYear}년생 · {GENDER_NAMES[my.gender]} · {my.jobGroup} ({checkMark(my.jobChecked)})
      </p>
      {my.restriction.active && (
        <p className="warn box">
          {my.restriction.until
            ? `${formatDateTime(my.restriction.until)}까지 새로 신청할 수 없어요.`
            : "더 이상 모임을 신청할 수 없어요."}
        </p>
      )}
      <div className="shortcuts">
        <Link href="/mypage/orders">
          <strong>내 신청</strong>
          <span className="muted">신청, 취소, 환불</span>
        </Link>
        <Link href="/bookmarks">
          <strong>찜한 모임</strong>
          <span className="muted">관심 있어 저장한 모임</span>
        </Link>
        <Link href="/waitlist">
          <strong>대기 등록</strong>
          <span className="muted">자리가 나면 알려드려요</span>
        </Link>
      </div>
      {!my.maritalChecked && (
        <p className="demo">
          대부분의 모임은 혼인 여부 인증을 마쳐야 신청할 수 있어요. 앱의 마이 → 인증에서 견본 서류를
          제출해 주세요.{" "}
          <Link className="link" href="/samples">
            견본 서류 보기
          </Link>
        </p>
      )}
      <section>
        <h2>쿠폰과 금액권</h2>
        <div className="box">
          <p>
            금액권 <strong>{formatWon(my.credit)}</strong>
          </p>
          {my.coupons.length === 0 ? (
            <p className="muted">쓸 수 있는 쿠폰이 없어요.</p>
          ) : (
            my.coupons.map((c) => <p key={c.id}>{couponLabel(c)}</p>)
          )}
        </div>
      </section>
      <section>
        <h2>친구 초대</h2>
        <div className="box">
          <p>
            내 초대 코드 <strong>{my.inviteCode}</strong>
          </p>
          <p className="muted">
            친구가 코드를 등록하면 바로 20% 쿠폰을 받고, 친구가 처음 결제하면 나도 20% 쿠폰을
            받아요.
          </p>
          {my.inviteUsed ? <p className="muted">초대 코드를 등록했어요.</p> : <InviteForm />}
        </div>
      </section>
      <section>
        <h2>알림</h2>
        <div className="box">
          <AdConsent on={my.adConsentAt !== null} />
          <p className="muted">
            예전에 참여한 분께 드리는 할인 소식을 보내요. 언제든 여기에서 끌 수 있어요.
          </p>
        </div>
        {my.notifications.length === 0 && <p className="muted">새로운 알림이 없어요.</p>}
        {my.notifications.map((n) => (
          <div className="box" key={n.id}>
            <p className="notice">
              {n.meetupId ? (
                <Link
                  href={`/meetups/${n.meetupId}${n.scheduleId ? `?schedule=${n.scheduleId}` : ""}`}
                >
                  {n.text}
                </Link>
              ) : (
                n.text
              )}
            </p>
            <p className="muted">{formatDate(n.createdAt)}</p>
          </div>
        ))}
      </section>
      <LogoutButton />
    </div>
  );
}
