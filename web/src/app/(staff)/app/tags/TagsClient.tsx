"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Select,
  SpeciesIcon,
  StatusBadge,
  type DataTableColumn,
} from "@/components/app";

type TagItem = {
  uid: string;
  pet_id: number | null;
  first_seen_at: string;
  registered_at: string | null;
  pet_name: string | null;
  species: "cat" | "dog" | null;
};

type PetOption = {
  id: number;
  name: string;
  species: "cat" | "dog";
  assignedTagCount?: number;
};

export function TagsClient({ tags, pets }: { tags: TagItem[]; pets: PetOption[] }) {
  const router = useRouter();
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [draftPet, setDraftPet] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  // Compute pet IDs that are already assigned to any tag in the database
  const assignedPetIds = useMemo(() => {
    const ids = new Set<number>();
    for (const t of tags) {
      if (t.pet_id !== null) ids.add(t.pet_id);
    }
    return ids;
  }, [tags]);

  // Only show pets that do NOT already have a tag assigned
  const availablePets = useMemo(() => {
    return pets.filter(
      (p) => !assignedPetIds.has(p.id) && (p.assignedTagCount === undefined || p.assignedTagCount === 0),
    );
  }, [pets, assignedPetIds]);

  const assign = async (uid: string, petId: number | null) => {
    setBusyUid(uid);
    setErr(null);
    try {
      const res = await fetch("/api/tags/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, pet_id: petId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setErr(body.error ?? "Failed to update tag.");
      } else {
        router.refresh();
      }
    } catch {
      setErr("Network error while updating tag.");
    } finally {
      setBusyUid(null);
    }
  };

  const columns: DataTableColumn<TagItem>[] = [
    {
      key: "uid",
      header: "Tag UID",
      render: (r) => (
        <span data-num className="font-mono text-xs font-medium text-ink">
          {r.uid}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (r) =>
        r.pet_id ? <StatusBadge tone="ok">Assigned</StatusBadge> : <StatusBadge tone="warn">Unassigned</StatusBadge>,
    },
    {
      key: "pet_name",
      header: "Pet",
      render: (r) =>
        r.pet_id && r.pet_name && r.species ? (
          <Link href={`/app/pets/${r.pet_id}`} className="inline-flex items-center gap-2 font-medium text-ink hover:text-accent">
            <SpeciesIcon species={r.species} className="h-4 w-4 text-accent" />
            <span>{r.pet_name}</span>
          </Link>
        ) : (
          <span className="text-xs text-muted">—</span>
        ),
    },
    {
      key: "first_seen_at",
      header: "First seen",
      align: "right",
      render: (r) => (
        <span data-num className="text-xs text-muted">
          {r.first_seen_at.slice(0, 16).replace("T", " ")}
        </span>
      ),
    },
    {
      key: "action",
      header: "Assign / Unassign",
      align: "right",
      render: (r) =>
        r.pet_id ? (
          <Button size="sm" variant="secondary" disabled={busyUid === r.uid} onClick={() => assign(r.uid, null)}>
            {busyUid === r.uid ? "Updating..." : "Unassign"}
          </Button>
        ) : availablePets.length === 0 ? (
          <div className="inline-flex items-center gap-2">
            <Link
              href="/app/pets?new=true"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent transition-colors"
            >
              <Plus className="h-3.5 w-3.5 text-accent" />
              <span>Register new pet</span>
            </Link>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2">
            <Select
              aria-label={`Select pet for tag ${r.uid}`}
              value={draftPet[r.uid] ?? (availablePets[0] ? String(availablePets[0].id) : "")}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  router.push("/app/pets?new=true");
                  return;
                }
                setDraftPet((prev) => ({ ...prev, [r.uid]: e.target.value }));
              }}
              className="h-8 w-44 text-xs"
              disabled={busyUid === r.uid}
            >
              {availablePets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.species})
                </option>
              ))}
              <option value="__new__">+ Register new pet...</option>
            </Select>
            <Button
              size="sm"
              disabled={busyUid === r.uid}
              onClick={() => {
                const target = draftPet[r.uid] ?? (availablePets[0] ? String(availablePets[0].id) : "");
                if (target && target !== "__new__") assign(r.uid, Number(target));
              }}
            >
              {busyUid === r.uid ? "Saving..." : "Assign"}
            </Button>
          </div>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="NFC tags"
        description="Assign unknown scanned tags to clinic pets or release old tags."
        actions={
          <Link
            href="/app/pets?new=true"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-line bg-panel px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent transition-colors"
          >
            <Plus className="h-4 w-4 text-accent" />
            <span>Register new pet</span>
          </Link>
        }
      />

      {err ? <p className="text-sm text-bad">{err}</p> : null}

      <DataTable
        columns={columns}
        rows={tags}
        rowKey={(r) => r.uid}
        caption="NFC tags"
        empty={<EmptyState title="No tags recorded yet." />}
      />
    </div>
  );
}
