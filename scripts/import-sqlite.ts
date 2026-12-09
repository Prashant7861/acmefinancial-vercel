import Database from "better-sqlite3";
import { loadEnvConfig } from "@next/env";

type Column = { column_name: string; data_type: string; ordinal_position: number };

function quoteIdentifier(identifier: string) {
  return '"' + identifier.replace(/"/g, '""') + '"';
}

function convertValue(value: unknown, dataType: string) {
  if (value === null || value === undefined) return null;
  if (dataType === "boolean") return Boolean(value);
  if (dataType.startsWith("timestamp") && typeof value === "number") return new Date(value);
  return value;
}

async function main() {
  loadEnvConfig(process.cwd());
  const [{ auth }, { db, initializeAppDatabase }] = await Promise.all([
    import("../lib/auth"),
    import("../lib/db"),
  ]);
  const sqlitePath = process.env.SQLITE_IMPORT_PATH || "data/acme.db";
  const sqlite = new Database(sqlitePath, { readonly: true, fileMustExist: true });

  try {
    await initializeAppDatabase();
    const context = await auth.$context;
    await context.runMigrations();

    const sourceTables = (sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]).map((table) => table.name);
    const preferredOrder = [
      "user", "customers", "initialized_workspaces", "mail_accounts", "account",
      "session", "verification", "twoFactor", "invoices", "mail_messages",
    ];
    const tables = sourceTables.sort((left, right) => {
      const leftIndex = preferredOrder.indexOf(left);
      const rightIndex = preferredOrder.indexOf(right);
      return (leftIndex < 0 ? 100 : leftIndex) - (rightIndex < 0 ? 100 : rightIndex);
    });

    const client = await db.connect();
    try {
      await client.query("BEGIN");
      for (const table of tables) {
        const target = await client.query<{ table_name: string }>(
          "SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_name=$1",
          [table]
        );
        if (target.rowCount === 0) continue;

        const count = await client.query<{ count: string }>(
          "SELECT COUNT(*) AS count FROM " + quoteIdentifier(table)
        );
        if (Number(count.rows[0].count) > 0) {
          throw new Error(
            "The Neon table " + table + " already has rows. Import only into an empty database."
          );
        }

        const columnsResult = await client.query<Column>(
          "SELECT column_name,data_type,ordinal_position FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 ORDER BY ordinal_position",
          [table]
        );
        const sourceColumns = new Set(
          (sqlite.pragma("table_info(" + quoteIdentifier(table) + ")") as { name: string }[])
            .map((column) => column.name)
        );
        const columns = columnsResult.rows.filter((column) => sourceColumns.has(column.column_name));
        if (columns.length === 0) continue;

        const rows = sqlite.prepare("SELECT * FROM " + quoteIdentifier(table)).all() as Record<string, unknown>[];
        const names = columns.map((column) => quoteIdentifier(column.column_name)).join(",");
        const placeholders = columns.map((_, index) => "$" + (index + 1)).join(",");
        const insert = "INSERT INTO " + quoteIdentifier(table) + " (" + names + ") VALUES (" + placeholders + ") ON CONFLICT DO NOTHING";

        for (const row of rows) {
          const values = columns.map((column) =>
            convertValue(row[column.column_name], column.data_type)
          );
          await client.query(insert, values);
        }

        if (["customers", "mail_accounts", "mail_messages"].includes(table)) {
          await client.query(
            "SELECT setval(pg_get_serial_sequence($1,'id'), COALESCE(MAX(id),1), MAX(id) IS NOT NULL) FROM " +
              quoteIdentifier(table),
            [table]
          );
        }
        console.log("Imported " + rows.length + " rows from " + table + ".");
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    console.log("SQLite data import completed.");
  } finally {
    sqlite.close();
    await db.end();
  }
}

main().catch((error: unknown) => {
  console.error("SQLite import failed.");
  console.error(error);
  process.exitCode = 1;
});
