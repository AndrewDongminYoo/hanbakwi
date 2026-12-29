import { ApiError, formatDateTime } from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { VenueScreen } from "@/components/VenueScreen";
import { adminContext } from "@/server/session";
import { venueView } from "@/server/venue";

export const metadata: Metadata = { robots: { index: false }, title: "현장 화면" };

export default async function Page({ params }: PageProps<"/admin/venue/[scheduleId]">) {
  const { db, now, signedIn } = await adminContext();
  if (!signedIn) redirect("/admin");
  const { scheduleId } = await params;
  let title: string;
  let startsAt: number;
  try {
    ({ startsAt, title } = venueView(db, scheduleId, now));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  return (
    <>
      <Link href="/admin">← 운영</Link>
      <h1>{title}</h1>
      <p className="muted">{formatDateTime(startsAt)}</p>
      <VenueScreen scheduleId={scheduleId} />
    </>
  );
}
