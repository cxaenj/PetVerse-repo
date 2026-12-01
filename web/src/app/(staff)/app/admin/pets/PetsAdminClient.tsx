"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Search } from "lucide-react";
import {
  Button,
  DataTable,
  EmptyState,
  Input,
  Pagination,
  PetAvatar,
  sendJson,
  useLiveRefresh,
  usePagination,
  type DataTableColumn,
} from "@/components/app";
import { PetPhotoTile } from "@/app/(staff)/app/pets/[id]/PetPhotoTile";
import { Dialog } from "../_ui/Dialog";
import { groupUid, SectionHeader } from "../_ui/shared";
import { EMPTY_PET, PetForm, petBody, type PetFields } from "./PetForm";

export type AdminPet = {
  id: number;
  name: string;
  species: "cat" | "dog";
  breed: string | null;
  sex: "male" | "female" | "unknown";
  birthdate: string | null;
  owner_name: string;
  owner_phone: string | null;
  notes: string | null;
  photo_updated_at: string | null;
  tag_uids: string[];
};

const fields = (p: AdminPet): PetFields => ({
  name: p.name,
  species: p.species,
  breed: p.breed ?? "",
  sex: p.sex,
  birthdate: p.birthdate ?? "",
  owner_name: p.owner_name,
  owner_phone: p.owner_phone ?? "",
  notes: p.notes ?? "",
});

type Panel = { mode: "add" } | { mode: "edit"; id: number; justAdded?: boolean } | null;

export function PetsAdminClient({ pets }: { pets: AdminPet[] }) {
  const router = useRouter();
  useLiveRefresh(["pets", "flags"]);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<Panel>(null);
  // Photo changes land here at once; the server rows catch up on refresh.
  const [photos, setPhotos] = useState<Record<number, string | null>>({});
  useEffect(() => setPhotos({}), [pets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pets;
    return pets.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.owner_name.toLowerCase().includes(q) ||
        (p.owner_phone ?? "").toLowerCase().includes(q) ||
        (p.breed ?? "").toLowerCase().includes(q) ||
        p.tag_uids.some((u) => u.toLowerCase().includes(q.replace(/\s/g, ""))),
    );
  }, [pets, query]);
  const pager = usePagination(filtered, 12);

  const editing = panel?.mode === "edit" ? pets.find((p) => p.id === panel.id) ?? null : null;
  const photoOf = (p: AdminPet) => (p.id in photos ? photos[p.id] : p.photo_updated_at);

  async function create(f: PetFields) {
    const row = await sendJson<{ id: number }>("/api/pets", petBody(f));
    setPanel({ mode: "edit", id: row.id, justAdded: true });
    router.refresh();
  }

  async function update(id: number, f: PetFields) {
    await sendJson(`/api/pets/${id}`, petBody(f), "PATCH");
    setPanel(null);
    router.refresh();
  }

  const columns: DataTableColumn<AdminPet>[] = [
    {
      key: "name",
      header: "Pet",
      render: (p) => (
        <Link href={`/app/pets/${p.id}`} className="flex min-w-0 items-center gap-3 hover:text-accent">
          <PetAvatar petId={p.id} name={p.name} species={p.species} photoUpdatedAt={photoOf(p)} className="size-8 rounded-full" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{p.name}</span>
            <span className="block truncate text-xs text-muted">
              {p.species === "cat" ? "Cat" : "Dog"}
              {p.breed ? ` · ${p.breed}` : ""}
            </span>
          </span>
        </Link>
      ),
    },
    { key: "owner", header: "Owner", render: (p) => p.owner_name || <span className="text-muted">Not set</span> },
    {
      key: "phone",
      header: "Phone",
      render: (p) => (p.owner_phone ? <span data-num>{p.owner_phone}</span> : <span className="text-muted">None</span>),
    },
    {
      key: "tag",
      header: "Tag",
      render: (p) =>
        p.tag_uids.length ? (
          <span data-num className="font-mono text-[13px] tracking-[0.08em]">
            {p.tag_uids.map(groupUid).join(", ")}
          </span>
        ) : (
          <Link href="/app/admin/tags" className="text-muted underline-offset-2 hover:text-accent hover:underline">
            No tag
          </Link>
        ),
    },
    {
      key: "edit",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      render: (p) => (
        <Button variant="secondary" size="sm" onClick={() => setPanel({ mode: "edit", id: p.id })} aria-label={`Edit ${p.name}`}>
          <Pencil aria-hidden="true" strokeWidth={1.6} />
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div>
      <SectionHeader
        title="Pets & owners"
        description="Add a pet, correct details or owner contact, and upload a photo."
        actions={
          <Button onClick={() => setPanel({ mode: "add" })}>
            <Plus aria-hidden="true" strokeWidth={1.8} />
            Add pet
          </Button>
        }
      />

      <div className="relative mb-3 max-w-sm">
        <Search aria-hidden="true" size={16} strokeWidth={1.6} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pet, owner, phone or tag"
          aria-label="Search pets"
          className="pl-10!"
        />
      </div>

      <DataTable
        caption="Pets and owners"
        columns={columns}
        rows={pager.pageItems}
        rowKey={(p) => p.id}
        empty={
          <EmptyState title={pets.length ? "No pets match that search." : "No pets yet."}>
            {pets.length ? "Try a name, owner or tag." : "Add the first pet to start weighing."}
          </EmptyState>
        }
      />
      <Pagination page={pager.page} pageCount={pager.pageCount} onChange={pager.setPage} label="pets" className="mt-3" />

      <Dialog
        open={panel?.mode === "add"}
        onClose={() => setPanel(null)}
        title="Add pet"
        description="You can add a photo once the pet is saved."
      >
        <PetForm initial={EMPTY_PET} submitLabel="Add pet" onSubmit={create} onCancel={() => setPanel(null)} />
      </Dialog>

      <Dialog
        open={panel?.mode === "edit"}
        onClose={() => setPanel(null)}
        title={editing ? `Edit ${editing.name}` : "Edit pet"}
        description={panel?.mode === "edit" && panel.justAdded ? "Saved. Add a photo now, or close." : undefined}
      >
        {editing ? (
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-5">
              <PetPhotoTile
                petId={editing.id}
                name={editing.name}
                species={editing.species}
                photoUpdatedAt={photoOf(editing)}
                onChange={(v) => {
                  setPhotos((p) => ({ ...p, [editing.id]: v }));
                  router.refresh();
                }}
              />
              <p className="text-sm text-muted">JPEG, PNG or HEIC. Large photos are resized before upload.</p>
            </div>
            <PetForm
              key={editing.id}
              initial={fields(editing)}
              submitLabel="Save changes"
              onSubmit={(f) => update(editing.id, f)}
              onCancel={() => setPanel(null)}
            />
          </div>
        ) : panel?.mode === "edit" ? (
          <p className="text-sm text-muted">Loading the new pet...</p>
        ) : null}
      </Dialog>
    </div>
  );
}
