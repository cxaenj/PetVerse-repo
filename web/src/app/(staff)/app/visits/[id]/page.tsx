import { notFound } from "next/navigation";
import { getVisitRecord } from "@/server/clinic";
import { localDate } from "@/server/http";
import { currentUser } from "@/server/session";
import { VisitRecordClient } from "./VisitRecordClient";

export const dynamic = "force-dynamic";

export default async function VisitRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [record, user] = await Promise.all([getVisitRecord(id), currentUser()]);
  if (!record) notFound();
  const day = localDate(record.visit.opened_at);
  const queueHref = day === localDate() ? "/app/queue" : `/app/queue?date=${day}`;
  return (
    <VisitRecordClient
      record={record}
      canEdit={user.role === "vet" || user.role === "admin"}
      queueHref={queueHref}
    />
  );
}
