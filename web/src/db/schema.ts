import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

const now = () => new Date().toISOString();

export const pets = sqliteTable("pets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  species: text("species", { enum: ["cat", "dog", "other"] }).notNull(),
  breed: text("breed"),
  sex: text("sex", { enum: ["male", "female", "unknown"] }).notNull().default("unknown"),
  birthdate: text("birthdate"),
  owner_name: text("owner_name").notNull(),
  owner_phone: text("owner_phone"),
  notes: text("notes"),
  created_at: text("created_at").notNull().$defaultFn(now),
});

export const tags = sqliteTable("tags", {
  uid: text("uid").primaryKey(),
  pet_id: integer("pet_id").references(() => pets.id),
  first_seen_at: text("first_seen_at").notNull().$defaultFn(now),
  registered_at: text("registered_at"),
});

export const visits = sqliteTable("visits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  pet_id: integer("pet_id").notNull().references(() => pets.id),
  reason: text("reason"),
  status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
  opened_at: text("opened_at").notNull().$defaultFn(now),
  closed_at: text("closed_at"),
});

export const measurements = sqliteTable("measurements", {
  measurement_id: text("measurement_id").primaryKey(),
  pet_id: integer("pet_id").notNull().references(() => pets.id),
  visit_id: integer("visit_id").notNull().references(() => visits.id),
  device_id: text("device_id").notNull(),
  weight_kg: real("weight_kg").notNull(),
  tare_mode: text("tare_mode", { enum: ["empty", "carrier"] }).notNull().default("empty"),
  captured_at: text("captured_at").notNull().$defaultFn(now),
  time_source: text("time_source").notNull().default("server"),
  save_status: text("save_status").notNull().default("saved"),
});

export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  name: text("name"),
  last_seen: text("last_seen"),
  ip: text("ip"),
  rssi: integer("rssi"),
  fw_version: text("fw_version"),
  parts_json: text("parts_json"),
  state: text("state"),
});

export const scanEvents = sqliteTable("scan_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  device_id: text("device_id").notNull(),
  uid: text("uid").notNull(),
  matched_pet_id: integer("matched_pet_id"),
  at: text("at").notNull().$defaultFn(now),
});

export const validationTests = sqliteTable("validation_tests", {
  test_id: text("test_id").primaryKey(),
  title: text("title").notNull(),
  status: text("status", { enum: ["pending", "pass", "fail"] }).notNull().default("pending"),
  notes: text("notes"),
  evidence_url: text("evidence_url"),
  updated_at: text("updated_at"),
});

export const validationTrials = sqliteTable("validation_trials", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  test_id: text("test_id").notNull(),
  reference_kg: real("reference_kg").notNull(),
  measured_kg: real("measured_kg").notNull(),
  notes: text("notes"),
  at: text("at").notNull().$defaultFn(now),
});
