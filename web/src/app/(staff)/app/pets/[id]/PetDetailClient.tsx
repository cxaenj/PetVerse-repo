"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChartColumn, ChevronRight, ClipboardList, Layers, Nfc, Pencil, Phone, Stethoscope, Syringe, UserRound, VenusAndMars } from "lucide-react";
import {
  Breadcrumb,
  Card,
  Chip,
  DUE_LABEL,
  DueBadge,
  EmptyState,
  PageHeader,
  SpeciesIcon,
  StageBadge,
  ageText,
  dueIn,
  fmtDate,
  kg,
  useLiveRefresh,
  type DueStatus,
  type Stage,
} from "@/components/app";
import { PetPhotoTile } from "./PetPhotoTile";
import dynamic from "next/dynamic";

// Recharts is ~140 kB; the profile shows first and the chart fills in. Placeholder matches the chart height.
const PetWeightChart = dynamic(() => import("./PetWeightChart").then((m) => m.PetWeightChart), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-[20px] bg-surface" />,
});

export type ProfilePet = {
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
};

export type ProfileVisit = {
  id: number;
  opened_at: string;
  reason: string | null;
  diagnosis: string | null;
  stage: Stage;
  weight_kg: number | null;
  /** No kept reading yet, but one is held for checking. */
  held: boolean;
};

type CareRow = {
  id: number;
  item_name: string;
  kind: "vaccine" | "test";
  given_at: string;
  given_by_name: string | null;
  next_due_at: string | null;
  visit_id: number | null;
};

type DueRow = {
  item_id: number;
  item_name: string;
  kind: "vaccine" | "test";
  last_given_at: string | null;
  next_due_at: string | null;
  status: DueStatus;
};

type Props = {
  pet: ProfilePet;
  tagUid: string | null;
  visits: ProfileVisit[];
  points: { id: number; at: string; weight_kg: number }[];
  care: CareRow[];
  due: DueRow[];
  isAdmin: boolean;
};

const SEX: Record<ProfilePet["sex"], string> = { female: "Female", male: "Male", unknown: "Unknown" };
const KIND: Record<"vaccine" | "test", string> = { vaccine: "Vaccine", test: "Test" };
const DUE_ORDER: DueStatus[] = ["overdue", "due_soon", "up_to_date", "none"];

function HeroFact({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <dt className="shrink-0">
        {icon}
        <span className="sr-only">{label}</span>
      </dt>
      <dd className="truncate">{children}</dd>
    </div>
  );
}

function dueLine(d: DueRow) {
  if (!d.next_due_at) return d.last_given_at ? `Last given ${fmtDate(d.last_given_at)}` : "Never given";
  return `${d.status === "overdue" ? "Was due" : "Due"} ${fmtDate(d.next_due_at)} · ${dueIn(d.next_due_at)}`;
}

