import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { STAFF_COOKIE, homeFor, readSessionToken, type Role } from "./auth";
import { userForSession, type PublicUser } from "./users";

/** The signed-in user for this request, looked up once even when the layout and the page both ask. */
const userForRequest = cache(async (): Promise<PublicUser | null> =>
  userForSession(await readSessionToken((await cookies()).get(STAFF_COOKIE)?.value)));

/** Server components: the signed-in user, or a redirect to /login. */
export async function currentUser(): Promise<PublicUser> {
  const user = await userForRequest();
  if (!user) redirect("/login");
  return user;
}

/** Server components: the signed-in user if their role is allowed, else a redirect to their home page. */
export async function requireUserRole(roles: readonly Role[]): Promise<PublicUser> {
  const user = await currentUser();
  if (!roles.includes(user.role)) redirect(homeFor(user.role));
  return user;
}
