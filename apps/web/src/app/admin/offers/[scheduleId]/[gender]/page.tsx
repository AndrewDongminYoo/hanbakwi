import { ApiError, canSendAds, formatDateTime, GENDER_NAMES, GENDERS } from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { OfferForm } from "@/components/OfferForm";
import { offerDraft } from "@/server/offers";
import { adminContext } from "@/server/session";

export const metadata: Metadata = { robots: { index: false }, title: "할인 보내기" };

export default async function Page({ params }: PageProps<"/admin/offers/[scheduleId]/[gender]">) {
  const { db, now, signedIn } = await adminContext();
  if (!signedIn) redirect("/admin");
  const { gender: raw, scheduleId } = await params;
  const gender = GENDERS.find((g) => g === raw);
  if (!gender) notFound();
  const back = <Link href="/admin">← 인원이 부족한 모임</Link>;
  try {
    const draft = offerDraft(db, scheduleId, gender, now);
    const { schedule } = draft;
    return (
      <>
        {back}
        <h1>
          {schedule.title} · {GENDER_NAMES[gender]}
        </h1>
        <p className="muted">
          {formatDateTime(schedule.startsAt)} · 지금 {schedule.taken[gender]}명 · 남은 자리{" "}
          {draft.freeSeats}
        </p>
        <OfferForm draft={draft} inAdHours={canSendAds(now)} />
      </>
    );
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.status === 404) notFound();
    return (
      <>
        {back}
        <p className="box">{error.message}</p>
      </>
    );
  }
}
