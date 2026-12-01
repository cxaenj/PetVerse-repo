import { listQueue } from "@/server/clinic";
import { localDate } from "@/server/http";
import { QueueClient } from "./QueueClient";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function QueuePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const today = localDate();
  const asked = (await searchParams).date;
  const date = asked && DATE_RE.test(asked) && !Number.isNaN(Date.parse(asked)) && asked <= today ? asked : today;
  return <QueueClient rows={await listQueue(date)} date={date} today={today} />;
}
