import { loadEnvConfig } from "@next/env";

async function main() {
  loadEnvConfig(process.cwd());
  const [{ auth }, { db, initializeAppDatabase }] = await Promise.all([
    import("../lib/auth"),
    import("../lib/db"),
  ]);
  try {
    await initializeAppDatabase();
    const context = await auth.$context;
    await context.runMigrations();
    console.log("App and authentication database tables are ready.");
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  console.error("Database schema migration failed.");
  console.error(error);
  process.exitCode = 1;
});
