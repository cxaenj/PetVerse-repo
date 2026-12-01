CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`last_seen` text,
	`ip` text,
	`rssi` integer,
	`fw_version` text,
	`parts_json` text,
	`state` text
);
--> statement-breakpoint
CREATE TABLE `measurements` (
	`measurement_id` text PRIMARY KEY NOT NULL,
	`pet_id` integer NOT NULL,
	`visit_id` integer NOT NULL,
	`device_id` text NOT NULL,
	`weight_kg` real NOT NULL,
	`tare_mode` text DEFAULT 'empty' NOT NULL,
	`captured_at` text NOT NULL,
	`time_source` text DEFAULT 'server' NOT NULL,
	`save_status` text DEFAULT 'saved' NOT NULL,
	FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`visit_id`) REFERENCES `visits`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`species` text NOT NULL,
	`breed` text,
	`sex` text DEFAULT 'unknown' NOT NULL,
	`birthdate` text,
	`owner_name` text NOT NULL,
	`owner_phone` text,
	`notes` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scan_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`device_id` text NOT NULL,
	`uid` text NOT NULL,
	`matched_pet_id` integer,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`uid` text PRIMARY KEY NOT NULL,
	`pet_id` integer,
	`first_seen_at` text NOT NULL,
	`registered_at` text,
	FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `validation_tests` (
	`test_id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`notes` text,
	`evidence_url` text,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `validation_trials` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`test_id` text NOT NULL,
	`reference_kg` real NOT NULL,
	`measured_kg` real NOT NULL,
	`notes` text,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `visits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`pet_id` integer NOT NULL,
	`reason` text,
	`status` text DEFAULT 'open' NOT NULL,
	`opened_at` text NOT NULL,
	`closed_at` text,
	FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`) ON UPDATE no action ON DELETE no action
);
