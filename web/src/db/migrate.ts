/** Create or update the tables in DATABASE_URL (Supabase). Run with: npm run db:migrate */
import { migrateDatabase } from "./client";

try { process.loadEnvFile(".env.local"); } catch { /* optional */ }

migrateDatabase().then(
  () => { console.log("Migrations applied."); process.exit(0); },
  (e) => { console.error(e); process.exit(1); },
);
