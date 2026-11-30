import { localDate } from "@/server/http";
import { listVisits } from "@/server/queries";
import { VisitsClient } from "./VisitsClient";

export const dynamic = "force-dynamic";

export default async function VisitsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const today = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localDate();
  const todayVisits = listVisits({ date: today });
  const allVisits = listVisits();

  return <VisitsClient today={today} dayLabel={today === localDate() ? undefined : today} todayVisits={todayVisits} allVisits={allVisits} />;
}
