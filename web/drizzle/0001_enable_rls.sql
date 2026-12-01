-- Supabase exposes the public schema over its REST API (publishable key). RLS on with no policies
-- blocks that API; the app connects as the table owner through DATABASE_URL and is not affected.
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "care_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "care_records" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "devices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "flags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "measurements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "scan_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "validation_tests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "validation_trials" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "visits" ENABLE ROW LEVEL SECURITY;
