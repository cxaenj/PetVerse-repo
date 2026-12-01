CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`user_name` text,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text,
	`detail` text,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `care_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`species` text DEFAULT 'both' NOT NULL,
	`interval_days` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `care_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pet_id` integer NOT NULL,
	`item_id` integer NOT NULL,
	`visit_id` integer,
	`given_at` text NOT NULL,
	`next_due_at` text NOT NULL,
	`given_by` integer,
	`notes` text,
	FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`item_id`) REFERENCES `care_items`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`given_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `flags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`pet_id` integer,
	`visit_id` integer,
	`measurement_id` text,
	`tag_uid` text,
	`device_id` text,
	`reading_kg` real,
	`expected_kg` real,
	`pct` real,
	`created_at` text NOT NULL,
	`resolution` text,
	`resolved_by` integer,
	`resolved_at` text,
	`resolution_note` text,
	FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resolved_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`password_hash` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
ALTER TABLE `devices` ADD `calibrated_at` text;--> statement-breakpoint
ALTER TABLE `tags` ADD `lost_at` text;--> statement-breakpoint
ALTER TABLE `visits` ADD `stage` text DEFAULT 'waiting' NOT NULL;--> statement-breakpoint
ALTER TABLE `visits` ADD `queue_no` integer;--> statement-breakpoint
ALTER TABLE `visits` ADD `notes` text;--> statement-breakpoint
ALTER TABLE `visits` ADD `diagnosis` text;--> statement-breakpoint
ALTER TABLE `visits` ADD `vet_id` integer;--> statement-breakpoint
UPDATE `visits` SET `stage` = 'done' WHERE `status` = 'closed';