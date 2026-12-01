"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Plus } from "lucide-react";
import { Button, cn, DataTable, Field, fmtDate, Input, Select, sendJson, useLiveRefresh, type DataTableColumn } from "@/components/app";
import { Dialog } from "../_ui/Dialog";
import { ErrorNote, SectionHeader } from "../_ui/shared";

type Role = "assistant" | "vet" | "admin";
export type AdminUser = { id: number; name: string; email: string; role: Role; active: boolean; created_at: string };

const ROLE_LABEL: Record<Role, string> = { assistant: "Assistant", vet: "Vet", admin: "Admin" };

/** On/off switch with its state in words, not colour alone. */
function ActiveSwitch({ on, disabled, label, onChange }: { on: boolean; disabled: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="group inline-flex items-center gap-2 text-[13px] disabled:opacity-50"
    >
      <span className={cn("relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-150", on ? "border-accent bg-accent" : "border-line bg-surface")}>
        <span className={cn("absolute top-0.5 size-[18px] rounded-full bg-panel transition-[left] duration-150", on ? "left-[18px]" : "left-0.5 border border-line")} />
      </span>
      <span className={on ? "text-ink" : "text-muted"}>{on ? "Active" : "Turned off"}</span>
    </button>
  );
}

function PasswordForm({ submitLabel, onSubmit, onCancel }: { submitLabel: string; onSubmit: (pw: string) => Promise<void>; onCancel: () => void }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (pw.length < 8) return setErr("Use at least 8 characters.");
        setBusy(true);
        setErr(null);
        try {
          await onSubmit(pw);
        } catch (e) {
          setErr(e instanceof Error ? e.message : "Could not save.");
        } finally {
          setBusy(false);
        }
      }}
      className="flex flex-col gap-4"
    >
      <Field id="reset-pw" label="New password" hint="At least 8 characters. Share it with the person directly.">
        <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <ErrorNote>{err}</ErrorNote>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function AddUserForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ name: "", email: "", role: "assistant" as Role, password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <form
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (!f.name.trim() || !f.email.trim()) return setErr("Enter a name and email.");
        if (f.password.length < 8) return setErr("The password needs at least 8 characters.");
        setBusy(true);
        setErr(null);
        try {
          await sendJson("/api/admin/users", { ...f, name: f.name.trim(), email: f.email.trim() });
          onDone();
        } catch (e) {
          setErr(e instanceof Error ? e.message : "Could not add the user.");
        } finally {
          setBusy(false);
        }
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="new-name" label="Name">
          <Input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoComplete="off" />
        </Field>
        <Field id="new-role" label="Role">
          <Select value={f.role} onChange={(e) => set("role", e.target.value as Role)}>
            <option value="assistant">Assistant</option>
            <option value="vet">Vet</option>
            <option value="admin">Admin</option>
          </Select>
        </Field>
      </div>
      <Field id="new-email" label="Email">
        <Input type="email" value={f.email} onChange={(e) => set("email", e.target.value)} autoComplete="off" />
      </Field>
      <Field id="new-pw" label="Starting password" hint="At least 8 characters.">
        <Input type="password" autoComplete="new-password" value={f.password} onChange={(e) => set("password", e.target.value)} />
      </Field>
      <ErrorNote>{err}</ErrorNote>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Adding..." : "Add user"}
        </Button>
      </div>
    </form>
  );
}

export function UsersClient({ users, meId }: { users: AdminUser[]; meId: number }) {
  const router = useRouter();
  useLiveRefresh(["admin"]);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ mode: "add" } | { mode: "reset"; user: AdminUser } | null>(null);

  async function patch(u: AdminUser, body: Partial<Pick<AdminUser, "role" | "active">>, done: string) {
    setBusy(u.id);
    setErr(null);
    setNotice(null);
    try {
      await sendJson(`/api/admin/users/${u.id}`, body, "PATCH");
      setNotice(done);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update the account.");
    } finally {
      setBusy(null);
    }
  }

  const columns: DataTableColumn<AdminUser>[] = [
    {
      key: "name",
      header: "Name",
      render: (u) => (
        <span className="min-w-0">
          <span className={cn("block font-medium", !u.active && "text-muted")}>
            {u.name}
            {u.id === meId ? <span className="ml-1.5 text-xs font-normal text-muted">(you)</span> : null}
          </span>
          <span className="block text-xs text-muted">{u.email}</span>
        </span>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (u) => (
        <div className="w-36">
          <Select
            aria-label={`Role for ${u.name}`}
            value={u.role}
            disabled={busy === u.id}
            onChange={(e) => {
              const role = e.target.value as Role;
              void patch(u, { role }, `${u.name} is now ${ROLE_LABEL[role].toLowerCase()}.`);
            }}
            className="h-9!"
          >
            <option value="assistant">Assistant</option>
            <option value="vet">Vet</option>
            <option value="admin">Admin</option>
          </Select>
        </div>
      ),
    },
    {
      key: "active",
      header: "Access",
      render: (u) => (
        <ActiveSwitch
          on={u.active}
          disabled={busy === u.id}
          label={`${u.name} can sign in`}
          onChange={() => void patch(u, { active: !u.active }, u.active ? `${u.name} can no longer sign in.` : `${u.name} can sign in again.`)}
        />
      ),
    },
    { key: "since", header: "Added", render: (u) => <span data-num className="text-muted">{fmtDate(u.created_at)}</span> },
    {
      key: "act",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (u) => (
        <Button variant="ghost" size="sm" onClick={() => setDialog({ mode: "reset", user: u })} aria-label={`Reset password for ${u.name}`}>
          <KeyRound aria-hidden="true" strokeWidth={1.6} />
          Reset password
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <SectionHeader
        title="Users"
        description="Staff accounts and what each can do. Assistants run intake, vets also edit visit records, admins manage this area."
        actions={
          <Button onClick={() => setDialog({ mode: "add" })}>
            <Plus aria-hidden="true" strokeWidth={1.8} />
            Add user
          </Button>
        }
      />
      <div aria-live="polite">
        {notice ? <p className="rounded-[18px] border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-ok">{notice}</p> : null}
      </div>
      <ErrorNote>{err}</ErrorNote>
      <DataTable caption="Staff accounts" columns={columns} rows={users} rowKey={(u) => u.id} />

      <Dialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        title={dialog?.mode === "reset" ? `Reset password for ${dialog.user.name}` : "Add user"}
        description={dialog?.mode === "reset" ? dialog.user.email : "They sign in with this email and password."}
      >
        {dialog?.mode === "add" ? (
          <AddUserForm
            onCancel={() => setDialog(null)}
            onDone={() => {
              setDialog(null);
              setNotice("User added.");
              router.refresh();
            }}
          />
        ) : dialog?.mode === "reset" ? (
          <PasswordForm
            submitLabel="Set password"
            onCancel={() => setDialog(null)}
            onSubmit={async (pw) => {
              await sendJson(`/api/admin/users/${dialog.user.id}`, { password: pw }, "PATCH");
              setNotice(`Password reset for ${dialog.user.name}.`);
              setDialog(null);
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}
