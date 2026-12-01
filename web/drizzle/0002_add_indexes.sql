CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "care_records_pet_id_idx" ON "care_records" USING btree ("pet_id");--> statement-breakpoint
CREATE INDEX "care_records_visit_id_idx" ON "care_records" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "flags_status_idx" ON "flags" USING btree ("status");--> statement-breakpoint
CREATE INDEX "flags_visit_id_idx" ON "flags" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "measurements_pet_captured_idx" ON "measurements" USING btree ("pet_id","captured_at");--> statement-breakpoint
CREATE INDEX "measurements_visit_id_idx" ON "measurements" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "scan_events_uid_idx" ON "scan_events" USING btree ("uid");--> statement-breakpoint
CREATE INDEX "tags_pet_id_idx" ON "tags" USING btree ("pet_id");--> statement-breakpoint
CREATE INDEX "visits_pet_id_idx" ON "visits" USING btree ("pet_id");--> statement-breakpoint
CREATE INDEX "visits_opened_at_idx" ON "visits" USING btree ("opened_at");