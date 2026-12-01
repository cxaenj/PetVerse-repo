import { dueForPets, listQueue, type DueStatus, type QueueRow } from "@/server/clinic";

/** Today's queue; each row already carries the id and time of its current reading. */
export type LiveQueueRow = QueueRow;

export const liveQueue = (): Promise<LiveQueueRow[]> => listQueue();

export type LiveDueItem = { name: string; status: DueStatus; next_due_at: string | null };

/** Care items per pet (overdue first), for the "due for this pet" line. Two queries for all pets. */
export async function dueByPet(pets: { id: number; species: "cat" | "dog" }[]): Promise<Record<number, LiveDueItem[]>> {
  const dues = await dueForPets(pets, Date.now(), true);
  return Object.fromEntries(pets.map((p) => [p.id, (dues.get(p.id) ?? []).map((d) => ({ name: d.item.name, status: d.status, next_due_at: d.next_due_at }))]));
}
