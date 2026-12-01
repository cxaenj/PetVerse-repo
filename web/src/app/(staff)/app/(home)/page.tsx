import { redirect } from "next/navigation";
import { homeFor } from "@/server/auth";
import { currentUser } from "@/server/session";

export const dynamic = "force-dynamic";

/** Role is detected from the account: assistant → Live intake, vet → Vet queue, admin → Admin. */
export default async function AppHome() {
  redirect(homeFor((await currentUser()).role));
}
