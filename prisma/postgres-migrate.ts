import "dotenv/config";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { postgresConfig } from "../lib/database-config.ts";

const directory = new URL("./postgres-migrations/", import.meta.url);

export async function applyPostgresMigrations(client: Client) {
  const entries = await readdir(directory, { withFileTypes: true });
  const names = entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(709539100)");
    await client.query('CREATE TABLE IF NOT EXISTS "_lockdulu_postgres_migrations" ("name" TEXT PRIMARY KEY, "checksum" TEXT NOT NULL)');
    for (const name of names) {
      const sql = (await readFile(new URL(`${name}/migration.sql`, directory), "utf8")).replace(/\r\n/g, "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const { rows: [applied] } = await client.query<{ checksum: string }>(
        'SELECT "checksum" FROM "_lockdulu_postgres_migrations" WHERE "name" = $1', [name],
      );
      if (applied && applied.checksum !== checksum) throw new Error(`Applied PostgreSQL migration changed: ${name}`);
      if (!applied) {
        await client.query(sql);
        await client.query('INSERT INTO "_lockdulu_postgres_migrations" ("name", "checksum") VALUES ($1, $2)', [name, checksum]);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
  return names;
}

if (import.meta.main) {
  const client = new Client(postgresConfig("DIRECT_URL"));
  try {
    await client.connect();
    const migrations = await applyPostgresMigrations(client);
    console.log(`PostgreSQL schema is up to date (${migrations.length} migrations).`);
  } finally {
    await client.end();
  }
}
