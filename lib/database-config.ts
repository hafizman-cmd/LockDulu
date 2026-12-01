import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PoolConfig } from "pg";

export function postgresConfig(key: "DATABASE_URL" | "DIRECT_URL"): PoolConfig {
  const rawUrl = process.env[key]?.trim();
  const url = rawUrl && URL.parse(rawUrl);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error(`Set ${key} to a PostgreSQL connection URL.`);
  }
  const supabase = url.hostname.endsWith(".pooler.supabase.com") ||
    /^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname);
  const ssl = supabase ? {
    ca: readFileSync(join(process.cwd(), "prisma", "supabase-ca.crt"), "utf8"),
    rejectUnauthorized: true,
  } : undefined;
  // node-postgres would override the explicit certificate if TLS parameters remain in the URL.
  if (ssl) {
    for (const parameter of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert"]) url.searchParams.delete(parameter);
  }
  return { connectionString: url.href, ssl, connectionTimeoutMillis: 5_000 };
}

export function tursoConfig() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  if (!url) throw new Error("Set TURSO_DATABASE_URL in .env.");
  if (!url.startsWith("file:") && !authToken) throw new Error("Set TURSO_AUTH_TOKEN in .env.");
  return { url, authToken };
}
