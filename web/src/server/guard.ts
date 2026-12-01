import { forbidden, getSession, unauthorized, type Role, ROLES } from "./auth";
import { userForSession, type PublicUser } from "./users";

/**
 * Route-handler guard: a signed-in, still-active user with one of `roles`.
 * Returns the user (also usable as the audit actor) or the 401/403 Response to send.
 */
export async function guard(req: Request, roles: readonly Role[] = ROLES): Promise<{ user: PublicUser } | { response: Response }> {
  const user = await userForSession(await getSession(req));
  if (!user) return { response: unauthorized() };
  if (!roles.includes(user.role)) return { response: forbidden() };
  return { user };
}

/** Positive integer route param, or null. */
export function idParam(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
