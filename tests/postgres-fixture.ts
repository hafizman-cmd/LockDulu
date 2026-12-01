import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { db } from "../lib/db.ts";
import { applyPostgresMigrations } from "../prisma/postgres-migrate.ts";

export async function createTestDatabase() {
  const configured = process.env.TEST_DATABASE_URL;
  const url = configured && URL.parse(configured);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Set TEST_DATABASE_URL to a local PostgreSQL server with permission to create test databases.");
  }
  const name = `lockdulu_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: url.href });
  const previousUrl = process.env.DATABASE_URL;
  let created = false;
  async function close() {
    try {
      if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    } finally {
      await admin.end();
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
    }
  }
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`);
    created = true;
    url.pathname = "/" + name;
    const migration = new Client({ connectionString: url.href });
    try {
      await migration.connect();
      await applyPostgresMigrations(migration);
    } finally {
      await migration.end();
    }
    process.env.DATABASE_URL = url.href;
  } catch (error) {
    await close();
    throw error;
  }
  return async () => {
    try {
      await db().$disconnect();
    } finally {
      await close();
    }
  };
}
