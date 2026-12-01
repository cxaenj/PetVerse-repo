import type { ReactNode } from "react";

/** Heading row for an Admin sub-page (the page H1 "Admin" comes from the layout). */
export function SectionHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 className="text-[24px] font-normal leading-tight tracking-[-0.03em] text-ink">{title}</h2>
        {description ? <p className="mt-1 max-w-[65ch] text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Inline error from an API call. */
export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-[18px] border border-bad/30 bg-bad/5 px-4 py-2.5 text-sm text-bad">
      {children}
    </p>
  );
}

/** "04A21F9C" -> "04 A2 1F 9C"; leaves odd UIDs as they are. */
export function groupUid(uid: string) {
  const hex = uid.replace(/[^0-9a-f]/gi, "").toUpperCase();
  if (hex.length < 4 || hex.length % 2) return uid.toUpperCase();
  return hex.match(/.{2}/g)!.join(" ");
}

/** "every 365 days" / "every 6 months" (whole multiples of 30 days read as months). */
export function intervalText(days: number) {
  if (days % 30 === 0) {
    const m = days / 30;
    return m === 1 ? "every month" : `every ${m} months`;
  }
  return days === 1 ? "every day" : `every ${days} days`;
}

export const SPECIES_LABEL = { cat: "Cats", dog: "Dogs", both: "Cats and dogs" } as const;

const ACTION_LABEL: Record<string, string> = {
  "user.sign_in": "Signed in",
  "user.create": "Added user",
  "user.update": "Updated user",
  "pet.create": "Added pet",
  "pet.update": "Edited pet",
  "tag.link": "Linked tag",
  "tag.unlink": "Unlinked tag",
  "tag.replace": "Replaced lost tag",
  "care_item.create": "Added care item",
  "care_item.update": "Updated care item",
  "device.calibrated": "Marked scale calibrated",
  "reading.confirm": "Confirmed reading",
  "reading.reassign": "Reassigned reading",
  "reading.reweigh": "Asked for re-weigh",
  "flag.weight": "Weight flag raised",
  "flag.unknown_tag": "Unknown tag flag raised",
  "flag.dismiss": "Dismissed flag",
  "visit.waiting": "Moved visit to waiting",
  "visit.in_consult": "Started consult",
  "visit.done": "Marked visit done",
  "visit.save": "Saved visit record",
};

/** "user.sign_in" -> "Signed in"; unknown actions fall back to "Thing action". */
export function humanAction(action: string) {
  const known = ACTION_LABEL[action];
  if (known) return known;
  const s = action.replace(/[._]/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const ENTITY_LABEL: Record<string, string> = {
  user: "User",
  pet: "Pet",
  tag: "Tag",
  care_item: "Care item",
  device: "Scale",
  measurement: "Reading",
  flag: "Flag",
  visit: "Visit",
};

export function humanEntity(entity: string) {
  return ENTITY_LABEL[entity] ?? entity.replace(/_/g, " ");
}
