import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "../generated/prisma/client.ts";
import { setTimeout } from "node:timers/promises";
import { postgresConfig } from "./database-config.ts";

const scope = globalThis as typeof globalThis & { lockDuluDb?: PrismaClient };

export function db() {
  // Fast Refresh can reload the generated client while preserving the previous instance.
  if (process.env.NODE_ENV === "development" && !(scope.lockDuluDb instanceof PrismaClient)) {
    scope.lockDuluDb = undefined;
  }
  return scope.lockDuluDb ??= new PrismaClient({
    adapter: new PrismaPg({ ...postgresConfig("DATABASE_URL"), max: 3, query_timeout: 12_000 }),
  });
}

export async function writeTransaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db().$transaction(run, { isolationLevel: "Serializable", maxWait: 5_000, timeout: 10_000 });
    } catch (error) {
      // PostgreSQL can abort a serializable transaction when a competing write wins.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
      const adapterError = error.meta?.driverAdapterError as { cause?: { kind?: string } } | undefined;
      const conflict = error.code === "P2034" ||
        error.code === "P2010" && adapterError?.cause?.kind === "TransactionWriteConflict";
      if (!conflict || attempt >= 4) throw error;
      await setTimeout(20 * 2 ** attempt + Math.random() * 20);
    }
  }
}
