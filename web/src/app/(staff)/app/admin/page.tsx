import Link from "next/link";
import type { ReactNode } from "react";
import {
  CalendarDays,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Laptop,
  Link2,
  PawPrint,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Signal,
  Syringe,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Chip, PetAvatar, SpeciesIcon, fmtDate, fmtDateTime, kg, timeAgo, type ChipTone } from "@/components/app";
import { listCareItems } from "@/server/clinic";
import { getValidation, listDevices, listPets, listTags } from "@/server/queries";
import { listAudit, listUsers } from "@/server/users";
import type { Role } from "@/server/auth";
import { LiveRefresh } from "./_ui/LiveRefresh";
import { groupUid, humanAction, intervalText, SPECIES_LABEL } from "./_ui/shared";

export const dynamic = "force-dynamic";

/** Rows shown per panel; the full list lives on each section's own page. */
const ROWS = 5;

const solidBtn =
  "inline-flex h-10 items-center gap-2 rounded-[12px] bg-accent px-4 text-[15px] font-semibold text-accent-ink transition-colors duration-150 hover:bg-accent/90";
const outlineBtn =
  "inline-flex h-10 items-center gap-2 rounded-[12px] border-2 border-accent px-4 text-[15px] font-semibold text-accent transition-colors duration-150 hover:bg-mint";
const iconBtn = "grid size-9 place-items-center rounded-full text-accent transition-colors duration-150 hover:bg-mint";

const ROLE: Record<Role, { label: string; tone: ChipTone }> = {
  vet: { label: "Vet", tone: "teal" },
  assistant: { label: "Assistant", tone: "ok" },
  admin: { label: "Admin", tone: "info" },
};

/** 365 → "12 months", 180 → "6 months", otherwise "every 10 days" style without the "every". */
function interval(days: number) {
  if (days % 365 === 0) return `${(days / 365) * 12} months`;
  return intervalText(days).replace(/^every /, "");
}

function wifi(rssi: number | null) {
  if (rssi === null) return null;
  return rssi >= -60 ? "Excellent" : rssi >= -70 ? "Good" : rssi >= -80 ? "Fair" : "Weak";
}

