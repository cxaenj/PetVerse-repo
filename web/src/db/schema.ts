import { pgTable, text, integer, doublePrecision, boolean, serial, index } from "drizzle-orm/pg-core";

/** Timestamps are stored as ISO-8601 text (as in the original SQLite schema) so string sorting and localDate() keep working. */

const now = () => new Date().toISOString();

export const pets = pgTable("pets", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  species: text("species", { enum: ["cat", "dog"] }).notNull(),
  breed: text("breed"),
  sex: text("sex", { enum: ["male", "female", "unknown"] }).notNull().default("unknown"),
  birthdate: text("birthdate"),
  owner_name: text("owner_name").notNull(),
  owner_phone: text("owner_phone"),
  notes: text("notes"),
  /** Set when a profile photo is stored (file lives in PET_PHOTO_DIR); also the cache-buster. */
  photo_updated_at: text("photo_updated_at"),
  created_at: text("created_at").notNull().$defaultFn(now),
});

export const tags = pgTable("tags", {
  uid: text("uid").primaryKey(),
  pet_id: integer("pet_id").references(() => pets.id),
  first_seen_at: text("first_seen_at").notNull().$defaultFn(now),
  registered_at: text("registered_at"),
  /** Set when the tag was reported lost and replaced; a lost tag no longer identifies its pet. */
  lost_at: text("lost_at"),
}, (t) => [
  index("tags_pet_id_idx").on(t.pet_id),
]);

export const visits = pgTable("visits", {
  id: serial("id").primaryKey(),
  pet_id: integer("pet_id").notNull().references(() => pets.id),
  reason: text("reason"),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  /** Vet queue stage. "done" goes together with status "closed". */
  stage: text("stage", { enum: ["waiting", "in_consult", "done"] }).notNull().default("waiting"),
  /** Order of arrival on the visit's day (1, 2, 3...). */
  queue_no: integer("queue_no"),
  notes: text("notes"),
  diagnosis: text("diagnosis"),
  vet_id: integer("vet_id"),
  opened_at: text("opened_at").notNull().$defaultFn(now),
  closed_at: text("closed_at"),
}, (t) => [
  index("visits_pet_id_idx").on(t.pet_id),
  index("visits_opened_at_idx").on(t.opened_at),
]);

export const measurements = pgTable("measurements", {
  measurement_id: text("measurement_id").primaryKey(),
  pet_id: integer("pet_id").notNull().references(() => pets.id),
  visit_id: integer("visit_id").notNull().references(() => visits.id),
  device_id: text("device_id").notNull(),
  weight_kg: doublePrecision("weight_kg").notNull(),
  tare_mode: text("tare_mode", { enum: ["empty", "carrier"] }).notNull().default("empty"),
  captured_at: text("captured_at").notNull().$defaultFn(now),
  time_source: text("time_source").notNull().default("server"),
  /** "saved" normally; "held" while a weight flag is open; "discarded" after a re-weigh. */
  save_status: text("save_status").notNull().default("saved"),
}, (t) => [
  index("measurements_pet_captured_idx").on(t.pet_id, t.captured_at),
  index("measurements_visit_id_idx").on(t.visit_id),
]);

export const devices = pgTable("devices", {
  id: text("id").primaryKey(),
  name: text("name"),
  last_seen: text("last_seen"),
  ip: text("ip"),
  rssi: integer("rssi"),
  fw_version: text("fw_version"),
  parts_json: text("parts_json"),
  state: text("state"),
  /** Recorded by an admin after a calibration check. */
  calibrated_at: text("calibrated_at"),
});

export const scanEvents = pgTable("scan_events", {
  id: serial("id").primaryKey(),
  device_id: text("device_id").notNull(),
  uid: text("uid").notNull(),
  matched_pet_id: integer("matched_pet_id"),
  at: text("at").notNull().$defaultFn(now),
}, (t) => [
  index("scan_events_uid_idx").on(t.uid),
]);

export const validationTests = pgTable("validation_tests", {
  test_id: text("test_id").primaryKey(),
  title: text("title").notNull(),
  status: text("status", { enum: ["pending", "pass", "fail"] }).notNull().default("pending"),
  notes: text("notes"),
  evidence_url: text("evidence_url"),
  updated_at: text("updated_at"),
});

export const validationTrials = pgTable("validation_trials", {
  id: serial("id").primaryKey(),
  test_id: text("test_id").notNull(),
  reference_kg: doublePrecision("reference_kg").notNull(),
  measured_kg: doublePrecision("measured_kg").notNull(),
  notes: text("notes"),
  at: text("at").notNull().$defaultFn(now),
});

export const ROLES = ["assistant", "vet", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  /** "scrypt$<salt hex>$<hash hex>" */
  password_hash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
  created_at: text("created_at").notNull().$defaultFn(now),
});

/** Readings held for checking (weight off by more than the limit) and scans of unknown tags. */
export const flags = pgTable("flags", {
  id: serial("id").primaryKey(),
  kind: text("kind", { enum: ["weight", "unknown_tag"] }).notNull(),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  pet_id: integer("pet_id").references(() => pets.id),
  visit_id: integer("visit_id").references(() => visits.id),
  measurement_id: text("measurement_id"),
  tag_uid: text("tag_uid"),
  device_id: text("device_id"),
  reading_kg: doublePrecision("reading_kg"),
  expected_kg: doublePrecision("expected_kg"),
  pct: doublePrecision("pct"),
  created_at: text("created_at").notNull().$defaultFn(now),
  resolution: text("resolution", { enum: ["confirmed", "reassigned", "reweighed", "linked", "dismissed"] }),
  resolved_by: integer("resolved_by").references(() => users.id),
  resolved_at: text("resolved_at"),
  /** e.g. the pet a reading was moved to. */
  resolution_note: text("resolution_note"),
}, (t) => [
  index("flags_status_idx").on(t.status),
  index("flags_visit_id_idx").on(t.visit_id),
]);

/** Admin-managed care schedule: vaccines and tests with their repeat interval. */
export const careItems = pgTable("care_items", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["vaccine", "test"] }).notNull(),
  species: text("species", { enum: ["cat", "dog", "both"] }).notNull().default("both"),
  interval_days: integer("interval_days").notNull(),
  active: boolean("active").notNull().default(true),
});

/** A vaccine or test given; next_due_at = given_at + item interval at the time it was given. */
export const careRecords = pgTable("care_records", {
  id: serial("id").primaryKey(),
  pet_id: integer("pet_id").notNull().references(() => pets.id),
  item_id: integer("item_id").notNull().references(() => careItems.id),
  visit_id: integer("visit_id").references(() => visits.id),
  given_at: text("given_at").notNull(),
  next_due_at: text("next_due_at").notNull(),
  given_by: integer("given_by").references(() => users.id),
  notes: text("notes"),
}, (t) => [
  index("care_records_pet_id_idx").on(t.pet_id),
  index("care_records_visit_id_idx").on(t.visit_id),
]);

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  user_id: integer("user_id"),
  user_name: text("user_name"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entity_id: text("entity_id"),
  detail: text("detail"),
  at: text("at").notNull().$defaultFn(now),
}, (t) => [
  index("audit_log_at_idx").on(t.at),
]);
