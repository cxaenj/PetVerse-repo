import { currentUser } from "@/server/session";
import { listUsers } from "@/server/users";
import { UsersClient, type AdminUser } from "./UsersClient";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const me = await currentUser();
  const users: AdminUser[] = (await listUsers()).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    created_at: u.created_at,
  }));
  return <UsersClient users={users} meId={me.id} />;
}