export function PetDetailClient({ pet, tagUid, visits, points, care, due, isAdmin }: Props) {
  const router = useRouter();
  useLiveRefresh(["queue", "care", "pets"]);
  const [photo, setPhoto] = useState(pet.photo_updated_at);
  const [photoSeen, setPhotoSeen] = useState(pet.photo_updated_at);
  // Take a newer photo stamp from the server after a refresh.
  if (pet.photo_updated_at !== photoSeen) {
    setPhotoSeen(pet.photo_updated_at);
    setPhoto(pet.photo_updated_at);
  }

  const age = ageText(pet.birthdate);
  const latest = points.length ? points[points.length - 1] : null;
  const groups = DUE_ORDER.map((s) => ({ status: s, rows: due.filter((d) => d.status === s) })).filter((g) => g.rows.length);
  const overdue = due.filter((d) => d.status === "overdue").length;

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Pet Profile"
        description={<Breadcrumb items={[{ label: "Pet Profiles", href: "/app/pets" }, { label: pet.name }]} />}
      />

      <Card>
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <PetPhotoTile
            petId={pet.id}
            name={pet.name}
            species={pet.species}
            photoUpdatedAt={photo}
            onChange={(v) => {
              setPhoto(v);
              router.refresh();
            }}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="truncate text-[38px] font-bold leading-none tracking-[-0.03em] text-ink">{pet.name}</h2>
              {tagUid ? (
                <span data-num title="Tag ID" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-mono text-[13px] text-ink">
                  <Nfc aria-hidden="true" size={14} strokeWidth={1.7} />
                  {tagUid}
                </span>
              ) : (
                <span className="inline-flex h-8 items-center rounded-full border border-dashed border-line px-3 text-[13px] text-muted">No tag</span>
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-[16px] text-ink sm:w-max">
              <HeroFact icon={<SpeciesIcon species={pet.species} className="h-5 w-5 text-warn-ink" />} label="Species">{pet.species === "cat" ? "Cat" : "Dog"}</HeroFact>
              <HeroFact icon={<Layers aria-hidden="true" size={20} strokeWidth={1.6} className="text-ink/80" />} label="Breed">{pet.breed || "Breed not set"}</HeroFact>
              <HeroFact icon={<VenusAndMars aria-hidden="true" size={20} strokeWidth={1.6} className="text-ink/80" />} label="Sex">{SEX[pet.sex]}</HeroFact>
              <HeroFact icon={<CalendarDays aria-hidden="true" size={20} strokeWidth={1.6} className="text-ink/80" />} label="Age">
                {age ? <span data-num title={pet.birthdate ? `Born ${fmtDate(pet.birthdate)}` : undefined}>{age} old</span> : "Age unknown"}
              </HeroFact>
            </dl>
          </div>
          <div className="flex flex-col gap-3 text-[16px] text-ink md:border-l md:border-line md:pl-8">
            <p className="flex items-center gap-3">
              <UserRound aria-hidden="true" size={22} strokeWidth={1.6} className="text-ink/80" />
              Owner: {pet.owner_name || "—"}
            </p>
            {pet.owner_phone ? (
              <a href={`tel:${pet.owner_phone.replace(/[^\d+]/g, "")}`} data-num className="flex items-center gap-3 hover:text-accent">
                <Phone aria-hidden="true" size={22} strokeWidth={1.6} className="text-ink/80" />
                {pet.owner_phone}
              </a>
            ) : (
              <p className="flex items-center gap-3 text-muted">
                <Phone aria-hidden="true" size={22} strokeWidth={1.6} />
                No phone
              </p>
            )}
          </div>
          {isAdmin ? (
            <Link
              href="/app/admin/pets"
              className="inline-flex h-11 items-center gap-2.5 self-start rounded-full border-2 border-accent px-5 text-[15px] font-semibold text-accent transition-colors duration-150 hover:bg-mint md:ml-2"
            >
              <Pencil aria-hidden="true" size={18} strokeWidth={1.8} />
              Edit Profile
            </Link>
          ) : null}
        </div>
        {pet.notes ? (
          <p className="mt-5 whitespace-pre-wrap border-t border-line pt-3 text-sm text-muted">
            <span className="font-medium text-ink">Notes: </span>
            {pet.notes}
          </p>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card
          icon={ChartColumn}
          title="Weight History"
          actions={
            latest ? (
              <span className="text-xs text-muted">
                Latest <span data-num className="font-medium text-ink">{kg(latest.weight_kg)}</span> · {fmtDate(latest.at)}
              </span>
            ) : null
          }
        >
          <PetWeightChart points={points} name={pet.name} />
          {points.length ? (
            <p className="mt-2 text-xs text-muted">One point per visit, using the reading that was kept.</p>
          ) : null}
        </Card>

        <Card
          icon={CalendarDays}
          title="Due List"
          actions={overdue ? <DueBadge status="overdue">{overdue} overdue</DueBadge> : null}
        >
          {groups.length === 0 ? (
            <EmptyState icon={Syringe} title="No vaccines or tests apply." className="py-8">
              Care schedules are set in Admin.
            </EmptyState>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <section key={g.status} aria-label={DUE_LABEL[g.status]}>
                  <h3 className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted">
                    {DUE_LABEL[g.status]}
                    <span data-num>{g.rows.length}</span>
                  </h3>
                  <ul className="divide-y divide-line">
                    {g.rows.map((d) => (
                      <li key={d.item_id} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink">
                            {d.item_name} <span className="text-xs text-muted">{KIND[d.kind]}</span>
                          </p>
                          <p data-num className="truncate text-xs text-muted">{dueLine(d)}</p>
                        </div>
                        <DueBadge status={d.status} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card icon={Syringe} title="Vaccine & Test History" padded={false}>
        {care.length === 0 ? (
          <EmptyState icon={Syringe} title="Nothing given yet." className="py-10">
            Vaccines and tests recorded on a visit appear here.
          </EmptyState>
        ) : (
          <>
            <table className="hidden w-full text-sm sm:table">
              <caption className="sr-only">Vaccine and test history</caption>
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-2.5 font-medium">Item</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Given</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">By</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Next due</th>
                  <th scope="col" className="px-4 py-2.5 font-medium"><span className="sr-only">Visit</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line border-t border-line">
                {care.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <span className="text-ink">{r.item_name}</span>{" "}
                      <span className="text-xs text-muted">{KIND[r.kind]}</span>
                    </td>
                    <td data-num className="px-4 py-3 text-ink">{fmtDate(r.given_at)}</td>
                    <td className="px-4 py-3 text-ink">{r.given_by_name ?? "—"}</td>
                    <td data-num className="px-4 py-3 text-ink">{r.next_due_at ? fmtDate(r.next_due_at) : "—"}</td>
                    <td className="px-4 py-3 text-right">
                      {r.visit_id ? (
                        <Link href={`/app/visits/${r.visit_id}`} className="text-xs text-accent underline-offset-2 hover:underline">
                          Visit
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line sm:hidden">
              {care.map((r) => (
                <li key={r.id} className="px-4 py-3">
                  <p className="text-sm text-ink">
                    {r.item_name} <span className="text-xs text-muted">{KIND[r.kind]}</span>
                  </p>
                  <p data-num className="mt-0.5 text-xs text-muted">
                    Given {fmtDate(r.given_at)} by {r.given_by_name ?? "—"}
                    {r.next_due_at ? ` · next ${fmtDate(r.next_due_at)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card
        icon={ClipboardList}
        title="Past Visits"
        actions={<span data-num className="text-xs text-muted">{visits.length} {visits.length === 1 ? "visit" : "visits"}</span>}
        padded={false}
      >
        {visits.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No visits yet." className="py-10">
            Scan this pet&apos;s tag at the scale to open one.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {visits.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/app/visits/${v.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors duration-150 hover:bg-surface sm:grid-cols-[120px_minmax(0,1fr)_auto_auto_auto]"
                >
                  <span data-num className="text-sm text-ink">{fmtDate(v.opened_at)}</span>
                  <span className="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:row-start-auto">
                    <span className="block truncate text-sm text-ink">{v.reason || "Intake check"}</span>
                    <span className="flex items-center gap-1 truncate text-xs text-muted">
                      <Stethoscope aria-hidden="true" size={12} strokeWidth={1.8} className="shrink-0" />
                      {v.diagnosis || "No diagnosis recorded"}
                    </span>
                  </span>
                  <span data-num className="justify-self-end text-sm text-ink sm:order-none">
                    {v.weight_kg !== null ? kg(v.weight_kg) : v.held ? <Chip tone="warn">Held</Chip> : <span className="text-muted">–</span>}
                  </span>
                  <span className="col-span-2 sm:col-span-1">
                    <StageBadge stage={v.stage} />
                  </span>
                  <ChevronRight aria-hidden="true" size={16} className="hidden text-muted sm:block" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