/** One dashboard panel: icon, title, subtitle, an action on the right, then a table. */
function Panel({
  icon: Icon,
  title,
  subtitle,
  actions,
  href,
  total,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  actions?: ReactNode;
  href: string;
  total: number;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-[24px] border border-line bg-panel shadow-[var(--card-shadow)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <Icon aria-hidden="true" size={34} strokeWidth={1.6} className="shrink-0 text-accent" />
          <div className="min-w-0">
            <h2 className="text-[21px] font-bold leading-tight tracking-[-0.01em] text-ink">
              <Link href={href} className="hover:underline underline-offset-2">{title}</Link>
            </h2>
            <p className="text-[14px] text-ink/75">{subtitle}</p>
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="flex-1 overflow-x-auto px-3">{children}</div>
      <div className="px-5 pb-4 pt-2 text-right">
        <Link href={href} className="text-[13px] font-medium text-accent hover:underline underline-offset-2">
          {total > ROWS ? `View all ${total}` : "Open"} →
        </Link>
      </div>
    </section>
  );
}

function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <table className="w-full min-w-[480px] text-[14px]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-left">
          {head.map((h, i) => (
            <th key={h} scope="col" className={`px-2.5 py-2.5 ${i === 0 ? "rounded-l-[12px]" : ""} ${i === head.length - 1 ? "rounded-r-[12px]" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  );
}

function Empty({ cols, children }: { cols: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-3 py-6 text-center text-sm text-muted">{children}</td>
    </tr>
  );
}

export default async function AdminOverview() {
  const [pets, tags, care, users, devices, audit, { tests }] = await Promise.all([
    listPets(), listTags(), listCareItems(), listUsers(), listDevices(), listAudit(ROWS), getValidation(),
  ]);
  const passed = tests.filter((t) => t.status === "pass").length;

  return (
    <>
      <LiveRefresh scopes={["admin", "pets", "care", "flags"]} />
      <div className="grid gap-5 xl:grid-cols-2">
        {/* Pets & owners */}
        <Panel
          icon={PawPrint}
          title="Pets & Owners"
          subtitle="Manage pet records and owner information"
          href="/app/admin/pets"
          total={pets.length}
          actions={
            <Link href="/app/admin/pets" className={solidBtn}>
              <Plus aria-hidden="true" size={18} strokeWidth={2.2} />
              Add Pet
            </Link>
          }
        >
          <Table caption="Pets and owners" head={["Pet (Tag)", "Owner & Contact", "Species", "Weight", "Actions"]}>
            {pets.length === 0 ? <Empty cols={5}>No pets yet.</Empty> : null}
            {pets.slice(0, ROWS).map((p) => (
              <tr key={p.id}>
                <td className="px-2.5 py-2">
                  <span className="flex items-center gap-3">
                    <PetAvatar petId={p.id} name={p.name} species={p.species} photoUpdatedAt={p.photo_updated_at} className="size-12 shrink-0 rounded-[10px]" />
                    <span>
                      <Link href={`/app/pets/${p.id}`} className="block text-[16px] font-semibold text-ink hover:text-accent">{p.name}</Link>
                      <span data-num className="whitespace-nowrap font-mono text-xs text-muted">{p.tag_uids[0] ? groupUid(p.tag_uids[0]) : "No tag"}</span>
                    </span>
                  </span>
                </td>
                <td className="px-2.5 py-2">
                  <span className="flex items-start gap-2">
                    <UserRound aria-hidden="true" size={18} strokeWidth={1.6} className="mt-0.5 shrink-0 text-ink/70" />
                    <span>
                      <span className="block whitespace-nowrap text-ink">{p.owner_name}</span>
                      <span data-num className="block whitespace-nowrap text-ink/75">{p.owner_phone ?? "No phone"}</span>
                    </span>
                  </span>
                </td>
                <td className="px-2.5 py-2 text-ink">{p.species === "cat" ? "Cat" : "Dog"}</td>
                <td data-num className="whitespace-nowrap px-2.5 py-2 text-ink">{kg(p.last_weight_kg)}</td>
                <td className="px-2.5 py-2">
                  <Link href="/app/admin/pets" aria-label={`Edit ${p.name}`} title="Edit in Pets & owners" className={iconBtn}>
                    <Pencil aria-hidden="true" size={18} strokeWidth={1.8} />
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        </Panel>

        {/* Tags */}
        <Panel
          icon={Radio}
          title="Tags (RFID)"
          subtitle="Link, replace, or update RFID tags"
          href="/app/admin/tags"
          total={tags.length}
          actions={
            <Link href="/app/admin/tags" className={solidBtn}>
              <Link2 aria-hidden="true" size={18} strokeWidth={2} />
              Link Tag
            </Link>
          }
        >
          <Table caption="RFID tags" head={["Tag ID", "Status", "Linked Pet", "Action"]}>
            {tags.length === 0 ? <Empty cols={4}>No tags scanned yet.</Empty> : null}
            {tags.slice(0, ROWS).map((t) => {
              const status = t.lost_at ? { label: "Lost", tone: "bad" as const } : t.pet_id ? { label: "Active", tone: "ok" as const } : { label: "Unlinked", tone: "warn" as const };
              return (
                <tr key={t.uid}>
                  <td data-num className="whitespace-nowrap px-3 py-2.5 font-mono text-[13px] text-ink">{groupUid(t.uid)}</td>
                  <td className="px-3 py-2.5"><Chip tone={status.tone} className="min-w-[84px] justify-center">{status.label}</Chip></td>
                  <td className="px-3 py-2.5">
                    {t.pet_id && t.species ? (
                      <Link href={`/app/pets/${t.pet_id}`} className="inline-flex items-center gap-2 text-[16px] font-semibold text-ink hover:text-accent">
                        <SpeciesIcon species={t.species} className="h-5 w-5 text-warn-ink" />
                        {t.pet_name}
                      </Link>
                    ) : (
                      <span className="text-muted">–</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <Link href="/app/admin/tags" className={`${outlineBtn} h-9 text-[14px]`}>
                      {t.pet_id ? <RefreshCw aria-hidden="true" size={16} strokeWidth={2} /> : <Link2 aria-hidden="true" size={16} strokeWidth={2} />}
                      {t.pet_id ? "Replace" : "Link"}
                    </Link>
                  </td>
                </tr>
              );
            })}
          </Table>
        </Panel>

        {/* Care schedules */}
        <Panel
          icon={CalendarDays}
          title="Care Schedules"
          subtitle="Define vaccines and tests with their intervals"
          href="/app/admin/care"
          total={care.length}
          actions={
            <Link href="/app/admin/care" className={solidBtn}>
              <Plus aria-hidden="true" size={18} strokeWidth={2.2} />
              Add Schedule
            </Link>
          }
        >
          <Table caption="Care schedules" head={["Care Item", "Type", "Interval", "Applies To"]}>
            {care.length === 0 ? <Empty cols={4}>No vaccines or tests set up.</Empty> : null}
            {care.slice(0, ROWS).map((c) => (
              <tr key={c.id} className={c.active ? undefined : "text-muted"}>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2.5 text-ink">
                    {c.kind === "vaccine" ? (
                      <Syringe aria-hidden="true" size={18} strokeWidth={1.6} className="text-accent" />
                    ) : (
                      <FlaskConical aria-hidden="true" size={18} strokeWidth={1.6} className="text-accent" />
                    )}
                    {c.name}
                    {c.active ? null : <Chip tone="idle">Retired</Chip>}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-ink">{c.kind === "vaccine" ? "Vaccine" : "Test"}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-ink">{c.interval_days > 0 ? interval(c.interval_days) : "One time"}</td>
                <td className="px-3 py-2.5 text-ink">{SPECIES_LABEL[c.species]}</td>
              </tr>
            ))}
          </Table>
        </Panel>

        {/* Users */}
        <Panel
          icon={UsersRound}
          title="Users"
          subtitle="Manage staff accounts and roles"
          href="/app/admin/users"
          total={users.length}
          actions={
            <Link href="/app/admin/users" className={solidBtn}>
              <Plus aria-hidden="true" size={18} strokeWidth={2.2} />
              Add User
            </Link>
          }
        >
          <Table caption="Staff accounts" head={["Name", "Role", "Status", "Actions"]}>
            {users.slice(0, ROWS).map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2.5 text-ink">
                    <UserRound aria-hidden="true" size={20} strokeWidth={1.6} className="text-ink/70" />
                    <span className="min-w-0">
                      <span className="block font-medium">{u.name}</span>
                      <span className="block truncate text-xs text-muted">{u.email}</span>
                    </span>
                  </span>
                </td>
                <td className="px-3 py-2.5"><Chip tone={ROLE[u.role].tone} className="min-w-[96px] justify-center">{ROLE[u.role].label}</Chip></td>
                <td className="px-3 py-2.5">
                  <Chip tone={u.active ? "ok" : "idle"} className="min-w-[84px] justify-center">{u.active ? "Active" : "Off"}</Chip>
                </td>
                <td className="px-3 py-2.5">
                  <Link href="/app/admin/users" aria-label={`Edit ${u.name}`} title="Edit in Users" className={iconBtn}>
                    <Pencil aria-hidden="true" size={18} strokeWidth={1.8} />
                  </Link>
                </td>
              </tr>
            ))}
          </Table>
        </Panel>

        {/* Devices */}
        <Panel icon={Laptop} title="Devices" subtitle="Monitor connected devices (weighing scale)" href="/app/admin/devices" total={devices.length}>
          <Table caption="Devices" head={["Device", "Status", "Last Seen", "Wi-Fi Signal", "Last Calibration"]}>
            {devices.length === 0 ? <Empty cols={5}>No scale has connected yet.</Empty> : null}
            {devices.slice(0, ROWS).map((d) => (
              <tr key={d.id}>
                <td className="px-3 py-2.5">
                  <span className="block font-semibold text-ink">{d.name ?? d.id}</span>
                  <span className="block whitespace-nowrap text-xs text-muted">ESP32 · {d.fw_version ?? d.id}</span>
                </td>
                <td className="px-3 py-2.5">
                  <span className={`inline-flex items-center gap-2 font-semibold ${d.online ? "text-info" : "text-bad"}`}>
                    <span aria-hidden="true" className={`size-2.5 rounded-full ${d.online ? "bg-info" : "bg-bad"}`} />
                    {d.online ? "Online" : "Offline"}
                  </span>
                </td>
                <td data-num className="whitespace-nowrap px-3 py-2.5 text-ink">{d.last_seen ? timeAgo(d.last_seen) : "Never"}</td>
                <td className="px-3 py-2.5">
                  {d.rssi === null ? (
                    <span className="text-muted">No report</span>
                  ) : (
                    <span className="flex items-center gap-2 text-ink">
                      <Signal aria-hidden="true" size={20} strokeWidth={2} className="text-ok" />
                      <span data-num className="whitespace-nowrap leading-tight">
                        {d.rssi} dBm
                        <span className="block text-xs text-muted">{wifi(d.rssi)}</span>
                      </span>
                    </span>
                  )}
                </td>
                <td data-num className="px-3 py-2.5 text-ink">
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <CalendarDays aria-hidden="true" size={18} strokeWidth={1.6} className="text-ink/70" />
                    {d.calibrated_at ? fmtDate(d.calibrated_at) : "Not recorded"}
                  </span>
                </td>
              </tr>
            ))}
          </Table>
        </Panel>

        {/* Audit log */}
        <Panel icon={FileText} title="Audit Log" subtitle="Track important changes in the system" href="/app/admin/audit" total={audit.length}>
          <Table caption="Latest changes" head={["Date & Time", "User", "Change"]}>
            {audit.length === 0 ? <Empty cols={3}>Changes show up here.</Empty> : null}
            {audit.map((a) => (
              <tr key={a.id}>
                <td data-num className="whitespace-nowrap px-3 py-2.5 text-ink">{fmtDateTime(a.at)}</td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2 text-ink">
                    <UserRound aria-hidden="true" size={18} strokeWidth={1.6} className="text-ink/70" />
                    {a.user_name ?? "Scale"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-ink">
                  {humanAction(a.action)}
                  {a.detail ? <span className="block max-w-[320px] truncate text-xs text-muted" title={a.detail}>{a.detail}</span> : null}
                </td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>

      <Link
        href="/app/admin/validation"
        className="mt-5 flex items-center justify-between gap-4 rounded-[24px] border border-line bg-panel px-5 py-4 shadow-[var(--card-shadow)] transition-colors duration-150 hover:border-accent/40"
      >
        <span className="flex items-center gap-3.5">
          <ClipboardCheck aria-hidden="true" size={30} strokeWidth={1.6} className="text-accent" />
          <span>
            <span className="block text-[18px] font-bold text-ink">Validation</span>
            <span className="block text-[14px] text-ink/75">Prototype test results (T01–T10)</span>
          </span>
        </span>
        <span data-num className="text-[26px] font-bold text-ink">
          {passed}
          <span className="text-base font-medium text-muted"> / {tests.length} passed</span>
        </span>
      </Link>
    </>
  );
}
