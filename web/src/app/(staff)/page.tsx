import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STAFF_COOKIE, verifyStaffToken } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (await verifyStaffToken(token)) {
    redirect("/app");
  }
  redirect("/login");
}
