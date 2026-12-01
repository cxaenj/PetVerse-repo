"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Nfc, Radio, Replace, Unlink } from "lucide-react";
import {
  Button,
  Card,
  Chip,
  DataTable,
  EmptyState,
  Field,
  fmtDate,
  fmtDateTime,
  Input,
  Pagination,
  PetAvatar,
  Select,
  sendJson,
  useLiveRefresh,
  usePagination,
  type DataTableColumn,
} from "@/components/app";
import { ErrorNote, groupUid, SectionHeader } from "../_ui/shared";

export type AdminTag = {
  uid: string;
  pet_id: number | null;
  pet_name: string | null;
  species: "cat" | "dog" | null;
  photo_updated_at: string | null;
  first_seen_at: string;
  registered_at: string | null;
  lost_at: string | null;
};

export type TagPet = { id: number; name: string; species: "cat" | "dog"; owner_name: string; tag_uids: string[] };

type Status = "unlinked" | "linked" | "lost";
const statusOf = (t: AdminTag): Status => (t.lost_at ? "lost" : t.pet_id === null ? "unlinked" : "linked");

function StatusChip({ s }: { s: Status }) {
  if (s === "lost") return <Chip tone="idle">Lost</Chip>;
  if (s === "unlinked") return <Chip tone="warn">Unlinked</Chip>;
  return <Chip tone="ok">Linked</Chip>;
}

/** One unlinked tag with a pet picker and a Link button. */
function UnlinkedRow({ tag, pets, onLink, busy }: { tag: AdminTag; pets: TagPet[]; onLink: (petId: number) => void; busy: boolean }) {
  const [petId, setPetId] = useState("");
  const id = `link-${tag.uid}`;
  return (
    <li className="flex flex-col gap-3 rounded-[22px] border border-line bg-panel p-3 sm:flex-row sm:items-center sm:rounded-full sm:py-2 sm:pl-2">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full border border-warn/40 bg-warn/12 text-warn-ink">
          <Nfc size={17} strokeWidth={1.5} />
        </span>
        <div className="min-w-0">
          <p data-num className="truncate font-mono text-[16px] tracking-[0.12em] text-ink">
            {groupUid(tag.uid)}
          </p>
          <p data-num className="text-xs text-muted">First scanned {fmtDateTime(tag.first_seen_at)}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="sr-only">
          Pet for tag {groupUid(tag.uid)}
        </label>
        <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
          <Select id={id} value={petId} onChange={(e) => setPetId(e.target.value)} disabled={busy} className="h-9!">
          <option value="">Choose a pet</option>
          {pets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.owner_name || p.species}){p.tag_uids.length ? " · has a tag" : ""}
            </option>
          ))}
          </Select>
        </div>
        <Button size="sm" className="h-9! px-4!" disabled={busy || !petId} onClick={() => onLink(Number(petId))}>
          {busy ? "Linking..." : "Link"}
        </Button>
      </div>
    </li>
  );
}

