import {
  formatDateTime,
  GENDER_NAMES,
  GENDERS,
  HOUR,
  MIN_PER_GENDER,
  type AdminSchedule,
  type Gender,
} from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { AdminLogin, AdminLogout } from "@/components/AdminLogin";
import { listAtRisk } from "@/server/offers";
import { adminContext } from "@/server/session";

export const metadata: Metadata = { robots: { index: false }, title: "운영" };

function timeLeft(ms: number): string {
  const hours = Math.floor(ms / HOUR);
  if (hours < 1) return "1시간 미만";
  return hours < 24 ? `${hours}시간` : `${Math.floor(hours / 24)}일 ${hours % 24}시간`;
}

function People({ gender, s }: { gender: Gender; s: AdminSchedule }) {
  const missing = MIN_PER_GENDER - s.taken[gender];
  return (
    <td>
      {s.taken[gender]} / 필요 {MIN_PER_GENDER} / 정원 {s.capacity[gender]}
      {missing > 0 && (
        <>
          <strong className="warn block">{missing}명 부족</strong>
          <Link className="button light" href={`/admin/offers/${s.id}/${gender}`}>
            {GENDER_NAMES[gender]}에게 할인 보내기
          </Link>
        </>
      )}
    </td>
  );
}

export default async function Page() {
  const { db, now, signedIn } = await adminContext();
  if (!signedIn) return <AdminLogin />;
  const schedules = listAtRisk(db, now);
  return (
    <>
      <h1>인원이 부족한 모임</h1>
      <p className="muted">
        3~5일 뒤에 열리는 모임 중 남녀 어느 한쪽이 {MIN_PER_GENDER}명보다 적은 모임이에요. 할인을
        보낸 모임은 확정될 때까지 남아 있어요.
      </p>
      {schedules.length === 0 ? (
        <p className="box">지금은 인원이 부족한 모임이 없어요.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>모임</th>
                <th>확정까지</th>
                {GENDERS.map((g) => (
                  <th key={g}>{GENDER_NAMES[g]}</th>
                ))}
                <th>보낸 할인</th>
              </tr>
            </thead>
            <tbody>
              {schedules.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong className="block">{s.title}</strong>
                    {formatDateTime(s.startsAt)} · {s.daysLeft}일 남음
                  </td>
                  <td>{timeLeft(s.deadline - now)}</td>
                  {GENDERS.map((g) => (
                    <People gender={g} key={g} s={s} />
                  ))}
                  <td>
                    제안 {s.offers.offered} · 신청 {s.offers.applied}
                    <small className="block muted">
                      푸시 접수 {s.offers.accepted} · 푸시 실패 {s.offers.failed} · 기기 없음{" "}
                      {s.offers.noDevice}
                    </small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AdminLogout />
    </>
  );
}
