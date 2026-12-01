CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"user_name" text,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"detail" text,
	"at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"species" text DEFAULT 'both' NOT NULL,
	"interval_days" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "care_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"pet_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"visit_id" integer,
	"given_at" text NOT NULL,
	"next_due_at" text NOT NULL,
	"given_by" integer,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "devices" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"last_seen" text,
	"ip" text,
	"rssi" integer,
	"fw_version" text,
	"parts_json" text,
	"state" text,
	"calibrated_at" text
);
--> statement-breakpoint
CREATE TABLE "flags" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"pet_id" integer,
	"visit_id" integer,
	"measurement_id" text,
	"tag_uid" text,
	"device_id" text,
	"reading_kg" double precision,
	"expected_kg" double precision,
	"pct" double precision,
	"created_at" text NOT NULL,
	"resolution" text,
	"resolved_by" integer,
	"resolved_at" text,
	"resolution_note" text
);
--> statement-breakpoint
CREATE TABLE "measurements" (
	"measurement_id" text PRIMARY KEY NOT NULL,
	"pet_id" integer NOT NULL,
	"visit_id" integer NOT NULL,
	"device_id" text NOT NULL,
	"weight_kg" double precision NOT NULL,
	"tare_mode" text DEFAULT 'empty' NOT NULL,
	"captured_at" text NOT NULL,
	"time_source" text DEFAULT 'server' NOT NULL,
	"save_status" text DEFAULT 'saved' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pets" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"species" text NOT NULL,
	"breed" text,
	"sex" text DEFAULT 'unknown' NOT NULL,
	"birthdate" text,
	"owner_name" text NOT NULL,
	"owner_phone" text,
	"notes" text,
	"photo_updated_at" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scan_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"device_id" text NOT NULL,
	"uid" text NOT NULL,
	"matched_pet_id" integer,
	"at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"uid" text PRIMARY KEY NOT NULL,
	"pet_id" integer,
	"first_seen_at" text NOT NULL,
	"registered_at" text,
	"lost_at" text
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"password_hash" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" text NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "validation_tests" (
	"test_id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"notes" text,
	"evidence_url" text,
	"updated_at" text
);
--> statement-breakpoint
CREATE TABLE "validation_trials" (
	"id" serial PRIMARY KEY NOT NULL,
	"test_id" text NOT NULL,
	"reference_kg" double precision NOT NULL,
	"measured_kg" double precision NOT NULL,
	"notes" text,
	"at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" serial PRIMARY KEY NOT NULL,
	"pet_id" integer NOT NULL,
	"reason" text,
	"status" text DEFAULT 'open' NOT NULL,
	"stage" text DEFAULT 'waiting' NOT NULL,
	"queue_no" integer,
	"notes" text,
	"diagnosis" text,
	"vet_id" integer,
	"opened_at" text NOT NULL,
	"closed_at" text
);
--> statement-breakpoint
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_item_id_care_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."care_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_records" ADD CONSTRAINT "care_records_given_by_users_id_fk" FOREIGN KEY ("given_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flags" ADD CONSTRAINT "flags_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurements_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "measurements" ADD CONSTRAINT "measurements_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_pet_id_pets_id_fk" FOREIGN KEY ("pet_id") REFERENCES "public"."pets"("id") ON DELETE no action ON UPDATE no action;