export function TagsAdminClient({ tags, pets }: { tags: AdminTag[]; pets: TagPet[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Replace-a-lost-tag form
  const tagged = useMemo(() => pets.filter((p) => p.tag_uids.length > 0), [pets]);
  const [rPet, setRPet] = useState("");
  const [rOld, setROld] = useState("");
  const [rNew, setRNew] = useState("");
  const [listening, setListening] = useState(false);
  const rPetRow = tagged.find((p) => String(p.id) === rPet) ?? null;
  const oldUid = rPetRow ? (rPetRow.tag_uids.includes(rOld) ? rOld : rPetRow.tag_uids[0]) : "";

  useLiveRefresh(["pets", "flags", "admin"], (e) => {
    if (e.type === "scan" && listening) {
      setRNew(e.uid);
      setListening(false);
    }
  });

  // Pets without a tag first: those are the usual target of a new tag.
  const petOptions = useMemo(
    () => [...pets].sort((a, b) => Number(a.tag_uids.length > 0) - Number(b.tag_uids.length > 0) || a.name.localeCompare(b.name)),
    [pets],
  );
  const unlinked = tags.filter((t) => statusOf(t) === "unlinked");
  const rest = useMemo(() => {
    const rank: Record<Status, number> = { unlinked: 0, linked: 1, lost: 2 };
    return [...tags].sort((a, b) => rank[statusOf(a)] - rank[statusOf(b)] || a.uid.localeCompare(b.uid));
  }, [tags]);
  const pager = usePagination(rest, 10);

  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key);
    setErr(null);
    setNotice(null);
    try {
      await fn();
      setNotice(done);
      router.refresh();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update the tag.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  const link = (uid: string, petId: number) => {
    const name = pets.find((p) => p.id === petId)?.name ?? "the pet";
    return run(uid, () => sendJson("/api/tags/assign", { uid, pet_id: petId }), `Tag ${groupUid(uid)} linked to ${name}.`);
  };
  const unlink = (t: AdminTag) =>
    run(t.uid, () => sendJson("/api/tags/assign", { uid: t.uid, pet_id: null }), `Tag ${groupUid(t.uid)} unlinked from ${t.pet_name ?? "its pet"}.`);

  async function replace(e: React.FormEvent) {
    e.preventDefault();
    if (!rPetRow || !oldUid || !rNew.trim()) return;
    const ok = await run(
      "replace",
      () => sendJson("/api/admin/tags/replace", { old_uid: oldUid, new_uid: rNew.trim() }),
      `${rPetRow.name} now uses tag ${groupUid(rNew.trim())}. ${groupUid(oldUid)} is marked lost.`,
    );
    if (ok) {
      setRPet("");
      setRNew("");
      setROld("");
    }
  }

  const columns: DataTableColumn<AdminTag>[] = [
    {
      key: "uid",
      header: "Tag ID",
      render: (t) => (
        <span data-num className="font-mono text-[13px] tracking-[0.1em]">
          {groupUid(t.uid)}
        </span>
      ),
    },
    {
      key: "pet",
      header: "Pet",
      render: (t) =>
        t.pet_id !== null && t.pet_name && t.species ? (
          <Link href={`/app/pets/${t.pet_id}`} className="flex items-center gap-2 hover:text-accent">
            <PetAvatar petId={t.pet_id} name={t.pet_name} species={t.species} photoUpdatedAt={t.photo_updated_at} className="size-6 rounded-full" />
            {t.pet_name}
          </Link>
        ) : (
          <span className="text-muted">None</span>
        ),
    },
    { key: "status", header: "Status", render: (t) => <StatusChip s={statusOf(t)} /> },
    { key: "first", header: "First seen", render: (t) => <span data-num>{fmtDate(t.first_seen_at)}</span> },
    {
      key: "reg",
      header: "Registered",
      render: (t) => (t.registered_at ? <span data-num>{fmtDate(t.registered_at)}</span> : <span className="text-muted">–</span>),
    },
    {
      key: "lost",
      header: "Lost",
      render: (t) => (t.lost_at ? <span data-num>{fmtDate(t.lost_at)}</span> : <span className="text-muted">–</span>),
    },
    {
      key: "act",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (t) =>
        statusOf(t) === "linked" ? (
          <Button variant="ghost" size="sm" disabled={busy === t.uid} onClick={() => unlink(t)} aria-label={`Unlink tag ${groupUid(t.uid)} from ${t.pet_name}`}>
            <Unlink aria-hidden="true" strokeWidth={1.6} />
            {busy === t.uid ? "Unlinking..." : "Unlink"}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <SectionHeader
        title="Tags"
        description="Link a scanned tag to a pet, replace a lost tag, or unlink one. Unknown-tag flags point here."
      />

      <div aria-live="polite">
        {notice ? <p className="rounded-[18px] border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-ok">{notice}</p> : null}
      </div>
      <ErrorNote>{err}</ErrorNote>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <Card
          title={
            <span className="flex items-center gap-2">
              Unlinked tags
              <span data-num className="text-muted">
                {unlinked.length}
              </span>
            </span>
          }
          className={unlinked.length ? "border-warn/50" : undefined}
        >
          {unlinked.length === 0 ? (
            <EmptyState icon={Nfc} title="Every scanned tag is linked." className="py-8">
              A new tag shows up here after its first scan on the scale.
            </EmptyState>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">Scanned on the scale but not on any pet yet. Pick the pet wearing it.</p>
              <ul className="flex flex-col gap-2">
                {unlinked.map((t) => (
                  <UnlinkedRow key={t.uid} tag={t} pets={petOptions} busy={busy === t.uid} onLink={(id) => void link(t.uid, id)} />
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card title="Replace a lost tag">
          {tagged.length === 0 ? (
            <p className="text-sm text-muted">No pet has a tag yet, so there is nothing to replace.</p>
          ) : (
            <form onSubmit={replace} className="flex flex-col gap-4">
              <Field id="replace-pet" label="Pet">
                <Select
                  value={rPet}
                  onChange={(e) => {
                    setRPet(e.target.value);
                    setROld("");
                  }}
                >
                  <option value="">Choose a pet</option>
                  {tagged.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.owner_name || p.species})
                    </option>
                  ))}
                </Select>
              </Field>
              {rPetRow && rPetRow.tag_uids.length > 1 ? (
                <Field id="replace-old" label="Lost tag">
                  <Select value={oldUid} onChange={(e) => setROld(e.target.value)}>
                    {rPetRow.tag_uids.map((u) => (
                      <option key={u} value={u}>
                        {groupUid(u)}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[13px] font-medium text-ink">Lost tag</p>
                  <p data-num className="flex h-10 items-center rounded-full bg-surface px-4 font-mono text-sm tracking-[0.1em] text-ink">
                    {oldUid ? groupUid(oldUid) : <span className="font-sans tracking-normal text-muted">Choose a pet first</span>}
                  </p>
                </div>
              )}
              <Field
                id="replace-new"
                label="New tag ID"
                hint={listening ? "Waiting for a scan on the scale..." : "Type the ID printed on the tag, or scan it on the scale."}
              >
                <Input
                  value={rNew}
                  onChange={(e) => setRNew(e.target.value)}
                  placeholder="04 A2 1F 9C"
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono tracking-[0.1em]"
                />
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => setListening((v) => !v)} aria-pressed={listening}>
                  <Radio aria-hidden="true" strokeWidth={1.6} />
                  {listening ? "Stop listening" : "Scan new tag"}
                </Button>
                <Button type="submit" disabled={!rPetRow || !rNew.trim() || busy === "replace"}>
                  <Replace aria-hidden="true" strokeWidth={1.6} />
                  {busy === "replace" ? "Replacing..." : "Replace tag"}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      <section aria-labelledby="all-tags">
        <h3 id="all-tags" className="mb-3 text-[15px] font-medium text-ink">
          All tags <span data-num className="text-muted">{tags.length}</span>
        </h3>
        <DataTable
          caption="All tags"
          columns={columns}
          rows={pager.pageItems}
          rowKey={(t) => t.uid}
          empty={<EmptyState icon={Nfc} title="No tags yet.">Tags appear after their first scan on the scale.</EmptyState>}
        />
        <Pagination page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="tags" className="mt-3" />
      </section>
    </div>
  );
}
