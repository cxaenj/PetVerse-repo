import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STAFF_COOKIE, homeFor, readSessionToken } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const s = await readSessionToken((await cookies()).get(STAFF_COOKIE)?.value);
  redirect(s ? homeFor(s.role) : "/login");
}
