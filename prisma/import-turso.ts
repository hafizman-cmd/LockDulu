import "dotenv/config";
import { createClient, type Client as TursoClient, type Value } from "@libsql/client";
import { Client } from "pg";
import { postgresConfig, tursoConfig } from "../lib/database-config.ts";

const tables = [
  "Seller", "Drop", "Garment", "Order", "TransferEvent", "OrderItem",
  "RequestBudget", "DeletedListingPublish", "ListingPhotoCleanup",
] as const;
const optionalTables = new Set<string>(["DeletedListingPublish", "ListingPhotoCleanup"]);
type Column = { name: string; type: string; required: boolean };

function identifier(name: string) {
  return '"' + name.replaceAll('"', '""') + '"';
}

function convert(column: Column, value: Value) {
  if (value === null) return null;
  switch (column.type) {
    case "boolean":
      if (value === 0n || value === 0) return false;
      if (value === 1n || value === 1) return true;
      throw new Error("Invalid SQLite boolean.");
    case "jsonb":
      if (typeof value !== "string") throw new Error("Expected JSON text.");
      JSON.parse(value);
      return value;
    case "timestamp without time zone": {
      const text = typeof value === "string" ? value.replace(" ", "T") : "";
      const timestamp = typeof value === "bigint" || typeof value === "number" || /^-?\d+$/.test(text)
        ? Number(value)
        : /^\d{4}-\d{2}-\d{2}$/.test(text) || /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)
          ? text : text + "Z";
      return new Date(timestamp).toISOString();
    }
    default:
      return typeof value === "bigint" ? value.toString() : value;
  }
}

export async function importTurso(source: TursoClient, target: Client, commit: boolean) {
  const { rows: sourceColumns } = await source.execute(`
    SELECT tbl.name AS table_name, col.name AS column_name
    FROM sqlite_schema AS tbl JOIN pragma_table_info(tbl.name) AS col
    WHERE tbl.type = 'table'
  `);
  await target.query("BEGIN");
  try {
    const counts: Record<string, number> = {};
    const plans = [];
    // Keep application writes out of the target during validation and import.
    await target.query(`LOCK TABLE ${tables.map(identifier).join(", ")} IN SHARE ROW EXCLUSIVE MODE`);
    for (const table of tables) {
      const quotedTable = identifier(table);
      const { rows: [state] } = await target.query<{ occupied: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM ${quotedTable}) AS occupied`,
      );
      if (state.occupied) throw new Error(`Destination ${table} already contains data.`);
      const { rows: columns } = await target.query<Column>(`
        SELECT column_name AS name, data_type AS type,
          (is_nullable = 'NO' AND column_default IS NULL) AS required
        FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = $1
        ORDER BY ordinal_position
      `, [table]);
      const sourceNames = new Set(sourceColumns.filter(row => row.table_name === table).map(row => row.column_name));
      if (!sourceNames.size && optionalTables.has(table)) {
        counts[table] = 0;
        continue;
      }
      const missing = columns.filter(column => column.required && !sourceNames.has(column.name));
      if (!sourceNames.size || !columns.length || missing.length) {
        throw new Error(`Incompatible schema for ${table}. Missing required columns: ${missing.map(column => column.name).join(", ")}.`);
      }
      const shared = columns.filter(column => sourceNames.has(column.name));
      if (sourceNames.size !== shared.length) throw new Error(`Destination schema is missing columns from ${table}.`);
      const selection = shared.map(({ name, type }) => {
        const column = identifier(name);
        return type === "numeric" ? `CAST(${column} AS TEXT) AS ${column}` : column;
      });
      plans.push({ table, quotedTable, shared, select: `SELECT ${selection.join(", ")} FROM ${quotedTable}` });
    }
    // The source tables are read in one read-only SQLite transaction.
    const snapshot = await source.batch(plans.map(plan => plan.select), "read");
    for (const [index, { table, quotedTable, shared }] of plans.entries()) {
      const { rows } = snapshot[index];
      for (let offset = 0; offset < rows.length; offset += 100) {
        const values: ReturnType<typeof convert>[] = [];
        const placeholders = rows.slice(offset, offset + 100).map(row => {
          const parameters = shared.map(column => {
            try {
              return "$" + values.push(convert(column, row[column.name]));
            } catch {
              throw new Error(`Invalid value in ${table}.${column.name}.`);
            }
          });
          return "(" + parameters.join(", ") + ")";
        });
        await target.query(
          `INSERT INTO ${quotedTable} (${shared.map(column => identifier(column.name)).join(", ")}) VALUES ${placeholders.join(", ")}`,
          values,
        );
      }
      const { rows: [total] } = await target.query<{ count: string }>(`SELECT count(*) AS count FROM ${quotedTable}`);
      if (BigInt(total.count) !== BigInt(rows.length)) throw new Error(`Count mismatch for ${table}.`);
      counts[table] = rows.length;
    }
    await target.query(commit ? "COMMIT" : "ROLLBACK");
    return Object.fromEntries(tables.map(table => [table, counts[table]]));
  } catch (error) {
    await target.query("ROLLBACK");
    throw error;
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const commit = args[0] === "--commit";
  if (args.length !== (commit ? 1 : 0)) throw new Error("Use no arguments for a dry run or --commit to save the import.");
  const sourceConfig = tursoConfig();
  // Use the HTTP transport to read a consistent batch without a WebSocket.
  const source = createClient({ ...sourceConfig, url: sourceConfig.url.replace(/^libsql:/, "https:"), intMode: "bigint",
    fetch: async (request: Request) => fetch(request.url, {
      method: request.method,
      headers: [...request.headers],
      body: request.body ? await request.arrayBuffer() : undefined,
      signal: AbortSignal.timeout(90_000),
    }),
  });
  const target = new Client(postgresConfig("DIRECT_URL"));
  try {
    await target.connect();
    const counts = await importTurso(source, target, commit);
    console.log(commit ? "Import committed." : "Dry run passed. Imported rows were rolled back.");
    console.table(counts);
  } catch (error) {
    // Driver error details can contain raw row values, including private order data.
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    if (code) console.error("Database import failed with code", code);
    else if (error instanceof Error) console.error(error.message);
    else console.error("Database import failed.");
    process.exitCode = 1;
  } finally {
    source.close();
    await target.end();
  }
}
